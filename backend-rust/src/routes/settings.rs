use crate::db::surreal::{AppState, SystemSettingRecord};
use crate::routes::auth::AuthUser;
use crate::security::{
    is_allowed_external_https_url, is_safe_backup_remote_target, is_valid_telegram_chat_id,
    mask_secret_preview,
};
use actix_web::{get, patch, web, HttpRequest, HttpResponse};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::env;
use std::sync::Arc;
use std::time::Duration as StdDuration;

fn optional_env_key(setting_key: &str) -> Option<&'static str> {
    match setting_key {
        "sms_provider_url" => Some("SMS_PROVIDER_URL"),
        "sms_api_key" => Some("SMS_API_KEY"),
        "sms_sender" => Some("SMS_SENDER"),
        "bale_webhook_url" => Some("BALE_WEBHOOK_URL"),
        "telegram_bot_token" => Some("TELEGRAM_BOT_TOKEN"),
        "telegram_chat_id" => Some("TELEGRAM_CHAT_ID"),
        "whatsapp_webhook_url" => Some("WHATSAPP_WEBHOOK_URL"),
        "backup_encryption_passphrase" => Some("BACKUP_ENCRYPTION_PASSPHRASE"),
        "backup_remote_target" => Some("BACKUP_REMOTE_TARGET"),
        _ => None,
    }
}

fn serialize_setting_for_admin(r: &SystemSettingRecord) -> Value {
    let env_key = optional_env_key(&r.key);
    let is_optional = env_key.is_some();
    let is_secret = r.value_type == "secret";
    let db_val = r.value.trim();
    let env_val = env_key
        .and_then(|k| env::var(k).ok())
        .map(|v| v.trim().to_string())
        .unwrap_or_default();

    let effective_val = if !db_val.is_empty() {
        db_val
    } else {
        env_val.as_str()
    };
    let source = if !db_val.is_empty() {
        "db"
    } else if !env_val.is_empty() {
        "env"
    } else {
        "unset"
    };

    json!({
        "key": r.key,
        "value": if is_secret { "" } else { &r.value },
        "valueType": r.value_type,
        "category": r.category,
        "labelFa": r.label_fa,
        "labelEn": r.label_en,
        "optional": is_optional,
        "isSecret": is_secret,
        "hasValue": !effective_val.is_empty(),
        "maskedPreview": if is_secret { mask_secret_preview(effective_val) } else { None },
        "source": if is_optional { Some(source) } else { None },
        "envKey": env_key,
        "updatedBy": r.updated_by,
        "updatedAt": r.updated_at,
    })
}

fn build_readiness(state: &AppState) -> (bool, Value) {
    let cfg = state.resolve_integration_config();
    let sms_ready = !cfg.sms_provider_url.is_empty() && !cfg.sms_api_key.is_empty();
    let channels = json!({
        "SMS": sms_ready,
        "BALE": !cfg.bale_webhook_url.is_empty(),
        "TELEGRAM": !cfg.telegram_bot_token.is_empty() && !cfg.telegram_chat_id.is_empty(),
        "WHATSAPP": !cfg.whatsapp_webhook_url.is_empty(),
        "BACKUP_ENCRYPTED": !cfg.backup_encryption_passphrase.is_empty(),
        "BACKUP_REMOTE": !cfg.backup_remote_target.is_empty(),
    });
    (sms_ready, channels)
}

fn sorted_settings(state: &AppState) -> Vec<SystemSettingRecord> {
    let mut rows: Vec<SystemSettingRecord> = state
        .settings_cache
        .iter()
        .map(|entry| entry.value().clone())
        .collect();
    rows.sort_by(|a, b| a.category.cmp(&b.category).then(a.key.cmp(&b.key)));
    rows
}

