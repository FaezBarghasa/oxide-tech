use gloo_storage::{LocalStorage, Storage};
use serde::{Deserialize, Serialize};
use serde_json::Value;

const OFFLINE_QUEUE_KEY: &str = "oxide_os_offline_workbench_queue_v1";
const TIMER_QUEUE_KEY: &str = "oxide_os_timer_sync_queue_v1";

/// Minimal browser platform glue strictly for:
/// 1. Static PWA Service Worker registration (`/assets/sw.js`)
/// 2. WebAuthn (`navigator.credentials`) capability detection
/// 3. IndexedDB availability check + idempotent offline workshop/timer queues (never stores credentials)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineQueuedMutation {
    pub id: String,
    pub method: String,
    pub path: String,
    pub payload: Value,
    pub queued_at_ms: f64,
}

/// Idempotent offline workshop timer event matching `src/lib/timerSyncQueue.ts` wire contract.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueuedTimerEvent {
    pub client_event_id: String,
    pub work_order_id: String,
    pub action: String,
    pub duration_sec: u64,
    pub units_completed: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    pub queued_at: String,
}

/// Registers the static Service Worker once at startup (ignores errors in unsupported/private frames).
pub fn register_service_worker() {
    let Some(window) = web_sys::window() else {
        return;
    };
    let sw = window.navigator().service_worker();
    let _ = sw.register("/assets/sw.js");
}

/// Returns true when WebAuthn (`window.PublicKeyCredential` + `navigator.credentials`) is supported.
pub fn is_webauthn_available() -> bool {
    let Some(window) = web_sys::window() else {
        return false;
    };
    let has_pkc = js_sys::Reflect::has(&window, &"PublicKeyCredential".into()).unwrap_or(false);
    has_pkc && window.navigator().credentials().is_ok()
}

/// Returns true when browser IndexedDB is available for offline workshop persistence.
pub fn is_indexeddb_available() -> bool {
    web_sys::window()
        .and_then(|w| w.indexed_db().ok().flatten())
        .is_some()
}

pub fn load_offline_queue() -> Vec<OfflineQueuedMutation> {
    LocalStorage::get::<Vec<OfflineQueuedMutation>>(OFFLINE_QUEUE_KEY).unwrap_or_default()
}

pub fn enqueue_offline_mutation(method: &str, path: &str, payload: Value) -> usize {
    // Security invariant: never persist auth/credential mutations in the offline queue.
    if path.starts_with("/api/auth/") {
        return load_offline_queue().len();
    }
    let mut queue = load_offline_queue();
    if queue.len() >= 100 {
        queue.remove(0);
    }
    let now_ms = js_sys::Date::now();
    queue.push(OfflineQueuedMutation {
        id: format!("oq-{:.0}-{}", now_ms, queue.len()),
        method: method.to_uppercase(),
        path: path.to_string(),
        payload,
        queued_at_ms: now_ms,
    });
    let _ = LocalStorage::set(OFFLINE_QUEUE_KEY, &queue);
    queue.len()
}

pub fn clear_offline_queue() {
    LocalStorage::delete(OFFLINE_QUEUE_KEY);
}

pub fn load_timer_queue() -> Vec<QueuedTimerEvent> {
    LocalStorage::get::<Vec<QueuedTimerEvent>>(TIMER_QUEUE_KEY).unwrap_or_default()
}

/// Enqueues a workshop timer event with client_event_id deduplication so reconnect replay is idempotent.
pub fn enqueue_timer_event(event: QueuedTimerEvent) -> usize {
    let mut queue = load_timer_queue();
    if !queue
        .iter()
        .any(|existing| existing.client_event_id == event.client_event_id)
    {
        if queue.len() >= 250 {
            queue.remove(0);
        }
        queue.push(event);
        let _ = LocalStorage::set(TIMER_QUEUE_KEY, &queue);
    }
    queue.len()
}

pub fn remove_synced_timer_events(synced_ids: &[String]) -> usize {
    let mut queue = load_timer_queue();
    queue.retain(|evt| !synced_ids.iter().any(|id| id == &evt.client_event_id));
    if queue.is_empty() {
        LocalStorage::delete(TIMER_QUEUE_KEY);
    } else {
        let _ = LocalStorage::set(TIMER_QUEUE_KEY, &queue);
    }
    queue.len()
}

pub fn clear_timer_queue() {
    LocalStorage::delete(TIMER_QUEUE_KEY);
}

#[derive(Debug, Clone)]
pub struct BrowserWebAuthnAssertion {
    pub credential_id: String,
    pub client_data_json: String,
    pub authenticator_data: String,
    pub signature: String,
}

