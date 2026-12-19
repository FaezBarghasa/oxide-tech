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

const SESSION_COOKIE_NAME: &str = "oxide_session";

fn decode_base64url(input: &str) -> Option<Vec<u8>> {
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

fn resolve_trusted_rp_and_origin(req: &HttpRequest, state: &AppState) -> Result<(String, String), &'static str> {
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

fn parse_rfc3339_epoch(ts: &str) -> i64 {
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

async fn issue_session(state: &AppState, mut user: UserRecord) -> HttpResponse {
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

#[get("/auth/bootstrap-status")]
pub async fn bootstrap_status(req: HttpRequest, state: web::Data<Arc<AppState>>) -> HttpResponse {
    if let Some(hit) = state.try_serve_cached(&req, "auth:bootstrap-status") {
        return hit;
    }
    let passcode_configured = state.config.admin_passcode.is_some();
    let mut res = match state
        .db
        .query("SELECT password_hash FROM users WHERE role = 'super_admin' LIMIT 1;")
        .await
    {
        Ok(r) => r,
        Err(_) => return HttpResponse::InternalServerError().finish(),
    };
    let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
    let has_hash = rows
        .first()
        .and_then(|r| r.get("password_hash"))
        .and_then(|v| v.as_str())
        .map(|s| !s.is_empty())
        .unwrap_or(false);

    let cfg = state.resolve_integration_config();
    state.store_and_serve_json(
        &req,
        "auth:bootstrap-status".into(),
        &json!({
            "adminClaimRequired": !passcode_configured && !has_hash,
            "passcodeConfigured": passcode_configured,
            "requireSmsVerification": state.get_setting_bool("require_sms_verification", false),
            "allowWebAuthnBiometrics": state.get_setting_bool("allow_webauthn_biometrics", true),
            "smsGatewayConfigured": !cfg.sms_provider_url.is_empty() && !cfg.sms_api_key.is_empty(),
        }),
        StdDuration::from_secs(15),
    )
}

#[derive(Deserialize)]
pub struct BootstrapAdminBody {
    pub password: String,
    pub username: Option<String>,
}

#[post("/auth/bootstrap-admin")]
pub async fn bootstrap_admin(
    req: HttpRequest,
    state: web::Data<Arc<AppState>>,
    body: web::Json<BootstrapAdminBody>,
) -> HttpResponse {
    let ip = req
        .connection_info()
        .realip_remote_addr()
        .unwrap_or("unknown")
        .to_string();
    let (allowed, retry) = state
        .rate_limiter
        .check(&format!("bootstrap:{}", ip), 8, StdDuration::from_secs(300));
    if !allowed {
        return HttpResponse::TooManyRequests()
            .insert_header(("Retry-After", retry.to_string()))
            .json(json!({
                "errorFa": "تعداد تلاش‌ها بیش از حد مجاز است.",
                "errorEn": "Too many attempts. Try again shortly."
            }));
    }

    if state.config.admin_passcode.is_some() {
        return HttpResponse::Conflict().json(json!({
            "errorFa": "گذرواژه مدیر کل از طریق متغیر محیطی سرور تنظیم شده است.",
            "errorEn": "Super Admin passcode is already configured via server environment."
        }));
    }
    if body.password.len() < 8 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "رمز عبور مدیر کل باید حداقل ۸ کاراکتر باشد.",
            "errorEn": "Super Admin password must be at least 8 characters."
        }));
    }

    let Ok(mut res) = state
        .db
        .query("SELECT id, password_hash FROM users WHERE role = 'super_admin' LIMIT 1;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
    let Some(admin_row) = rows.first() else {
        return HttpResponse::NotFound().finish();
    };
    if admin_row
        .get("password_hash")
        .and_then(|v| v.as_str())
        .map(|s| !s.is_empty())
        .unwrap_or(false)
    {
        return HttpResponse::Conflict().json(json!({
            "errorFa": "حساب مدیر کل پیش‌تر راه‌اندازی شده است.",
            "errorEn": "Super Admin account is already claimed."
        }));
    }

    let pw = body.password.clone();
    let Ok(Ok(hashed)) = tokio::task::spawn_blocking(move || hash_password(&pw)).await else {
        return HttpResponse::InternalServerError().finish();
    };
    let next_username = body
        .username
        .as_deref()
        .map(normalize_username)
        .filter(|u| u.len() >= 3);

    if let Some(uname) = next_username {
        let _ = state
            .db
            .query("UPDATE users SET password_hash = $ph, username = $u WHERE role = 'super_admin';")
            .bind(("ph", hashed))
            .bind(("u", uname))
            .await;
    } else {
        let _ = state
            .db
            .query("UPDATE users SET password_hash = $ph WHERE role = 'super_admin';")
            .bind(("ph", hashed))
            .await;
    }

    state.bump_generation();
    state
        .record_audit(
            "Super Admin",
            "super_admin",
            "تنظیم اولیه رمز عبور مدیر کل انجام شد",
            "Claimed initial Super Admin password",
            "users",
            "warning",
            None,
        )
        .await;

    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[derive(Deserialize)]
pub struct LoginBody {
    pub identifier: Option<String>,
    pub username: Option<String>,
    pub email: Option<String>,
    pub password: String,
}

#[post("/auth/login")]
pub async fn login(
    req: HttpRequest,
    state: web::Data<Arc<AppState>>,
    body: web::Json<LoginBody>,
) -> HttpResponse {
    let ip = req
        .connection_info()
        .realip_remote_addr()
        .unwrap_or("unknown")
        .to_string();
    let max_attempts = state
        .get_setting_f64("max_login_attempts", 5.0)
        .clamp(3.0, 20.0) as u32;
    let (allowed, retry) = state.rate_limiter.check(
        &format!("login:{}", ip),
        max_attempts,
        StdDuration::from_secs(300),
    );
    if !allowed {
        return HttpResponse::TooManyRequests()
            .insert_header(("Retry-After", retry.to_string()))
            .json(json!({
                "errorFa": "تعداد تلاش‌های ناموفق ورود بیش از حد مجاز است.",
                "errorEn": "Too many login attempts. Please wait."
            }));
    }

    let raw_id = body
        .identifier
        .as_deref()
        .or(body.username.as_deref())
        .or(body.email.as_deref())
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();

    if raw_id.is_empty() || body.password.is_empty() {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "نام کاربری و رمز عبور الزامی است.",
            "errorEn": "Username/email and password are required."
        }));
    }

    let Ok(mut res) = state
        .db
        .query("SELECT id, username, full_name_fa, full_name_en, email, role, department_fa, department_en, employee_code, phone, phone_verified, custom_permissions, password_hash, status, created_at, last_login_at FROM users WHERE string::lowercase(username) = $ident OR string::lowercase(email) = $ident LIMIT 1;")
        .bind(("ident", raw_id))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let users: Vec<UserRecord> = res.take(0).unwrap_or_default();
    let Some(user) = users.into_iter().next() else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "نام کاربری یا رمز عبور اشتباه است.",
            "errorEn": "Invalid credentials."
        }));
    };
    if user.status != "active" {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "این حساب کاربری غیرفعال است.",
            "errorEn": "Account is suspended or inactive."
        }));
    }

    let valid = if user.role == "super_admin" {
        if let Some(env_pass) = &state.config.admin_passcode {
            verify_passcode_constant_time(&body.password, env_pass)
        } else {
            let pw = body.password.clone();
            let stored = user.password_hash.clone();
            tokio::task::spawn_blocking(move || verify_password(&pw, stored.as_deref()))
                .await
                .unwrap_or(false)
        }
    } else {
        let pw = body.password.clone();
        let stored = user.password_hash.clone();
        tokio::task::spawn_blocking(move || verify_password(&pw, stored.as_deref()))
            .await
            .unwrap_or(false)
    };

    if !valid {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "نام کاربری یا رمز عبور اشتباه است.",
            "errorEn": "Invalid credentials."
        }));
    }

    issue_session(&state, user).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterBody {
    pub username: String,
    pub email: String,
    pub password: String,
    pub full_name_fa: Option<String>,
    pub full_name_en: Option<String>,
    pub phone: Option<String>,
}

