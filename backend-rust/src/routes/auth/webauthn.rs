use super::session::{
    decode_base64url, issue_session, resolve_trusted_rp_and_origin, AuthUser,
};
use crate::db::surreal::{AppState, UserRecord};
use crate::security::generate_session_token;
use actix_web::{delete, get, post, web, HttpRequest, HttpResponse};
use chrono::{Duration, Utc};
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::sync::Arc;
use subtle::ConstantTimeEq;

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
    let (allowed, retry_after) = state.rate_limiter.check(
        &format!("webauthn:{}", ip_key),
        15,
        std::time::Duration::from_secs(60),
    );
    if !allowed {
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

