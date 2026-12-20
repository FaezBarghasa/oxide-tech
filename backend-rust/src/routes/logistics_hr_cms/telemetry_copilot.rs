use crate::db::surreal::{AppState, RealtimeEvent};
use crate::routes::auth::AuthUser;
use crate::security::generate_session_token;
use crate::services::sms::dispatch_omnichannel_alert;
use actix_web::{delete, get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use oxide_shared::money::{Rial, RialSum};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

// --- Hardware Telemetry & Edge Diagnostics ---

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryIngestBody {
    pub node_id: String,
    pub node_name: Option<String>,
    pub bus_voltage_v: f64,
    pub load_current_a: f64,
    pub chamber_temp_c: f64,
    pub heatsink_temp_c: Option<f64>,
    pub relay_cycles: Option<i64>,
    pub health_status: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryLoadStepBody {
    pub node_id: String,
    pub target_load_pct: f64,
    pub note: Option<String>,
}

#[get("/hardware/telemetry")]
pub async fn get_hardware_telemetry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if !auth.has_permission("workorders:execute") && !auth.has_permission("ops:inventory") {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "سطح دسترسی برای مشاهده تله‌متری سخت‌افزار کافی نیست.",
            "errorEn": "Forbidden: missing telemetry read permission."
        }));
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM hardware_telemetry ORDER BY updated_at DESC LIMIT 64;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let mut nodes: Vec<Value> = res.take(0).unwrap_or_default();
    if nodes.is_empty() {
        let now = Utc::now().to_rfc3339();
        nodes = vec![
            json!({
                "node_id": "OX-TEST-RIG-01",
                "node_name": "Burn-In Thermal Chamber #1",
                "bus_voltage_v": 24.02,
                "load_current_a": 1.84,
                "chamber_temp_c": 37.0,
                "heatsink_temp_c": 41.2,
                "relay_cycles": 1420,
                "health_status": "NOMINAL",
                "updated_at": now,
            }),
            json!({
                "node_id": "OX-MCU-SYNC-02",
                "node_name": "RTIC v2 Dual PT1000 Bench",
                "bus_voltage_v": 12.01,
                "load_current_a": 0.42,
                "chamber_temp_c": 25.4,
                "heatsink_temp_c": 29.8,
                "relay_cycles": 318,
                "health_status": "NOMINAL",
                "updated_at": now,
            }),
        ];
    }
    HttpResponse::Ok().json(json!({
        "nodes": nodes,
        "streamUrl": "/api/realtime/stream",
        "timestamp": Utc::now().to_rfc3339(),
    }))
}

#[post("/hardware/telemetry/ingest")]
pub async fn ingest_hardware_telemetry(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<TelemetryIngestBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("workorders:execute") {
        return resp;
    }
    let node_id = body.node_id.trim();
    if node_id.is_empty() || node_id.len() > 64 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "شناسه نود سخت‌افزاری نامعتبر است.",
            "errorEn": "Invalid hardware node_id."
        }));
    }
    if !(0.0..=500.0).contains(&body.bus_voltage_v)
        || !(0.0..=500.0).contains(&body.load_current_a)
        || !(-100.0..=500.0).contains(&body.chamber_temp_c)
    {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "مقادیر تله‌متری خارج از بازه فیزیکی مجاز است.",
            "errorEn": "Telemetry reading outside valid physical bounds."
        }));
    }
    let now = Utc::now().to_rfc3339();
    let health_status = body
        .health_status
        .clone()
        .unwrap_or_else(|| {
            if body.chamber_temp_c > 110.0 || body.bus_voltage_v < 5.0 {
                "WARNING".into()
            } else {
                "NOMINAL".into()
            }
        })
        .to_ascii_uppercase();
    let node_name = body
        .node_name
        .clone()
        .unwrap_or_else(|| node_id.to_string());
    let heatsink_c = body.heatsink_temp_c.unwrap_or(body.chamber_temp_c + 4.0);
    let relay_cycles = body.relay_cycles.unwrap_or(0).max(0);

    let res = state
        .db
        .query(
            "DELETE hardware_telemetry WHERE node_id = $nid;
             CREATE hardware_telemetry CONTENT {
                 node_id: $nid,
                 node_name: $nname,
                 bus_voltage_v: $v,
                 load_current_a: $a,
                 chamber_temp_c: $t,
                 heatsink_temp_c: $ht,
                 relay_cycles: $rc,
                 health_status: $hs,
                 actor: $actor,
                 updated_at: $now
             };",
        )
        .bind(("nid", node_id.to_string()))
        .bind(("nname", node_name))
        .bind(("v", body.bus_voltage_v))
        .bind(("a", body.load_current_a))
        .bind(("t", body.chamber_temp_c))
        .bind(("ht", heatsink_c))
        .bind(("rc", relay_cycles))
        .bind(("hs", health_status.clone()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now.clone()))
        .await;

    if let Err(err) = res.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "ثبت تله‌متری با خطا مواجه شد.",
            "errorEn": format!("Failed to store telemetry: {}", err)
        }));
    }

    let _ = state.events_tx.send(RealtimeEvent {
        topic: "telemetry".into(),
        entity_id: node_id.to_string(),
        actor: auth.user.full_name_en.clone(),
        summary: format!(
            "{} | {:.2}V {:.2}A {:.1}C ({})",
            node_id, body.bus_voltage_v, body.load_current_a, body.chamber_temp_c, health_status
        ),
        timestamp: now.clone(),
    });

    HttpResponse::Ok().json(json!({
        "ok": true,
        "nodeId": node_id,
        "healthStatus": health_status,
        "updatedAt": now,
    }))
}