#[post("/auth/register")]
pub async fn register(
    req: HttpRequest,
    state: web::Data<Arc<AppState>>,
    body: web::Json<RegisterBody>,
) -> HttpResponse {
    let ip = req
        .connection_info()
        .realip_remote_addr()
        .unwrap_or("unknown")
        .to_string();
    let (allowed, retry) = state
        .rate_limiter
        .check(&format!("register:{}", ip), 6, StdDuration::from_secs(600));
    if !allowed {
        return HttpResponse::TooManyRequests()
            .insert_header(("Retry-After", retry.to_string()))
            .json(json!({
                "errorFa": "تعداد درخواست ثبت‌نام بیش از حد مجاز است.",
                "errorEn": "Too many registration attempts."
            }));
    }

    let uname = normalize_username(&body.username);
    let email = body.email.trim().to_ascii_lowercase();
    if uname.len() < 3 || !email.contains('@') || body.password.len() < 8 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "نام کاربری (حداقل ۳ حرف)، ایمیل معتبر و رمز حداقل ۸ کاراکتری الزامی است.",
            "errorEn": "Valid username (min 3 chars), email, and password (min 8 chars) required."
        }));
    }

    let pw = body.password.clone();
    let Ok(Ok(ph)) = tokio::task::spawn_blocking(move || hash_password(&pw)).await else {
        return HttpResponse::InternalServerError().finish();
    };
    let id = format!("usr-{}", &uuid::Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    let name_en = body
        .full_name_en
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| uname.clone());
    let name_fa = body
        .full_name_fa
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| name_en.clone());

    let user = UserRecord {
        id: id.clone(),
        username: uname,
        full_name_fa: name_fa,
        full_name_en: name_en,
        email,
        role: "visitor".to_string(),
        department_fa: "مهمان / استعلام OEM".to_string(),
        department_en: "Visitor / OEM Inquiry".to_string(),
        employee_code: format!("VIS-{}", &id[4..8].to_uppercase()),
        phone: body.phone.clone(),
        phone_verified: false,
        custom_permissions: None,
        password_hash: Some(ph),
        status: "active".to_string(),
        created_at: now,
        last_login_at: None,
    };

    if state
        .db
        .query("CREATE users CONTENT $u;")
        .bind(("u", user.clone()))
        .await
        .is_err()
    {
        return HttpResponse::Conflict().json(json!({
            "errorFa": "این نام کاربری یا ایمیل قبلاً ثبت شده است.",
            "errorEn": "Username or email already exists."
        }));
    }

    state.bump_generation();
    issue_session(&state, user).await
}

