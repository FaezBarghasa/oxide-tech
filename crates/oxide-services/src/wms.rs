use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_calculators::{compute_landed_unit_cost_irr, compute_pack_aligned_order_qty};
use oxide_core::money::Rial;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

/// The 7 canonical Oxide-OS warehouses.
pub const WAREHOUSES: [&str; 7] = [
    "Stores",
    "Sub-Assembly",
    "WIP",
    "Finished Goods",
    "R&D",
    "Scrapped Items",
    "RMA Repairs",
];

pub fn is_valid_warehouse(name: &str) -> bool {
    WAREHOUSES
        .iter()
        .any(|w| w.eq_ignore_ascii_case(name.trim()))
}

pub fn canonical_warehouse(name: &str) -> ServiceResult<&'static str> {
    let trimmed = name.trim();
    WAREHOUSES
        .iter()
        .copied()
        .find(|w| w.eq_ignore_ascii_case(trimmed))
        .ok_or_else(|| {
            ServiceError::BadRequest(format!(
                "Invalid warehouse '{trimmed}'. Expected one of: {}",
                WAREHOUSES.join(", ")
            ))
        })
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct StockBalance {
    pub warehouse: String,
    pub item_code: String,
    pub qty: i64,
    pub reserved_qty: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferInput {
    pub from_warehouse: String,
    pub to_warehouse: String,
    pub item_code: String,
    pub qty: i64,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferResult {
    pub transfer_id: String,
    pub from_warehouse: String,
    pub to_warehouse: String,
    pub item_code: String,
    pub qty: i64,
    pub from_remaining: i64,
    pub to_new_qty: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CycleCountInput {
    pub warehouse: String,
    pub item_code: String,
    pub counted_qty: i64,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CycleCountResult {
    pub count_id: String,
    pub warehouse: String,
    pub item_code: String,
    pub previous_qty: i64,
    pub counted_qty: i64,
    pub variance: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BufferStatus {
    pub item_code: String,
    pub warehouse: String,
    pub on_hand: i64,
    pub target_buffer: i64,
    pub shortage: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct SubstitutePart {
    pub primary_part_code: String,
    pub substitute_part_code: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurchaseDraftInput {
    pub part_code: String,
    pub supplier: String,
    pub daily_burn: f64,
    pub target_coverage_days: f64,
    pub net_stock: f64,
    pub pack_size: u64,
    pub unit_price_irr: i64,
    pub freight_irr: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct PurchaseDraft {
    pub rfq_id: String,
    pub part_code: String,
    pub supplier: String,
    pub pack_size: i64,
    pub order_qty: i64,
    pub unit_price_irr: i64,
    pub freight_irr: i64,
    pub landed_unit_cost_irr: i64,
    pub total_landed_cost_irr: i64,
    pub substitutes: Vec<String>,
    pub status: String,
    pub created_at: String,
}

pub async fn get_warehouse_balance(
    ctx: &OxideContext,
    warehouse: &str,
    item_code: &str,
) -> ServiceResult<i64> {
    let wh = canonical_warehouse(warehouse)?;
    let code = item_code.trim();
    if code.is_empty() {
        return Err(ServiceError::BadRequest("Item code is required.".into()));
    }
    let mut res = ctx
        .db
        .inner
        .query("SELECT VALUE qty FROM warehouse_stock WHERE warehouse = $wh AND item_code = $code LIMIT 1;")
        .bind(("wh", wh.to_string()))
        .bind(("code", code.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<i64> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(rows.into_iter().next().unwrap_or(0))
}

pub async fn list_warehouse_balances(
    ctx: &OxideContext,
    warehouse_filter: Option<&str>,
) -> ServiceResult<Vec<StockBalance>> {
    let (sql, bind_wh) = match warehouse_filter.map(str::trim).filter(|s| !s.is_empty()) {
        Some(w) => {
            let wh = canonical_warehouse(w)?;
            (
                "SELECT warehouse, item_code, qty, reserved_qty, updated_at \
                 FROM warehouse_stock WHERE warehouse = $wh ORDER BY item_code ASC;",
                Some(wh.to_string()),
            )
        }
        None => (
            "SELECT warehouse, item_code, qty, reserved_qty, updated_at \
             FROM warehouse_stock ORDER BY warehouse ASC, item_code ASC;",
            None,
        ),
    };
    let mut q = ctx.db.inner.query(sql);
    if let Some(wh) = bind_wh {
        q = q.bind(("wh", wh));
    }
    let mut res = q.await.map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

async fn set_warehouse_balance(
    ctx: &OxideContext,
    warehouse: &str,
    item_code: &str,
    qty: i64,
    now: &str,
) -> ServiceResult<i64> {
    let mut res = ctx
        .db
        .inner
        .query(
            "UPDATE warehouse_stock SET qty = $qty, updated_at = $now \
             WHERE warehouse = $wh AND item_code = $code RETURN VALUE qty;",
        )
        .bind(("qty", qty))
        .bind(("now", now.to_string()))
        .bind(("wh", warehouse.to_string()))
        .bind(("code", item_code.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let updated: Vec<i64> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if let Some(val) = updated.into_iter().next() {
        return Ok(val);
    }
    ctx.db
        .inner
        .query(
            "CREATE warehouse_stock CONTENT { \
                warehouse: $wh, item_code: $code, qty: $qty, reserved_qty: 0, updated_at: $now \
             };",
        )
        .bind(("wh", warehouse.to_string()))
        .bind(("code", item_code.to_string()))
        .bind(("qty", qty))
        .bind(("now", now.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(qty)
}

/// Transfer stock between any two of the 7 canonical warehouses with negative-stock lock.
pub async fn transfer_stock(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: TransferInput,
) -> ServiceResult<TransferResult> {
    let from_wh = canonical_warehouse(&input.from_warehouse)?;
    let to_wh = canonical_warehouse(&input.to_warehouse)?;
    if from_wh == to_wh {
        return Err(ServiceError::BadRequest(
            "Source and destination warehouses must differ.".into(),
        ));
    }
    let code = input.item_code.trim();
    if code.is_empty() {
        return Err(ServiceError::BadRequest("Item code is required.".into()));
    }
    if input.qty <= 0 {
        return Err(ServiceError::BadRequest(
            "Transfer quantity must be > 0.".into(),
        ));
    }

    let now = Utc::now().to_rfc3339();
    let transfer_id = format!("TRF-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let from_cur = get_warehouse_balance(ctx, from_wh, code).await?;
    if from_cur < input.qty {
        return Err(ServiceError::Conflict(format!(
            "Insufficient stock in '{from_wh}' for '{code}' (have {from_cur}, requested {}).",
            input.qty
        )));
    }
    let to_cur = get_warehouse_balance(ctx, to_wh, code).await?;
    let from_remaining = from_cur.saturating_sub(input.qty);
    let to_new_qty = to_cur.saturating_add(input.qty);

    // Single atomic transaction for source decrement, destination upsert, and transfer ledger.
    let to_stmt = if to_cur == 0 {
        "CREATE warehouse_stock CONTENT { warehouse: $to_wh, item_code: $code, qty: $to_new, reserved_qty: 0, updated_at: $now };"
    } else {
        "UPDATE warehouse_stock SET qty = $to_new, updated_at = $now WHERE warehouse = $to_wh AND item_code = $code;"
    };
    let tx_sql = format!(
        "BEGIN TRANSACTION; \
         UPDATE warehouse_stock SET qty = qty - $qty, updated_at = $now \
           WHERE warehouse = $from_wh AND item_code = $code AND qty >= $qty; \
         {to_stmt} \
         CREATE stock_transfers CONTENT {{ \
             id: $id, from_warehouse: $from_wh, to_warehouse: $to_wh, \
             item_code: $code, qty: $qty, note: $note, \
             actor_id: $actor_id, created_at: $now \
         }}; \
         COMMIT TRANSACTION;"
    );
    ctx.db
        .inner
        .query(tx_sql)
        .bind(("qty", input.qty))
        .bind(("to_new", to_new_qty))
        .bind(("now", now))
        .bind(("from_wh", from_wh.to_string()))
        .bind(("to_wh", to_wh.to_string()))
        .bind(("code", code.to_string()))
        .bind(("id", transfer_id.clone()))
        .bind(("note", input.note.unwrap_or_default()))
        .bind(("actor_id", actor.id.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?
        .check()
        .map_err(|e| ServiceError::Conflict(format!("Transfer rolled back: {e}")))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "انتقال بین انبارها",
        &format!(
            "Transferred {} x {} from {} to {}",
            input.qty, code, from_wh, to_wh
        ),
        &transfer_id,
        "info",
    )
    .await;

    Ok(TransferResult {
        transfer_id,
        from_warehouse: from_wh.to_string(),
        to_warehouse: to_wh.to_string(),
        item_code: code.to_string(),
        qty: input.qty,
        from_remaining,
        to_new_qty,
    })
}

/// Record a physical cycle count and reconcile the warehouse balance.
pub async fn record_cycle_count(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: CycleCountInput,
) -> ServiceResult<CycleCountResult> {
    let wh = canonical_warehouse(&input.warehouse)?;
    let code = input.item_code.trim();
    if code.is_empty() {
        return Err(ServiceError::BadRequest("Item code is required.".into()));
    }
    if input.counted_qty < 0 {
        return Err(ServiceError::BadRequest(
            "Counted quantity cannot be negative.".into(),
        ));
    }

    let previous_qty = get_warehouse_balance(ctx, wh, code).await?;
    let variance = input.counted_qty.saturating_sub(previous_qty);
    let now = Utc::now().to_rfc3339();
    set_warehouse_balance(ctx, wh, code, input.counted_qty, &now).await?;

    let count_id = format!("CYC-{}", &Uuid::new_v4().simple().to_string()[..10]);
    ctx.db
        .inner
        .query(
            "CREATE cycle_counts CONTENT { \
                id: $id, warehouse: $wh, item_code: $code, \
                previous_qty: $prev, counted_qty: $counted, variance: $var, \
                note: $note, actor_id: $actor_id, created_at: $now \
             };",
        )
        .bind(("id", count_id.clone()))
        .bind(("wh", wh.to_string()))
        .bind(("code", code.to_string()))
        .bind(("prev", previous_qty))
        .bind(("counted", input.counted_qty))
        .bind(("var", variance))
        .bind(("note", input.note.unwrap_or_default()))
        .bind(("actor_id", actor.id.clone()))
        .bind(("now", now))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "انبارگردانی دوره‌ای",
        &format!(
            "Cycle count {} in {}: {} -> {} (var {:+})",
            code, wh, previous_qty, input.counted_qty, variance
        ),
        &count_id,
        if variance == 0 { "info" } else { "warning" },
    )
    .await;

    Ok(CycleCountResult {
        count_id,
        warehouse: wh.to_string(),
        item_code: code.to_string(),
        previous_qty,
        counted_qty: input.counted_qty,
        variance,
    })
}

/// Check the Sub-Assembly buffer status (default: 100 boards).
pub async fn check_subassembly_buffer(
    ctx: &OxideContext,
    item_code: &str,
    target_buffer: Option<i64>,
) -> ServiceResult<BufferStatus> {
    let target = target_buffer.unwrap_or(100).max(0);
    let on_hand = get_warehouse_balance(ctx, "Sub-Assembly", item_code).await?;
    Ok(BufferStatus {
        item_code: item_code.trim().to_string(),
        warehouse: "Sub-Assembly".to_string(),
        on_hand,
        target_buffer: target,
        shortage: target.saturating_sub(on_hand),
    })
}

pub async fn register_substitute(
    ctx: &OxideContext,
    actor: &UserRecord,
    primary_part_code: &str,
    substitute_part_code: &str,
    note: &str,
) -> ServiceResult<SubstitutePart> {
    let primary = primary_part_code.trim();
    let sub = substitute_part_code.trim();
    if primary.is_empty() || sub.is_empty() || primary == sub {
        return Err(ServiceError::BadRequest(
            "Valid distinct primary and substitute part codes are required.".into(),
        ));
    }
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE part_substitutes CONTENT { \
                primary_part_code: $p, substitute_part_code: $s, note: $n, \
                created_by: $by, created_at: $now \
             };",
        )
        .bind(("p", primary.to_string()))
        .bind(("s", sub.to_string()))
        .bind(("n", note.trim().to_string()))
        .bind(("by", actor.id.clone()))
        .bind(("now", now))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(SubstitutePart {
        primary_part_code: primary.to_string(),
        substitute_part_code: sub.to_string(),
        note: note.trim().to_string(),
    })
}

pub async fn list_substitutes(
    ctx: &OxideContext,
    primary_part_code: &str,
) -> ServiceResult<Vec<SubstitutePart>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT primary_part_code, substitute_part_code, note \
             FROM part_substitutes WHERE primary_part_code = $p \
             ORDER BY substitute_part_code ASC;",
        )
        .bind(("p", primary_part_code.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

/// Auto-draft a 100–500 pack purchase order with pre-approved substitutes and freight landed-cost allocation.
pub async fn draft_pack_purchase_order(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: PurchaseDraftInput,
) -> ServiceResult<PurchaseDraft> {
    let code = input.part_code.trim();
    if code.is_empty() {
        return Err(ServiceError::BadRequest("Part code is required.".into()));
    }
    if input.unit_price_irr < 0 || input.freight_irr < 0 {
        return Err(ServiceError::BadRequest(
            "Unit price and freight must be non-negative.".into(),
        ));
    }
    let clamped_pack = input.pack_size.clamp(100, 500);
    let order_qty = compute_pack_aligned_order_qty(
        input.daily_burn.max(0.0),
        input.target_coverage_days.max(0.0),
        input.net_stock.max(0.0),
        clamped_pack,
    ) as i64;
    if order_qty == 0 {
        return Err(ServiceError::BadRequest(
            "Net stock already covers target demand; no PO draft needed.".into(),
        ));
    }

    let unit_price = Rial(input.unit_price_irr);
    let freight = Rial(input.freight_irr);
    let landed_unit_irr = compute_landed_unit_cost_irr(order_qty, unit_price.0, freight.0);
    let total_landed_irr = order_qty
        .saturating_mul(unit_price.0)
        .saturating_add(freight.0);

    let subs: Vec<String> = list_substitutes(ctx, code)
        .await?
        .into_iter()
        .map(|s| s.substitute_part_code)
        .collect();

    let rfq_id = format!("PO-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE vendor_rfqs CONTENT { \
                rfq_id: $rfq_id, part_code: $code, supplier: $supplier, \
                pack_size: $pack_size, order_qty: $order_qty, \
                unit_price_irr: $unit_price, freight_irr: $freight, \
                landed_unit_cost_irr: $landed_unit, total_landed_cost_irr: $total_landed, \
                substitutes: $subs, status: 'DRAFT', created_at: $now \
             };",
        )
        .bind(("rfq_id", rfq_id.clone()))
        .bind(("code", code.to_string()))
        .bind(("supplier", input.supplier.trim().to_string()))
        .bind(("pack_size", clamped_pack as i64))
        .bind(("order_qty", order_qty))
        .bind(("unit_price", unit_price.0))
        .bind(("freight", freight.0))
        .bind(("landed_unit", landed_unit_irr))
        .bind(("total_landed", total_landed_irr))
        .bind(("subs", subs.clone()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "پیش‌نویس سفارش خرید بسته‌ای",
        &format!(
            "Drafted PO {} for {} x {} (landed {} IRR/u)",
            rfq_id, order_qty, code, landed_unit_irr
        ),
        &rfq_id,
        "info",
    )
    .await;

    Ok(PurchaseDraft {
        rfq_id,
        part_code: code.to_string(),
        supplier: input.supplier.trim().to_string(),
        pack_size: clamped_pack as i64,
        order_qty,
        unit_price_irr: unit_price.0,
        freight_irr: freight.0,
        landed_unit_cost_irr: landed_unit_irr,
        total_landed_cost_irr: total_landed_irr,
        substitutes: subs,
        status: "DRAFT".to_string(),
        created_at: now,
    })
}

pub async fn list_purchase_drafts(ctx: &OxideContext) -> ServiceResult<Vec<PurchaseDraft>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT rfq_id, part_code, supplier, pack_size, order_qty, unit_price_irr, \
             freight_irr, landed_unit_cost_irr, total_landed_cost_irr, substitutes, status, created_at \
             FROM vendor_rfqs ORDER BY created_at DESC LIMIT 100;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}
