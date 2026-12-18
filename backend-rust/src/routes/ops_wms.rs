use crate::db::surreal::AppState;
use crate::math::oxide_math::{
    compute_gross_component_qty, compute_net_shortage, compute_pack_aligned_order_qty,
    compute_runway_days, compute_weighted_daily_burn, get_runway_status,
};
use crate::routes::auth::AuthUser;
use actix_web::{get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

fn build_forecast_rows(parts: &[Value]) -> Vec<Value> {
    parts
        .iter()
        .map(|p| {
            let code = p.get("part_code").and_then(Value::as_str).unwrap_or("");
            let name_fa = p.get("name_fa").and_then(Value::as_str).unwrap_or("");
            let name_en = p.get("name_en").and_then(Value::as_str).unwrap_or("");
            let stock = p.get("stock_qty").and_then(Value::as_f64).unwrap_or(0.0);
            let reserved = p.get("reserved_qty").and_then(Value::as_f64).unwrap_or(0.0);
            let incoming = p.get("incoming_po_qty").and_then(Value::as_f64).unwrap_or(0.0);
            let u30 = p.get("daily_burn_30d").and_then(Value::as_f64).unwrap_or(0.0);
            let u60 = p.get("daily_burn_60d").and_then(Value::as_f64).unwrap_or(0.0);
            let u90 = p.get("daily_burn_90d").and_then(Value::as_f64).unwrap_or(0.0);
            let lead = p.get("lead_time_days").and_then(Value::as_i64).unwrap_or(10);
            let pack = p.get("pack_size").and_then(Value::as_u64).unwrap_or(100);
            let ref_price = p
                .get("ref_unit_price_irr")
                .and_then(Value::as_i64)
                .unwrap_or(0);

            let net_avail = (stock - reserved).max(0.0);
            let daily_burn = compute_weighted_daily_burn(u30, u60, u90);
            let runway_days = compute_runway_days(net_avail, incoming, daily_burn, 0.0);
            let status = get_runway_status(runway_days, lead);
            let recommended_qty =
                compute_pack_aligned_order_qty(daily_burn, 45.0, net_avail + incoming, pack);

            json!({
                "partCode": code,
                "nameFa": name_fa,
                "nameEn": name_en,
                "stockQty": stock as i64,
                "reservedQty": reserved as i64,
                "incomingPoQty": incoming as i64,
                "dailyBurn": daily_burn,
                "runwayDays": runway_days,
                "leadTimeDays": lead,
                "status": status,
                "recommendedOrderQty": recommended_qty,
                "estimatedOrderIrr": (recommended_qty as i64).saturating_mul(ref_price),
                "refUnitPriceIrr": ref_price,
            })
        })
        .collect()
}

#[get("/kits")]
pub async fn list_kits(req: HttpRequest, state: web::Data<Arc<AppState>>) -> HttpResponse {
    if let Some(hit) = state.try_serve_cached(&req, "ops:kits") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM kits ORDER BY code ASC;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let kits: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "ops:kits".into(),
        &json!({ "kits": kits }),
        Duration::from_secs(20),
    )
}

#[get("/ops/overview")]
pub async fn ops_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "ops:overview") {
        return hit;
    }

    // Batched multi-statement query — zero N+1 round-trips
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM production_orders ORDER BY created_at DESC LIMIT 100;
             SELECT * FROM kits ORDER BY code ASC;
             SELECT * FROM bom_revisions ORDER BY created_at DESC LIMIT 50;
             SELECT * FROM bom_items LIMIT 500;
             SELECT * FROM rma_repairs ORDER BY created_at DESC LIMIT 100;
             SELECT * FROM purchase_alerts ORDER BY created_at DESC LIMIT 50;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let orders: Vec<Value> = res.take(0).unwrap_or_default();
    let kits: Vec<Value> = res.take(1).unwrap_or_default();
    let bom_revisions: Vec<Value> = res.take(2).unwrap_or_default();
    let bom_items: Vec<Value> = res.take(3).unwrap_or_default();
    let rma_repairs: Vec<Value> = res.take(4).unwrap_or_default();
    let purchase_alerts: Vec<Value> = res.take(5).unwrap_or_default();

    state.store_and_serve_json(
        &req,
        "ops:overview".into(),
        &json!({
            "orders": orders,
            "kits": kits,
            "bomRevisions": bom_revisions,
            "bomItems": bom_items,
            "rmaRepairs": rma_repairs,
            "purchaseAlerts": purchase_alerts,
            "mtsBufferTarget": state.get_setting_f64("monthly_mts_buffer_target", 100.0) as i64,
        }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleOrderBody {
    pub kit_id: String,
    pub qty: i64,
    pub client_name: Option<String>,
    pub priority: Option<String>,
}

#[post("/ops/orders/schedule")]
pub async fn schedule_ops_order(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<ScheduleOrderBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if body.qty <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "تعداد سفارش باید بیشتر از صفر باشد.",
            "errorEn": "Order quantity must be positive."
        }));
    }
    let id = format!("ORD-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let client = body
        .client_name
        .clone()
        .unwrap_or_else(|| "Internal MTS Buffer".to_string());
    let _ = state
        .db
        .query(
            "CREATE production_orders CONTENT {
                id: $id, kit_id: $kid, kit_name: $kid, qty: $qty, unit_price_irr: 0,
                total_irr: 0, deposit_required_irr: 0, deposit_verified: true, balance_verified: false,
                client_user_id: $uid, client_name: $cn, status: 'SCHEDULED', priority: $pr,
                sla_deadline: $now, created_at: $now
            };",
        )
        .bind(("id", id.clone()))
        .bind(("kid", body.kit_id.clone()))
        .bind(("qty", body.qty))
        .bind(("uid", auth.user.id.clone()))
        .bind(("cn", client))
        .bind(("pr", body.priority.clone().unwrap_or_else(|| "NORMAL".into())))
        .bind(("now", now))
        .await;

    state.bump_generation();
    state.emit_event("ops", &id, &auth.user.full_name_en, "Scheduled production order");
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BomImportBody {
    pub kit_id: String,
    pub revision: String,
    pub csv_text: String,
}