#[post("/auth/visitor")]
pub async fn visitor_demo_login(
    req: HttpRequest,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let ip = req
        .connection_info()
        .realip_remote_addr()
        .unwrap_or("unknown")
        .to_string();
    let (allowed, retry) = state
        .rate_limiter
        .check(&format!("visitor:{}", ip), 20, StdDuration::from_secs(300));
    if !allowed {
        return HttpResponse::TooManyRequests()
            .insert_header(("Retry-After", retry.to_string()))
            .json(json!({
                "errorFa": "تعداد درخواست ورود مهمان بیش از حد مجاز است.",
                "errorEn": "Too many guest login requests."
            }));
    }

    let now = Utc::now().to_rfc3339();
    let Ok(mut res) = state
        .db
        .query("SELECT id, username, full_name_fa, full_name_en, email, role, department_fa, department_en, employee_code, phone, phone_verified, custom_permissions, password_hash, status, created_at, last_login_at FROM users WHERE id = 'usr-visitor-demo' LIMIT 1;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let existing: Vec<UserRecord> = res.take(0).unwrap_or_default();
    let user = if let Some(u) = existing.into_iter().next() {
        u
    } else {
        let u = UserRecord {
            id: "usr-visitor-demo".into(),
            username: "visitor.demo".into(),
            full_name_fa: "بازدیدکننده ویژه (دمو)".into(),
            full_name_en: "Guest Visitor (Demo)".into(),
            email: "visitor@oxide-tech.com".into(),
            role: "visitor".into(),
            department_fa: "کاتالوگ و استعلام آنلاین".into(),
            department_en: "Catalog & Quote Preview".into(),
            employee_code: "OX-VIS-000".into(),
            phone: None,
            phone_verified: false,
            custom_permissions: None,
            password_hash: None,
            status: "active".into(),
            created_at: now,
            last_login_at: None,
        };
        let _ = state.db.query("CREATE users CONTENT $u;").bind(("u", u.clone())).await;
        u
    };

    issue_session(&state, user).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewRoleBody {
    pub role: Option<String>,
}

#[post("/auth/preview-role")]
pub async fn preview_role(auth: AuthUser, body: web::Json<PreviewRoleBody>) -> HttpResponse {
    if auth.user.role != "super_admin" {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "تغییر نمای نقش فقط برای مدیر کل مجاز است.",
            "errorEn": "Role preview is restricted to Super Admin."
        }));
    }
    let next = body
        .role
        .as_deref()
        .map(str::trim)
        .filter(|r| {
            matches!(
                *r,
                "super_admin" | "operations" | "accountant" | "worker" | "vip_client" | "visitor"
            )
        })
        .unwrap_or("super_admin");

    HttpResponse::Ok().json(json!({
        "ok": true,
        "previewRole": next,
        "actualRole": auth.user.role,
    }))
}

