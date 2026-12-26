use crate::OxideContext;
use crate::auth::require_permission;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct ShipmentRecord {
    pub shipment_id: String,
    pub order_id: String,
    pub client_name: String,
    pub carrier: String, // "Tipax" | "Chapar" | "Barbari" | "Tehran Peyk"
    pub waybill_number: String,
    pub shipping_cost_irr: i64,
    pub status: String, // "DISPATCHED" | "DELIVERED"
    pub dispatched_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DispatchShipmentInput {
    pub order_id: String,
    pub client_name: String,
    pub carrier: String,
    pub waybill_number: String,
    pub shipping_cost_irr: i64,
}

const VALID_CARRIERS: &[&str] = &["Tipax", "Chapar", "Barbari", "Tehran Peyk"];

pub async fn dispatch_shipment(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: DispatchShipmentInput,
) -> ServiceResult<ShipmentRecord> {
    require_permission(actor, "crm:manage")?;
    let carrier = input.carrier.trim();
    if !VALID_CARRIERS.contains(&carrier) {
        return Err(ServiceError::BadRequest(format!(
            "Unsupported carrier '{carrier}'. Use one of: Tipax, Chapar, Barbari, Tehran Peyk."
        )));
    }
    if input.waybill_number.trim().is_empty() || input.order_id.trim().is_empty() {
        return Err(ServiceError::BadRequest(
            "order_id and waybill_number are required.".into(),
        ));
    }
    if input.shipping_cost_irr < 0 {
        return Err(ServiceError::BadRequest(
            "shipping_cost_irr cannot be negative.".into(),
        ));
    }
    let shipment_id = format!(
        "SHP-{}",
        Uuid::new_v4().simple().to_string()[..8].to_uppercase()
    );
    let now = Utc::now().to_rfc3339();

    ctx.db
        .inner
        .query(
            "CREATE shipments CONTENT {
                shipment_id: $sid,
                order_id: $oid,
                client_name: $client,
                carrier: $carrier,
                waybill_number: $wb,
                shipping_cost_irr: $cost,
                status: 'DISPATCHED',
                dispatched_at: $now
            };",
        )
        .bind(("sid", shipment_id.clone()))
        .bind(("oid", input.order_id.trim().to_string()))
        .bind(("client", input.client_name.trim().to_string()))
        .bind(("carrier", carrier.to_string()))
        .bind(("wb", input.waybill_number.trim().to_string()))
        .bind(("cost", input.shipping_cost_irr))
        .bind(("now", now.clone()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(ShipmentRecord {
        shipment_id,
        order_id: input.order_id.trim().to_string(),
        client_name: input.client_name.trim().to_string(),
        carrier: carrier.to_string(),
        waybill_number: input.waybill_number.trim().to_string(),
        shipping_cost_irr: input.shipping_cost_irr,
        status: "DISPATCHED".to_string(),
        dispatched_at: now,
    })
}

pub async fn list_shipments_for_order(
    ctx: &OxideContext,
    order_id: &str,
) -> ServiceResult<Vec<ShipmentRecord>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT shipment_id, order_id, client_name, carrier, waybill_number, \
             shipping_cost_irr, status, dispatched_at \
             FROM shipments WHERE order_id = $oid ORDER BY dispatched_at DESC LIMIT 50;",
        )
        .bind(("oid", order_id.trim().to_string()))
        .await
        .and_then(|r| r.check())
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}
