use crate::models::{
    AdminSettingsResponse, BootstrapStatus, Lang, SettingsPatchMap, StoredSession,
};
use gloo_net::http::Request;
use gloo_storage::{LocalStorage, Storage};
use serde::de::DeserializeOwned;
use serde_json::{json, Value};
use std::cell::RefCell;
use std::collections::HashMap;

const SESSION_STORAGE_KEY: &str = "oxide_os_wasm_session_v1";

#[derive(Clone)]
struct CachedWasmGet {
    etag: Option<String>,
    body: String,
}

thread_local! {
    /// Lightweight WASM memory cache with ETag 304 revalidation & immediate mutation invalidation.
    /// Eliminates redundant network payloads on tab switches inside the single-page ERP.
    static GET_CACHE: RefCell<HashMap<String, CachedWasmGet>> = RefCell::new(HashMap::new());
}

pub fn invalidate_client_cache() {
    GET_CACHE.with(|c| c.borrow_mut().clear());
}

pub fn load_stored_session() -> Option<StoredSession> {
    LocalStorage::get::<StoredSession>(SESSION_STORAGE_KEY).ok()
}

pub fn save_stored_session(session: &StoredSession) {
    let _ = LocalStorage::set(SESSION_STORAGE_KEY, session);
}

pub fn clear_stored_session() {
    invalidate_client_cache();
    LocalStorage::delete(SESSION_STORAGE_KEY);
}

fn extract_error_message(body_text: &str, status: u16, lang: Lang) -> String {
    if let Ok(val) = serde_json::from_str::<Value>(body_text) {
        let key = if lang.is_rtl() { "errorFa" } else { "errorEn" };
        if let Some(msg) = val.get(key).and_then(Value::as_str) {
            return msg.to_string();
        }
        if let Some(msg) = val.get("errorEn").and_then(Value::as_str) {
            return msg.to_string();
        }
    }
    if lang.is_rtl() {
        format!("خطای ارتباط با سرور (کد {})", status)
    } else {
        format!("Server request failed (HTTP {})", status)
    }
}

pub async fn api_get<T: DeserializeOwned>(
    path: &str,
    token: Option<&str>,
    lang: Lang,
) -> Result<T, String> {
    let cached = GET_CACHE.with(|c| c.borrow().get(path).cloned());
    let mut req = Request::get(path).header("Accept", "application/json");
    if let Some(t) = token {
        req = req.header("Authorization", &format!("Bearer {}", t));
    }
    if let Some(ref entry) = cached {
        if let Some(ref etag) = entry.etag {
            req = req.header("If-None-Match", etag);
        }
    }

    let resp = req.send().await.map_err(|e| e.to_string())?;
    let status = resp.status();

    if status == 304 {
        if let Some(entry) = cached {
            return serde_json::from_str::<T>(&entry.body)
                .map_err(|e| format!("JSON decode error: {}", e));
        }
    }

    let etag = resp.headers().get("ETag");
    let text = resp.text().await.unwrap_or_default();
    if !(200..300).contains(&status) {
        if status == 401 {
            clear_stored_session();
        }
        return Err(extract_error_message(&text, status, lang));
    }

    if etag.is_some() {
        GET_CACHE.with(|c| {
            let mut map = c.borrow_mut();
            if map.len() >= 48 {
                map.clear();
            }
            map.insert(
                path.to_string(),
                CachedWasmGet {
                    etag,
                    body: text.clone(),
                },
            );
        });
    }

    serde_json::from_str::<T>(&text).map_err(|e| format!("JSON decode error: {}", e))
}

pub async fn api_json_body<T: DeserializeOwned>(
    method: &str,
    path: &str,
    token: Option<&str>,
    body: &Value,
    lang: Lang,
) -> Result<T, String> {
    let builder = match method {
        "PATCH" => Request::patch(path),
        "PUT" => Request::put(path),
        "DELETE" => Request::delete(path),
        _ => Request::post(path),
    };
    let mut req = builder
        .header("Accept", "application/json")
        .header("Content-Type", "application/json");
    if let Some(t) = token {
        req = req.header("Authorization", &format!("Bearer {}", t));
    }
    let resp = if method == "DELETE" {
        req.send().await.map_err(|e| e.to_string())?
    } else {
        req.body(body.to_string())
            .map_err(|e| e.to_string())?
            .send()
            .await
            .map_err(|e| e.to_string())?
    };
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !(200..300).contains(&status) {
        if status == 401 {
            clear_stored_session();
        }
        return Err(extract_error_message(&text, status, lang));
    }
    invalidate_client_cache();
    if text.trim().is_empty() {
        return serde_json::from_str::<T>("{}").map_err(|e| e.to_string());
    }
    serde_json::from_str::<T>(&text).map_err(|e| format!("JSON decode error: {}", e))
}

