use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use crate::settings::get_setting_i64;
use chrono::Utc;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TriageInput {
    pub workorder_id: String,
    pub worker_id: String,
    pub outcome: String, // "good" | "fixable" | "dead"
    pub qty: i64,
    pub spare_part_code: Option<String>,
    pub spare_part_qty: Option<i64>,
    pub fault_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TriageResult {
    pub outcome: String,
    pub qty: i64,
    pub destination: String,
    pub remaining_spare_qty: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StrikeRecord {
    pub id: String,
    pub worker_id: String,
    pub strike_number: i64,
    pub penalty_pending: bool,
    pub proposal_id: Option<String>,
    pub reason: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct StrikeProposal {
    pub id: String,
    pub worker_id: String,
    pub strike_number: i64,
    pub reason: String,
    pub fault_photo_url: String,
    pub status: String, // "PENDING" | "APPROVED" | "REJECTED"
    pub approved_by: Option<String>,
    pub created_at: String,
}

/// Post-test triage:
/// - `good` -> routes qty to `Finished Goods` / `Sub-Assembly`
/// - `fixable` -> atomically deducts spare parts from `stores_parts` (negative-stock locked)
/// - `dead` -> records scrap entry in `scrapped_items`
pub async fn record_triage(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: TriageInput,
) -> ServiceResult<TriageResult> {
    if input.qty <= 0 {
        return Err(ServiceError::BadRequest(
            "Triage quantity must be > 0.".into(),
        ));
    }
    let outcome = input.outcome.trim().to_ascii_lowercase();
    let now = Utc::now().to_rfc3339();
    let tid = format!("TRG-{}", &Uuid::new_v4().simple().to_string()[..10]);

    let (destination, remaining_spare_qty) = match outcome.as_str() {
        "good" => ("Finished Goods".to_string(), None),
        "fixable" => {
            let code = input
                .spare_part_code
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    ServiceError::BadRequest(
                        "spare_part_code is required for fixable triage.".into(),
                    )
                })?;
            let need = input.spare_part_qty.unwrap_or(1).max(1);
            let mut res = ctx
                .db
                .inner
                .query(
                    "UPDATE stores_parts SET stock_qty = stock_qty - $need \
                     WHERE part_code = $code AND stock_qty >= $need \
                     RETURN VALUE stock_qty;",
                )
                .bind(("code", code.to_string()))
                .bind(("need", need))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?;
            let updated: Vec<i64> = res
                .take(0)
                .map_err(|e| ServiceError::Internal(e.to_string()))?;
            let rem = updated.into_iter().next().ok_or_else(|| {
                ServiceError::Conflict(format!(
                    "Insufficient stock or unknown part '{code}' for rework."
                ))
            })?;
            ("Rework (Stores deducted)".to_string(), Some(rem))
        }
        "dead" => {
            ctx.db
                .inner
                .query(
                    "CREATE scrapped_items CONTENT {
                        id: $id, workorder_id: $wid, worker_id: $worker,
                        qty: $qty, note: $note, recorded_by: $actor, created_at: $ts
                    };",
                )
                .bind(("id", tid.clone()))
                .bind(("wid", input.workorder_id.clone()))
                .bind(("worker", input.worker_id.clone()))
                .bind(("qty", input.qty))
                .bind(("note", input.fault_note.clone().unwrap_or_default()))
                .bind(("actor", actor.username.clone()))
                .bind(("ts", now.clone()))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?;
            ("Scrapped Items".to_string(), None)
        }
        _ => {
            return Err(ServiceError::BadRequest(
                "Invalid triage outcome; expected good, fixable, or dead.".into(),
            ));
        }
    };

    ctx.db
        .inner
        .query(
            "CREATE mes_triage_logs CONTENT {
                id: $id, workorder_id: $wid, worker_id: $worker,
                outcome: $out, qty: $qty, destination: $dest,
                note: $note, actor: $actor, created_at: $ts
            };",
        )
        .bind(("id", tid))
        .bind(("wid", input.workorder_id.clone()))
        .bind(("worker", input.worker_id.clone()))
        .bind(("out", outcome.clone()))
        .bind(("qty", input.qty))
        .bind(("dest", destination.clone()))
        .bind(("note", input.fault_note.unwrap_or_default()))
        .bind(("actor", actor.username.clone()))
        .bind(("ts", now))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ثبت نتیجه تست نهایی",
        &format!(
            "Triage {} qty={} -> {}",
            input.workorder_id, input.qty, destination
        ),
        &input.workorder_id,
        if outcome == "dead" { "warning" } else { "info" },
    )
    .await;

    Ok(TriageResult {
        outcome,
        qty: input.qty,
        destination,
        remaining_spare_qty,
    })
}

