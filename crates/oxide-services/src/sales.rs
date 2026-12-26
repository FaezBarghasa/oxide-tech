use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_core::invariants::NonNegativeQty;
use oxide_core::money::Rial;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct VipOrder {
    pub order_id: String,
    pub client_name: String,
    pub kit_code: String,
    pub variant_label: String,
    pub qty: i64,
    pub total_irr: i64,
    pub prepayment_required_irr: i64,
    pub store_credit_applied_irr: i64,
    pub deposit_paid_irr: i64,
    pub status: String, // "AWAITING_PREPAYMENT" | "AWAITING_BALANCE" | "PAID" | "CANCELLED"
    pub slip_pending_review: bool,
    pub slip_ref: String,
    pub created_at: String,
    pub delivery_due_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaceOrderInput {
    pub client_name: String,
    pub kit_code: String,
    pub variant_label: String,
    pub qty: i64,
    pub unit_price_irr: i64,
    pub created_at_override: Option<String>,
}

pub async fn get_vip_store_credit(ctx: &OxideContext, client_name: &str) -> ServiceResult<i64> {
    let mut res = ctx
        .db
        .inner
        .query("SELECT VALUE balance_irr FROM vip_store_credits WHERE client_name = $c LIMIT 1;")
        .bind(("c", client_name.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<i64> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(rows.into_iter().next().unwrap_or(0).max(0))
}

pub async fn add_vip_store_credit(
    ctx: &OxideContext,
    client_name: &str,
    delta_irr: i64,
) -> ServiceResult<i64> {
    let cur = get_vip_store_credit(ctx, client_name).await?;
    let next = cur.saturating_add(delta_irr).max(0);
    let now = Utc::now().to_rfc3339();
    let mut upd = ctx
        .db
        .inner
        .query(
            "UPDATE vip_store_credits SET balance_irr = $bal, updated_at = $now \
             WHERE client_name = $c RETURN VALUE balance_irr;",
        )
        .bind(("bal", next))
        .bind(("now", now.clone()))
        .bind(("c", client_name.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<i64> = upd
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if rows.is_empty() {
        ctx.db
            .inner
            .query(
                "CREATE vip_store_credits CONTENT { \
                    client_name: $c, balance_irr: $bal, updated_at: $now \
                 };",
            )
            .bind(("c", client_name.trim().to_string()))
            .bind(("bal", next))
            .bind(("now", now))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
    }
    Ok(next)
}

/// Place a VIP OEM order with automatic 50% prepayment requirement and VIP Store Credit auto-apply.
pub async fn place_vip_order(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: PlaceOrderInput,
) -> ServiceResult<VipOrder> {
    let qty = u64::try_from(input.qty)
        .map(NonNegativeQty::new)
        .map_err(|_| ServiceError::BadRequest("qty must be >= 0.".into()))?;
    if qty.as_u64() == 0 || input.unit_price_irr <= 0 {
        return Err(ServiceError::BadRequest(
            "qty and unit_price_irr must be > 0.".into(),
        ));
    }
    let client = input.client_name.trim();
    if client.is_empty() {
        return Err(ServiceError::BadRequest("client_name is required.".into()));
    }

    let total_irr = Rial(input.unit_price_irr)
        .checked_mul(input.qty)
        .map_err(|e| ServiceError::BadRequest(format!("Order total overflow: {e}")))?
        .0;
    let prepayment_required_irr = total_irr / 2; // 50% prepayment policy
    let available_credit = get_vip_store_credit(ctx, client).await?;
    let applied_credit = available_credit.min(prepayment_required_irr);
    let remaining_credit = available_credit.saturating_sub(applied_credit);

    let order_id = format!("ORD-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = input
        .created_at_override
        .unwrap_or_else(|| Utc::now().to_rfc3339());

    // Single atomic transaction: deduct VIP store credit (if applied) AND create order.
    let credit_stmt = if applied_credit > 0 {
        "UPDATE vip_store_credits SET balance_irr = $rem_cred, updated_at = $now WHERE client_name = $client;"
    } else {
        ""
    };
    let tx_sql = format!(
        "BEGIN TRANSACTION; \
         {credit_stmt} \
         CREATE orders CONTENT {{ \
             order_id: $oid, client_name: $client, kit_code: $kit, \
             variant_label: $var, qty: $qty, total_irr: $total, \
             prepayment_required_irr: $prep, store_credit_applied_irr: $cred, \
             deposit_paid_irr: $cred, status: 'AWAITING_PREPAYMENT', \
             slip_pending_review: false, slip_ref: '', \
             created_at: $now, delivery_due_at: '' \
         }}; \
         COMMIT TRANSACTION;"
    );
    ctx.db
        .inner
        .query(tx_sql)
        .bind(("oid", order_id.clone()))
        .bind(("client", client.to_string()))
        .bind(("kit", input.kit_code.trim().to_string()))
        .bind(("var", input.variant_label.trim().to_string()))
        .bind(("qty", input.qty))
        .bind(("total", total_irr))
        .bind(("prep", prepayment_required_irr))
        .bind(("cred", applied_credit))
        .bind(("rem_cred", remaining_credit))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?
        .check()
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ثبت سفارش VIP",
        &format!(
            "Order {} for {} ({} IRR, credit applied {} IRR)",
            order_id, client, total_irr, applied_credit
        ),
        &order_id,
        "info",
    )
    .await;

    Ok(VipOrder {
        order_id,
        client_name: client.to_string(),
        kit_code: input.kit_code.trim().to_string(),
        variant_label: input.variant_label.trim().to_string(),
        qty: input.qty,
        total_irr,
        prepayment_required_irr,
        store_credit_applied_irr: applied_credit,
        deposit_paid_irr: applied_credit,
        status: "AWAITING_PREPAYMENT".to_string(),
        slip_pending_review: false,
        slip_ref: String::new(),
        created_at: now,
        delivery_due_at: String::new(),
    })
}

/// Uploading a bank transfer slip pauses the 5-business-day SLA clock while awaiting review.
pub async fn upload_bank_slip(
    ctx: &OxideContext,
    actor: &UserRecord,
    order_id: &str,
    slip_ref: &str,
) -> ServiceResult<()> {
    let mut res = ctx
        .db
        .inner
        .query(
            "UPDATE orders SET slip_pending_review = true, slip_ref = $sref \
             WHERE order_id = $oid RETURN VALUE order_id;",
        )
        .bind(("oid", order_id.trim().to_string()))
        .bind(("sref", slip_ref.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<String> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if rows.is_empty() {
        return Err(ServiceError::NotFound(format!(
            "Order '{order_id}' not found."
        )));
    }
    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "بارگذاری فیش بانکی (توقف SLA)",
        &format!(
            "Bank slip {} uploaded for {}; SLA clock paused",
            slip_ref, order_id
        ),
        order_id,
        "info",
    )
    .await;
    Ok(())
}

/// Move order to Step 2 (`AWAITING_BALANCE`) with a 50% paid deposit and delivery due date.
pub async fn mark_awaiting_balance(
    ctx: &OxideContext,
    order_id: &str,
    deposit_paid_irr: i64,
    delivery_due_at: &str,
) -> ServiceResult<()> {
    let mut res = ctx
        .db
        .inner
        .query(
            "UPDATE orders SET status = 'AWAITING_BALANCE', deposit_paid_irr = $dep, \
             slip_pending_review = false, delivery_due_at = $due \
             WHERE order_id = $oid RETURN VALUE order_id;",
        )
        .bind(("oid", order_id.trim().to_string()))
        .bind(("dep", deposit_paid_irr.max(0)))
        .bind(("due", delivery_due_at.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<String> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if rows.is_empty() {
        return Err(ServiceError::NotFound(format!(
            "Order '{order_id}' not found."
        )));
    }
    Ok(())
}

pub async fn list_vip_orders(ctx: &OxideContext) -> ServiceResult<Vec<VipOrder>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT order_id, client_name, kit_code, variant_label, qty, total_irr, \
             prepayment_required_irr, store_credit_applied_irr, deposit_paid_irr, \
             status, slip_pending_review, slip_ref, created_at, delivery_due_at \
             FROM orders WHERE order_id != NONE AND order_id != NULL \
             ORDER BY created_at DESC LIMIT 100;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

/// Strictly client-scoped order listing for the VIP OEM Portal (blocks cross-OEM IDOR).
pub async fn list_vip_orders_for_client(
    ctx: &OxideContext,
    client_name: &str,
) -> ServiceResult<Vec<VipOrder>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT order_id, client_name, kit_code, variant_label, qty, total_irr, \
             prepayment_required_irr, store_credit_applied_irr, deposit_paid_irr, \
             status, slip_pending_review, slip_ref, created_at, delivery_due_at \
             FROM orders WHERE client_name = $client AND order_id != NONE AND order_id != NULL \
             ORDER BY created_at DESC LIMIT 100;",
        )
        .bind(("client", client_name.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

/// Strictly owner-scoped bank-slip upload for `vip_client` users (prevents pausing another OEM's SLA).
pub async fn upload_bank_slip_for_client(
    ctx: &OxideContext,
    actor: &UserRecord,
    order_id: &str,
    slip_ref: &str,
) -> ServiceResult<()> {
    let client = actor.full_name_en.trim();
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT order_id, client_name FROM orders \
             WHERE order_id = $oid LIMIT 1;",
        )
        .bind(("oid", order_id.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
    let Some(row) = rows.first() else {
        return Err(ServiceError::NotFound(format!(
            "Order '{order_id}' not found."
        )));
    };
    let owner = row
        .get("client_name")
        .and_then(|v| v.as_str())
        .unwrap_or_default();
    if actor.role == "vip_client" && owner != client {
        return Err(ServiceError::Forbidden(
            "Cannot upload bank slip for another OEM's order.".into(),
        ));
    }
    upload_bank_slip(ctx, actor, order_id, slip_ref).await
}