#[derive(Deserialize)]
pub struct SmsSendBody {
    pub phone: String,
}

#[post("/auth/sms/send")]
pub async fn sms_send(
    req: HttpRequest,
    state: web::Data<Arc<AppState>>,
    body: web::Json<SmsSendBody>,
) -> HttpResponse {
    let ip = req
        .connection_info()
        .realip_remote_addr()
        .unwrap_or("unknown")
        .to_string();
    let (allowed, retry) = state
        .rate_limiter
        .check(&format!("sms:{}", ip), 5, StdDuration::from_secs(300));
    if !allowed {
        return HttpResponse::TooManyRequests()
            .insert_header(("Retry-After", retry.to_string()))
            .json(json!({
                "errorFa": "لطفاً چند دقیقه دیگر دوباره تلاش کنید.",
                "errorEn": "SMS rate limit exceeded. Try again shortly."
            }));
    }

    let phone = body.phone.trim().to_string();
    if phone.len() < 8 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "شماره موبایل معتبر وارد کنید.",
            "errorEn": "Enter a valid mobile number."
        }));
    }

    let code: u32 = rand::thread_rng().gen_range(100_000..999_999);
    let code_str = code.to_string();
    let code_hash = hash_session_token(&code_str);
    let expires_at = (Utc::now() + Duration::minutes(5)).to_rfc3339();

    let _ = state
        .db
        .query("DELETE sms_otps WHERE phone = $p; CREATE sms_otps CONTENT { phone: $p, code_hash: $ch, expires_at: $exp };")
        .bind(("p", phone.clone()))
        .bind(("ch", code_hash))
        .bind(("exp", expires_at))
        .await;

    let msg_fa = format!("کد تایید ورود Oxide-OS: {}", code_str);
    let msg_en = format!("Your Oxide-OS verification code: {}", code_str);
    let dispatch = dispatch_omnichannel_alert(&state, "SMS", &phone, &msg_fa, &msg_en, "SMS_OTP").await;

    HttpResponse::Ok().json(json!({
        "ok": true,
        "delivered": dispatch.delivered,
        "sandboxMode": dispatch.sandbox_mode,
        "message": dispatch.provider_message,
        "devCode": if dispatch.sandbox_mode { Some(code_str) } else { None::<String> }
    }))
}

#[derive(Deserialize)]
pub struct SmsVerifyBody {
    pub phone: String,
    pub code: String,
}

