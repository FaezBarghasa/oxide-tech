use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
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
            timestamp: r
                .get("timestamp")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .into(),
            actor_name: r
                .get("actor_name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .into(),
            actor_role: r
                .get("actor_role")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .into(),
            action_fa: r
                .get("action_fa")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .into(),
            action_en: r
                .get("action_en")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .into(),
            target: r
                .get("target")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .into(),
            severity: r
                .get("severity")
                .and_then(|v| v.as_str())
                .unwrap_or("info")
                .into(),
        })
        .collect())
}

/// Deterministic SHA-256 link for tamper-evident audit log hash chains (Phase 22).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChainedAuditRecord {
    pub id: String,
    pub timestamp: String,
    pub actor_name: String,
    pub action_en: String,
    pub target: String,
    pub prev_hash: String,
    pub entry_hash: String,
}

pub fn compute_chain_hash(
    prev_hash: &str,
    id: &str,
    timestamp: &str,
    actor_name: &str,
    action_en: &str,
    target: &str,
) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    for field in [prev_hash, id, timestamp, actor_name, action_en, target] {
        hasher.update(field.as_bytes());
        hasher.update(b"|");
    }
    hex::encode(hasher.finalize())
}

/// Verifies every link in a sequential `audit_logs` hash chain.
/// Returns `Err(record_id)` on the first tampered or broken link.
pub fn verify_hash_chain(chain: &[ChainedAuditRecord]) -> Result<(), String> {
    let mut expected_prev = "GENESIS".to_string();
    for rec in chain {
        if rec.prev_hash != expected_prev {
            return Err(rec.id.clone());
        }
        let recomputed = compute_chain_hash(
            &rec.prev_hash,
            &rec.id,
            &rec.timestamp,
            &rec.actor_name,
            &rec.action_en,
            &rec.target,
        );
        if rec.entry_hash != recomputed {
            return Err(rec.id.clone());
        }
        expected_prev = rec.entry_hash.clone();
    }
    Ok(())
}