// --- Universal Zero-Boilerplate JSON Helpers for All 15+ ERP Modules ---

pub async fn api_get_json(path: &str, token: Option<&str>, lang: Lang) -> Result<Value, String> {
    api_get::<Value>(path, token, lang).await
}

pub async fn api_post_json(
    path: &str,
    token: Option<&str>,
    body: &Value,
    lang: Lang,
) -> Result<Value, String> {
    api_json_body::<Value>("POST", path, token, body, lang).await
}

pub async fn api_patch_json(
    path: &str,
    token: Option<&str>,
    body: &Value,
    lang: Lang,
) -> Result<Value, String> {
    api_json_body::<Value>("PATCH", path, token, body, lang).await
}

pub async fn api_delete_json(path: &str, token: Option<&str>, lang: Lang) -> Result<Value, String> {
    api_json_body::<Value>("DELETE", path, token, &json!({}), lang).await
}

// --- Auth & Session Helpers ---

pub async fn fetch_bootstrap_status(lang: Lang) -> Result<BootstrapStatus, String> {
    api_get("/api/auth/bootstrap-status", None, lang).await
}

pub async fn claim_bootstrap_admin(
    username: &str,
    password: &str,
    lang: Lang,
) -> Result<Value, String> {
    api_post_json(
        "/api/auth/bootstrap-admin",
        None,
        &json!({ "username": username, "password": password }),
        lang,
    )
    .await
}

pub async fn login_user(
    identifier: &str,
    password: &str,
    lang: Lang,
) -> Result<StoredSession, String> {
    let sess: StoredSession = api_json_body(
        "POST",
        "/api/auth/login",
        None,
        &json!({ "identifier": identifier, "password": password }),
        lang,
    )
    .await?;
    save_stored_session(&sess);
    Ok(sess)
}

pub async fn login_visitor_demo(lang: Lang) -> Result<StoredSession, String> {
    let sess: StoredSession =
        api_json_body("POST", "/api/auth/visitor", None, &json!({}), lang).await?;
    save_stored_session(&sess);
    Ok(sess)
}

pub async fn register_user(
    username: &str,
    email: &str,
    password: &str,
    full_name: &str,
    lang: Lang,
) -> Result<StoredSession, String> {
    let sess: StoredSession = api_json_body(
        "POST",
        "/api/auth/register",
        None,
        &json!({
            "username": username,
            "email": email,
            "password": password,
            "fullNameFa": full_name,
            "fullNameEn": full_name,
        }),
        lang,
    )
    .await?;
    save_stored_session(&sess);
    Ok(sess)
}

pub async fn send_sms_otp(phone: &str, lang: Lang) -> Result<Value, String> {
    api_post_json("/api/auth/sms/send", None, &json!({ "phone": phone }), lang).await
}

pub async fn verify_sms_otp(phone: &str, code: &str, lang: Lang) -> Result<Value, String> {
    api_post_json(
        "/api/auth/sms/verify",
        None,
        &json!({ "phone": phone, "code": code }),
        lang,
    )
    .await
}

pub async fn logout_user(token: &str, lang: Lang) {
    let _ = api_post_json("/api/auth/logout", Some(token), &json!({}), lang).await;
    clear_stored_session();
}

// --- Settings & Public Showcase Helpers ---

pub async fn fetch_admin_settings(
    token: &str,
    lang: Lang,
) -> Result<AdminSettingsResponse, String> {
    api_get("/api/settings", Some(token), lang).await
}

pub async fn patch_admin_settings(
    token: &str,
    updates: &SettingsPatchMap,
    lang: Lang,
) -> Result<AdminSettingsResponse, String> {
    api_json_body(
        "PATCH",
        "/api/settings",
        Some(token),
        &json!({ "updates": updates }),
        lang,
    )
    .await
}

pub async fn fetch_public_cms(lang: Lang) -> Result<Value, String> {
    api_get_json("/api/cms/public", None, lang).await
}

pub async fn submit_public_inquiry(
    company: &str,
    contact: &str,
    phone: &str,
    message: &str,
    lang: Lang,
) -> Result<Value, String> {
    api_post_json(
        "/api/inquiries",
        None,
        &json!({
            "companyName": company,
            "contactName": contact,
            "phone": phone,
            "message": message,
        }),
        lang,
    )
    .await
}

