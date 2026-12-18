use actix_web::middleware::DefaultHeaders;
use dashmap::DashMap;
use rand::RngCore;
use scrypt::{scrypt, Params};
use sha2::{Digest, Sha256};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;
use url::Url;

pub const ALL_VALID_PERMISSIONS: &[&str] = &[
    "users:manage",
    "users:view",
    "roles:assign",
    "audit:view",
    "pricing:master",
    "analytics:executive",
    "ops:inventory",
    "ops:bom",
    "ops:rma",
    "workorders:execute",
    "finance:manage",
    "finance:view",
    "vip:catalog",
    "vip:orders",
    "quotes:request",
];

pub fn role_has_permission(role: &str, permission: &str) -> bool {
    match role {
        "super_admin" => true,
        "operations" => matches!(
            permission,
            "audit:view"
                | "ops:inventory"
                | "ops:bom"
                | "ops:rma"
                | "workorders:execute"
                | "finance:view"
        ),
        "accountant" => matches!(permission, "finance:manage" | "finance:view"),
        "worker" => permission == "workorders:execute",
        "vip_client" => matches!(permission, "vip:catalog" | "vip:orders" | "quotes:request"),
        "visitor" => matches!(permission, "vip:catalog" | "quotes:request"),
        _ => false,
    }
}

pub fn user_has_permission(
    role: &str,
    custom_permissions: Option<&[String]>,
    permission: &str,
) -> bool {
    if role == "super_admin" {
        return true;
    }
    if matches!(permission, "users:manage" | "users:view" | "roles:assign") {
        return false;
    }
    if let Some(perms) = custom_permissions {
        return perms.iter().any(|p| p == permission);
    }
    role_has_permission(role, permission)
}

/// Compatible with Node.js `crypto.scryptSync(password, saltHex, 64)` (N=16384, r=8, p=1).
pub fn hash_password(password: &str) -> Result<String, String> {
    let mut salt_bytes = [0u8; 16];
    rand::rngs::OsRng.fill_bytes(&mut salt_bytes);
    let salt_hex = hex::encode(salt_bytes);

    let params = Params::new(14, 8, 1, 64).map_err(|e| e.to_string())?;
    let mut output = [0u8; 64];
    scrypt(password.as_bytes(), salt_hex.as_bytes(), &params, &mut output)
        .map_err(|e| e.to_string())?;

    Ok(format!("{}:{}", salt_hex, hex::encode(output)))
}

pub fn verify_password(password: &str, stored_hash: Option<&str>) -> bool {
    let Some(raw) = stored_hash else {
        return false;
    };
    let Some((salt_hex, key_hex)) = raw.split_once(':') else {
        return false;
    };
    if salt_hex.is_empty() || key_hex.is_empty() {
        return false;
    }
    let Ok(expected) = hex::decode(key_hex) else {
        return false;
    };
    let Ok(params) = Params::new(14, 8, 1, expected.len()) else {
        return false;
    };
    let mut actual = vec![0u8; expected.len()];
    if scrypt(password.as_bytes(), salt_hex.as_bytes(), &params, &mut actual).is_err() {
        return false;
    }
    expected.as_slice().ct_eq(actual.as_slice()).into()
}

pub fn verify_passcode_constant_time(input: &str, configured: &str) -> bool {
    let a = Sha256::digest(input.as_bytes());
    let b = Sha256::digest(configured.as_bytes());
    a.as_slice().ct_eq(b.as_slice()).into()
}

pub fn generate_session_token() -> String {
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

pub fn hash_session_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

pub fn normalize_username(raw: &str) -> String {
    raw.trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .collect()
}

pub fn mask_secret_preview(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.chars().count() <= 6 {
        return Some("••••••••".to_string());
    }
    let tail: String = trimmed
        .chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    Some(format!("••••••{}", tail))
}

fn is_private_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    a == 0
        || a == 10
        || a == 127
        || (a == 169 && b == 254)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 192 && b == 168)
        || (a == 100 && (64..=127).contains(&b))
}

fn is_private_ipv6(ip: Ipv6Addr) -> bool {
    if ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() {
        return true;
    }
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_private_ipv4(v4);
    }
    let seg0 = ip.segments()[0];
    // fe80::/10 link-local or fc00::/7 ULA
    (seg0 & 0xffc0) == 0xfe80 || (seg0 & 0xfe00) == 0xfc00
}

/// Strict SSRF guard for outbound webhook / SMS provider URLs.
pub fn is_allowed_external_https_url(raw_url: &str) -> bool {
    let Ok(parsed) = Url::parse(raw_url.trim()) else {
        return false;
    };
    if parsed.scheme() != "https" {
        return false;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    let Some(host_str) = parsed.host_str() else {
        return false;
    };
    let host = host_str
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_ascii_lowercase();
    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host == "metadata"
        || host == "metadata.google.internal"
    {
        return false;
    }

    // Block numeric/hex single-label IPv4 obfuscations
    if host.chars().all(|c| c.is_ascii_digit())
        || (host.starts_with("0x") && host[2..].chars().all(|c| c.is_ascii_hexdigit()))
    {
        return false;
    }

    if let Ok(ip) = host.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => !is_private_ipv4(v4),
            IpAddr::V6(v6) => !is_private_ipv6(v6),
        };
    }

    true
}

/// Validates optional rclone/rsync backup remote target strings against shell metacharacters.
pub fn is_safe_backup_remote_target(target: &str) -> bool {
    if target.is_empty() {
        return true;
    }
    if target.len() > 256 {
        return false;
    }
    target.chars().all(|c| {
        c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '@' | '/' | '+' | '-')
    })
}

pub fn is_valid_telegram_chat_id(chat_id: &str) -> bool {
    if chat_id.is_empty() {
        return true;
    }
    if chat_id.len() > 64 {
        return false;
    }
    chat_id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '@' | '_' | '-'))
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

pub fn security_headers() -> DefaultHeaders {
    DefaultHeaders::new()
        .add(("X-Content-Type-Options", "nosniff"))
        .add(("Referrer-Policy", "strict-origin-when-cross-origin"))
        .add((
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=(), payment=()",
        ))
        .add((
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_scrypt_roundtrip() {
        let hash = hash_password("OxideRust#2026!").expect("scrypt hash");
        assert!(verify_password("OxideRust#2026!", Some(&hash)));
        assert!(!verify_password("wrong", Some(&hash)));
    }

    #[test]
    fn test_ssrf_url_guard() {
        assert!(is_allowed_external_https_url("https://api.kavenegar.com/v1/send.json"));
        assert!(!is_allowed_external_https_url("http://api.kavenegar.com/v1/send.json"));
        assert!(!is_allowed_external_https_url("https://127.0.0.1/hook"));
        assert!(!is_allowed_external_https_url("https://169.254.169.254/latest/meta-data"));
        assert!(!is_allowed_external_https_url("https://192.168.100.121/admin"));
        assert!(!is_allowed_external_https_url("https://[::1]/hook"));
        assert!(!is_allowed_external_https_url("https://user:pass@api.example.com/hook"));
    }

    #[test]
    fn test_backup_target_validation() {
        assert!(is_safe_backup_remote_target("s3:oxide-backups/prod"));
        assert!(is_safe_backup_remote_target("backup@10.0.0.5:/srv/oxide"));
        assert!(!is_safe_backup_remote_target("s3:bucket; rm -rf /"));
        assert!(!is_safe_backup_remote_target("s3:bucket$(whoami)"));
    }
}