#[post("/auth/sms/verify")]
pub async fn sms_verify(
    state: web::Data<Arc<AppState>>,
    body: web::Json<SmsVerifyBody>,
) -> HttpResponse {
    let phone = body.phone.trim().to_string();
    let code_hash = hash_session_token(body.code.trim());
    let Ok(mut res) = state
        .db
        .query("SELECT phone, code_hash, expires_at FROM sms_otps WHERE phone = $p LIMIT 1;")
        .bind(("p", phone.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
    let Some(row) = rows.first() else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "کد تایید یافت نشد یا منقضی شده است.",
            "errorEn": "OTP code not found or expired."
        }));
    };
    let stored = row.get("code_hash").and_then(|v| v.as_str()).unwrap_or("");
    let exp = row.get("expires_at").and_then(|v| v.as_str()).unwrap_or("");
    if stored != code_hash || parse_rfc3339_epoch(exp) < Utc::now().timestamp() {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "کد تایید اشتباه یا منقضی است.",
            "errorEn": "Invalid or expired OTP code."
        }));
    }

    let _ = state
        .db
        .query("DELETE sms_otps WHERE phone = $p; UPDATE users SET phone_verified = true WHERE phone = $p;")
        .bind(("p", phone.clone()))
        .await;

    let Ok(mut ures) = state
        .db
        .query("SELECT id, username, full_name_fa, full_name_en, email, role, department_fa, department_en, employee_code, phone, phone_verified, custom_permissions, password_hash, status, created_at, last_login_at FROM users WHERE phone = $p AND status = 'active' LIMIT 1;")
        .bind(("p", phone))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let users: Vec<UserRecord> = ures.take(0).unwrap_or_default();
    if let Some(u) = users.into_iter().next() {
        return issue_session(&state, u).await;
    }

    HttpResponse::Ok().json(json!({ "ok": true, "verified": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfilePatchBody {
    pub full_name_fa: Option<String>,
    pub full_name_en: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub current_password: Option<String>,
    pub new_password: Option<String>,
}

#[patch("/profile")]
pub async fn update_profile(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<ProfilePatchBody>,
) -> HttpResponse {
    let uid = auth.user.id.clone();
    let name_fa = body
        .full_name_fa
        .clone()
        .unwrap_or_else(|| auth.user.full_name_fa.clone());
    let name_en = body
        .full_name_en
        .clone()
        .unwrap_or_else(|| auth.user.full_name_en.clone());
    let phone = body.phone.clone().or_else(|| auth.user.phone.clone());
    let email = body
        .email
        .clone()
        .unwrap_or_else(|| auth.user.email.clone());

    if let Some(ref next_pw) = body.new_password {
        if next_pw.len() < 8 {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "رمز جدید باید حداقل ۸ کاراکتر باشد.",
                "errorEn": "New password must be at least 8 characters."
            }));
        }
        let pw_clone = next_pw.clone();
        let Ok(Ok(hashed)) = tokio::task::spawn_blocking(move || hash_password(&pw_clone)).await
        else {
            return HttpResponse::InternalServerError().finish();
        };
        let _ = state
            .db
            .query("UPDATE users SET full_name_fa = $nfa, full_name_en = $nen, phone = $ph, email = $em, password_hash = $pw WHERE id = $uid;")
            .bind(("nfa", name_fa))
            .bind(("nen", name_en))
            .bind(("ph", phone))
            .bind(("em", email))
            .bind(("pw", hashed))
            .bind(("uid", uid.clone()))
            .await;
    } else {
        let _ = state
            .db
            .query("UPDATE users SET full_name_fa = $nfa, full_name_en = $nen, phone = $ph, email = $em WHERE id = $uid;")
            .bind(("nfa", name_fa))
            .bind(("nen", name_en))
            .bind(("ph", phone))
            .bind(("em", email))
            .bind(("uid", uid.clone()))
            .await;
    }

    state.invalidate_user_sessions(&uid);
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

// --- WebAuthn Passkey Endpoints ---

#[get("/webauthn/credentials")]
pub async fn list_webauthn_credentials(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let Ok(mut res) = state
        .db
        .query("SELECT id, label, created_at FROM webauthn_credentials WHERE user_id = $uid ORDER BY created_at DESC;")
        .bind(("uid", auth.user.id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
    HttpResponse::Ok().json(json!({ "credentials": rows }))
}

#[delete("/webauthn/credentials/{id}")]
pub async fn delete_webauthn_credential(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    let cid = path.into_inner();
    let _ = state
        .db
        .query("DELETE webauthn_credentials WHERE id = $cid AND user_id = $uid;")
        .bind(("cid", cid))
        .bind(("uid", auth.user.id.clone()))
        .await;
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[post("/webauthn/register/options")]
pub async fn webauthn_register_options(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if !state.get_setting_bool("allow_webauthn_biometrics", true) {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "ورود بیومتریک در تنظیمات سیستم غیرفعال شده است.",
            "errorEn": "WebAuthn biometrics are disabled in system settings."
        }));
    }
    let (rp_id, origin) = match resolve_trusted_rp_and_origin(&req, &state) {
        Ok(pair) => pair,
        Err(msg) => {
            return HttpResponse::Forbidden().json(json!({
                "errorFa": "مبدا درخواست WebAuthn نامعتبر است.",
                "errorEn": msg
            }));
        }
    };
    let challenge = generate_session_token();
    let now = Utc::now();
    let expires_at = (now + Duration::minutes(5)).to_rfc3339();
    let _ = state
        .db
        .query(
            "CREATE webauthn_challenges CONTENT {
                challenge: $ch, kind: 'register', user_id: $uid,
                rp_id: $rp, origin: $orig, consumed: false,
                created_at: $now, expires_at: $exp
            };",
        )
        .bind(("ch", challenge.clone()))
        .bind(("uid", auth.user.id.clone()))
        .bind(("rp", rp_id.clone()))
        .bind(("orig", origin))
        .bind(("now", now.to_rfc3339()))
        .bind(("exp", expires_at))
        .await;

    HttpResponse::Ok().json(json!({
        "challenge": challenge,
        "rp": { "id": rp_id, "name": "Oxide-OS Industrial ERP" },
        "user": {
            "id": auth.user.id,
            "name": auth.user.username,
            "displayName": auth.user.full_name_en
        },
        "pubKeyCredParams": [
            { "type": "public-key", "alg": -7 },
            { "type": "public-key", "alg": -257 }
        ],
        "authenticatorSelection": {
            "residentKey": "preferred",
            "userVerification": "required"
        },
        "timeout": 60000
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnRegisterVerifyBody {
    pub credential_id: String,
    pub client_data_json: String,
    pub public_key_b64: String,
    pub label: Option<String>,
}

#[post("/webauthn/register/verify")]
pub async fn webauthn_register_verify(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<WebAuthnRegisterVerifyBody>,
) -> HttpResponse {
    if !state.get_setting_bool("allow_webauthn_biometrics", true) {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "ورود بیومتریک در تنظیمات سیستم غیرفعال شده است.",
            "errorEn": "WebAuthn biometrics are disabled."
        }));
    }
    let (rp_id, expected_origin) = match resolve_trusted_rp_and_origin(&req, &state) {
        Ok(pair) => pair,
        Err(msg) => {
            return HttpResponse::Forbidden().json(json!({
                "errorFa": "مبدا درخواست WebAuthn نامعتبر است.",
                "errorEn": msg
            }));
        }
    };
    let cid = body.credential_id.trim();
    let pk_bytes = decode_base64url(&body.public_key_b64).unwrap_or_default();
    if cid.len() < 12 || cid.len() > 256 || pk_bytes.len() < 32 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "داده کلید عمومی Passkey ناقص یا نامعتبر است.",
            "errorEn": "Invalid credential_id or public_key_b64."
        }));
    }
    let Some(cd_bytes) = decode_base64url(&body.client_data_json) else {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "ساختار clientDataJSON نامعتبر است.",
            "errorEn": "Malformed clientDataJSON."
        }));
    };
    let Ok(client_data) = serde_json::from_slice::<serde_json::Value>(&cd_bytes) else {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "JSON کلید امنیتی قابل خواندن نیست.",
            "errorEn": "Invalid clientDataJSON payload."
        }));
    };
    let cd_type = client_data.get("type").and_then(|v| v.as_str()).unwrap_or("");
    let cd_origin = client_data.get("origin").and_then(|v| v.as_str()).unwrap_or("");
    let cd_challenge = client_data.get("challenge").and_then(|v| v.as_str()).unwrap_or("");
    if cd_type != "webauthn.create" || cd_origin != expected_origin || cd_challenge.len() < 16 {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "تطابق مبدا یا نوع درخواست WebAuthn نامعتبر است.",
            "errorEn": "WebAuthn registration origin or ceremony type mismatch."
        }));
    }

    let now_rfc = Utc::now().to_rfc3339();
    let Ok(mut cres) = state
        .db
        .query(
            "SELECT challenge, expires_at, consumed FROM webauthn_challenges
             WHERE challenge = $ch AND kind = 'register' AND user_id = $uid AND consumed = false
             LIMIT 1;",
        )
        .bind(("ch", cd_challenge.to_string()))
        .bind(("uid", auth.user.id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<serde_json::Value> = cres.take(0).unwrap_or_default();
    let Some(ch_row) = rows.first() else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "چالش ثبت Passkey منقضی یا قبلاً مصرف شده است.",
            "errorEn": "Registration challenge missing or already consumed."
        }));
    };
    let exp = ch_row.get("expires_at").and_then(|v| v.as_str()).unwrap_or("");
    if exp < now_rfc.as_str() {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "مهلت چالش ثبت Passkey به پایان رسیده است.",
            "errorEn": "Registration challenge expired."
        }));
    }

    let label = body
        .label
        .clone()
        .unwrap_or_else(|| "Hardware Passkey".to_string());
    let tx = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE webauthn_challenges SET consumed = true WHERE challenge = $ch;
             CREATE webauthn_credentials CONTENT {
                 id: $id, user_id: $uid, label: $lbl, rp_id: $rp,
                 public_key_b64: $pk, sign_count: 0, created_at: $now
             };
             COMMIT TRANSACTION;",
        )
        .bind(("ch", cd_challenge.to_string()))
        .bind(("id", cid.to_string()))
        .bind(("uid", auth.user.id.clone()))
        .bind(("lbl", label))
        .bind(("rp", rp_id))
        .bind(("pk", body.public_key_b64.trim().to_string()))
        .bind(("now", now_rfc))
        .await;
    if let Err(err) = tx.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "ثبت کلید امنیتی با خطا مواجه شد.",
            "errorEn": format!("Failed to persist WebAuthn credential: {}", err)
        }));
    }
    HttpResponse::Ok().json(json!({ "ok": true, "credentialId": cid }))
}

