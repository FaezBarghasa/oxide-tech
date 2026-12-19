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