#[get("/settings/public")]
pub async fn get_public_settings(req: HttpRequest, state: web::Data<Arc<AppState>>) -> HttpResponse {
    if let Some(hit) = state.try_serve_cached(&req, "settings:public") {
        return hit;
    }
    let (sms_ready, _) = build_readiness(&state);
    state.store_and_serve_json(
        &req,
        "settings:public".into(),
        &json!({
            "requireSmsVerification": state.get_setting_bool("require_sms_verification", false),
            "allowWebAuthnBiometrics": state.get_setting_bool("allow_webauthn_biometrics", true),
            "smsGatewayConfigured": sms_ready,
            "monthlyMtsBufferTarget": state.get_setting_f64("monthly_mts_buffer_target", 100.0),
            "qualityStrikeLimit": state.get_setting_f64("quality_strike_limit", 3.0),
            "strikePenaltyRateIrr": state.get_setting_f64("strike_penalty_rate_irr", 0.0),
            "enableLotQrStickers": state.get_setting_bool("enable_lot_qr_stickers", false),
            "defaultPrepaymentPct": state.get_setting_f64("default_prepayment_pct", 50.0),
            "prepaymentDeadlineDays": state.get_setting_f64("prepayment_deadline_days", 5.0),
            "deliveryGraceHoldDays": state.get_setting_f64("delivery_grace_hold_days", 10.0),
            "defaultTaxPct": state.get_setting_f64("default_tax_pct", 0.0),
            "defaultInflationBufferPct": state.get_setting_f64("default_inflation_buffer_pct", 15.0),
            "defaultCurrencyDisplay": state.get_setting("default_currency_display", "TOMAN"),
            "jalaliHolidays": state.get_setting("jalali_holidays", "1405/01/01,1405/01/02,1405/01/03,1405/01/04"),
        }),
        StdDuration::from_secs(30),
    )
}

#[get("/settings")]
pub async fn get_admin_settings(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("users:manage") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "settings:admin") {
        return hit;
    }
    let (sms_ready, channels) = build_readiness(&state);
    let rows = sorted_settings(&state);
    state.store_and_serve_json(
        &req,
        "settings:admin".into(),
        &json!({
            "smsGatewayConfigured": sms_ready,
            "channels": channels,
            "settings": rows.iter().map(serialize_setting_for_admin).collect::<Vec<_>>(),
        }),
        StdDuration::from_secs(30),
    )
}

#[derive(Deserialize)]
pub struct PatchSettingsBody {
    pub updates: HashMap<String, Value>,
}

