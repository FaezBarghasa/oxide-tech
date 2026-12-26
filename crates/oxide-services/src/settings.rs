use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_db::{SystemSettingRecord, UserRecord};

/// List all `system_settings` records sorted by category and key (reads from in-memory cache).
pub fn list_settings(ctx: &OxideContext) -> Vec<SystemSettingRecord> {
    let mut rows: Vec<SystemSettingRecord> = ctx
        .settings_cache
        .iter()
        .map(|entry| entry.value().clone())
        .collect();
    rows.sort_by(|a, b| a.category.cmp(&b.category).then_with(|| a.key.cmp(&b.key)));
    rows
}

/// Get raw string value of a setting from the in-memory cache.
pub fn get_setting(ctx: &OxideContext, key: &str) -> Option<String> {
    ctx.settings_cache.get(key).map(|v| v.value.clone())
}

/// Read a boolean setting with a safe default (e.g. `require_sms_verification = false`).
pub fn get_setting_bool(ctx: &OxideContext, key: &str, default: bool) -> bool {
    match get_setting(ctx, key).as_deref() {
        Some("true" | "1" | "yes" | "on") => true,
        Some("false" | "0" | "no" | "off") => false,
        _ => default,
    }
}

/// Read an integer setting with a safe default (e.g. SLA days, strike limit, prepayment %).
pub fn get_setting_i64(ctx: &OxideContext, key: &str, default: i64) -> i64 {
    get_setting(ctx, key)
        .and_then(|v| v.trim().parse::<i64>().ok())
        .unwrap_or(default)
}

/// Update a `system_settings` key (strictly `super_admin` only), refresh cache, and record audit.
pub async fn update_setting(
    ctx: &OxideContext,
    actor: &UserRecord,
    key: &str,
    value: &str,
) -> ServiceResult<SystemSettingRecord> {
    if actor.role != "super_admin" {
        return Err(ServiceError::Forbidden(
            "Only super_admin can modify system settings.".into(),
        ));
    }
    let trimmed_key = key.trim();
    if trimmed_key.is_empty() {
        return Err(ServiceError::BadRequest(
            "Setting key must not be empty.".into(),
        ));
    }
    let now = Utc::now().to_rfc3339();
    let mut res = ctx
        .db
        .inner
        .query(
            "UPDATE system_settings SET value = $val, updated_by = $actor, updated_at = $ts \
             WHERE key = $key \
             RETURN key, value, value_type, category, label_fa, label_en, updated_by, updated_at;",
        )
        .bind(("key", trimmed_key.to_string()))
        .bind(("val", value.trim().to_string()))
        .bind(("actor", actor.username.clone()))
        .bind(("ts", now))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    let updated: Vec<SystemSettingRecord> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let record = updated
        .into_iter()
        .next()
        .ok_or_else(|| ServiceError::NotFound(format!("Setting '{trimmed_key}' not found.")))?;

    ctx.settings_cache
        .insert(record.key.clone(), record.clone());
    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "تغییر تنظیمات سامانه",
        &format!("Updated setting {} = {}", record.key, record.value),
        &record.key,
        "warning",
    )
    .await;
    Ok(record)
}
