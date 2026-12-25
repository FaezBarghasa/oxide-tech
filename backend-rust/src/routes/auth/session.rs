use crate::db::surreal::{AppState, CachedAuthSession, SessionRecord, UserRecord};
use crate::security::{
    generate_session_token, hash_password, hash_session_token, normalize_username,
    user_has_permission, verify_passcode_constant_time, verify_password,
};
use crate::services::sms::dispatch_omnichannel_alert;
use actix_web::{
    cookie::{time::Duration as CookieDuration, Cookie, SameSite},
    delete, dev::Payload, error::InternalError, get, patch, post, web, Error, FromRequest,
    HttpRequest, HttpResponse,
};
use chrono::{DateTime, Duration, Utc};
use futures_util::future::LocalBoxFuture;
use rand::Rng;
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::sync::Arc;
use std::time::{Duration as StdDuration, Instant};
use subtle::ConstantTimeEq;

pub(super) const SESSION_COOKIE_NAME: &str = "oxide_session";

pub(super) fn decode_base64url(input: &str) -> Option<Vec<u8>> {
    let bytes = input.trim().as_bytes();
    let mut out = Vec::with_capacity((bytes.len() * 3) / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for &b in bytes {
        if b == b'=' {
            break;
        }
        let val: u8 = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            b' ' | b'\n' | b'\r' | b'\t' => continue,
            _ => return None,
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Some(out)
}

pub(super) fn resolve_trusted_rp_and_origin(req: &HttpRequest, state: &AppState) -> Result<(String, String), &'static str> {
    let host = req
        .headers()
        .get("host")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|h| !h.is_empty() && !h.contains('/') && !h.contains(' '))
        .ok_or("Missing or invalid Host header")?;
    let rp_id = host.split(':').next().unwrap_or(host).to_ascii_lowercase();
    let is_local = rp_id == "localhost" || rp_id == "127.0.0.1";
    let expected_scheme = if is_local {
        req.headers()
            .get("x-forwarded-proto")
            .and_then(|v| v.to_str().ok())
            .filter(|p| *p == "http" || *p == "https")
            .unwrap_or("http")
    } else {
        "https"
    };
    let expected_origin = format!("{}://{}", expected_scheme, host);
    if let Some(origin_hdr) = req.headers().get("origin").and_then(|v| v.to_str().ok()) {
        let o = origin_hdr.trim();
        let allowed = o == expected_origin
            || state.config.allowed_origins.iter().any(|a| a == o)
            || (is_local && (o.starts_with("http://localhost:") || o.starts_with("http://127.0.0.1:")));
        if !allowed {
            return Err("Untrusted WebAuthn Origin header");
        }
        return Ok((rp_id, o.to_string()));
    }
    Ok((rp_id, expected_origin))
}

fn unauthorized_json(error_fa: &str, error_en: &str) -> Error {
    InternalError::from_response(
        error_en.to_string(),
        HttpResponse::Unauthorized().json(json!({
            "errorFa": error_fa,
            "errorEn": error_en,
        })),
    )
    .into()
}

pub fn parse_rfc3339_epoch(ts: &str) -> i64 {
    DateTime::parse_from_rfc3339(ts)
        .map(|dt| dt.timestamp())
        .unwrap_or(0)
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user: Arc<UserRecord>,
    pub token_hash: String,
    pub preview_role: Option<String>,
}

impl AuthUser {
    pub fn effective_role(&self) -> &str {
        if self.user.role == "super_admin" {
            if let Some(ref pr) = self.preview_role {
                return pr.as_str();
            }
        }
        &self.user.role
    }

    pub fn has_permission(&self, perm: &str) -> bool {
        if self.user.role == "super_admin" {
            if let Some(ref pr) = self.preview_role {
                if pr != "super_admin" {
                    return user_has_permission(pr, None, perm);
                }
            }
            return true;
        }
        user_has_permission(
            &self.user.role,
            self.user.custom_permissions.as_deref(),
            perm,
        )
    }

    pub fn require_permission(&self, perm: &str) -> Result<(), HttpResponse> {
        if self.has_permission(perm) {
            Ok(())
        } else {
            Err(HttpResponse::Forbidden().json(json!({
                "errorFa": "سطح دسترسی شما برای این عملیات کافی نیست.",
                "errorEn": format!("Forbidden: missing permission '{}'.", perm),
            })))
        }
    }
}

