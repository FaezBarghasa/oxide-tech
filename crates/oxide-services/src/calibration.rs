use crate::OxideContext;
use crate::auth::require_permission;
use crate::error::{ServiceError, ServiceResult};
use chrono::NaiveDate;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct CalibrationRecord {
    pub cal_id: String,
    pub tool_code: String,
    pub tool_name: String,
    pub workstation: String,
    pub last_calibrated_on: String, // YYYY-MM-DD
    pub next_due_on: String,        // YYYY-MM-DD
    pub status: String,             // "OK" | "OVERDUE"
}

pub async fn record_calibration(
    ctx: &OxideContext,
    actor: &UserRecord,
    tool_code: &str,
    tool_name: &str,
    workstation: &str,
    last_calibrated_on: &str,
    next_due_on: &str,
) -> ServiceResult<CalibrationRecord> {
    require_permission(actor, "inventory:manage")?;
    let _ = NaiveDate::parse_from_str(last_calibrated_on.trim(), "%Y-%m-%d")
        .map_err(|_| ServiceError::BadRequest("last_calibrated_on must be YYYY-MM-DD.".into()))?;
    let _ = NaiveDate::parse_from_str(next_due_on.trim(), "%Y-%m-%d")
        .map_err(|_| ServiceError::BadRequest("next_due_on must be YYYY-MM-DD.".into()))?;

    let cal_id = format!(
        "CAL-{}",
        Uuid::new_v4().simple().to_string()[..8].to_uppercase()
    );
    ctx.db
        .inner
        .query(
            "CREATE equipment_calibrations CONTENT {
                cal_id: $cid,
                tool_code: $code,
                tool_name: $name,
                workstation: $ws,
                last_calibrated_on: $last,
                next_due_on: $due,
                status: 'OK'
            };",
        )
        .bind(("cid", cal_id.clone()))
        .bind(("code", tool_code.trim().to_string()))
        .bind(("name", tool_name.trim().to_string()))
        .bind(("ws", workstation.trim().to_string()))
        .bind(("last", last_calibrated_on.trim().to_string()))
        .bind(("due", next_due_on.trim().to_string()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(CalibrationRecord {
        cal_id,
        tool_code: tool_code.trim().to_string(),
        tool_name: tool_name.trim().to_string(),
        workstation: workstation.trim().to_string(),
        last_calibrated_on: last_calibrated_on.trim().to_string(),
        next_due_on: next_due_on.trim().to_string(),
        status: "OK".to_string(),
    })
}

pub async fn list_overdue_calibrations_today(
    ctx: &OxideContext,
) -> ServiceResult<Vec<CalibrationRecord>> {
    list_overdue_calibrations(ctx, chrono::Utc::now().date_naive()).await
}

pub async fn list_overdue_calibrations(
    ctx: &OxideContext,
    today: NaiveDate,
) -> ServiceResult<Vec<CalibrationRecord>> {
    let today_s = today.format("%Y-%m-%d").to_string();
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT cal_id, tool_code, tool_name, workstation, last_calibrated_on, \
             next_due_on, 'OVERDUE' AS status \
             FROM equipment_calibrations WHERE next_due_on < $today \
             ORDER BY next_due_on ASC LIMIT 100;",
        )
        .bind(("today", today_s))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}
