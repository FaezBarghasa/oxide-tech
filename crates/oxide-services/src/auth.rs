use crate::error::{ServiceError, ServiceResult};
use crate::security::{generate_session_token, hash_password, hash_session_token, verify_password};
use crate::{CachedSession, OxideContext};
use chrono::{DateTime, Duration, Utc};
use oxide_core::rbac::user_has_permission;
use oxide_core::validation::normalize_username;
use oxide_db::{SessionRecord, UserRecord};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::{Duration as StdDuration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthSession {
    pub token: String,
    pub expires_at: String,
    pub user_id: String,
    pub username: String,
    pub full_name_fa: String,
    pub full_name_en: String,
    pub role: String,
    pub phone: Option<String>,
    pub phone_verified: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BootstrapStatus {
    pub admin_claim_required: bool,
    pub allow_webauthn_biometrics: bool,
    pub require_sms_verification: bool,
}

fn parse_epoch(ts: &str) -> i64 {
    DateTime::parse_from_rfc3339(ts)
        .map(|d| d.timestamp())
        .unwrap_or(0)
}

const USER_SELECT_COLS: &str = "type::string(id) AS id, username, full_name_fa, full_name_en, email, role, department_fa, department_en, employee_code, (IF phone IS NULL THEN NONE ELSE phone END) AS phone, phone_verified, (IF phone_verified_by IS NULL THEN NONE ELSE phone_verified_by END) AS phone_verified_by, (IF custom_permissions IS NULL THEN NONE ELSE custom_permissions END) AS custom_permissions, (IF password_hash IS NULL THEN NONE ELSE password_hash END) AS password_hash, status, created_at, (IF last_login_at IS NULL THEN NONE ELSE last_login_at END) AS last_login_at";

pub async fn bootstrap_status(ctx: &OxideContext) -> ServiceResult<BootstrapStatus> {
    let mut res = ctx
        .db
        .inner
        .query("SELECT password_hash FROM users WHERE role = 'super_admin' LIMIT 1;")
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<serde_json::Value> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let has_hash = rows
        .first()
        .and_then(|r| r.get("password_hash"))
        .and_then(|v| v.as_str())
        .map(|s| !s.is_empty())
        .unwrap_or(false);
    Ok(BootstrapStatus {
        admin_claim_required: !has_hash,
        allow_webauthn_biometrics: crate::settings::get_setting_bool(
            ctx,
            "allow_webauthn_biometrics",
            true,
        ),
        require_sms_verification: crate::settings::get_setting_bool(
            ctx,
            "require_sms_verification",
            false,
        ),
    })
}

/// Applies `.env` bootstrap Super Admin credentials (`BOOTSTRAP_ADMIN_PHONE`, `BOOTSTRAP_ADMIN_PASSWORD`)
/// on first boot when zero `super_admin` password hashes exist.
/// Fails closed in `OXIDE_ENV=production` if weak/default credentials are supplied.
pub async fn bootstrap_admin_from_env(ctx: &OxideContext) -> ServiceResult<bool> {
    let is_prod = std::env::var("OXIDE_ENV")
        .map(|v| v.eq_ignore_ascii_case("production"))
        .unwrap_or(false);
    let phone = std::env::var("BOOTSTRAP_ADMIN_PHONE")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let password = std::env::var("BOOTSTRAP_ADMIN_PASSWORD")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    if is_prod {
        let secret = std::env::var("SESSION_SECRET").unwrap_or_default();
        if secret.len() < 32 {
            return Err(ServiceError::BadRequest(
                "SESSION_SECRET must be at least 32 bytes when OXIDE_ENV=production.".into(),
            ));
        }
    }

    let Some(pw) = password else {
        return Ok(false);
    };

    if is_prod {
        let lower = pw.to_ascii_lowercase();
        let is_weak = pw.len() < 12
            || lower.contains("changeme")
            || lower.contains("admin123")
            || lower.contains("123456");
        if is_weak {
            return Err(ServiceError::BadRequest(
                "Weak BOOTSTRAP_ADMIN_PASSWORD rejected in OXIDE_ENV=production.".into(),
            ));
        }
    }

    if !bootstrap_status(ctx).await?.admin_claim_required {
        return Ok(false);
    }

    claim_super_admin(ctx, None, phone, pw).await?;
    Ok(true)
}

pub async fn claim_super_admin(
    ctx: &OxideContext,
    username: Option<String>,
    phone: Option<String>,
    password: String,
) -> ServiceResult<()> {
    if password.len() < 8 {
        return Err(ServiceError::BadRequest(
            "Super Admin password must be at least 8 characters.".into(),
        ));
    }
    let hashed = tokio::task::spawn_blocking(move || hash_password(&password))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?
        .map_err(ServiceError::Internal)?;

    let next_username = username
        .as_deref()
        .map(normalize_username)
        .filter(|u| u.len() >= 3);
    let next_phone = phone
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .map(str::to_string);

    let mut res = match (next_username, next_phone) {
        (Some(u), Some(p)) => {
            ctx.db
                .inner
                .query("UPDATE users SET password_hash = $ph, username = $u, phone = $phone WHERE role = 'super_admin' AND password_hash IS NONE RETURN type::string(id) AS id;")
                .bind(("ph", hashed))
                .bind(("u", u))
                .bind(("phone", p))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?
        }
        (Some(u), None) => {
            ctx.db
                .inner
                .query("UPDATE users SET password_hash = $ph, username = $u WHERE role = 'super_admin' AND password_hash IS NONE RETURN type::string(id) AS id;")
                .bind(("ph", hashed))
                .bind(("u", u))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?
        }
        (None, Some(p)) => {
            ctx.db
                .inner
                .query("UPDATE users SET password_hash = $ph, phone = $phone WHERE role = 'super_admin' AND password_hash IS NONE RETURN type::string(id) AS id;")
                .bind(("ph", hashed))
                .bind(("phone", p))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?
        }
        (None, None) => {
            ctx.db
                .inner
                .query("UPDATE users SET password_hash = $ph WHERE role = 'super_admin' AND password_hash IS NONE RETURN type::string(id) AS id;")
                .bind(("ph", hashed))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?
        }
    };
    let updated: Vec<serde_json::Value> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if updated.is_empty() {
        return Err(ServiceError::Conflict(
            "Super Admin account is already claimed.".into(),
        ));
    }
    ctx.record_audit(
        "Super Admin",
        "super_admin",
        "تنظیم اولیه رمز عبور مدیر کل",
        "Claimed initial Super Admin password",
        "users",
        "warning",
    )
    .await;
    Ok(())
}

pub async fn login(
    ctx: &OxideContext,
    identifier: &str,
    password: &str,
    client_key: &str,
) -> ServiceResult<AuthSession> {
    let max_attempts =
        crate::settings::get_setting_i64(ctx, "max_login_attempts", 10).clamp(3, 1000) as u32;
    let (allowed, retry) = ctx.rate_limiter.check(
        &format!("login:{}", client_key),
        max_attempts,
        StdDuration::from_secs(300),
    );
    if !allowed {
        return Err(ServiceError::RateLimited(retry));
    }
    let ident = identifier.trim().to_ascii_lowercase();
    if ident.is_empty() || password.is_empty() {
        return Err(ServiceError::BadRequest(
            "Username/email and password are required.".into(),
        ));
    }
    let query = format!(
        "SELECT {USER_SELECT_COLS} FROM users WHERE string::lowercase(username) = $ident OR string::lowercase(email) = $ident LIMIT 1;"
    );
    let mut res = ctx
        .db
        .inner
        .query(query)
        .bind(("ident", ident))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let users: Vec<UserRecord> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let user = users
        .into_iter()
        .next()
        .ok_or_else(|| ServiceError::Unauthorized("Invalid credentials.".into()))?;
    if user.status != "active" {
        return Err(ServiceError::Forbidden("Account is inactive.".into()));
    }
    let pw = password.to_string();
    let stored = user.password_hash.clone();
    let valid = tokio::task::spawn_blocking(move || verify_password(&pw, stored.as_deref()))
        .await
        .unwrap_or(false);
    if !valid {
        return Err(ServiceError::Unauthorized("Invalid credentials.".into()));
    }
    let sms_required = crate::settings::get_setting_bool(ctx, "require_sms_verification", false);
    if sms_required && !user.phone_verified && user.role != "super_admin" {
        return Err(ServiceError::Forbidden(
            "Phone SMS verification is required by system policy.".into(),
        ));
    }
    issue_session(ctx, user).await
}

pub async fn verify_session(ctx: &OxideContext, token: &str) -> ServiceResult<Arc<UserRecord>> {
    let token_hash = hash_session_token(token);
    let now_epoch = Utc::now().timestamp();
    if let Some(hit) = ctx.auth_cache.get(&token_hash)
        && hit.cached_until > Instant::now()
        && hit.expires_epoch >= now_epoch
    {
        return Ok(Arc::clone(&hit.user));
    }
    let query = format!(
        "SELECT token_hash, user_id, expires_at, created_at FROM sessions WHERE token_hash = $th LIMIT 1;
         SELECT {USER_SELECT_COLS} FROM users WHERE type::string(id) IN (SELECT VALUE user_id FROM sessions WHERE token_hash = $th LIMIT 1) LIMIT 1;"
    );
    let mut res = ctx
        .db
        .inner
        .query(query)
        .bind(("th", token_hash.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let sessions: Vec<SessionRecord> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let sess = sessions
        .into_iter()
        .next()
        .ok_or_else(|| ServiceError::Unauthorized("Invalid or expired session.".into()))?;
    let expires_epoch = parse_epoch(&sess.expires_at);
    if expires_epoch < now_epoch {
        return Err(ServiceError::Unauthorized("Session expired.".into()));
    }
    let users: Vec<UserRecord> = res
        .take(1)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let user = users
        .into_iter()
        .next()
        .ok_or_else(|| ServiceError::Unauthorized("User not found.".into()))?;
    if user.status != "active" {
        return Err(ServiceError::Forbidden("Account is inactive.".into()));
    }
    let arc_user = Arc::new(user);
    ctx.auth_cache.insert(
        token_hash,
        CachedSession {
            user: Arc::clone(&arc_user),
            expires_epoch,
            cached_until: Instant::now() + StdDuration::from_secs(20),
        },
    );
    Ok(arc_user)
}

pub fn require_permission(user: &UserRecord, perm: &str) -> ServiceResult<()> {
    if user.role == "super_admin"
        || user_has_permission(&user.role, user.custom_permissions.as_deref(), perm)
    {
        Ok(())
    } else {
        Err(ServiceError::Forbidden(format!(
            "Missing permission '{}'.",
            perm
        )))
    }
}

pub async fn change_password(
    ctx: &OxideContext,
    user: &UserRecord,
    current_password: &str,
    new_password: &str,
) -> ServiceResult<()> {
    if new_password.len() < 8 {
        return Err(ServiceError::BadRequest(
            "New password must be at least 8 characters.".into(),
        ));
    }
    if user.password_hash.is_some() {
        let cur = current_password.to_string();
        let stored = user.password_hash.clone();
        let ok = tokio::task::spawn_blocking(move || verify_password(&cur, stored.as_deref()))
            .await
            .unwrap_or(false);
        if !ok {
            return Err(ServiceError::Unauthorized(
                "Current password is required and must match.".into(),
            ));
        }
    }
    let npw = new_password.to_string();
    let hashed = tokio::task::spawn_blocking(move || hash_password(&npw))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?
        .map_err(ServiceError::Internal)?;
    ctx.db
        .inner
        .query("UPDATE users SET password_hash = $ph WHERE type::string(id) = $uid;")
        .bind(("ph", hashed))
        .bind(("uid", user.id.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    ctx.invalidate_user_sessions(&user.id);
    let _ = ctx.revoke_all_user_sessions(&user.id).await;
    Ok(())
}

/// Logs in a user via a cryptographically verified WebAuthn ES256/RS256 assertion.
pub async fn login_with_webauthn(
    ctx: &OxideContext,
    challenge: &str,
    rp_id: &str,
    origin: &str,
    require_uv: bool,
    assertion: &crate::webauthn::WebAuthnAssertion,
) -> ServiceResult<AuthSession> {
    let cred =
        crate::webauthn::verify_assertion(ctx, challenge, rp_id, origin, require_uv, assertion)
            .await?;
    let query =
        format!("SELECT {USER_SELECT_COLS} FROM users WHERE type::string(id) = $uid LIMIT 1;");
    let mut res = ctx
        .db
        .inner
        .query(query)
        .bind(("uid", cred.user_id))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let users: Vec<UserRecord> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let user = users
        .into_iter()
        .next()
        .ok_or_else(|| ServiceError::Unauthorized("WebAuthn user not found.".into()))?;
    if user.status != "active" {
        return Err(ServiceError::Forbidden("Account is inactive.".into()));
    }
    issue_session(ctx, user).await
}

#[derive(Debug, Clone, Serialize, Deserialize, surrealdb::types::SurrealValue)]
struct SmsOtpRow {
    pub phone: String,
    pub code_hash: String,
    pub attempts: i64,
    pub consumed: bool,
    pub expires_at: String,
}

/// Issues a hashed 6-digit SMS OTP (5-min TTL, 3-attempt lockout) when `require_sms_verification` is enabled.
/// Returns the plaintext code for delivery by an optional SMS adapter (never logged or persisted in plaintext).
pub async fn issue_sms_otp(ctx: &OxideContext, phone: &str) -> ServiceResult<String> {
    if !crate::settings::get_setting_bool(ctx, "require_sms_verification", false) {
        return Err(ServiceError::BadRequest(
            "SMS verification is disabled in system_settings.".into(),
        ));
    }
    let clean = oxide_core::validation::normalize_digits_to_ascii(phone);
    if !oxide_core::validation::is_valid_iran_phone(&clean) {
        return Err(ServiceError::BadRequest(
            "Invalid Iranian mobile number.".into(),
        ));
    }
    let mut raw = [0u8; 4];
    rand::fill(&mut raw);
    let num = u32::from_be_bytes(raw) % 1_000_000;
    let code = format!("{num:06}");
    let code_hash = hash_session_token(&format!("{clean}:{code}"));
    let now = Utc::now().to_rfc3339();
    let expires_at = (Utc::now() + Duration::seconds(300)).to_rfc3339();
    ctx.db
        .inner
        .query(
            "DELETE sms_otps WHERE phone = $ph;
             CREATE sms_otps CONTENT {
                phone: $ph,
                code_hash: $ch,
                attempts: 0,
                consumed: false,
                created_at: $now,
                expires_at: $exp
             };",
        )
        .bind(("ph", clean))
        .bind(("ch", code_hash))
        .bind(("now", now))
        .bind(("exp", expires_at))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(code)
}

/// Verifies a 6-digit hashed SMS OTP with 5-minute TTL and strict 3-attempt lockout.
pub async fn verify_sms_otp(ctx: &OxideContext, phone: &str, code: &str) -> ServiceResult<()> {
    use subtle::ConstantTimeEq;
    let clean = oxide_core::validation::normalize_digits_to_ascii(phone);
    let clean_code = oxide_core::validation::normalize_digits_to_ascii(code);
    let now = Utc::now().to_rfc3339();
    let mut res = ctx
        .db
        .inner
        .query("SELECT phone, code_hash, attempts, consumed, expires_at FROM sms_otps WHERE phone = $ph LIMIT 1;")
        .bind(("ph", clean.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<SmsOtpRow> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let Some(row) = rows.into_iter().next() else {
        return Err(ServiceError::Unauthorized(
            "No active OTP for this phone.".into(),
        ));
    };
    if row.consumed || row.expires_at < now {
        return Err(ServiceError::Unauthorized(
            "OTP expired or already used.".into(),
        ));
    }
    if row.attempts >= 3 {
        return Err(ServiceError::Forbidden(
            "OTP locked after 3 failed attempts.".into(),
        ));
    }
    let expected = hash_session_token(&format!("{clean}:{clean_code}"));
    if expected
        .as_bytes()
        .ct_eq(row.code_hash.as_bytes())
        .unwrap_u8()
        != 1
    {
        let next = row.attempts + 1;
        let _ = ctx
            .db
            .inner
            .query("UPDATE sms_otps SET attempts = $a WHERE phone = $ph;")
            .bind(("a", next))
            .bind(("ph", clean))
            .await;
        return Err(if next >= 3 {
            ServiceError::Forbidden("OTP locked after 3 failed attempts.".into())
        } else {
            ServiceError::Unauthorized("Invalid OTP code.".into())
        });
    }
    ctx.db
        .inner
        .query(
            "UPDATE sms_otps SET consumed = true WHERE phone = $ph;
             UPDATE users SET phone_verified = true, phone_verified_by = 'sms_otp' WHERE phone = $ph;",
        )
        .bind(("ph", clean))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(())
}

async fn issue_session(ctx: &OxideContext, user: UserRecord) -> ServiceResult<AuthSession> {
    let token = generate_session_token();
    let token_hash = hash_session_token(&token);
    let now = Utc::now();
    let ttl_hours = crate::settings::get_setting_i64(ctx, "session_ttl_hours", 12).clamp(1, 720);
    let expires_dt = now + Duration::hours(ttl_hours);
    let expires_at = expires_dt.to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE sessions CONTENT {
                token_hash: $th, user_id: $uid, expires_at: $exp, created_at: $now
            };
            UPDATE users SET last_login_at = $now WHERE id = $uid;",
        )
        .bind(("th", token_hash.clone()))
        .bind(("uid", user.id.clone()))
        .bind(("exp", expires_at.clone()))
        .bind(("now", now.to_rfc3339()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    let arc_user = Arc::new(user.clone());
    ctx.auth_cache.insert(
        token_hash,
        CachedSession {
            user: arc_user,
            expires_epoch: expires_dt.timestamp(),
            cached_until: Instant::now() + StdDuration::from_secs(20),
        },
    );
    Ok(AuthSession {
        token,
        expires_at,
        user_id: user.id,
        username: user.username,
        full_name_fa: user.full_name_fa,
        full_name_en: user.full_name_en,
        role: user.role,
        phone: user.phone,
        phone_verified: user.phone_verified,
    })
}
