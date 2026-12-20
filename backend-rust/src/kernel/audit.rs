use crate::db::surreal::AppState;
use chrono::Utc;
use serde_json::Value;

/// Immutable structured audit record capturing who, role, IP, entity, and before/after JSON snapshots.
pub async fn record_immutable_audit(
    state: &AppState,
    actor: &str,
    role: &str,
    ip_addr: &str,
    entity_type: &str,
    entity_id: &str,
    action_fa: &str,
    action_en: &str,
    before_json: Option<Value>,
    after_json: Option<Value>,
    severity: &str,
) {
    let now = Utc::now().to_rfc3339();
    let audit_id = format!("AUD-{}", &uuid::Uuid::new_v4().simple().to_string()[..12]);
    let _ = state
        .db
        .query(
            "CREATE audit_logs CONTENT {
                id: $id,
                actor: $actor,
                role: $role,
                ip_addr: $ip,
                entity_type: $et,
                entity_id: $eid,
                action_fa: $afa,
                action_en: $aen,
                before_snapshot: $before,
                after_snapshot: $after,
                severity: $sev,
                created_at: $now
            };",
        )
        .bind(("id", audit_id))
        .bind(("actor", actor.to_string()))
        .bind(("role", role.to_string()))
        .bind(("ip", ip_addr.to_string()))
        .bind(("et", entity_type.to_string()))
        .bind(("eid", entity_id.to_string()))
        .bind(("afa", action_fa.to_string()))
        .bind(("aen", action_en.to_string()))
        .bind(("before", before_json.unwrap_or(Value::Null)))
        .bind(("after", after_json.unwrap_or(Value::Null)))
        .bind(("sev", severity.to_string()))
        .bind(("now", now))
        .await;
}