impl FromRequest for AuthUser {
    type Error = Error;
    type Future = LocalBoxFuture<'static, Result<Self, Self::Error>>;

    fn from_request(req: &HttpRequest, _payload: &mut Payload) -> Self::Future {
        let state = req.app_data::<web::Data<Arc<AppState>>>().cloned();
        let auth_header = req
            .headers()
            .get("Authorization")
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string());
        let cookie_token = req
            .cookie(SESSION_COOKIE_NAME)
            .map(|c| c.value().trim().to_string())
            .filter(|s| !s.is_empty());
        let preview_header = req
            .headers()
            .get("X-Preview-Role")
            .and_then(|v| v.to_str().ok())
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| {
                matches!(
                    s.as_str(),
                    "super_admin" | "operations" | "accountant" | "worker" | "vip_client" | "visitor"
                )
            });

        Box::pin(async move {
            let Some(state) = state else {
                return Err(unauthorized_json(
                    "خطای پیکربندی سرور.",
                    "Server state unavailable.",
                ));
            };
            let token_owned = if let Some(raw_header) = auth_header {
                let Some(tok) = raw_header.strip_prefix("Bearer ").map(str::trim) else {
                    return Err(unauthorized_json(
                        "توکن احراز هویت نامعتبر است.",
                        "Invalid Bearer token.",
                    ));
                };
                tok.to_string()
            } else if let Some(tok) = cookie_token {
                tok
            } else {
                return Err(unauthorized_json(
                    "برای دسترسی به این بخش باید وارد حساب کاربری شوید.",
                    "Authentication required.",
                ));
            };
            let token = token_owned.as_str();
            if token.is_empty() {
                return Err(unauthorized_json(
                    "توکن احراز هویت ارسال نشده است.",
                    "Empty Bearer token.",
                ));
            }

            let token_hash = state.resolve_token_hash(token);
            let now_epoch = Utc::now().timestamp();

            if let Some(cached) = state.auth_cache.get(&token_hash) {
                if cached.cached_until > Instant::now() && cached.session_expires_epoch >= now_epoch
                {
                    if cached.user.status == "active" {
                        let preview_role = if cached.user.role == "super_admin" {
                            preview_header
                        } else {
                            None
                        };
                        return Ok(AuthUser {
                            user: Arc::clone(&cached.user),
                            token_hash,
                            preview_role,
                        });
                    }
                }
            }

            let mut res = state
                .db
                .query(
                    "SELECT token_hash, user_id, expires_at, created_at FROM sessions WHERE token_hash = $th LIMIT 1;
                     SELECT id, username, full_name_fa, full_name_en, email, role, department_fa, department_en, employee_code, phone, phone_verified, custom_permissions, password_hash, status, created_at, last_login_at
                     FROM users
                     WHERE id IN (SELECT VALUE user_id FROM sessions WHERE token_hash = $th LIMIT 1)
                     LIMIT 1;",
                )
                .bind(("th", token_hash.clone()))
                .await
                .map_err(|_| unauthorized_json("خطا در بررسی نشست.", "Session lookup failed."))?;

            let sessions: Vec<SessionRecord> = res.take(0).unwrap_or_default();
            let Some(sess) = sessions.into_iter().next() else {
                state.invalidate_auth_token(&token_hash);
                return Err(unauthorized_json(
                    "نشست شما منقضی یا نامعتبر است.",
                    "Session expired or invalid.",
                ));
            };

            let expires_epoch = parse_rfc3339_epoch(&sess.expires_at);
            if expires_epoch < now_epoch {
                state.invalidate_auth_token(&token_hash);
                let _ = state
                    .db
                    .query("DELETE sessions WHERE token_hash = $th;")
                    .bind(("th", token_hash))
                    .await;
                return Err(unauthorized_json(
                    "اعتبار نشست شما به پایان رسیده است.",
                    "Session expired.",
                ));
            }

            let users: Vec<UserRecord> = res.take(1).unwrap_or_default();
            let Some(user) = users.into_iter().next() else {
                state.invalidate_auth_token(&token_hash);
                return Err(unauthorized_json("کاربر یافت نشد.", "User not found."));
            };
            if user.status != "active" {
                state.invalidate_auth_token(&token_hash);
                return Err(unauthorized_json(
                    "حساب کاربری غیرفعال است.",
                    "Account is not active.",
                ));
            }

            let preview_role = if user.role == "super_admin" {
                preview_header
            } else {
                None
            };
            let user_arc = Arc::new(user);
            let cap = if state.config.low_mem { 256 } else { 2048 };
            if state.auth_cache.len() >= cap {
                state.auth_cache.clear();
            }
            state.auth_cache.insert(
                token_hash.clone(),
                CachedAuthSession {
                    user: Arc::clone(&user_arc),
                    session_expires_epoch: expires_epoch,
                    cached_until: Instant::now() + StdDuration::from_secs(20),
                },
            );

            Ok(AuthUser {
                user: user_arc,
                token_hash,
                preview_role,
            })
        })
    }
}