#[post("/ops/bom/import")]
pub async fn import_altium_bom(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<BomImportBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }
    let rev_id = format!("bom-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();

    let Ok(mut pres) = state
        .db
        .query("SELECT part_code FROM stores_parts;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let parts: Vec<Value> = pres.take(0).unwrap_or_default();
    let known: std::collections::HashSet<String> = parts
        .iter()
        .filter_map(|p| p.get("part_code").and_then(Value::as_str))
        .map(|s| s.to_ascii_uppercase())
        .collect();

    let mut parsed_items: Vec<Value> = Vec::new();
    let mut matched_count = 0usize;
    for (idx, line) in body.csv_text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || (idx == 0 && trimmed.to_ascii_lowercase().contains("designator")) {
            continue;
        }
        let cols: Vec<&str> = trimmed.split(',').map(str::trim).collect();
        if cols.len() < 2 {
            continue;
        }
        let designator = cols[0].to_string();
        let part_code = cols[1].to_ascii_uppercase();
        let qty = cols
            .get(2)
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(1)
            .max(1);
        let scrap = cols
            .get(3)
            .and_then(|s| s.parse::<f64>().ok())
            .unwrap_or(1.5)
            .clamp(0.0, 25.0);
        let matched = known.contains(&part_code);
        if matched {
            matched_count += 1;
        }
        parsed_items.push(json!({
            "id": format!("bi-{}-{}", rev_id, idx),
            "revision_id": rev_id,
            "designator": designator,
            "part_code": part_code,
            "qty_per_board": qty,
            "scrap_pct": scrap,
            "matched": matched
        }));
    }

    let line_count = parsed_items.len() as i64;
    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             CREATE bom_revisions CONTENT {
                 id: $rid, kit_id: $kid, revision: $rev, source: 'Altium CSV Import',
                 status: 'ACTIVE', line_count: $cnt, created_at: $now
             };
             FOR $item IN $items {
                 CREATE bom_items CONTENT $item;
             };
             COMMIT TRANSACTION;",
        )
        .bind(("rid", rev_id.clone()))
        .bind(("kid", body.kit_id.clone()))
        .bind(("rev", body.revision.clone()))
        .bind(("cnt", line_count))
        .bind(("now", now))
        .bind(("items", parsed_items))
        .await;

    state.bump_generation();
    HttpResponse::Created().json(json!({
        "ok": true,
        "revisionId": rev_id,
        "lineCount": line_count,
        "matchedCount": matched_count,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordPurchaseBody {
    pub part_code: String,
    pub qty: i64,
    pub unit_price_irr: i64,
    pub supplier: Option<String>,
}

#[post("/ops/purchases/record")]
pub async fn record_ops_purchase(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<RecordPurchaseBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    if body.qty <= 0 || body.unit_price_irr <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "تعداد و قیمت واحد خرید باید مثبت باشد.",
            "errorEn": "Quantity and unit price must be positive."
        }));
    }
    let now = Utc::now().to_rfc3339();
    let aid = format!("PA-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE stores_parts SET stock_qty += $qty, last_buy_unit_irr = $uprice WHERE part_code = $code;
             CREATE purchase_alerts CONTENT {
                 id: $aid, part_code: $code, qty: $qty, unit_price_irr: $uprice,
                 supplier: $sup, actor: $actor, created_at: $now
             };
             COMMIT TRANSACTION;",
        )
        .bind(("qty", body.qty))
        .bind(("uprice", body.unit_price_irr))
        .bind(("code", body.part_code.clone()))
        .bind(("aid", aid.clone()))
        .bind(("sup", body.supplier.clone().unwrap_or_else(|| "Direct Market".into())))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;

    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": aid }))
}

#[derive(Deserialize)]
pub struct RmaStatusBody {
    pub status: String,
    pub notes: Option<String>,
}

#[patch("/ops/rma/{id}/status")]
pub async fn patch_rma_status(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<RmaStatusBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:rma") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE rma_repairs SET status = $st, notes = $notes WHERE id = $id;")
        .bind(("st", body.status.clone()))
        .bind(("notes", body.notes.clone()))
        .bind(("id", id.clone()))
        .await;

    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id, "status": body.status }))
}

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

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(list_kits)
        .service(ops_overview)
        .service(schedule_ops_order)
        .service(import_altium_bom)
        .service(record_ops_purchase)
        .service(patch_rma_status)
        .service(list_wms_parts)
        .service(wms_overview)
        .service(wms_forecast)
        .service(wms_transfer)
        .service(wms_cycle_count)
        .service(mrp_plan)
        .service(mrp_simulate)
        .service(predictions_overview);
}
