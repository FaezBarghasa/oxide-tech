use serde::{Deserialize, Serialize};

/// Offline stopwatch event queued in browser `localStorage` until connectivity returns.
/// Deduplicated server-side by `client_event_id`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct QueuedStopwatchEvent {
    pub client_event_id: String,
    pub task_label: String,
    pub started_at: String,
    pub stopped_at: Option<String>,
    pub duration_secs: i64,
}

#[cfg(target_arch = "wasm32")]
const QUEUE_KEY: &str = "oxide_offline_stopwatch_queue_v1";

/// Enqueues a stopwatch event locally when running in the browser (no-op on SSR server).
pub fn enqueue_stopwatch_event(ev: &QueuedStopwatchEvent) {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(storage) = web_sys::window().and_then(|w| w.local_storage().ok().flatten()) {
            let mut items = load_stopwatch_queue();
            if !items.iter().any(|x| x.client_event_id == ev.client_event_id) {
                items.push(ev.clone());
                if let Ok(json) = serde_json::to_string(&items) {
                    let _ = storage.set_item(QUEUE_KEY, &json);
                }
            }
        }
    }
    #[cfg(not(target_arch = "wasm32"))]
    let _ = ev;
}

/// Loads all pending offline stopwatch events (empty on SSR server).
pub fn load_stopwatch_queue() -> Vec<QueuedStopwatchEvent> {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(storage) = web_sys::window().and_then(|w| w.local_storage().ok().flatten())
            && let Ok(Some(raw)) = storage.get_item(QUEUE_KEY)
            && let Ok(items) = serde_json::from_str::<Vec<QueuedStopwatchEvent>>(&raw)
        {
            return items;
        }
    }
    Vec::new()
}

/// Clears the offline stopwatch queue after a confirmed server sync.
pub fn clear_stopwatch_queue() {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(storage) = web_sys::window().and_then(|w| w.local_storage().ok().flatten()) {
            let _ = storage.remove_item(QUEUE_KEY);
        }
    }
}

/// Returns the number of queued offline stopwatch events awaiting reconnect sync.
pub fn pending_stopwatch_count() -> usize {
    load_stopwatch_queue().len()
}

/// Removes a single confirmed event from the offline stopwatch queue by `client_event_id`.
pub fn remove_stopwatch_event(client_event_id: &str) {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(storage) = web_sys::window().and_then(|w| w.local_storage().ok().flatten()) {
            let mut items = load_stopwatch_queue();
            let before = items.len();
            items.retain(|x| x.client_event_id != client_event_id);
            if items.len() != before
                && let Ok(json) = serde_json::to_string(&items)
            {
                let _ = storage.set_item(QUEUE_KEY, &json);
            }
        }
    }
    #[cfg(not(target_arch = "wasm32"))]
    let _ = client_event_id;
}

/// Returns true if WebAuthn platform credentials API is available in the current browser.
pub fn webauthn_supported() -> bool {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(window) = web_sys::window() {
            return js_sys::Reflect::has(&window, &"PublicKeyCredential".into()).unwrap_or(false);
        }
    }
    false
}

/// Invokes `navigator.credentials.create(options)` in WASM and returns the JSON-serialized response.
#[cfg(target_arch = "wasm32")]
pub async fn webauthn_create_credential(options_json: &str) -> Result<String, String> {
    invoke_credentials_method("create", options_json).await
}

#[cfg(not(target_arch = "wasm32"))]
pub async fn webauthn_create_credential(_options_json: &str) -> Result<String, String> {
    Err("WebAuthn is only available in the browser.".into())
}

/// Invokes `navigator.credentials.get(options)` in WASM and returns the JSON-serialized assertion.
#[cfg(target_arch = "wasm32")]
pub async fn webauthn_get_credential(options_json: &str) -> Result<String, String> {
    invoke_credentials_method("get", options_json).await
}

#[cfg(not(target_arch = "wasm32"))]
pub async fn webauthn_get_credential(_options_json: &str) -> Result<String, String> {
    Err("WebAuthn is only available in the browser.".into())
}

#[cfg(target_arch = "wasm32")]
async fn invoke_credentials_method(method: &str, options_json: &str) -> Result<String, String> {
    use wasm_bindgen::JsCast;
    use wasm_bindgen_futures::JsFuture;

    let window = web_sys::window().ok_or_else(|| "Missing window object".to_string())?;
    if !js_sys::Reflect::has(&window, &"PublicKeyCredential".into()).unwrap_or(false) {
        return Err("WebAuthn is not supported in this browser".into());
    }
    let creds = window.navigator().credentials();
    let opts = js_sys::JSON::parse(options_json)
        .map_err(|_| "Invalid WebAuthn options JSON".to_string())?;
    let func = js_sys::Reflect::get(&creds, &method.into())
        .map_err(|_| format!("credentials.{method} not found"))?
        .dyn_into::<js_sys::Function>()
        .map_err(|_| format!("credentials.{method} is not callable"))?;
    let promise = func
        .call1(&creds, &opts)
        .map_err(|e| format!("credentials.{method} failed: {:?}", e))?
        .dyn_into::<js_sys::Promise>()
        .map_err(|_| format!("credentials.{method} did not return a Promise"))?;
    let result = JsFuture::from(promise)
        .await
        .map_err(|e| format!("WebAuthn {method} rejected: {:?}", e))?;
    if let Ok(to_json) = js_sys::Reflect::get(&result, &"toJSON".into())
        && let Ok(to_json_fn) = to_json.dyn_into::<js_sys::Function>()
        && let Ok(json_obj) = to_json_fn.call0(&result)
        && let Ok(str_val) = js_sys::JSON::stringify(&json_obj)
    {
        return str_val
            .as_string()
            .ok_or_else(|| "Failed to serialize WebAuthn credential".into());
    }
    js_sys::JSON::stringify(&result)
        .ok()
        .and_then(|s| s.as_string())
        .ok_or_else(|| "Failed to serialize WebAuthn credential".into())
}
