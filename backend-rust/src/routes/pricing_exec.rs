use crate::db::surreal::AppState;
use crate::math::oxide_math::{
    calculate_bom_cascade_delta, calculate_dynamic_suggested_price, evaluate_asymmetric_purchase,
};
use crate::routes::auth::AuthUser;
use actix_web::{get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use futures_util::stream;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

#[get("/pricing/overview")]
pub async fn pricing_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "pricing:overview") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM macro_indices ORDER BY code ASC;
             SELECT * FROM stores_parts ORDER BY part_code ASC;
             SELECT * FROM kits ORDER BY code ASC;
             SELECT * FROM procurement_margin_logs ORDER BY created_at DESC LIMIT 50;
             SELECT * FROM price_proposals ORDER BY created_at DESC LIMIT 30;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let indices: Vec<Value> = res.take(0).unwrap_or_default();
    let parts: Vec<Value> = res.take(1).unwrap_or_default();
    let kits: Vec<Value> = res.take(2).unwrap_or_default();
    let margin_logs: Vec<Value> = res.take(3).unwrap_or_default();
    let proposals: Vec<Value> = res.take(4).unwrap_or_default();

    let usd_base = indices
        .iter()
        .find(|i| i.get("code").and_then(Value::as_str) == Some("USD_FREE"))
        .and_then(|i| i.get("base_value").and_then(Value::as_f64))
        .unwrap_or(580_000.0);
    let usd_curr = indices
        .iter()
        .find(|i| i.get("code").and_then(Value::as_str) == Some("USD_FREE"))
        .and_then(|i| i.get("current_value").and_then(Value::as_f64))
        .unwrap_or(usd_base);
    let buffer_pct = state.get_setting_f64("default_inflation_buffer_pct", 15.0);

    let suggested_kits: Vec<Value> = kits
        .iter()
        .map(|k| {
            let base = k.get("base_cost_irr").and_then(Value::as_i64).unwrap_or(0);
            let margin = k.get("margin_pct").and_then(Value::as_f64).unwrap_or(38.0);
            let dyn_p = calculate_dynamic_suggested_price(base, usd_base, usd_curr, buffer_pct, margin);
            json!({
                "id": k.get("id"),
                "code": k.get("code"),
                "nameFa": k.get("name_fa"),
                "nameEn": k.get("name_en"),
                "baseCostIrr": base,
                "currentSalePriceIrr": k.get("sale_price_irr"),
                "dynamicSuggested": dyn_p
            })
        })
        .collect();

    state.store_and_serve_json(
        &req,
        "pricing:overview".into(),
        &json!({
            "indices": indices,
            "parts": parts,
            "kits": kits,
            "suggestedKits": suggested_kits,
            "marginLogs": margin_logs,
            "proposals": proposals,
            "inflationBufferPct": buffer_pct,
        }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchIndexBody {
    pub current_value: f64,
}

#[patch("/pricing/indices/{code}")]
pub async fn patch_macro_index(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchIndexBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    if !body.current_value.is_finite() || body.current_value <= 0.0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "مقدار شاخص باید عددی مثبت باشد.",
            "errorEn": "Index value must be a positive finite number."
        }));
    }
    let code = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE macro_indices SET current_value = $v, updated_at = $now WHERE code = $c;")
        .bind(("v", body.current_value))
        .bind(("now", now))
        .bind(("c", code.clone()))
        .await;

    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "code": code, "currentValue": body.current_value }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchPartRefBody {
    pub ref_unit_price_irr: i64,
}

