use super::altium_rma::build_forecast_rows;
use crate::db::surreal::AppState;
use crate::math::oxide_math::{compute_gross_component_qty, compute_net_shortage};
use crate::routes::auth::AuthUser;
use actix_web::{get, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

#[get("/wms/parts")]
pub async fn list_wms_parts(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "wms:parts") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM stores_parts ORDER BY part_code ASC;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let parts: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "wms:parts".into(),
        &json!({ "parts": parts }),
        Duration::from_secs(15),
    )
}

#[get("/wms/overview")]
pub async fn wms_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "wms:overview") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM stores_parts ORDER BY part_code ASC;
             SELECT * FROM inventory_transfers ORDER BY created_at DESC LIMIT 50;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let parts: Vec<Value> = res.take(0).unwrap_or_default();
    let transfers: Vec<Value> = res.take(1).unwrap_or_default();
    let forecast = build_forecast_rows(&parts);
    let total_inventory_irr: i64 = parts
        .iter()
        .map(|p| {
            p.get("stock_qty").and_then(Value::as_i64).unwrap_or(0)
                * p.get("ref_unit_price_irr")
                    .and_then(Value::as_i64)
                    .unwrap_or(0)
        })
        .sum();
    let red_count = forecast
        .iter()
        .filter(|r| r.get("status").and_then(Value::as_str) == Some("RED"))
        .count();

    state.store_and_serve_json(
        &req,
        "wms:overview".into(),
        &json!({
            "parts": parts,
            "forecast": forecast,
            "transfers": transfers,
            "summary": {
                "totalSku": parts.len(),
                "redAlertCount": red_count,
                "totalInventoryIrr": total_inventory_irr
            }
        }),
        Duration::from_secs(15),
    )
}

