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
/// Returns `Err` if browser `localStorage` is unavailable or quota is exceeded.
pub fn enqueue_stopwatch_event(ev: &QueuedStopwatchEvent) -> Result<(), String> {
    #[cfg(target_arch = "wasm32")]
    {
        let storage = web_sys::window()
            .and_then(|w| w.local_storage().ok().flatten())
            .ok_or_else(|| "Browser localStorage is unavailable.".to_string())?;
        let mut items = load_stopwatch_queue();
        if !items
            .iter()
            .any(|x| x.client_event_id == ev.client_event_id)
        {
            items.push(ev.clone());
            let json = serde_json::to_string(&items)
                .map_err(|e| format!("Failed to serialize offline queue: {e}"))?;
            storage.set_item(QUEUE_KEY, &json).map_err(|e| {
                format!("Failed to persist offline stopwatch event (quota?): {e:?}")
            })?;
        }
    }
    #[cfg(not(target_arch = "wasm32"))]
    let _ = ev;
    Ok(())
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

/// Typed WebAuthn assertion payload returned by `navigator.credentials.get(...)`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebAuthnAssertionPayload {
    pub credential_id: String,
    pub client_data_json_b64: String,
    pub authenticator_data_b64: String,
    pub signature_b64: String,
}

/// Typed WebAuthn registration payload returned by `navigator.credentials.create(...)`.
/// Uses `clientDataJSON` + CBOR `attestationObject` per W3C WebAuthn spec.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebAuthnRegistrationPayload {
    pub client_data_json_b64: String,
    pub attestation_object_b64: String,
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

#[cfg(target_arch = "wasm32")]
fn hex_to_bytes(hex_str: &str) -> Result<Vec<u8>, String> {
    let s = hex_str.trim();
    if !s.len().is_multiple_of(2) {
        return Err("Invalid hex length".into());
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).map_err(|_| "Invalid hex byte".into()))
        .collect()
}

#[cfg(target_arch = "wasm32")]
fn bytes_to_uint8_array(bytes: &[u8]) -> js_sys::Uint8Array {
    let arr = js_sys::Uint8Array::new_with_length(bytes.len() as u32);
    arr.copy_from(bytes);
    arr
}

#[cfg(target_arch = "wasm32")]
fn bytes_to_b64url(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity((bytes.len() * 4).div_ceil(3));
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 0x3F) as usize] as char);
        }
    }
    out
}

#[cfg(target_arch = "wasm32")]
fn read_array_buffer_b64url(obj: &wasm_bindgen::JsValue, key: &str) -> Result<String, String> {
    let val = js_sys::Reflect::get(obj, &key.into())
        .map_err(|_| format!("Missing WebAuthn field '{key}'"))?;
    let u8_arr = js_sys::Uint8Array::new(&val);
    let mut buf = vec![0u8; u8_arr.length() as usize];
    u8_arr.copy_to(&mut buf);
    Ok(bytes_to_b64url(&buf))
}

/// Invokes `navigator.credentials.create(...)` with a real `Uint8Array` `challenge` and `user.id`
/// (W3C WebAuthn BufferSource compliant) and returns base64url-encoded credential + COSE public key.
#[cfg(target_arch = "wasm32")]
pub async fn webauthn_create_credential(
    challenge_hex: &str,
    rp_id: &str,
    user_id: &str,
    username: &str,
) -> Result<WebAuthnRegistrationPayload, String> {
    use wasm_bindgen::JsCast;
    use wasm_bindgen_futures::JsFuture;

    let window = web_sys::window().ok_or_else(|| "Missing window object".to_string())?;
    let challenge_bytes = hex_to_bytes(challenge_hex)?;

    let pk = js_sys::Object::new();
    let _ = js_sys::Reflect::set(
        &pk,
        &"challenge".into(),
        &bytes_to_uint8_array(&challenge_bytes),
    );
    let rp = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&rp, &"id".into(), &rp_id.into());
    let _ = js_sys::Reflect::set(&rp, &"name".into(), &"Oxide-OS".into());
    let _ = js_sys::Reflect::set(&pk, &"rp".into(), &rp);

    let user = js_sys::Object::new();
    let _ = js_sys::Reflect::set(
        &user,
        &"id".into(),
        &bytes_to_uint8_array(user_id.as_bytes()),
    );
    let _ = js_sys::Reflect::set(&user, &"name".into(), &username.into());
    let _ = js_sys::Reflect::set(&user, &"displayName".into(), &username.into());
    let _ = js_sys::Reflect::set(&pk, &"user".into(), &user);

    let alg_es256 = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&alg_es256, &"type".into(), &"public-key".into());
    let _ = js_sys::Reflect::set(&alg_es256, &"alg".into(), &(-7i32).into());
    let params = js_sys::Array::of1(&alg_es256);
    let _ = js_sys::Reflect::set(&pk, &"pubKeyCredParams".into(), &params);

    let sel = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&sel, &"userVerification".into(), &"required".into());
    let _ = js_sys::Reflect::set(&pk, &"authenticatorSelection".into(), &sel);
    let _ = js_sys::Reflect::set(&pk, &"timeout".into(), &60000u32.into());

    let opts = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&opts, &"publicKey".into(), &pk);

    let creds = window.navigator().credentials();
    let func = js_sys::Reflect::get(&creds, &"create".into())
        .map_err(|_| "credentials.create not found".to_string())?
        .dyn_into::<js_sys::Function>()
        .map_err(|_| "credentials.create is not callable".to_string())?;
    let promise = func
        .call1(&creds, &opts)
        .map_err(|e| format!("credentials.create failed: {e:?}"))?
        .dyn_into::<js_sys::Promise>()
        .map_err(|_| "credentials.create did not return a Promise".to_string())?;
    let result = JsFuture::from(promise)
        .await
        .map_err(|e| format!("WebAuthn registration rejected: {e:?}"))?;

    let resp = js_sys::Reflect::get(&result, &"response".into())
        .map_err(|_| "Missing WebAuthn response".to_string())?;
    Ok(WebAuthnRegistrationPayload {
        client_data_json_b64: read_array_buffer_b64url(&resp, "clientDataJSON")?,
        attestation_object_b64: read_array_buffer_b64url(&resp, "attestationObject")?,
    })
}

