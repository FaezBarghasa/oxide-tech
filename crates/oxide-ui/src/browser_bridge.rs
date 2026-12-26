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