fn encode_base64url(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity((bytes.len() * 4).div_ceil(3));
    let mut i = 0usize;
    while i < bytes.len() {
        let b0 = bytes[i];
        let b1 = if i + 1 < bytes.len() { bytes[i + 1] } else { 0 };
        let b2 = if i + 2 < bytes.len() { bytes[i + 2] } else { 0 };
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if i + 1 < bytes.len() {
            out.push(TABLE[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char);
        }
        if i + 2 < bytes.len() {
            out.push(TABLE[(b2 & 0x3f) as usize] as char);
        }
        i += 3;
    }
    out
}

fn decode_base64url(input: &str) -> Option<Vec<u8>> {
    let mut vals = Vec::with_capacity(input.len());
    for ch in input.bytes() {
        let v = match ch {
            b'A'..=b'Z' => ch - b'A',
            b'a'..=b'z' => ch - b'a' + 26,
            b'0'..=b'9' => ch - b'0' + 52,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            b'=' => continue,
            _ => return None,
        };
        vals.push(v);
    }
    let mut out = Vec::with_capacity((vals.len() * 3) / 4);
    let mut i = 0usize;
    while i + 1 < vals.len() {
        let a = vals[i];
        let b = vals[i + 1];
        out.push((a << 2) | (b >> 4));
        if i + 2 < vals.len() {
            let c = vals[i + 2];
            out.push((b << 4) | (c >> 2));
            if i + 3 < vals.len() {
                let d = vals[i + 3];
                out.push((c << 6) | d);
            }
        }
        i += 4;
    }
    Some(out)
}

fn js_buffer_to_base64url(val: &wasm_bindgen::JsValue) -> Option<String> {
    if val.is_null() || val.is_undefined() {
        return None;
    }
    let u8_arr = js_sys::Uint8Array::new(val);
    let mut bytes = vec![0u8; u8_arr.length() as usize];
    u8_arr.copy_to(&mut bytes);
    Some(encode_base64url(&bytes))
}

/// Invokes the browser's real WebAuthn (`navigator.credentials.get`) authenticator with a server-issued challenge.
/// Never fabricates unsigned tokens when biometrics are unavailable.
pub async fn request_webauthn_assertion(
    challenge_b64url: &str,
    rp_id: &str,
) -> Result<BrowserWebAuthnAssertion, String> {
    if !is_webauthn_available() {
        return Err("WebAuthn is not supported in this browser or context.".to_string());
    }
    let challenge_bytes = decode_base64url(challenge_b64url)
        .ok_or_else(|| "Invalid WebAuthn challenge encoding.".to_string())?;
    let challenge_u8 = js_sys::Uint8Array::from(challenge_bytes.as_slice());

    let public_key = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&public_key, &"challenge".into(), &challenge_u8.into());
    let _ = js_sys::Reflect::set(&public_key, &"rpId".into(), &rp_id.into());
    let _ = js_sys::Reflect::set(&public_key, &"timeout".into(), &60000u32.into());
    let _ = js_sys::Reflect::set(
        &public_key,
        &"userVerification".into(),
        &"required".into(),
    );

    let options = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&options, &"publicKey".into(), &public_key.into());

    let window = web_sys::window().ok_or_else(|| "Window unavailable.".to_string())?;
    let creds = window
        .navigator()
        .credentials()
        .map_err(|_| "CredentialsContainer unavailable.".to_string())?;
    let get_fn = js_sys::Reflect::get(&creds, &"get".into())
        .map_err(|_| "navigator.credentials.get missing.".to_string())?;
    let func = js_sys::Function::from(get_fn);
    let promise_val = func
        .call1(&creds, &options.into())
        .map_err(|_| "Failed to start WebAuthn prompt.".to_string())?;
    let promise = js_sys::Promise::from(promise_val);
    let cred = wasm_bindgen_futures::JsFuture::from(promise)
        .await
        .map_err(|_| "Biometric authentication cancelled or rejected.".to_string())?;

    let credential_id = js_sys::Reflect::get(&cred, &"id".into())
        .ok()
        .and_then(|v| v.as_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Missing credential ID in assertion.".to_string())?;
    let response = js_sys::Reflect::get(&cred, &"response".into())
        .map_err(|_| "Missing WebAuthn assertion response.".to_string())?;

    let client_data_json = js_sys::Reflect::get(&response, &"clientDataJSON".into())
        .ok()
        .and_then(|v| js_buffer_to_base64url(&v))
        .ok_or_else(|| "Missing clientDataJSON.".to_string())?;
    let authenticator_data = js_sys::Reflect::get(&response, &"authenticatorData".into())
        .ok()
        .and_then(|v| js_buffer_to_base64url(&v))
        .ok_or_else(|| "Missing authenticatorData.".to_string())?;
    let signature = js_sys::Reflect::get(&response, &"signature".into())
        .ok()
        .and_then(|v| js_buffer_to_base64url(&v))
        .ok_or_else(|| "Missing WebAuthn signature.".to_string())?;

    Ok(BrowserWebAuthnAssertion {
        credential_id,
        client_data_json,
        authenticator_data,
        signature,
    })
}
