use argon2::Argon2;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use dashmap::DashMap;
use scrypt::{Params, scrypt};
use sha2::{Digest, Sha256};
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;

/// Hashes passwords using **Argon2id** (`$argon2id$...`) for all new credentials.
pub fn hash_password(password: &str) -> Result<String, String> {
    let mut salt_bytes = [0u8; 16];
    rand::fill(&mut salt_bytes);
    let salt = SaltString::encode_b64(&salt_bytes).map_err(|e| e.to_string())?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| e.to_string())
}

/// Verifies either an Argon2id PHC string (`$argon2...`) or a legacy Node/Rust Scrypt hash (`salt_hex:key_hex`).
pub fn verify_password(password: &str, stored_hash: Option<&str>) -> bool {
    let Some(raw) = stored_hash else {
        return false;
    };
    if raw.starts_with("$argon2") {
        let Ok(parsed) = PasswordHash::new(raw) else {
            return false;
        };
        return Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok();
    }
    let Some((salt_hex, key_hex)) = raw.split_once(':') else {
        return false;
    };
    if salt_hex.is_empty() || key_hex.is_empty() {
        return false;
    }
    let Ok(expected) = hex::decode(key_hex) else {
        return false;
    };
    let Ok(params) = Params::new(14, 8, 1) else {
        return false;
    };
    let mut actual = vec![0u8; expected.len()];
    if scrypt(
        password.as_bytes(),
        salt_hex.as_bytes(),
        &params,
        &mut actual,
    )
    .is_err()
    {
        return false;
    }
    expected.as_slice().ct_eq(actual.as_slice()).into()
}

/// Legacy Scrypt helper retained for migration compatibility tests.
pub fn hash_password_legacy_scrypt(password: &str) -> Result<String, String> {
    let mut salt_bytes = [0u8; 16];
    rand::fill(&mut salt_bytes);
    let salt_hex = hex::encode(salt_bytes);
    let params = Params::new(14, 8, 1).map_err(|e| e.to_string())?;
    let mut output = [0u8; 64];
    scrypt(
        password.as_bytes(),
        salt_hex.as_bytes(),
        &params,
        &mut output,
    )
    .map_err(|e| e.to_string())?;
    Ok(format!("{}:{}", salt_hex, hex::encode(output)))
}

pub fn generate_session_token() -> String {
    let mut bytes = [0u8; 32];
    rand::fill(&mut bytes);
    hex::encode(bytes)
}

pub fn hash_session_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

/// Lock-free sharded sliding-window rate limiter backed by DashMap.
#[derive(Default)]
pub struct RateLimiter {
    buckets: DashMap<String, (u32, Instant)>,
}

impl RateLimiter {
    pub fn check(&self, key: &str, max_hits: u32, window: Duration) -> (bool, u64) {
        let now = Instant::now();
        let mut entry = self.buckets.entry(key.to_string()).or_insert((0, now));
        if now.duration_since(entry.1) >= window {
            *entry = (1, now);
            return (true, 0);
        }
        entry.0 = entry.0.saturating_add(1);
        if entry.0 > max_hits {
            let remaining = window
                .saturating_sub(now.duration_since(entry.1))
                .as_secs()
                .max(1);
            (false, remaining)
        } else {
            (true, 0)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_password_hash_and_verify() {
        let hash = hash_password("SecurePass123!").expect("hash");
        assert!(
            hash.starts_with("$argon2id$"),
            "new hashes must use Argon2id"
        );
        assert!(verify_password("SecurePass123!", Some(&hash)));
        assert!(!verify_password("WrongPass!", Some(&hash)));
        assert!(!verify_password("SecurePass123!", None));
        assert!(!verify_password("SecurePass123!", Some("malformed")));

        let legacy = hash_password_legacy_scrypt("LegacyPass99!").expect("scrypt");
        assert!(verify_password("LegacyPass99!", Some(&legacy)));
        assert!(!verify_password("WrongLegacy!", Some(&legacy)));
    }

    #[test]
    fn test_token_generation_and_hashing() {
        let t1 = generate_session_token();
        let t2 = generate_session_token();
        assert_eq!(t1.len(), 64);
        assert_ne!(t1, t2);
        assert_eq!(hash_session_token(&t1).len(), 64);
        assert_ne!(hash_session_token(&t1), hash_session_token(&t2));
    }

    #[test]
    fn test_rate_limiter_isolation() {
        let rl = RateLimiter::default();
        for _ in 0..3 {
            let (ok, _) = rl.check("attacker", 3, Duration::from_secs(60));
            assert!(ok);
        }
        let (blocked, retry) = rl.check("attacker", 3, Duration::from_secs(60));
        assert!(!blocked);
        assert!(retry >= 1);
        let (admin_ok, _) = rl.check("admin", 3, Duration::from_secs(60));
        assert!(admin_ok);
    }
}
