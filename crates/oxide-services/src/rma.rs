use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_core::money::{Rial, RialSum};
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RmaPartUsage {
    pub part_code: String,
    pub qty: i64,
    pub unit_price_irr: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RmaRepairInput {
    pub customer_name: String,
    pub device_model: String,
    pub fault_summary: String,
    pub parts: Vec<RmaPartUsage>,
    pub labor_hours: i64,
    pub hourly_rate_irr: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct RmaRepairRecord {
    pub rma_id: String,
    pub invoice_id: String,
    pub journal_entry_id: String,
    pub customer_name: String,
    pub device_model: String,
    pub fault_summary: String,
    pub parts_total_irr: i64,
    pub labor_total_irr: i64,
    pub total_irr: i64,
    pub vat_irr: i64,
    pub status: String,
    pub created_at: String,
}

/// Paid Customer Field Repair (RMA):
/// 1. Atomically deducts replacement parts from `stores_parts` (negative-stock locked).
/// 2. Computes exact integer `Rial` / `RialSum` totals for parts + labor (Non-VAT: `vat_irr = 0`).
/// 3. Persists `rma_repairs`, Non-VAT `invoices`, and a balanced double-entry GL journal entry
///    (`Debit 1200 AR` == `Credit 4200 RMA Repair Revenue`).
pub async fn create_paid_rma_repair(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: RmaRepairInput,
) -> ServiceResult<RmaRepairRecord> {
    let customer = input.customer_name.trim();
    let device = input.device_model.trim();
    if customer.is_empty() || device.is_empty() {
        return Err(ServiceError::BadRequest(
            "customer_name and device_model are required.".into(),
        ));
    }
    if input.labor_hours < 0 || input.hourly_rate_irr < 0 {
        return Err(ServiceError::BadRequest(
            "labor_hours and hourly_rate_irr must be non-negative.".into(),
        ));
    }

    let mut parts_sum = RialSum::ZERO;
    for p in &input.parts {
        if p.qty <= 0 || p.unit_price_irr < 0 {
            return Err(ServiceError::BadRequest(format!(
                "Invalid qty/price for RMA part '{}'.",
                p.part_code
            )));
        }
        let line = (Rial(p.unit_price_irr).0 as i128).saturating_mul(p.qty as i128);
        parts_sum = RialSum(parts_sum.0.saturating_add(line));
    }
    let labor_sum =
        RialSum((input.labor_hours as i128).saturating_mul(input.hourly_rate_irr as i128));
    let total_sum = RialSum(parts_sum.0.saturating_add(labor_sum.0));
    if total_sum.0 <= 0 {
        return Err(ServiceError::BadRequest(
            "Paid RMA must include billable parts or labor.".into(),
        ));
    }
    let parts_total_irr = parts_sum.0.clamp(0, i64::MAX as i128) as i64;
    let labor_total_irr = labor_sum.0.clamp(0, i64::MAX as i128) as i64;
    let total_irr = total_sum.0.clamp(0, i64::MAX as i128) as i64;

    // Deduct each replacement part from `stores_parts` with negative-stock lock
    let mut deducted: Vec<(String, i64)> = Vec::new();
    for p in &input.parts {
        let code = p.part_code.trim();
        let mut res = ctx
            .db
            .inner
            .query(
                "UPDATE stores_parts SET stock_qty = stock_qty - $qty \
                 WHERE part_code = $code AND stock_qty >= $qty \
                 RETURN VALUE stock_qty;",
            )
            .bind(("code", code.to_string()))
            .bind(("qty", p.qty))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        let updated: Vec<i64> = res
            .take(0)
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        if updated.is_empty() {
            // Roll back already-deducted parts on failure and surface any rollback failure loudly.
            let mut rollback_failed = Vec::new();
            for (rb_code, rb_qty) in deducted {
                if let Err(e) = ctx
                    .db
                    .inner
                    .query("UPDATE stores_parts SET stock_qty = stock_qty + $qty WHERE part_code = $code;")
                    .bind(("code", rb_code.clone()))
                    .bind(("qty", rb_qty))
                    .await
                    .and_then(|r| r.check())
                {
                    tracing::error!(part_code = %rb_code, qty = rb_qty, error = %e, "RMA stock rollback failed");
                    rollback_failed.push(rb_code);
                }
            }
            if !rollback_failed.is_empty() {
                return Err(ServiceError::Internal(format!(
                    "Insufficient stock for RMA part '{code}' and rollback failed for: {}. Manual reconciliation required.",
                    rollback_failed.join(", ")
                )));
            }
            return Err(ServiceError::Conflict(format!(
                "Insufficient stock in Stores for RMA part '{code}' (requested {}).",
                p.qty
            )));
        }
        deducted.push((code.to_string(), p.qty));
    }

    let now = Utc::now().to_rfc3339();
    let short_id = &Uuid::new_v4().simple().to_string()[..10];
    let rma_id = format!("RMA-{short_id}");
    let invoice_id = format!("INV-RMA-{short_id}");
    let journal_entry_id = format!("JE-RMA-{short_id}");

    // Atomic Non-VAT invoice + balanced GL journal entry
    ctx.db
        .inner
        .query(
            "BEGIN TRANSACTION; \
             CREATE rma_repairs CONTENT { \
                 rma_id: $rma_id, invoice_id: $inv_id, journal_entry_id: $je_id, \
                 customer_name: $customer, device_model: $device, fault_summary: $fault, \
                 parts_total_irr: $parts_total, labor_total_irr: $labor_total, \
                 total_irr: $total, vat_irr: 0, status: 'INVOICED', created_at: $now \
             }; \
             CREATE invoices CONTENT { \
                 invoice_id: $inv_id, kind: 'RMA_NON_VAT', customer_name: $customer, \
                 subtotal_irr: $total, vat_irr: 0, total_irr: $total, \
                 reference_id: $rma_id, status: 'UNPAID', created_at: $now \
             }; \
             CREATE journal_entries CONTENT { \
                 entry_id: $je_id, description: $je_desc, reference_id: $rma_id, \
                 total_debit_irr: $total, total_credit_irr: $total, created_at: $now \
             }; \
             CREATE journal_lines CONTENT { \
                 entry_id: $je_id, account_code: '1200', account_name: 'Accounts Receivable', \
                 debit_irr: $total, credit_irr: 0, created_at: $now \
             }; \
             CREATE journal_lines CONTENT { \
                 entry_id: $je_id, account_code: '4200', account_name: 'RMA Repair Revenue', \
                 debit_irr: 0, credit_irr: $total, created_at: $now \
             }; \
             COMMIT TRANSACTION;",
        )
        .bind(("rma_id", rma_id.clone()))
        .bind(("inv_id", invoice_id.clone()))
        .bind(("je_id", journal_entry_id.clone()))
        .bind(("customer", customer.to_string()))
        .bind(("device", device.to_string()))
        .bind(("fault", input.fault_summary.trim().to_string()))
        .bind(("parts_total", parts_total_irr))
        .bind(("labor_total", labor_total_irr))
        .bind(("total", total_irr))
        .bind((
            "je_desc",
            format!("Paid RMA repair {rma_id} for {customer} ({device})"),
        ))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?
        .check()
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ثبت تعمیر پولی RMA",
        &format!(
            "Created paid RMA {} for {} ({} IRR, Non-VAT)",
            rma_id, customer, total_irr
        ),
        &rma_id,
        "info",
    )
    .await;

    Ok(RmaRepairRecord {
        rma_id,
        invoice_id,
        journal_entry_id,
        customer_name: customer.to_string(),
        device_model: device.to_string(),
        fault_summary: input.fault_summary.trim().to_string(),
        parts_total_irr,
        labor_total_irr,
        total_irr,
        vat_irr: 0,
        status: "INVOICED".to_string(),
        created_at: now,
    })
}

pub async fn list_rma_repairs(ctx: &OxideContext) -> ServiceResult<Vec<RmaRepairRecord>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT rma_id, invoice_id, journal_entry_id, customer_name, device_model, \
             fault_summary, parts_total_irr, labor_total_irr, total_irr, vat_irr, status, created_at \
             FROM rma_repairs WHERE rma_id != NONE AND rma_id != NULL ORDER BY created_at DESC LIMIT 100;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}
