use crate::OxideContext;
use crate::accounting::{get_pnl_summary, get_trial_balance};
use crate::error::{ServiceError, ServiceResult};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutiveBiSnapshot {
    pub scrap_events: usize,
    pub total_scrap_qty: i64,
    pub rma_repairs_count: usize,
    pub rma_revenue_irr: i64,
    pub procurement_margin_irr: i64,
    pub historical_profit_irr: i64,
    pub crc_real_margin_irr: i64,
    pub trial_balance_ok: bool,
    pub strike_proposals_count: usize,
    pub crm_leads_new: usize,
    pub crm_leads_graduated: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapshotExport {
    pub sha256_hex: String,
    pub trial_balance_debit_irr: i128,
    pub trial_balance_credit_irr: i128,
    pub table_counts: Vec<(String, usize)>,
    pub payload_json: String,
}

/// Executive BI snapshot for Fateh's mobile dashboard.
pub async fn get_executive_bi_snapshot(ctx: &OxideContext) -> ServiceResult<ExecutiveBiSnapshot> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT VALUE qty FROM scrapped_items; \
             SELECT VALUE total_irr FROM rma_repairs WHERE rma_id != NONE AND rma_id != NULL; \
             SELECT VALUE id FROM quality_strike_proposals; \
             SELECT VALUE status FROM oem_leads;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    let scrap_rows: Vec<i64> = res.take(0).unwrap_or_default();
    let rma_rows: Vec<i64> = res.take(1).unwrap_or_default();
    let strike_rows: Vec<String> = res.take(2).unwrap_or_default();
    let lead_rows: Vec<String> = res.take(3).unwrap_or_default();

    let pnl = get_pnl_summary(ctx, 1_500).await?;
    let tb = get_trial_balance(ctx).await?;

    let crm_leads_new = lead_rows.iter().filter(|s| s.as_str() == "NEW").count();
    let crm_leads_graduated = lead_rows
        .iter()
        .filter(|s| s.as_str() == "GRADUATED")
        .count();

    Ok(ExecutiveBiSnapshot {
        scrap_events: scrap_rows.len(),
        total_scrap_qty: scrap_rows.into_iter().sum(),
        rma_repairs_count: rma_rows.len(),
        rma_revenue_irr: rma_rows.into_iter().sum(),
        procurement_margin_irr: pnl.procurement_margin_irr,
        historical_profit_irr: pnl.historical_profit_irr,
        crc_real_margin_irr: pnl.crc_real_margin_irr,
        trial_balance_ok: tb.balanced,
        strike_proposals_count: strike_rows.len(),
        crm_leads_new,
        crm_leads_graduated,
    })
}

/// Deterministic CSV export for Executive BI reporting.
pub fn export_bi_csv(bi: &ExecutiveBiSnapshot) -> String {
    format!(
        "metric,value\n\
         scrap_events,{}\n\
         total_scrap_qty,{}\n\
         rma_repairs_count,{}\n\
         rma_revenue_irr,{}\n\
         procurement_margin_irr,{}\n\
         historical_profit_irr,{}\n\
         crc_real_margin_irr,{}\n\
         trial_balance_ok,{}\n\
         strike_proposals_count,{}\n\
         crm_leads_new,{}\n\
         crm_leads_graduated,{}\n",
        bi.scrap_events,
        bi.total_scrap_qty,
        bi.rma_repairs_count,
        bi.rma_revenue_irr,
        bi.procurement_margin_irr,
        bi.historical_profit_irr,
        bi.crc_real_margin_irr,
        bi.trial_balance_ok,
        bi.strike_proposals_count,
        bi.crm_leads_new,
        bi.crm_leads_graduated
    )
}

/// Builds a verifiable SHA-256 backup snapshot containing row counts and exact GL trial balance.
pub async fn build_backup_snapshot(ctx: &OxideContext) -> ServiceResult<SnapshotExport> {
    let tables = [
        "users",
        "stores_parts",
        "kits",
        "orders",
        "journal_entries",
        "journal_lines",
        "sayadi_checks",
        "oem_leads",
        "cms_entries",
    ];
    let mut counts = Vec::with_capacity(tables.len());
    for tbl in tables {
        let mut res = ctx
            .db
            .inner
            .query(format!("SELECT count() AS c FROM {tbl} GROUP ALL;"))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
        let c = rows
            .first()
            .and_then(|v| v.get("c"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0) as usize;
        counts.push((tbl.to_string(), c));
    }

    let tb = get_trial_balance(ctx).await?;
    let payload_json = serde_json::json!({
        "table_counts": counts,
        "trial_balance_debit_irr": tb.total_debit_irr,
        "trial_balance_credit_irr": tb.total_credit_irr,
        "balanced": tb.balanced,
    })
    .to_string();

    let mut hasher = Sha256::new();
    hasher.update(payload_json.as_bytes());
    let sha256_hex = hex::encode(hasher.finalize());

    Ok(SnapshotExport {
        sha256_hex,
        trial_balance_debit_irr: tb.total_debit_irr,
        trial_balance_credit_irr: tb.total_credit_irr,
        table_counts: counts,
        payload_json,
    })
}

/// Verifies a backup snapshot's SHA-256 digest and Trial Balance invariant.
pub fn verify_backup_snapshot(snap: &SnapshotExport) -> bool {
    let mut hasher = Sha256::new();
    hasher.update(snap.payload_json.as_bytes());
    let expected = hex::encode(hasher.finalize());
    expected == snap.sha256_hex && snap.trial_balance_debit_irr == snap.trial_balance_credit_irr
}