// --- Pure-Rust Parity Feature Helpers (3-Strike Gate, Paid RMA, Bounced Check, CRC, Telemetry, Copilot, Offline Sync) ---

pub async fn fetch_pending_strikes(token: &str, lang: Lang) -> Result<Value, String> {
    api_get_json("/api/workbench/triage/pending", Some(token), lang).await
}

pub async fn approve_strike_proposal(
    token: &str,
    proposal_id: &str,
    note: &str,
    lang: Lang,
) -> Result<Value, String> {
    api_post_json(
        &format!("/api/workbench/triage/{}/approve", proposal_id),
        Some(token),
        &json!({ "note": note }),
        lang,
    )
    .await
}

pub async fn reject_strike_proposal(
    token: &str,
    proposal_id: &str,
    note: &str,
    lang: Lang,
) -> Result<Value, String> {
    api_post_json(
        &format!("/api/workbench/triage/{}/reject", proposal_id),
        Some(token),
        &json!({ "note": note }),
        lang,
    )
    .await
}

pub async fn complete_paid_rma(
    token: &str,
    rma_id: &str,
    labor_hours: f64,
    labor_rate_irr: i64,
    parts: Value,
    lang: Lang,
) -> Result<Value, String> {
    api_post_json(
        &format!("/api/ops/rma/{}/complete", rma_id),
        Some(token),
        &json!({
            "laborHours": labor_hours,
            "laborRateIrr": labor_rate_irr,
            "parts": parts,
        }),
        lang,
    )
    .await
}

pub async fn fetch_crc_margin_analysis(token: &str, lang: Lang) -> Result<Value, String> {
    api_get_json("/api/accounting/v2/crc-margin-analysis", Some(token), lang).await
}

pub async fn mark_sayadi_check_bounced(
    token: &str,
    check_id: &str,
    reason: &str,
    lang: Lang,
) -> Result<Value, String> {
    api_patch_json(
        &format!("/api/accounting/v2/checks/{}/status", check_id),
        Some(token),
        &json!({ "status": "BOUNCED", "reason": reason }),
        lang,
    )
    .await
}

pub async fn fetch_hardware_telemetry(token: &str, lang: Lang) -> Result<Value, String> {
    api_get_json("/api/hardware/telemetry", Some(token), lang).await
}

pub async fn ask_readonly_copilot(
    token: &str,
    prompt: &str,
    lang: Lang,
) -> Result<Value, String> {
    api_post_json(
        "/api/copilot/query",
        Some(token),
        &json!({ "prompt": prompt, "lang": lang.code() }),
        lang,
    )
    .await
}

pub async fn fetch_webauthn_auth_options(lang: Lang) -> Result<Value, String> {
    api_post_json("/api/webauthn/authenticate/options", None, &json!({}), lang).await
}

pub async fn verify_webauthn_assertion(
    credential_id: &str,
    client_data_json: &str,
    authenticator_data: &str,
    signature: &str,
    lang: Lang,
) -> Result<StoredSession, String> {
    let sess: StoredSession = api_json_body(
        "POST",
        "/api/webauthn/authenticate/verify",
        None,
        &json!({
            "credentialId": credential_id,
            "clientDataJson": client_data_json,
            "authenticatorData": authenticator_data,
            "signature": signature,
        }),
        lang,
    )
    .await?;
    save_stored_session(&sess);
    Ok(sess)
}

/// Flushes idempotent offline workshop timer events (`client_event_id`) to the Rust API upon reconnect.
pub async fn flush_offline_timer_queue(token: &str, lang: Lang) -> (usize, usize) {
    let pending = crate::browser_bridge::load_timer_queue();
    if pending.is_empty() {
        return (0, 0);
    }
    let mut synced_ids: Vec<String> = Vec::new();
    for evt in &pending {
        let endpoint = if evt.action == "START" {
            "/api/timetracker/start"
        } else {
            "/api/timetracker/stop"
        };
        let payload = json!({
            "clientEventId": evt.client_event_id,
            "workOrderId": evt.work_order_id,
            "durationSec": evt.duration_sec,
            "unitsCompleted": evt.units_completed,
            "notes": evt.notes,
        });
        if api_post_json(endpoint, Some(token), &payload, lang).await.is_ok() {
            synced_ids.push(evt.client_event_id.clone());
        }
    }
    let synced_count = synced_ids.len();
    let remaining = crate::browser_bridge::remove_synced_timer_events(&synced_ids);
    (synced_count, remaining)
}