#[post("/hardware/telemetry/load-step")]
pub async fn trigger_hardware_load_step(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<TelemetryLoadStepBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let node_id = body.node_id.trim();
    if node_id.is_empty() || !(0.0..=100.0).contains(&body.target_load_pct) {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "شناسه نود یا درصد بار نامعتبر است (۰ تا ۱۰۰).",
            "errorEn": "Invalid node_id or target_load_pct (must be 0..=100)."
        }));
    }
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE hardware_telemetry SET target_load_pct = $pct, updated_at = $now WHERE node_id = $nid;")
        .bind(("pct", body.target_load_pct))
        .bind(("now", now.clone()))
        .bind(("nid", node_id.to_string()))
        .await;

    let _ = state.events_tx.send(RealtimeEvent {
        topic: "telemetry.load_step".into(),
        entity_id: node_id.to_string(),
        actor: auth.user.full_name_en.clone(),
        summary: format!(
            "Load step -> {:.1}% on {} ({})",
            body.target_load_pct,
            node_id,
            body.note.clone().unwrap_or_default()
        ),
        timestamp: now.clone(),
    });

    HttpResponse::Ok().json(json!({
        "ok": true,
        "nodeId": node_id,
        "targetLoadPct": body.target_load_pct,
        "dispatchedAt": now,
    }))
}

// --- Read-Only Parameterized Copilot Q&A (Zero Raw SQL, Strict RBAC Isolation) ---

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopilotQueryBody {
    pub prompt: String,
    pub lang: Option<String>,
}