/// 3-Strike Quality Rule:
/// - Strikes 1..=limit (default 3) record a warning only (zero wage deduction).
/// - Strike > limit creates a `PENDING` `quality_strike_proposals` entry requiring
///   manager approval (`super_admin` / `ops_manager`) and a fault photo URL.
pub async fn record_quality_strike(
    ctx: &OxideContext,
    actor: &UserRecord,
    worker_id: &str,
    reason: &str,
    fault_photo_url: Option<&str>,
) -> ServiceResult<StrikeRecord> {
    let worker = worker_id.trim();
    if worker.is_empty() || reason.trim().is_empty() {
        return Err(ServiceError::BadRequest(
            "worker_id and reason are required.".into(),
        ));
    }
    let limit = get_setting_i64(ctx, "quality_strike_limit", 3).max(1);
    let mut cnt_res = ctx
        .db
        .inner
        .query("SELECT count() AS c FROM worker_strikes WHERE worker_id = $wid GROUP ALL;")
        .bind(("wid", worker.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<serde_json::Value> = cnt_res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let prev = rows
        .first()
        .and_then(|v| v.get("c"))
        .and_then(|v| v.as_i64())
        .unwrap_or(0);
    let strike_number = prev + 1;
    let now = Utc::now().to_rfc3339();
    let sid = format!("STR-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let penalty_pending = strike_number > limit;

    let proposal_id = if penalty_pending {
        let photo = fault_photo_url
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                ServiceError::BadRequest(
                    "fault_photo_url is required when strike exceeds the warning limit.".into(),
                )
            })?;
        let pid = format!("QSP-{}", &Uuid::new_v4().simple().to_string()[..10]);
        ctx.db
            .inner
            .query(
                "CREATE quality_strike_proposals CONTENT {
                    id: $id, worker_id: $wid, strike_number: $num,
                    reason: $reason, fault_photo_url: $photo,
                    status: 'PENDING', approved_by: NONE, created_at: $ts
                };",
            )
            .bind(("id", pid.clone()))
            .bind(("wid", worker.to_string()))
            .bind(("num", strike_number))
            .bind(("reason", reason.trim().to_string()))
            .bind(("photo", photo.to_string()))
            .bind(("ts", now.clone()))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;

        // Auto-inject urgent approval alert into Faez/Monib/Operations Smart To-Do Hub
        let approvers_res = ctx
            .db
            .inner
            .query("SELECT VALUE type::string(id) FROM users WHERE role IN ['super_admin', 'ops_manager', 'operations'] AND status = 'active';")
            .await;
        if let Ok(mut res) = approvers_res
            && let Ok(uids) = res.take::<Vec<String>>(0)
        {
            let msg = format!("Strike #{strike_number} approval pending for {worker} ({pid})");
            for uid in uids {
                if let Err(e) = crate::todos::inject_factory_alert(ctx, &uid, &msg, true).await {
                    tracing::error!(approver_id = %uid, proposal_id = %pid, error = %e, "Failed to inject strike approval alert");
                }
            }
        }
        Some(pid)
    } else {
        None
    };

    ctx.db
        .inner
        .query(
            "CREATE worker_strikes CONTENT {
                id: $id, worker_id: $wid, strike_number: $num,
                penalty_pending: $pend, proposal_id: $pid,
                reason: $reason, recorded_by: $actor, created_at: $ts
            };",
        )
        .bind(("id", sid.clone()))
        .bind(("wid", worker.to_string()))
        .bind(("num", strike_number))
        .bind(("pend", penalty_pending))
        .bind(("pid", proposal_id.clone()))
        .bind(("reason", reason.trim().to_string()))
        .bind(("actor", actor.username.clone()))
        .bind(("ts", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ثبت خطای کیفی",
        &format!("Strike #{strike_number} for {worker} (penalty_pending={penalty_pending})"),
        worker,
        if penalty_pending { "warning" } else { "info" },
    )
    .await;

    Ok(StrikeRecord {
        id: sid,
        worker_id: worker.to_string(),
        strike_number,
        penalty_pending,
        proposal_id,
        reason: reason.trim().to_string(),
        created_at: now,
    })
}