#[patch("/settings")]
pub async fn patch_admin_settings(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<PatchSettingsBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("users:manage") {
        return resp;
    }

    let mut validated: Vec<(String, String, String, bool)> = Vec::new();

    for (key, raw_val) in &body.updates {
        let Some(meta_ref) = state.settings_cache.get(key) else {
            continue;
        };
        let meta = meta_ref.value().clone();
        let is_optional = optional_env_key(key).is_some();
        let is_secret = meta.value_type == "secret";

        let raw_str = match raw_val {
            Value::String(s) => s.clone(),
            Value::Bool(b) => b.to_string(),
            Value::Number(n) => n.to_string(),
            Value::Null => String::new(),
            _ => continue,
        };

        let next_str = match meta.value_type.as_str() {
            "boolean" => {
                let low = raw_str.trim().to_ascii_lowercase();
                if low == "true" || low == "1" {
                    "true".to_string()
                } else {
                    "false".to_string()
                }
            }
            "number" => {
                let Ok(num) = raw_str.trim().parse::<f64>() else {
                    return HttpResponse::BadRequest().json(json!({
                        "errorFa": format!("مقدار عددی برای «{}» نامعتبر است.", meta.label_fa),
                        "errorEn": format!("Invalid numeric value for {}.", meta.key),
                    }));
                };
                if !num.is_finite() || num < 0.0 {
                    return HttpResponse::BadRequest().json(json!({
                        "errorFa": format!("مقدار عددی برای «{}» نامعتبر است.", meta.label_fa),
                        "errorEn": format!("Invalid numeric value for {}.", meta.key),
                    }));
                }
                num.to_string()
            }
            "url" => {
                let cleaned: String = raw_str.trim().chars().take(512).collect();
                if !cleaned.is_empty() && !is_allowed_external_https_url(&cleaned) {
                    return HttpResponse::BadRequest().json(json!({
                        "errorFa": format!("آدرس «{}» باید یک آدرس معتبر HTTPS خارجی باشد.", meta.label_fa),
                        "errorEn": format!("{} must be a valid external HTTPS URL.", meta.key),
                    }));
                }
                cleaned
            }
            "secret" => raw_str
                .replace(['\r', '\n', '\0'], "")
                .trim()
                .chars()
                .take(512)
                .collect(),
            _ => {
                let max_len = if is_optional { 256 } else { 64 };
                let cleaned: String = raw_str
                    .replace(['\r', '\n', '\0'], "")
                    .trim()
                    .chars()
                    .take(max_len)
                    .collect();
                if cleaned.is_empty() && !is_optional {
                    continue;
                }
                if key == "backup_remote_target" && !is_safe_backup_remote_target(&cleaned) {
                    return HttpResponse::BadRequest().json(json!({
                        "errorFa": "فرمت مقصد بکاپ راه‌دور نامعتبر است.",
                        "errorEn": "Invalid backup_remote_target format (shell metacharacters blocked).",
                    }));
                }
                if key == "telegram_chat_id" && !is_valid_telegram_chat_id(&cleaned) {
                    return HttpResponse::BadRequest().json(json!({
                        "errorFa": "شناسه چت تلگرام نامعتبر است.",
                        "errorEn": "Invalid telegram_chat_id format.",
                    }));
                }
                cleaned
            }
        };

        if next_str != meta.value {
            validated.push((key.clone(), next_str, meta.value, is_secret));
        }
    }

    let now = Utc::now().to_rfc3339();
    let mut before_map = Map::new();
    let mut after_map = Map::new();
    let mut changed_keys = Vec::new();

    if !validated.is_empty() {
        // Batch all updates into a SINGLE atomic SurrealQL transaction (eliminates N sequential round-trips)
        let mut sql = String::from("BEGIN TRANSACTION;\n");
        let mut batch_items: Vec<Value> = Vec::with_capacity(validated.len());
        for (key, next_val, prev_val, is_secret) in &validated {
            batch_items.push(json!({ "key": key, "value": next_val }));

            let b_str = if *is_secret {
                if prev_val.is_empty() { "[EMPTY]" } else { "[REDACTED]" }
            } else {
                prev_val.as_str()
            };
            let a_str = if *is_secret {
                if next_val.is_empty() { "[CLEARED]" } else { "[REDACTED]" }
            } else {
                next_val.as_str()
            };
            before_map.insert(key.clone(), Value::String(b_str.to_string()));
            after_map.insert(key.clone(), Value::String(a_str.to_string()));
            changed_keys.push(key.clone());
        }
        sql.push_str(
            "FOR $item IN $items {
                 UPDATE system_settings SET value = $item.value, updated_by = $actor, updated_at = $now WHERE key = $item.key;
             };
             COMMIT TRANSACTION;",
        );

        let _ = state
            .db
            .query(sql)
            .bind(("items", batch_items))
            .bind(("actor", auth.user.full_name_en.clone()))
            .bind(("now", now.clone()))
            .await;

        // Update in-memory settings_cache directly (avoids full-table reload scan)
        for (key, next_val, _, _) in &validated {
            if let Some(mut entry) = state.settings_cache.get_mut(key) {
                entry.value = next_val.clone();
                entry.updated_by = Some(auth.user.full_name_en.clone());
                entry.updated_at = now.clone();
            }
        }
    }

    state.bump_generation();

    if !changed_keys.is_empty() {
        let summary = changed_keys.join(", ");
        let diff_json = serde_json::to_string(&json!({
            "before": before_map,
            "after": after_map,
        }))
        .ok();
        state
            .record_audit(
                &auth.user.full_name_en,
                &auth.user.role,
                &format!("به‌روزرسانی {} تنظیم سیستمی ({})", changed_keys.len(), summary),
                &format!("Updated {} system setting(s): {}", changed_keys.len(), summary),
                "system_settings",
                "warning",
                diff_json,
            )
            .await;
        state.emit_event(
            "system:settings_updated",
            "system_settings",
            &auth.user.full_name_en,
            &summary,
        );
    }

    let (sms_ready, channels) = build_readiness(&state);
    let rows = sorted_settings(&state);
    HttpResponse::Ok().json(json!({
        "ok": true,
        "changedCount": changed_keys.len(),
        "smsGatewayConfigured": sms_ready,
        "channels": channels,
        "settings": rows.iter().map(serialize_setting_for_admin).collect::<Vec<_>>(),
    }))
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(get_public_settings)
        .service(get_admin_settings)
        .service(patch_admin_settings);
}

