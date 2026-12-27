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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuditChainReport {
    pub total_rows: usize,
    pub chained_rows: usize,
    pub unhashed_rows: usize,
    pub ok: bool,
    pub broken_at_id: Option<String>,
}

/// Inspects persisted `audit_logs` in chronological order and verifies every SHA-256 hash-chained link.
/// Never returns `ok: true` if rows exist without `prev_hash`/`entry_hash`.
pub async fn verify_persisted_audit_chain(ctx: &OxideContext) -> ServiceResult<AuditChainReport> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, timestamp, actor_name, action_en, target, \
             prev_hash, entry_hash FROM audit_logs ORDER BY timestamp ASC LIMIT 5000;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    let rows: Vec<serde_json::Value> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let total_rows = rows.len();
    let mut chain = Vec::new();
    let mut unhashed_rows = 0usize;
    for r in rows {
        let (Some(prev_hash), Some(entry_hash)) = (
            r.get("prev_hash").and_then(|v| v.as_str()),
            r.get("entry_hash").and_then(|v| v.as_str()),
        ) else {
            unhashed_rows += 1;
            continue;
        };
        if prev_hash.is_empty() || entry_hash.is_empty() {
            unhashed_rows += 1;
            continue;
        }
        chain.push(ChainedAuditRecord {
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
            prev_hash: prev_hash.to_string(),
            entry_hash: entry_hash.to_string(),
        });
    }
    let chained_rows = chain.len();
    match verify_hash_chain(&chain) {
        Ok(()) => Ok(AuditChainReport {
            total_rows,
            chained_rows,
            unhashed_rows,
            ok: unhashed_rows == 0,
            broken_at_id: None,
        }),
        Err(bad_id) => Ok(AuditChainReport {
            total_rows,
            chained_rows,
            unhashed_rows,
            ok: false,
            broken_at_id: Some(bad_id),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hash_chain_detects_tampered_record() {
        let h1 = compute_chain_hash("GENESIS", "a1", "t1", "Faez", "Post GL", "JE-1");
        let h2 = compute_chain_hash(&h1, "a2", "t2", "Karen", "Triage", "WO-1");
        let mut chain = vec![
            ChainedAuditRecord {
                id: "a1".into(),
                timestamp: "t1".into(),
                actor_name: "Faez".into(),
                action_en: "Post GL".into(),
                target: "JE-1".into(),
                prev_hash: "GENESIS".into(),
                entry_hash: h1,
            },
            ChainedAuditRecord {
                id: "a2".into(),
                timestamp: "t2".into(),
                actor_name: "Karen".into(),
                action_en: "Triage".into(),
                target: "WO-1".into(),
                prev_hash: compute_chain_hash("GENESIS", "a1", "t1", "Faez", "Post GL", "JE-1"),
                entry_hash: h2,
            },
        ];
        assert!(verify_hash_chain(&chain).is_ok());
        chain[1].target = "WO-999".into();
        assert_eq!(verify_hash_chain(&chain), Err("a2".to_string()));
    }
}