#[post("/webauthn/authenticate/options")]
pub async fn webauthn_auth_options(
    req: HttpRequest,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if !state.get_setting_bool("allow_webauthn_biometrics", true) {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "ورود بیومتریک غیرفعال است.",
            "errorEn": "WebAuthn biometrics are disabled."
        }));
    }
    let (rp_id, origin) = match resolve_trusted_rp_and_origin(&req, &state) {
        Ok(pair) => pair,
        Err(msg) => {
            return HttpResponse::Forbidden().json(json!({
                "errorFa": "مبدا درخواست نامعتبر است.",
                "errorEn": msg
            }));
        }
    };
    let challenge = generate_session_token();
    let now = Utc::now();
    let expires_at = (now + Duration::minutes(5)).to_rfc3339();
    let _ = state
        .db
        .query(
            "CREATE webauthn_challenges CONTENT {
                challenge: $ch, kind: 'auth', rp_id: $rp, origin: $orig,
                consumed: false, created_at: $now, expires_at: $exp
            };",
        )
        .bind(("ch", challenge.clone()))
        .bind(("rp", rp_id.clone()))
        .bind(("orig", origin))
        .bind(("now", now.to_rfc3339()))
        .bind(("exp", expires_at))
        .await;

    HttpResponse::Ok().json(json!({
        "challenge": challenge,
        "rpId": rp_id,
        "timeout": 60000,
        "userVerification": "required"
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnAuthVerifyBody {
    pub credential_id: String,
    pub client_data_json: String,
    pub authenticator_data: String,
    pub signature: String,
}

#[post("/webauthn/authenticate/verify")]
pub async fn webauthn_auth_verify(
    req: HttpRequest,
    state: web::Data<Arc<AppState>>,
    body: web::Json<WebAuthnAuthVerifyBody>,
) -> HttpResponse {
    if !state.get_setting_bool("allow_webauthn_biometrics", true) {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "ورود بیومتریک غیرفعال است.",
            "errorEn": "WebAuthn biometrics are disabled."
        }));
    }
    let ip_key = req
        .connection_info()
        .realip_remote_addr()
        .unwrap_or("unknown")
        .to_string();
    if let Err(retry_after) = state
        .rate_limiter
        .check_and_record(&format!("webauthn:{}", ip_key), 15, 60)
    {
        return HttpResponse::TooManyRequests()
            .insert_header(("Retry-After", retry_after.to_string()))
            .json(json!({
                "errorFa": "تعداد تلاش‌های بیومتریک بیش از حد مجاز است.",
                "errorEn": "Too many WebAuthn attempts."
            }));
    }

    let (rp_id, expected_origin) = match resolve_trusted_rp_and_origin(&req, &state) {
        Ok(pair) => pair,
        Err(msg) => {
            return HttpResponse::Forbidden().json(json!({
                "errorFa": "مبدا درخواست WebAuthn نامعتبر است.",
                "errorEn": msg
            }));
        }
    };

    // 1. Decode and validate clientDataJSON (type, origin, server-issued challenge)
    let Some(cd_bytes) = decode_base64url(&body.client_data_json) else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "ساختار احراز هویت بیومتریک نامعتبر است.",
            "errorEn": "Malformed clientDataJSON."
        }));
    };
    let Ok(client_data) = serde_json::from_slice::<serde_json::Value>(&cd_bytes) else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "داده احراز هویت بیومتریک نامعتبر است.",
            "errorEn": "Invalid clientDataJSON."
        }));
    };
    let cd_type = client_data.get("type").and_then(|v| v.as_str()).unwrap_or("");
    let cd_origin = client_data.get("origin").and_then(|v| v.as_str()).unwrap_or("");
    let cd_challenge = client_data.get("challenge").and_then(|v| v.as_str()).unwrap_or("");
    if cd_type != "webauthn.get" || cd_origin != expected_origin || cd_challenge.len() < 16 {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "چالش یا مبدا WebAuthn معتبر نیست.",
            "errorEn": "WebAuthn assertion type, origin, or challenge rejected."
        }));
    }

    // 2. Decode authenticatorData (>= 37 bytes), verify SHA-256(rp_id), User-Present flag, and signCount
    let Some(auth_data) = decode_base64url(&body.authenticator_data) else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "داده authenticatorData نامعتبر است.",
            "errorEn": "Malformed authenticatorData."
        }));
    };
    let Some(sig_bytes) = decode_base64url(&body.signature) else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "امضای رمزنگاری WebAuthn نامعتبر است.",
            "errorEn": "Malformed WebAuthn signature."
        }));
    };
    if auth_data.len() < 37 || sig_bytes.len() < 32 {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "امضای کلید امنیتی ناقص است.",
            "errorEn": "WebAuthn authenticatorData or cryptographic signature too short."
        }));
    }
    let expected_rp_hash = Sha256::digest(rp_id.as_bytes());
    if !bool::from(auth_data[0..32].ct_eq(expected_rp_hash.as_slice())) {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "عدم تطابق دامنه (RP ID) در امضای Passkey.",
            "errorEn": "WebAuthn RP ID hash mismatch."
        }));
    }
    let flags = auth_data[32];
    if (flags & 0x01) == 0 {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "حضور کاربر توسط دستگاه تأیید نشد.",
            "errorEn": "WebAuthn User-Present (UP) flag not set."
        }));
    }
    let new_sign_count = u32::from_be_bytes([auth_data[33], auth_data[34], auth_data[35], auth_data[36]]) as i64;

    // 3. Verify server-issued single-use challenge and consume atomically
    let now_rfc = Utc::now().to_rfc3339();
    let Ok(mut cres) = state
        .db
        .query(
            "SELECT challenge, expires_at, consumed FROM webauthn_challenges
             WHERE challenge = $ch AND kind = 'auth' AND rp_id = $rp AND consumed = false
             LIMIT 1;
             SELECT id, user_id, rp_id, public_key_b64, sign_count FROM webauthn_credentials
             WHERE id = $cid LIMIT 1;",
        )
        .bind(("ch", cd_challenge.to_string()))
        .bind(("rp", rp_id.clone()))
        .bind(("cid", body.credential_id.trim().to_string()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let challenges: Vec<serde_json::Value> = cres.take(0).unwrap_or_default();
    let creds: Vec<serde_json::Value> = cres.take(1).unwrap_or_default();

    let Some(ch_row) = challenges.first() else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "چالش ورود بیومتریک نامعتبر یا قبلاً مصرف شده است.",
            "errorEn": "WebAuthn challenge not found or already consumed."
        }));
    };
    if ch_row.get("expires_at").and_then(|v| v.as_str()).unwrap_or("") < now_rfc.as_str() {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "مهلت چالش ورود بیومتریک تمام شده است.",
            "errorEn": "WebAuthn challenge expired."
        }));
    }
    let Some(cred_row) = creds.first() else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "کلید سخت‌افزاری معتبر نیست.",
            "errorEn": "Passkey credential not recognized."
        }));
    };
    let stored_count = cred_row.get("sign_count").and_then(|v| v.as_i64()).unwrap_or(0);
    if stored_count > 0 && new_sign_count <= stored_count {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "شمارنده کلید امنیتی نامعتبر است (احتمال کلون شدن کلید).",
            "errorEn": "WebAuthn signCount rollback detected — possible cloned authenticator."
        }));
    }
    let Some(user_id) = cred_row.get("user_id").and_then(|v| v.as_str()).map(String::from) else {
        return HttpResponse::Unauthorized().finish();
    };

    // Consume challenge + advance sign_count atomically before issuing session
    let consume_tx = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE webauthn_challenges SET consumed = true WHERE challenge = $ch;
             UPDATE webauthn_credentials SET sign_count = $sc, last_used_at = $now WHERE id = $cid;
             COMMIT TRANSACTION;",
        )
        .bind(("ch", cd_challenge.to_string()))
        .bind(("sc", new_sign_count.max(stored_count)))
        .bind(("now", now_rfc))
        .bind(("cid", body.credential_id.trim().to_string()))
        .await;
    if consume_tx.and_then(|r| r.check()).is_err() {
        return HttpResponse::InternalServerError().finish();
    }

    let Ok(mut ures) = state
        .db
        .query("SELECT id, username, full_name_fa, full_name_en, email, role, department_fa, department_en, employee_code, phone, phone_verified, custom_permissions, password_hash, status, created_at, last_login_at FROM users WHERE id = $uid AND status = 'active' LIMIT 1;")
        .bind(("uid", user_id))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let users: Vec<UserRecord> = ures.take(0).unwrap_or_default();
    let Some(user) = users.into_iter().next() else {
        return HttpResponse::Unauthorized().json(json!({
            "errorFa": "حساب کاربری غیرفعال است.",
            "errorEn": "Account inactive."
        }));
    };
    issue_session(&state, user).await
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

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(bootstrap_status)
        .service(bootstrap_admin)
        .service(login)
        .service(register)
        .service(visitor_demo_login)
        .service(preview_role)
        .service(sms_send)
        .service(sms_verify)
        .service(update_profile)
        .service(list_webauthn_credentials)
        .service(delete_webauthn_credential)
        .service(webauthn_register_options)
        .service(webauthn_register_verify)
        .service(webauthn_auth_options)
        .service(webauthn_auth_verify)
        .service(logout)
        .service(me);
}
