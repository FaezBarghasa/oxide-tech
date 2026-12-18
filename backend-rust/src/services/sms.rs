use crate::db::surreal::AppState;
use crate::security::is_allowed_external_https_url;
use serde::Serialize;
use serde_json::json;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OmnichannelDispatchResult {
    pub channel: String,
    pub delivered: bool,
    pub sandbox_mode: bool,
    pub provider_message: String,
}

pub async fn dispatch_omnichannel_alert(
    state: &AppState,
    channel: &str,
    recipient: &str,
    message_fa: &str,
    message_en: &str,
    event_type: &str,
) -> OmnichannelDispatchResult {
    let cfg = state.resolve_integration_config();
    let combined = format!("{}\n{}", message_fa, message_en);

    match channel {
        "SMS" => {
            if cfg.sms_provider_url.is_empty() || cfg.sms_api_key.is_empty() {
                return OmnichannelDispatchResult {
                    channel: "SMS".into(),
                    delivered: false,
                    sandbox_mode: true,
                    provider_message: "SMS gateway running in sandbox mode (configure SMS_PROVIDER_URL & SMS_API_KEY in Admin Dashboard or env).".into(),
                };
            }
            if !is_allowed_external_https_url(&cfg.sms_provider_url) {
                return OmnichannelDispatchResult {
                    channel: "SMS".into(),
                    delivered: false,
                    sandbox_mode: true,
                    provider_message: "Blocked non-HTTPS or private SMS_PROVIDER_URL.".into(),
                };
            }
            let res = state
                .http_client
                .post(&cfg.sms_provider_url)
                .header("Authorization", format!("Bearer {}", cfg.sms_api_key))
                .header("X-API-Key", &cfg.sms_api_key)
                .json(&json!({
                    "to": recipient,
                    "receptor": recipient,
                    "sender": cfg.sms_sender,
                    "message": message_fa,
                    "eventType": event_type,
                }))
                .send()
                .await;
            match res {
                Ok(r) if r.status().is_success() => OmnichannelDispatchResult {
                    channel: "SMS".into(),
                    delivered: true,
                    sandbox_mode: false,
                    provider_message: "Dispatched via SMS gateway.".into(),
                },
                Ok(r) => OmnichannelDispatchResult {
                    channel: "SMS".into(),
                    delivered: false,
                    sandbox_mode: false,
                    provider_message: format!("SMS gateway HTTP {}", r.status().as_u16()),
                },
                Err(e) => OmnichannelDispatchResult {
                    channel: "SMS".into(),
                    delivered: false,
                    sandbox_mode: false,
                    provider_message: format!("SMS network error: {}", e),
                },
            }
        }
        "TELEGRAM" => {
            let chat_id = if cfg.telegram_chat_id.is_empty() {
                recipient.to_string()
            } else {
                cfg.telegram_chat_id.clone()
            };
            if cfg.telegram_bot_token.is_empty() || chat_id.is_empty() {
                return OmnichannelDispatchResult {
                    channel: "TELEGRAM".into(),
                    delivered: false,
                    sandbox_mode: true,
                    provider_message: "Telegram Bot sandbox (set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID).".into(),
                };
            }
            if !cfg
                .telegram_bot_token
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '_' | '-'))
            {
                return OmnichannelDispatchResult {
                    channel: "TELEGRAM".into(),
                    delivered: false,
                    sandbox_mode: true,
                    provider_message: "Blocked invalid TELEGRAM_BOT_TOKEN format.".into(),
                };
            }
            let endpoint = format!(
                "https://api.telegram.org/bot{}/sendMessage",
                cfg.telegram_bot_token
            );
            let res = state
                .http_client
                .post(&endpoint)
                .json(&json!({ "chat_id": chat_id, "text": combined }))
                .send()
                .await;
            match res {
                Ok(r) if r.status().is_success() => OmnichannelDispatchResult {
                    channel: "TELEGRAM".into(),
                    delivered: true,
                    sandbox_mode: false,
                    provider_message: "Dispatched via Telegram Bot API.".into(),
                },
                Ok(r) => OmnichannelDispatchResult {
                    channel: "TELEGRAM".into(),
                    delivered: false,
                    sandbox_mode: false,
                    provider_message: format!("Telegram HTTP {}", r.status().as_u16()),
                },
                Err(e) => OmnichannelDispatchResult {
                    channel: "TELEGRAM".into(),
                    delivered: false,
                    sandbox_mode: false,
                    provider_message: format!("Telegram network error: {}", e),
                },
            }
        }
        "BALE" | "WHATSAPP" => {
            let webhook_url = if channel == "BALE" {
                &cfg.bale_webhook_url
            } else {
                &cfg.whatsapp_webhook_url
            };
            if webhook_url.is_empty() {
                return OmnichannelDispatchResult {
                    channel: channel.into(),
                    delivered: false,
                    sandbox_mode: true,
                    provider_message: format!(
                        "{} webhook sandbox (set {}_WEBHOOK_URL).",
                        channel, channel
                    ),
                };
            }
            if !is_allowed_external_https_url(webhook_url) {
                return OmnichannelDispatchResult {
                    channel: channel.into(),
                    delivered: false,
                    sandbox_mode: true,
                    provider_message: format!(
                        "Blocked invalid {}_WEBHOOK_URL (external HTTPS required).",
                        channel
                    ),
                };
            }
            let res = state
                .http_client
                .post(webhook_url)
                .json(&json!({
                    "recipient": recipient,
                    "eventType": event_type,
                    "text": combined,
                }))
                .send()
                .await;
            match res {
                Ok(r) if r.status().is_success() => OmnichannelDispatchResult {
                    channel: channel.into(),
                    delivered: true,
                    sandbox_mode: false,
                    provider_message: format!("Dispatched via {} webhook.", channel),
                },
                Ok(r) => OmnichannelDispatchResult {
                    channel: channel.into(),
                    delivered: false,
                    sandbox_mode: false,
                    provider_message: format!("{} HTTP {}", channel, r.status().as_u16()),
                },
                Err(e) => OmnichannelDispatchResult {
                    channel: channel.into(),
                    delivered: false,
                    sandbox_mode: false,
                    provider_message: format!("{} webhook error: {}", channel, e),
                },
            }
        }
        _ => OmnichannelDispatchResult {
            channel: channel.into(),
            delivered: false,
            sandbox_mode: true,
            provider_message: "Unsupported channel".into(),
        },
    }
}