#[get("/wms/forecast")]
pub async fn wms_forecast(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "wms:forecast") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM stores_parts ORDER BY part_code ASC;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let parts: Vec<Value> = res.take(0).unwrap_or_default();
    let forecast = build_forecast_rows(&parts);
    state.store_and_serve_json(
        &req,
        "wms:forecast".into(),
        &json!({ "forecast": forecast }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WmsTransferBody {
    pub part_code: String,
    pub from_warehouse: String,
    pub to_warehouse: String,
    pub qty: i64,
    pub note: Option<String>,
}

#[post("/wms/transfer")]
pub async fn wms_transfer(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<WmsTransferBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if body.qty <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "تعداد انتقال باید مثبت باشد.",
            "errorEn": "Transfer quantity must be positive."
        }));
    }
    let id = format!("TRF-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE stores_parts SET warehouse = $to_wh WHERE part_code = $code;
             CREATE inventory_transfers CONTENT {
                 id: $id, part_code: $code, from_warehouse: $from_wh, to_warehouse: $to_wh,
                 qty: $qty, note: $note, actor: $actor, created_at: $now
             };
             COMMIT TRANSACTION;",
        )
        .bind(("id", id.clone()))
        .bind(("code", body.part_code.clone()))
        .bind(("from_wh", body.from_warehouse.clone()))
        .bind(("to_wh", body.to_warehouse.clone()))
        .bind(("qty", body.qty))
        .bind(("note", body.note.clone().unwrap_or_default()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;

    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CycleCountBody {
    pub part_code: String,
    pub counted_qty: i64,
    pub reason: Option<String>,
}

#[post("/wms/cycle-count")]
pub async fn wms_cycle_count(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CycleCountBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let _ = state
        .db
        .query("UPDATE stores_parts SET stock_qty = $qty WHERE part_code = $code;")
        .bind(("qty", body.counted_qty.max(0)))
        .bind(("code", body.part_code.clone()))
        .await;

    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            &format!("انبارگردانی قطعه {} به تعداد {}", body.part_code, body.counted_qty),
            &format!("Cycle-counted {} to qty {}", body.part_code, body.counted_qty),
            &body.part_code,
            "info",
            body.reason.clone(),
        )
        .await;
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[get("/mrp/plan")]
pub async fn mrp_plan(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "mrp:plan") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM stores_parts;
             SELECT * FROM bom_items;
             SELECT * FROM production_orders WHERE status IN ['SCHEDULED', 'IN_PRODUCTION', 'AWAITING_DEPOSIT'];",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let parts: Vec<Value> = res.take(0).unwrap_or_default();
    let bom_items: Vec<Value> = res.take(1).unwrap_or_default();
    let orders: Vec<Value> = res.take(2).unwrap_or_default();

    let mut part_map: HashMap<String, &Value> = HashMap::new();
    for p in &parts {
        if let Some(code) = p.get("part_code").and_then(Value::as_str) {
            part_map.insert(code.to_string(), p);
        }
    }

    let total_order_qty: u64 = orders
        .iter()
        .map(|o| o.get("qty").and_then(Value::as_u64).unwrap_or(0))
        .sum::<u64>()
        .max(25);

    let requirements: Vec<Value> = bom_items
        .iter()
        .map(|bi| {
            let pcode = bi.get("part_code").and_then(Value::as_str).unwrap_or("");
            let per_board = bi.get("qty_per_board").and_then(Value::as_u64).unwrap_or(1);
            let scrap = bi.get("scrap_pct").and_then(Value::as_f64).unwrap_or(1.5);
            let gross = compute_gross_component_qty(total_order_qty, per_board, scrap);
            let (on_hand, incoming, reserved, ref_price) = part_map
                .get(pcode)
                .map(|p| {
                    (
                        p.get("stock_qty").and_then(Value::as_u64).unwrap_or(0),
                        p.get("incoming_po_qty").and_then(Value::as_u64).unwrap_or(0),
                        p.get("reserved_qty").and_then(Value::as_u64).unwrap_or(0),
                        p.get("ref_unit_price_irr").and_then(Value::as_i64).unwrap_or(0),
                    )
                })
                .unwrap_or((0, 0, 0, 0));
            let shortage = compute_net_shortage(gross, on_hand, incoming, reserved);
            json!({
                "partCode": pcode,
                "grossRequired": gross,
                "onHand": on_hand,
                "incomingPo": incoming,
                "reserved": reserved,
                "netShortage": shortage,
                "shortageCostIrr": (shortage as i64).saturating_mul(ref_price),
                "status": if shortage > 0 { "SHORTAGE" } else { "COVERED" }
            })
        })
        .collect();

    state.store_and_serve_json(
        &req,
        "mrp:plan".into(),
        &json!({
            "activeOrdersCount": orders.len(),
            "plannedBoardsQty": total_order_qty,
            "requirements": requirements,
        }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MrpSimulateBody {
    pub kit_id: Option<String>,
    pub target_qty: u64,
    pub extra_scrap_pct: Option<f64>,
}

#[post("/mrp/simulate")]
pub async fn mrp_simulate(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<MrpSimulateBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM stores_parts; SELECT * FROM bom_items;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let parts: Vec<Value> = res.take(0).unwrap_or_default();
    let bom_items: Vec<Value> = res.take(1).unwrap_or_default();
    let extra = body.extra_scrap_pct.unwrap_or(0.0).max(0.0);

    let mut part_map: HashMap<String, &Value> = HashMap::new();
    for p in &parts {
        if let Some(code) = p.get("part_code").and_then(Value::as_str) {
            part_map.insert(code.to_string(), p);
        }
    }

    let mut total_procurement_irr = 0i64;
    let lines: Vec<Value> = bom_items
        .iter()
        .map(|bi| {
            let pcode = bi.get("part_code").and_then(Value::as_str).unwrap_or("");
            let per_board = bi.get("qty_per_board").and_then(Value::as_u64).unwrap_or(1);
            let scrap = bi.get("scrap_pct").and_then(Value::as_f64).unwrap_or(1.5) + extra;
            let gross = compute_gross_component_qty(body.target_qty.max(1), per_board, scrap);
            let (on_hand, incoming, reserved, ref_price) = part_map
                .get(pcode)
                .map(|p| {
                    (
                        p.get("stock_qty").and_then(Value::as_u64).unwrap_or(0),
                        p.get("incoming_po_qty").and_then(Value::as_u64).unwrap_or(0),
                        p.get("reserved_qty").and_then(Value::as_u64).unwrap_or(0),
                        p.get("ref_unit_price_irr").and_then(Value::as_i64).unwrap_or(0),
                    )
                })
                .unwrap_or((0, 0, 0, 0));
            let shortage = compute_net_shortage(gross, on_hand, incoming, reserved);
            let cost = (shortage as i64).saturating_mul(ref_price);
            total_procurement_irr = total_procurement_irr.saturating_add(cost);
            json!({
                "partCode": pcode,
                "grossRequired": gross,
                "netShortage": shortage,
                "estimatedCostIrr": cost,
            })
        })
        .collect();

    HttpResponse::Ok().json(json!({
        "kitId": body.kit_id,
        "targetQty": body.target_qty,
        "totalProcurementIrr": total_procurement_irr,
        "lines": lines,
    }))
}

#[get("/predictions/overview")]
pub async fn predictions_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "predictions:overview") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM stores_parts; SELECT * FROM crm_accounts;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let parts: Vec<Value> = res.take(0).unwrap_or_default();
    let accounts: Vec<Value> = res.take(1).unwrap_or_default();
    let stock_forecast = build_forecast_rows(&parts);
    let reorder_radar: Vec<Value> = accounts
        .iter()
        .map(|a| {
            let cycle = a.get("reorder_cycle_days").and_then(Value::as_i64).unwrap_or(30);
            let ago = a.get("last_order_days_ago").and_then(Value::as_i64).unwrap_or(0);
            let due_in = cycle - ago;
            json!({
                "accountId": a.get("id"),
                "nameFa": a.get("name_fa"),
                "nameEn": a.get("name_en"),
                "dueInDays": due_in,
                "urgency": if due_in <= 5 { "IMMINENT" } else if due_in <= 14 { "UPCOMING" } else { "HEALTHY" }
            })
        })
        .collect();

    state.store_and_serve_json(
        &req,
        "predictions:overview".into(),
        &json!({
            "stockForecast": stock_forecast,
            "reorderRadar": reorder_radar,
        }),
        Duration::from_secs(20),
    )
}

