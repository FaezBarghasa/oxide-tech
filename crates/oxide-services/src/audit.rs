use crate::error::{ServiceError, ServiceResult};
use crate::OxideContext;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEntry {
    pub id: String,
    pub timestamp: String,
    pub actor_name: String,
    pub actor_role: String,
    pub action_fa: String,
    pub action_en: String,
    pub target: String,
    pub severity: String,
}

/// Read recent append-only `audit_logs` rows (always projecting `type::string(id) AS id`).
pub async fn list_recent(ctx: &OxideContext, limit: usize) -> ServiceResult<Vec<AuditEntry>> {
    let clamped = limit.clamp(1, 200);
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, timestamp, actor_name, actor_role, \
             action_fa, action_en, target, severity \
             FROM audit_logs ORDER BY timestamp DESC LIMIT $lim;",
        )
        .bind(("lim", clamped))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    let rows: Vec<serde_json::Value> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(rows
        .into_iter()
        .map(|r| AuditEntry {
            id: r.get("id").and_then(|v| v.as_str()).unwrap_or("").into(),
            timestamp: r.get("timestamp").and_then(|v| v.as_str()).unwrap_or("").into(),
            actor_name: r.get("actor_name").and_then(|v| v.as_str()).unwrap_or("").into(),
            actor_role: r.get("actor_role").and_then(|v| v.as_str()).unwrap_or("").into(),
            action_fa: r.get("action_fa").and_then(|v| v.as_str()).unwrap_or("").into(),
            action_en: r.get("action_en").and_then(|v| v.as_str()).unwrap_or("").into(),
            target: r.get("target").and_then(|v| v.as_str()).unwrap_or("").into(),
            severity: r
                .get("severity")
                .and_then(|v| v.as_str())
                .unwrap_or("info")
                .into(),
        })
        .collect())
}