#[post("/copilot/query")]
pub async fn copilot_query(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CopilotQueryBody>,
) -> HttpResponse {
    let raw = body.prompt.trim();
    if raw.is_empty() || raw.len() > 400 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "متن پرسش باید بین ۱ تا ۴۰۰ کاراکتر باشد.",
            "errorEn": "Query prompt must be between 1 and 400 characters."
        }));
    }
    let lower = raw.to_lowercase();

    // Fixed read-only intent router — NEVER accepts raw SurrealQL or mutations.
    let intent = if lower.contains("check")
        || lower.contains("sayadi")
        || raw.contains("چک")
        || raw.contains("صیادی")
        || raw.contains("برگشتی")
    {
        "checks"
    } else if lower.contains("crc")
        || lower.contains("margin")
        || lower.contains("price")
        || raw.contains("حاشیه")
        || raw.contains("قیمت")
        || raw.contains("تورم")
    {
        "crc_margin"
    } else if lower.contains("invoice")
        || lower.contains("receivable")
        || lower.contains("debt")
        || lower.contains("credit")
        || raw.contains("فاکتور")
        || raw.contains("بده")
        || raw.contains("مالی")
    {
        "finance"
    } else if lower.contains("stock")
        || lower.contains("shortage")
        || lower.contains("part")
        || lower.contains("bom")
        || lower.contains("inventory")
        || raw.contains("موجودی")
        || raw.contains("انبار")
        || raw.contains("قطعه")
        || raw.contains("کمبود")
    {
        "inventory"
    } else if lower.contains("work")
        || lower.contains("order")
        || lower.contains("strike")
        || lower.contains("lot")
        || raw.contains("تولید")
        || raw.contains("کارگاه")
        || raw.contains("خطا")
    {
        "production"
    } else {
        "summary"
    };

    match intent {
        "checks" => {
            if let Err(resp) = auth.require_permission("finance:view") {
                return resp;
            }
            let Ok(mut res) = state
                .db
                .query("SELECT id, sayadi_id, party_name, direction, amount_irr, status, due_date FROM sayadi_checks LIMIT 100;")
                .await
            else {
                return HttpResponse::InternalServerError().finish();
            };
            let rows: Vec<Value> = res.take(0).unwrap_or_default();
            let bounced_count = rows
                .iter()
                .filter(|r| r.get("status").and_then(|v| v.as_str()) == Some("BOUNCED"))
                .count();
            let pending_count = rows
                .iter()
                .filter(|r| r.get("status").and_then(|v| v.as_str()) == Some("PENDING"))
                .count();
            let mut pending_sum = RialSum::ZERO;
            for r in &rows {
                if r.get("status").and_then(|v| v.as_str()) == Some("PENDING") {
                    let amt = r.get("amount_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0);
                    pending_sum = pending_sum.checked_add(Rial::new(amt)).unwrap_or(pending_sum);
                }
            }
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("تعداد {} چک صیادی در جریان (جمع {} ریال) و {} چک برگشتی ثبت شده است.", pending_count, pending_sum.0, bounced_count),
                "answerEn": format!("{} pending Sayadi checks totaling {} IRR, with {} bounced checks on record.", pending_count, pending_sum.0, bounced_count),
                "data": { "pendingCount": pending_count, "bouncedCount": bounced_count, "pendingTotalIrr": pending_sum.0 }
            }))
        }
        "finance" => {
            if let Err(resp) = auth.require_permission("finance:view") {
                return resp;
            }
            let Ok(mut res) = state
                .db
                .query("SELECT id, party_name, total_irr, paid_irr, status FROM invoices LIMIT 200;")
                .await
            else {
                return HttpResponse::InternalServerError().finish();
            };
            let rows: Vec<Value> = res.take(0).unwrap_or_default();
            let mut total_ar = RialSum::ZERO;
            let mut open_count: usize = 0;
            for r in &rows {
                let tot = r.get("total_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0);
                let paid = r.get("paid_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0);
                let rem = tot.saturating_sub(paid);
                if rem > 0 {
                    open_count += 1;
                    total_ar = total_ar.checked_add(Rial::new(rem)).unwrap_or(total_ar);
                }
            }
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("تعداد {} فاکتور باز با مجموع مانده دریافتنی {} ریال وجود دارد.", open_count, total_ar.0),
                "answerEn": format!("There are {} open invoices with {} IRR outstanding receivable.", open_count, total_ar.0),
                "data": { "openInvoices": open_count, "outstandingArIrr": total_ar.0 }
            }))
        }
        "crc_margin" => {
            if !auth.has_permission("pricing:master") && !auth.has_permission("finance:view") {
                return HttpResponse::Forbidden().json(json!({
                    "errorFa": "مشاهده تحلیل حاشیه سود واقعی CRC فقط برای مدیریت مالی و قیمت‌گذاری مجاز است.",
                    "errorEn": "Forbidden: CRC margin analysis requires pricing:master or finance:view."
                }));
            }
            let crc_pct = state.get_setting_f64("crc_inflation_buffer_pct", 15.0);
            let crc_bps = (crc_pct * 100.0).round().clamp(0.0, 50_000.0) as i64;
            let Ok(mut res) = state.db.query("SELECT code, historical_cost_irr, selling_price_irr FROM kits LIMIT 100;").await else {
                return HttpResponse::InternalServerError().finish();
            };
            let kits: Vec<Value> = res.take(0).unwrap_or_default();
            let mut real_margin = RialSum::ZERO;
            for k in &kits {
                let hist = Rial::new(k.get("historical_cost_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0));
                let sell = Rial::new(k.get("selling_price_irr").and_then(|v| v.as_i64()).unwrap_or(0).max(0));
                let crc = hist.apply_bps(10_000 + crc_bps).unwrap_or(hist);
                real_margin = real_margin.checked_add(sell.saturating_sub(crc)).unwrap_or(real_margin);
            }
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("با ضریب تورم جایگزینی {:.1}٪، مجموع حاشیه سود واقعی CRC در {} کیت برابر {} ریال است.", crc_pct, kits.len(), real_margin.0),
                "answerEn": format!("At {:.1}% CRC replacement buffer across {} kits, aggregate unit CRC real margin is {} IRR.", crc_pct, kits.len(), real_margin.0),
                "data": { "kitCount": kits.len(), "crcBufferPct": crc_pct, "aggregateUnitCrcMarginIrr": real_margin.0 }
            }))
        }
        "inventory" => {
            if let Err(resp) = auth.require_permission("ops:inventory") {
                return resp;
            }
            let Ok(mut res) = state
                .db
                .query("SELECT sku, name_fa, stock_qty, reorder_point FROM stores_parts LIMIT 300;")
                .await
            else {
                return HttpResponse::InternalServerError().finish();
            };
            let parts: Vec<Value> = res.take(0).unwrap_or_default();
            let low_parts: Vec<&Value> = parts
                .iter()
                .filter(|p| {
                    let qty = p.get("stock_qty").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let rp = p.get("reorder_point").and_then(|v| v.as_f64()).unwrap_or(100.0).max(1.0);
                    qty <= rp
                })
                .collect();
            let sample_skus: Vec<String> = low_parts
                .iter()
                .take(5)
                .filter_map(|p| p.get("sku").and_then(|v| v.as_str()).map(String::from))
                .collect();
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("تعداد {} قطعه از {} قطعه به نقطه سفارش پیش‌ازصفر رسیده‌اند ({}).", low_parts.len(), parts.len(), sample_skus.join(", ")),
                "answerEn": format!("{} of {} parts hit pre-zero reorder alert ({}).", low_parts.len(), parts.len(), sample_skus.join(", ")),
                "data": { "lowStockCount": low_parts.len(), "totalParts": parts.len(), "sampleSkus": sample_skus }
            }))
        }
        "production" => {
            if !auth.has_permission("workorders:execute") && !auth.has_permission("ops:inventory") {
                return HttpResponse::Forbidden().json(json!({
                    "errorFa": "سطح دسترسی برای مشاهده گزارش تولید کافی نیست.",
                    "errorEn": "Forbidden: missing production visibility permission."
                }));
            }
            let Ok(mut res) = state
                .db
                .query("SELECT id, status FROM work_orders LIMIT 200; SELECT id, status FROM quality_strike_proposals WHERE status = 'PENDING_OPS_APPROVAL';")
                .await
            else {
                return HttpResponse::InternalServerError().finish();
            };
            let wos: Vec<Value> = res.take(0).unwrap_or_default();
            let pending_strikes: Vec<Value> = res.take(1).unwrap_or_default();
            let active = wos
                .iter()
                .filter(|w| w.get("status").and_then(|v| v.as_str()) != Some("COMPLETED"))
                .count();
            HttpResponse::Ok().json(json!({
                "intent": intent,
                "readOnly": true,
                "role": auth.effective_role(),
                "answerFa": format!("تعداد {} دستور کار فعال در کارگاه و {} گزارش خطای در انتظار تأیید عملیات وجود دارد.", active, pending_strikes.len()),
                "answerEn": format!("{} active workshop work orders and {} fault reports awaiting Operations approval.", active, pending_strikes.len()),
                "data": { "activeWorkOrders": active, "pendingStrikeApprovals": pending_strikes.len() }
            }))
        }
        _ => {
            let lang = body.lang.as_deref().unwrap_or("fa");
            let role = auth.effective_role();
            HttpResponse::Ok().json(json!({
                "intent": "summary",
                "readOnly": true,
                "role": role,
                "lang": lang,
                "answerFa": "دستیار خواندنی Oxide-OS آماده است. درباره «موجودی انبار»، «دستور کارهای تولید»، «چک‌های صیادی»، «فاکتورها» یا «حاشیه سود CRC» بپرسید.",
                "answerEn": "Oxide-OS read-only Copilot ready. Ask about 'inventory shortages', 'active work orders', 'Sayadi checks', 'open invoices', or 'CRC margin'."
            }))
        }
    }
}

