use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use crate::settings::get_setting_bool;
use chrono::Utc;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum CommsChannel {
    KavenegarSms,
    SmsIr,
    BaleBot,
    TelegramBot,
    InternalThread,
}

impl CommsChannel {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::KavenegarSms => "kavenegar_sms",
            Self::SmsIr => "sms_ir",
            Self::BaleBot => "bale_bot",
            Self::TelegramBot => "telegram_bot",
            Self::InternalThread => "internal_thread",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct CommsMessage {
    pub msg_id: String,
    pub channel: String,
    pub recipient: String,
    pub target_ref: String,
    pub body: String,
    pub status: String, // "QUEUED" | "SKIPPED_DISABLED" | "SENT"
    pub created_by: String,
    pub created_at: String,
}

/// Queues a notification or internal `@mention` thread message without blocking the HTTP executor.
/// External SMS/Bot channels stay `SKIPPED_DISABLED` unless explicitly enabled in `system_settings`.
pub async fn enqueue_message(
    ctx: &OxideContext,
    actor: &UserRecord,
    channel: CommsChannel,
    recipient: &str,
    target_ref: &str,
    body: &str,
) -> ServiceResult<CommsMessage> {
    let body_trimmed = body.trim();
    if body_trimmed.is_empty() {
        return Err(ServiceError::BadRequest("Message body is required.".into()));
    }
    let status = match channel {
        CommsChannel::InternalThread => "QUEUED",
        CommsChannel::KavenegarSms | CommsChannel::SmsIr => {
            if get_setting_bool(ctx, "enable_sms_notifications", false) {
                "QUEUED"
            } else {
                "SKIPPED_DISABLED"
            }
        }
        CommsChannel::BaleBot | CommsChannel::TelegramBot => {
            if get_setting_bool(ctx, "enable_messenger_alerts", false) {
                "QUEUED"
            } else {
                "SKIPPED_DISABLED"
            }
        }
    };
    let msg_id = format!("MSG-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();

    ctx.db
        .inner
        .query(
            "CREATE comms_threads CONTENT {
                msg_id: $mid,
                channel: $ch,
                recipient: $rec,
                target_ref: $tref,
                body: $body,
                status: $st,
                created_by: $by,
                created_at: $now
            };",
        )
        .bind(("mid", msg_id.clone()))
        .bind(("ch", channel.as_str().to_string()))
        .bind(("rec", recipient.trim().to_string()))
        .bind(("tref", target_ref.trim().to_string()))
        .bind(("body", body_trimmed.to_string()))
        .bind(("st", status.to_string()))
        .bind(("by", actor.username.clone()))
        .bind(("now", now.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(CommsMessage {
        msg_id,
        channel: channel.as_str().to_string(),
        recipient: recipient.trim().to_string(),
        target_ref: target_ref.trim().to_string(),
        body: body_trimmed.to_string(),
        status: status.to_string(),
        created_by: actor.username.clone(),
        created_at: now,
    })
}

pub async fn list_thread(ctx: &OxideContext, target_ref: &str) -> ServiceResult<Vec<CommsMessage>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT msg_id, channel, recipient, target_ref, body, status, created_by, created_at \
             FROM comms_threads WHERE target_ref = $tref ORDER BY created_at DESC LIMIT 100;",
        )
        .bind(("tref", target_ref.trim().to_string()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}
