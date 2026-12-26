use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::{DateTime, Utc};
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct AttendanceRecord {
    pub log_id: String,
    pub user_id: String,
    pub check_in_at: String,
    pub check_out_at: Option<String>,
    pub worked_minutes: i64,
    pub method: String, // "password" | "webauthn"
}

pub async fn check_in(
    ctx: &OxideContext,
    actor: &UserRecord,
    method: &str,
) -> ServiceResult<AttendanceRecord> {
    let log_id = format!(
        "ATT-{}",
        Uuid::new_v4().simple().to_string()[..8].to_uppercase()
    );
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE attendance_logs CONTENT {
                log_id: $lid,
                user_id: $uid,
                check_in_at: $now,
                check_out_at: NONE,
                worked_minutes: 0,
                method: $m
            };",
        )
        .bind(("lid", log_id.clone()))
        .bind(("uid", actor.id.clone()))
        .bind(("now", now.clone()))
        .bind(("m", method.trim().to_string()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(AttendanceRecord {
        log_id,
        user_id: actor.id.clone(),
        check_in_at: now,
        check_out_at: None,
        worked_minutes: 0,
        method: method.trim().to_string(),
    })
}

pub async fn check_out(
    ctx: &OxideContext,
    actor: &UserRecord,
    log_id: &str,
    now_override: Option<DateTime<Utc>>,
) -> ServiceResult<AttendanceRecord> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT log_id, user_id, check_in_at, check_out_at, worked_minutes, method \
             FROM attendance_logs WHERE log_id = $lid AND user_id = $uid LIMIT 1;",
        )
        .bind(("lid", log_id.trim().to_string()))
        .bind(("uid", actor.id.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<AttendanceRecord> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let Some(mut rec) = rows.into_iter().next() else {
        return Err(ServiceError::NotFound(format!(
            "Attendance log '{log_id}' not found."
        )));
    };
    let end = now_override.unwrap_or_else(Utc::now);
    let start = DateTime::parse_from_rfc3339(&rec.check_in_at)
        .map(|d| d.with_timezone(&Utc))
        .unwrap_or(end);
    let mins = (end - start).num_minutes().max(0);
    let end_s = end.to_rfc3339();

    ctx.db
        .inner
        .query(
            "UPDATE attendance_logs SET check_out_at = $end, worked_minutes = $mins \
             WHERE log_id = $lid AND user_id = $uid;",
        )
        .bind(("end", end_s.clone()))
        .bind(("mins", mins))
        .bind(("lid", log_id.trim().to_string()))
        .bind(("uid", actor.id.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    rec.check_out_at = Some(end_s);
    rec.worked_minutes = mins;
    Ok(rec)
}