#[cfg(not(target_arch = "wasm32"))]
pub async fn webauthn_create_credential(
    _challenge_hex: &str,
    _rp_id: &str,
    _user_id: &str,
    _username: &str,
) -> Result<WebAuthnRegistrationPayload, String> {
    Err("WebAuthn is only available in the browser.".into())
}

/// Invokes `navigator.credentials.get(...)` with a real `Uint8Array` `challenge`
/// (W3C WebAuthn BufferSource compliant) and base64url-encodes every response `ArrayBuffer`.
#[cfg(target_arch = "wasm32")]
pub async fn webauthn_get_credential(
    challenge_hex: &str,
    rp_id: &str,
) -> Result<WebAuthnAssertionPayload, String> {
    use wasm_bindgen::JsCast;
    use wasm_bindgen_futures::JsFuture;

    let window = web_sys::window().ok_or_else(|| "Missing window object".to_string())?;
    let challenge_bytes = hex_to_bytes(challenge_hex)?;

    let pk = js_sys::Object::new();
    let _ = js_sys::Reflect::set(
        &pk,
        &"challenge".into(),
        &bytes_to_uint8_array(&challenge_bytes),
    );
    let _ = js_sys::Reflect::set(&pk, &"rpId".into(), &rp_id.into());
    let _ = js_sys::Reflect::set(&pk, &"userVerification".into(), &"required".into());
    let _ = js_sys::Reflect::set(&pk, &"timeout".into(), &60000u32.into());

    let opts = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&opts, &"publicKey".into(), &pk);

    let creds = window.navigator().credentials();
    let func = js_sys::Reflect::get(&creds, &"get".into())
        .map_err(|_| "credentials.get not found".to_string())?
        .dyn_into::<js_sys::Function>()
        .map_err(|_| "credentials.get is not callable".to_string())?;
    let promise = func
        .call1(&creds, &opts)
        .map_err(|e| format!("credentials.get failed: {e:?}"))?
        .dyn_into::<js_sys::Promise>()
        .map_err(|_| "credentials.get did not return a Promise".to_string())?;
    let result = JsFuture::from(promise)
        .await
        .map_err(|e| format!("WebAuthn assertion rejected: {e:?}"))?;

    let credential_id = read_array_buffer_b64url(&result, "rawId")?;
    let resp = js_sys::Reflect::get(&result, &"response".into())
        .map_err(|_| "Missing WebAuthn assertion response".to_string())?;
    Ok(WebAuthnAssertionPayload {
        credential_id,
        client_data_json_b64: read_array_buffer_b64url(&resp, "clientDataJSON")?,
        authenticator_data_b64: read_array_buffer_b64url(&resp, "authenticatorData")?,
        signature_b64: read_array_buffer_b64url(&resp, "signature")?,
    })
}

#[cfg(not(target_arch = "wasm32"))]
pub async fn webauthn_get_credential(
    _challenge_hex: &str,
    _rp_id: &str,
) -> Result<WebAuthnAssertionPayload, String> {
    Err("WebAuthn is only available in the browser.".into())
}

/// Triggers a real browser file download for UTF-8-BOM CSV exports (`text/csv;charset=utf-8`).
#[cfg(target_arch = "wasm32")]
pub fn trigger_csv_download(filename: &str, content: &str) -> Result<(), String> {
    use wasm_bindgen::JsCast;

    let parts = js_sys::Array::new();
    parts.push(&wasm_bindgen::JsValue::from_str(content));
    let opts = web_sys::BlobPropertyBag::new();
    opts.set_type("text/csv;charset=utf-8");
    let blob = web_sys::Blob::new_with_str_sequence_and_options(&parts, &opts)
        .map_err(|e| format!("Failed to create CSV Blob: {e:?}"))?;
    let url = web_sys::Url::create_object_url_with_blob(&blob)
        .map_err(|e| format!("Failed to create object URL: {e:?}"))?;

    let window = web_sys::window().ok_or_else(|| "window unavailable".to_string())?;
    let doc = window
        .document()
        .ok_or_else(|| "document unavailable".to_string())?;
    let el = doc
        .create_element("a")
        .map_err(|e| format!("create_element failed: {e:?}"))?;
    let _ = el.set_attribute("href", &url);
    let _ = el.set_attribute("download", filename);
    let click_fn = js_sys::Reflect::get(&el, &"click".into())
        .map_err(|_| "anchor.click not found".to_string())?
        .dyn_into::<js_sys::Function>()
        .map_err(|_| "anchor.click is not callable".to_string())?;
    if let Some(body) = doc.body() {
        let _ = body.append_child(&el);
        let _ = click_fn.call0(&el);
        let _ = body.remove_child(&el);
    } else {
        let _ = click_fn.call0(&el);
    }
    let _ = web_sys::Url::revoke_object_url(&url);
    Ok(())
}

#[cfg(not(target_arch = "wasm32"))]
pub fn trigger_csv_download(_filename: &str, _content: &str) -> Result<(), String> {
    Ok(())
}