/// Approve or reject a pending quality penalty proposal (`super_admin`, `ops_manager`, or `operations`).
/// Enforces conflict-of-interest lock: an operator can never approve a penalty targeting themselves.
pub async fn decide_strike_proposal(
    ctx: &OxideContext,
    actor: &UserRecord,
    proposal_id: &str,
    approve: bool,
) -> ServiceResult<StrikeProposal> {
    if !matches!(
        actor.role.as_str(),
        "super_admin" | "ops_manager" | "operations"
    ) {
        return Err(ServiceError::Forbidden(
            "Only super_admin, ops_manager, or operations can approve quality penalties.".into(),
        ));
    }
    let mut check_res = ctx
        .db
        .inner
        .query(
            "SELECT worker_id FROM quality_strike_proposals \
             WHERE (type::string(id) = $id OR id = type::record('quality_strike_proposals', $id) OR string::contains(type::string(id), $id)) AND status = 'PENDING' LIMIT 1;",
        )
        .bind(("id", proposal_id.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let target_rows: Vec<serde_json::Value> = check_res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if let Some(target_worker) = target_rows
        .first()
        .and_then(|v| v.get("worker_id"))
        .and_then(|v| v.as_str())
        && (target_worker == actor.id || target_worker.eq_ignore_ascii_case(&actor.username))
    {
        return Err(ServiceError::Forbidden(
            "Conflict of interest: cannot approve or reject your own quality penalty.".into(),
        ));
    }

    let next_status = if approve { "APPROVED" } else { "REJECTED" };
    let mut res = ctx
        .db
        .inner
        .query(
            "UPDATE quality_strike_proposals \
             SET status = $st, approved_by = $actor \
             WHERE (type::string(id) = $id OR id = type::record('quality_strike_proposals', $id) OR string::contains(type::string(id), $id)) AND status = 'PENDING' \
             RETURN type::string(id) AS id, worker_id, strike_number, reason, fault_photo_url, status, \
             (IF approved_by IS NULL THEN NONE ELSE approved_by END) AS approved_by, created_at;",
        )
        .bind(("id", proposal_id.trim().to_string()))
        .bind(("st", next_status))
        .bind(("actor", actor.username.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<StrikeProposal> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let prop = rows.into_iter().next().ok_or_else(|| {
        ServiceError::NotFound(format!(
            "Pending strike proposal '{proposal_id}' not found."
        ))
    })?;
    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "تعیین تکلیف جریمه کیفی",
        &format!("Quality proposal {proposal_id} -> {next_status}"),
        proposal_id,
        "warning",
    )
    .await;
    Ok(prop)
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct PieceworkAccrual {
    pub id: String,
    pub worker_id: String,
    pub workorder_id: String,
    pub qty_completed: i64,
    pub unit_rate_irr: i64,
    pub total_irr: i64,
    pub lot_qr_enabled: bool,
    pub created_at: String,
}

/// Immediate off-BOM piecework accrual into `Accrued Wages Payable - OX` with strict integer `Rial(i64)` math.
/// Batch quantity tracking only (zero internal serial numbers; `enable_lot_qr_sticker` defaults to `false`).
pub async fn accrue_piecework(
    ctx: &OxideContext,
    actor: &UserRecord,
    worker_id: &str,
    workorder_id: &str,
    qty_completed: i64,
    unit_rate_irr: i64,
) -> ServiceResult<PieceworkAccrual> {
    if qty_completed <= 0 || unit_rate_irr <= 0 {
        return Err(ServiceError::BadRequest(
            "qty_completed and unit_rate_irr must be positive integers.".into(),
        ));
    }
    let total_irr = qty_completed
        .checked_mul(unit_rate_irr)
        .ok_or_else(|| ServiceError::BadRequest("Piecework total IRR overflow.".into()))?;
    let lot_qr_enabled = crate::settings::get_setting_bool(ctx, "enable_lot_qr_sticker", false);
    let id = format!("PWK-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE piecework_accruals CONTENT {
                id: $id, worker_id: $wid, workorder_id: $wo,
                qty_completed: $qty, unit_rate_irr: $rate, total_irr: $tot,
                account: 'Accrued Wages Payable - OX',
                lot_qr_enabled: $qr, recorded_by: $actor, created_at: $ts
            };",
        )
        .bind(("id", id.clone()))
        .bind(("wid", worker_id.trim().to_string()))
        .bind(("wo", workorder_id.trim().to_string()))
        .bind(("qty", qty_completed))
        .bind(("rate", unit_rate_irr))
        .bind(("tot", total_irr))
        .bind(("qr", lot_qr_enabled))
        .bind(("actor", actor.username.clone()))
        .bind(("ts", now.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ثبت کارکرد قطعه‌کاری (خارج از BOM)",
        &format!("Accrued {total_irr} IRR for {worker_id} on {workorder_id} (qty={qty_completed})"),
        workorder_id,
        "info",
    )
    .await;

    Ok(PieceworkAccrual {
        id,
        worker_id: worker_id.trim().to_string(),
        workorder_id: workorder_id.trim().to_string(),
        qty_completed,
        unit_rate_irr,
        total_irr,
        lot_qr_enabled,
        created_at: now,
    })
}