#[patch("/pricing/parts/{partCode}/reference")]
pub async fn patch_part_reference(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchPartRefBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    if body.ref_unit_price_irr <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "قیمت مرجع باید مثبت باشد.",
            "errorEn": "Reference price must be positive."
        }));
    }
    let code = path.into_inner();
    let _ = state
        .db
        .query("UPDATE stores_parts SET ref_unit_price_irr = $p WHERE part_code = $c;")
        .bind(("p", body.ref_unit_price_irr))
        .bind(("c", code.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "partCode": code }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseEvaluateBody {
    pub part_code: String,
    pub qty: i64,
    pub buy_unit_irr: i64,
    pub apply_cascade_live: Option<bool>,
}

#[post("/pricing/purchase-evaluate")]
pub async fn pricing_purchase_evaluate(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<PurchaseEvaluateBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT part_code, ref_unit_price_irr FROM stores_parts WHERE part_code = $code LIMIT 1;")
        .bind(("code", body.part_code.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let ref_unit = rows
        .first()
        .and_then(|r| r.get("ref_unit_price_irr"))
        .and_then(Value::as_i64)
        .unwrap_or(body.buy_unit_irr);

    let eval = evaluate_asymmetric_purchase(body.qty, ref_unit, body.buy_unit_irr);
    let now = Utc::now().to_rfc3339();
    let log_id = format!("PML-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);

    if eval.rule == "CHEAPER_BUY_MARGIN_CAPTURED" && eval.procurement_margin_irr > 0 {
        let je_id = format!("JE-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
        let _ = state
            .db
            .query(
                "BEGIN TRANSACTION;
                 CREATE procurement_margin_logs CONTENT {
                     id: $id, part_code: $code, qty: $qty, ref_unit_irr: $ref_u, buy_unit_irr: $buy_u,
                     margin_irr: $margin, rule: $rule, actor: $actor, created_at: $now
                 };
                 CREATE journal_entries CONTENT {
                     id: $je_id, voucher_type: 'PROCUREMENT_MARGIN', memo: $memo,
                     actor: $actor, created_at: $now
                 };
                 CREATE journal_lines CONTENT { journal_id: $je_id, account_code: '1200', debit_irr: $margin, credit_irr: 0 };
                 CREATE journal_lines CONTENT { journal_id: $je_id, account_code: '4300', debit_irr: 0, credit_irr: $margin };
                 COMMIT TRANSACTION;",
            )
            .bind(("id", log_id))
            .bind(("je_id", je_id))
            .bind(("code", body.part_code.clone()))
            .bind(("qty", body.qty))
            .bind(("ref_u", ref_unit))
            .bind(("buy_u", body.buy_unit_irr))
            .bind(("margin", eval.procurement_margin_irr))
            .bind(("rule", eval.rule.to_string()))
            .bind(("memo", format!("Rule #1 Procurement Margin Capture ({})", body.part_code)))
            .bind(("actor", auth.user.full_name_en.clone()))
            .bind(("now", now))
            .await;
    } else if eval.should_cascade_up && body.apply_cascade_live.unwrap_or(false) {
        let buffer = state.get_setting_f64("default_inflation_buffer_pct", 15.0);
        let cascade = calculate_bom_cascade_delta(48_500_000, 1, ref_unit, eval.new_reference_price_irr, buffer, 38.0);
        let prop_id = format!("PROP-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
        let _ = state
            .db
            .query(
                "BEGIN TRANSACTION;
                 UPDATE stores_parts SET ref_unit_price_irr = $new_ref, last_buy_unit_irr = $new_ref WHERE part_code = $code;
                 CREATE price_proposals CONTENT {
                     id: $pid, kit_id: 'kit-plc-400', kit_name: $code,
                     trigger_reason: 'Rule #3 Over-Reference Purchase Cascade',
                     old_price_irr: 78000000, proposed_price_irr: $prop_price, crc_buffer_pct: $buf,
                     status: 'PENDING', created_by: $actor, created_at: $now
                 };
                 COMMIT TRANSACTION;",
            )
            .bind(("new_ref", eval.new_reference_price_irr))
            .bind(("code", body.part_code.clone()))
            .bind(("pid", prop_id))
            .bind(("prop_price", cascade.proposed_sale_price_irr))
            .bind(("buf", buffer))
            .bind(("actor", auth.user.full_name_en.clone()))
            .bind(("now", now))
            .await;
    }

    state.bump_generation();
    HttpResponse::Ok().json(json!({
        "evaluation": eval,
        "refUnitIrr": ref_unit,
    }))
}

#[get("/executive/analytics")]
pub async fn executive_analytics(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("analytics:executive") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "exec:analytics") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM historical_board_costs ORDER BY year_jalali ASC;
             SELECT * FROM monthly_scrap_metrics ORDER BY month ASC;
             SELECT * FROM worker_metrics;
             SELECT * FROM price_proposals ORDER BY created_at DESC LIMIT 30;
             SELECT * FROM production_orders;
             SELECT * FROM kits;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let historical_costs: Vec<Value> = res.take(0).unwrap_or_default();
    let scrap_metrics: Vec<Value> = res.take(1).unwrap_or_default();
    let worker_metrics: Vec<Value> = res.take(2).unwrap_or_default();
    let proposals: Vec<Value> = res.take(3).unwrap_or_default();
    let orders: Vec<Value> = res.take(4).unwrap_or_default();
    let kits: Vec<Value> = res.take(5).unwrap_or_default();

    let total_order_book_irr: i64 = orders
        .iter()
        .map(|o| o.get("total_irr").and_then(Value::as_i64).unwrap_or(0))
        .sum();
    let pending_proposals = proposals
        .iter()
        .filter(|p| p.get("status").and_then(Value::as_str) == Some("PENDING"))
        .count();

    state.store_and_serve_json(
        &req,
        "exec:analytics".into(),
        &json!({
            "kpis": {
                "totalOrderBookIrr": total_order_book_irr,
                "activeOrders": orders.len(),
                "pendingProposals": pending_proposals,
                "activeKits": kits.len(),
            },
            "historicalCosts": historical_costs,
            "scrapMetrics": scrap_metrics,
            "workerMetrics": worker_metrics,
            "proposals": proposals,
            "kits": kits,
        }),
        Duration::from_secs(15),
    )
}

#[get("/executive/bi")]
pub async fn executive_bi(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    executive_analytics(req, auth, state).await
}

#[post("/executive/proposals/{id}/approve")]
pub async fn approve_proposal(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    let id = path.into_inner();
    let Ok(mut res) = state
        .db
        .query("SELECT id, kit_id, proposed_price_irr FROM price_proposals WHERE id = $id LIMIT 1;")
        .bind(("id", id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let Some(prop) = rows.first() else {
        return HttpResponse::NotFound().finish();
    };
    let kit_id = prop.get("kit_id").and_then(Value::as_str).unwrap_or("").to_string();
    let price = prop.get("proposed_price_irr").and_then(Value::as_i64).unwrap_or(0);

    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE price_proposals SET status = 'APPROVED' WHERE id = $id;
             UPDATE kits SET sale_price_irr = $p WHERE id = $kid;
             COMMIT TRANSACTION;",
        )
        .bind(("id", id.clone()))
        .bind(("p", price))
        .bind(("kid", kit_id))
        .await;

    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            "تایید پیشنهاد قیمت CRC +15%",
            "Approved CRC +15% price proposal",
            &id,
            "warning",
            None,
        )
        .await;
    HttpResponse::Ok().json(json!({ "ok": true, "id": id, "status": "APPROVED" }))
}

#[post("/executive/proposals/{id}/reject")]
pub async fn reject_proposal(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query("UPDATE price_proposals SET status = 'REJECTED' WHERE id = $id;")
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id, "status": "REJECTED" }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchKitPricingBody {
    pub base_cost_irr: Option<i64>,
    pub sale_price_irr: Option<i64>,
    pub margin_pct: Option<f64>,
}

#[patch("/executive/kits/{id}/pricing")]
pub async fn patch_kit_pricing(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchKitPricingBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("pricing:master") {
        return resp;
    }
    let id = path.into_inner();
    let _ = state
        .db
        .query(
            "UPDATE kits SET
                base_cost_irr = IF $bc != NONE THEN $bc ELSE base_cost_irr END,
                sale_price_irr = IF $sp != NONE THEN $sp ELSE sale_price_irr END,
                margin_pct = IF $mp != NONE THEN $mp ELSE margin_pct END
             WHERE id = $id;",
        )
        .bind(("bc", body.base_cost_irr))
        .bind(("sp", body.sale_price_irr))
        .bind(("mp", body.margin_pct))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

// --- Hardware Power / Thermal Telemetry & IoT ---

#[get("/telemetry/live")]
pub async fn telemetry_live(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    if let Some(hit) = state.try_serve_cached(&req, "telemetry:live") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM hardware_telemetry ORDER BY recorded_at DESC LIMIT 60;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let frames: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "telemetry:live".into(),
        &json!({ "frames": frames }),
        Duration::from_secs(5),
    )
}

#[get("/executive/telemetry/history")]
pub async fn telemetry_history(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    telemetry_live(req, auth, state).await
}

#[get("/iot/telemetry")]
pub async fn iot_telemetry_get(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    telemetry_live(req, auth, state).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryIngestBody {
    pub device_id: Option<String>,
    pub voltage_v: f64,
    pub current_a: f64,
    pub temp_c: f64,
    pub efficiency_pct: Option<f64>,
}

#[post("/telemetry/ingest")]
pub async fn telemetry_ingest(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<TelemetryIngestBody>,
) -> HttpResponse {
    let id = format!("TEL-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let power_w = ((body.voltage_v * body.current_a) * 10.0).round() / 10.0;
    let status = if body.temp_c > 75.0 { "THERMAL_WARN" } else { "NOMINAL" };
    let _ = state
        .db
        .query(
            "CREATE hardware_telemetry CONTENT {
                id: $id, device_id: $dev, voltage_v: $v, current_a: $a, power_w: $pw,
                temp_c: $t, efficiency_pct: $eff, status: $st, recorded_at: $now
            };",
        )
        .bind(("id", id.clone()))
        .bind(("dev", body.device_id.clone().unwrap_or_else(|| "OX-JIG-BURN01".into())))
        .bind(("v", body.voltage_v))
        .bind(("a", body.current_a))
        .bind(("pw", power_w))
        .bind(("t", body.temp_c))
        .bind(("eff", body.efficiency_pct.unwrap_or(92.8)))
        .bind(("st", status.to_string()))
        .bind(("now", now))
        .await;

    state.bump_generation();
    state.emit_event("telemetry", &id, &auth.user.full_name_en, "Ingested telemetry frame");
    HttpResponse::Created().json(json!({ "ok": true, "id": id, "powerW": power_w, "status": status }))
}

#[post("/iot/telemetry")]
pub async fn iot_telemetry_post(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<TelemetryIngestBody>,
) -> HttpResponse {
    telemetry_ingest(auth, state, body).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadStepBody {
    pub target_current_a: f64,
    pub device_id: Option<String>,
}

#[post("/executive/telemetry/load-step")]
pub async fn telemetry_load_step(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<LoadStepBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("analytics:executive") {
        return resp;
    }
    let current = body.target_current_a.clamp(0.5, 40.0);
    let voltage = (24.2 - current * 0.015).max(22.0);
    let temp = 36.0 + current * 0.85;
    let power_w = ((voltage * current) * 10.0).round() / 10.0;
    let id = format!("TEL-STEP-{}", &uuid::Uuid::new_v4().simple().to_string()[..6]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query(
            "CREATE hardware_telemetry CONTENT {
                id: $id, device_id: $dev, voltage_v: $v, current_a: $a, power_w: $pw,
                temp_c: $t, efficiency_pct: 92.5, status: 'LOAD_STEP', recorded_at: $now
            };",
        )
        .bind(("id", id.clone()))
        .bind(("dev", body.device_id.clone().unwrap_or_else(|| "OX-JIG-BURN01".into())))
        .bind(("v", voltage))
        .bind(("a", current))
        .bind(("pw", power_w))
        .bind(("t", temp))
        .bind(("now", now))
        .await;

    state.bump_generation();
    state.emit_event("telemetry", &id, &auth.user.full_name_en, "Executed load-step test");
    HttpResponse::Ok().json(json!({ "ok": true, "id": id, "voltageV": voltage, "currentA": current, "powerW": power_w, "tempC": temp }))
}

#[get("/executive/telemetry/stream")]
pub async fn telemetry_stream(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    let _ = auth;
    let rx = state.events_tx.subscribe();
    let stream = stream::unfold(rx, |mut rx| async move {
        match rx.recv().await {
            Ok(evt) => {
                let data = serde_json::to_string(&evt).unwrap_or_else(|_| "{}".into());
                let chunk = format!("event: {}\ndata: {}\n\n", evt.topic, data);
                Some((Ok::<web::Bytes, actix_web::Error>(web::Bytes::from(chunk)), rx))
            }
            Err(_) => None,
        }
    });
    HttpResponse::Ok()
        .insert_header(("Content-Type", "text/event-stream"))
        .insert_header(("Cache-Control", "no-cache"))
        .streaming(stream)
}

// --- Deterministic Zero-LLM Executive Business Query Engine (Copilot) ---

#[get("/copilot/snapshot")]
pub async fn copilot_snapshot(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("analytics:executive") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "copilot:snapshot") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT count() FROM production_orders GROUP ALL;
             SELECT count() FROM mes_andon_alerts WHERE status = 'OPEN' GROUP ALL;
             SELECT count() FROM price_proposals WHERE status = 'PENDING' GROUP ALL;
             SELECT * FROM bank_petty_wallets;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let orders_c: Vec<Value> = res.take(0).unwrap_or_default();
    let andon_c: Vec<Value> = res.take(1).unwrap_or_default();
    let prop_c: Vec<Value> = res.take(2).unwrap_or_default();
    let wallets: Vec<Value> = res.take(3).unwrap_or_default();
    let total_cash_irr: i64 = wallets
        .iter()
        .map(|w| w.get("balance_irr").and_then(Value::as_i64).unwrap_or(0))
        .sum();

    state.store_and_serve_json(
        &req,
        "copilot:snapshot".into(),
        &json!({
            "ordersCount": orders_c.first().and_then(|v| v.get("count")).and_then(Value::as_i64).unwrap_or(0),
            "openAndonCount": andon_c.first().and_then(|v| v.get("count")).and_then(Value::as_i64).unwrap_or(0),
            "pendingProposals": prop_c.first().and_then(|v| v.get("count")).and_then(Value::as_i64).unwrap_or(0),
            "totalCashIrr": total_cash_irr,
        }),
        Duration::from_secs(15),
    )
}

#[derive(Deserialize)]
pub struct CopilotAskBody {
    pub query: String,
}

#[post("/copilot/ask")]
pub async fn copilot_ask(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CopilotAskBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("analytics:executive") {
        return resp;
    }
    let q = body.query.to_ascii_lowercase();
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM bank_petty_wallets;
             SELECT * FROM stores_parts;
             SELECT * FROM production_orders;
             SELECT * FROM price_proposals WHERE status = 'PENDING';",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let wallets: Vec<Value> = res.take(0).unwrap_or_default();
    let parts: Vec<Value> = res.take(1).unwrap_or_default();
    let orders: Vec<Value> = res.take(2).unwrap_or_default();
    let proposals: Vec<Value> = res.take(3).unwrap_or_default();

    let total_cash: i64 = wallets
        .iter()
        .map(|w| w.get("balance_irr").and_then(Value::as_i64).unwrap_or(0))
        .sum();
    let total_orders: i64 = orders
        .iter()
        .map(|o| o.get("total_irr").and_then(Value::as_i64).unwrap_or(0))
        .sum();
    let low_parts: Vec<String> = parts
        .iter()
        .filter(|p| p.get("stock_qty").and_then(Value::as_i64).unwrap_or(0) < 150)
        .filter_map(|p| p.get("part_code").and_then(Value::as_str).map(String::from))
        .collect();

    let (answer_fa, answer_en) = if q.contains("cash") || q.contains("نقد") || q.contains("bank") || q.contains("بانک") {
        (
            format!("مجموع موجودی نقد و بانک فعلی: {} ریال ({} کیف پول فعال).", total_cash, wallets.len()),
            format!("Current combined Bank & Petty Cash balance: {} IRR across {} wallets.", total_cash, wallets.len()),
        )
    } else if q.contains("stock") || q.contains("shortage") || q.contains("انبار") || q.contains("کمبود") {
        (
            format!("اقلام با موجودی زیر ۱۵۰ عدد: {} (مجموع {} قطعه ثبت‌شده).", low_parts.join(", "), parts.len()),
            format!("Components below 150 units: {} (out of {} tracked SKUs).", low_parts.join(", "), parts.len()),
        )
    } else {
        (
            format!("خلاصه اجرایی زنده: {} سفارش فعال به ارزش {} ریال، {} پیشنهاد قیمت در انتظار تایید، موجودی نقد {} ریال.", orders.len(), total_orders, proposals.len(), total_cash),
            format!("Live Executive Snapshot: {} active orders totaling {} IRR, {} pending CRC proposals, {} IRR liquid cash.", orders.len(), total_orders, proposals.len(), total_cash),
        )
    };

    HttpResponse::Ok().json(json!({
        "answerFa": answer_fa,
        "answerEn": answer_en,
        "engine": "deterministic-surrealql",
        "metrics": {
            "totalCashIrr": total_cash,
            "totalOrderBookIrr": total_orders,
            "lowStockParts": low_parts,
            "pendingProposals": proposals.len()
        }
    }))
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(pricing_overview)
        .service(patch_macro_index)
        .service(patch_part_reference)
        .service(pricing_purchase_evaluate)
        .service(executive_analytics)
        .service(executive_bi)
        .service(approve_proposal)
        .service(reject_proposal)
        .service(patch_kit_pricing)
        .service(telemetry_live)
        .service(telemetry_history)
        .service(iot_telemetry_get)
        .service(telemetry_ingest)
        .service(iot_telemetry_post)
        .service(telemetry_load_step)
        .service(telemetry_stream)
        .service(copilot_snapshot)
        .service(copilot_ask);
}