pub fn serialize_user(u: &UserRecord) -> serde_json::Value {
    json!({
        "id": u.id,
        "username": u.username,
        "fullNameFa": u.full_name_fa,
        "fullNameEn": u.full_name_en,
        "email": u.email,
        "role": u.role,
        "departmentFa": u.department_fa,
        "departmentEn": u.department_en,
        "employeeCode": u.employee_code,
        "phone": u.phone,
        "phoneVerified": u.phone_verified,
        "customPermissions": u.custom_permissions,
        "status": u.status,
        "hasPassword": u.password_hash.is_some(),
        "createdAt": u.created_at,
        "lastLoginAt": u.last_login_at,
    })
}

pub(super) async fn issue_session(state: &AppState, mut user: UserRecord) -> HttpResponse {
    let token = generate_session_token();
    let token_hash = hash_session_token(&token);
    let ttl_hours = state
        .get_setting_f64("session_ttl_hours", 12.0)
        .clamp(1.0, 168.0) as i64;
    let now = Utc::now();
    let now_rfc = now.to_rfc3339();
    let expires_dt = now + Duration::hours(ttl_hours);
    let expires_at = expires_dt.to_rfc3339();
    let expires_epoch = expires_dt.timestamp();

    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             CREATE sessions CONTENT {
                 token_hash: $th,
                 user_id: $uid,
                 expires_at: $exp,
                 created_at: $now
             };
             UPDATE users SET last_login_at = $now WHERE id = $uid;
             COMMIT TRANSACTION;",
        )
        .bind(("th", token_hash.clone()))
        .bind(("uid", user.id.clone()))
        .bind(("exp", expires_at.clone()))
        .bind(("now", now_rfc.clone()))
        .await;

    user.last_login_at = Some(now_rfc);
    let user_payload = serialize_user(&user);

    let user_arc = Arc::new(user);
    state
        .token_hash_cache
        .insert(token.clone(), token_hash.clone());
    state.auth_cache.insert(
        token_hash,
        CachedAuthSession {
            user: user_arc,
            session_expires_epoch: expires_epoch,
            cached_until: Instant::now() + StdDuration::from_secs(20),
        },
    );

    let session_cookie = Cookie::build(SESSION_COOKIE_NAME, token.clone())
        .path("/")
        .http_only(true)
        .secure(state.config.tls_cert_path.is_some())
        .same_site(SameSite::Lax)
        .max_age(CookieDuration::hours(ttl_hours))
        .finish();

    HttpResponse::Ok()
        .cookie(session_cookie)
        .json(json!({
            "token": token,
            "expiresAt": expires_at,
            "user": user_payload,
        }))
}


#[post("/auth/logout")]
pub async fn logout(auth: AuthUser, state: web::Data<Arc<AppState>>) -> HttpResponse {
    state.invalidate_auth_token(&auth.token_hash);
    state.bump_generation();
    let _ = state
        .db
        .query("DELETE sessions WHERE token_hash = $th;")
        .bind(("th", auth.token_hash))
        .await;
    let clear_cookie = Cookie::build(SESSION_COOKIE_NAME, "")
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .max_age(CookieDuration::ZERO)
        .finish();
    HttpResponse::Ok()
        .cookie(clear_cookie)
        .json(json!({ "ok": true }))
}

#[get("/auth/me")]
pub async fn me(auth: AuthUser) -> HttpResponse {
    HttpResponse::Ok().json(json!({
        "user": serialize_user(&auth.user),
        "effectiveRole": auth.effective_role(),
    }))
}

