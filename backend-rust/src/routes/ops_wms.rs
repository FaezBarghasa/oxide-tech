use crate::db::surreal::AppState;
use crate::math::oxide_math::{
    compute_gross_component_qty, compute_net_shortage, compute_pack_aligned_order_qty,
    compute_runway_days, compute_weighted_daily_burn, get_runway_status,
    verify_double_entry_balanced, Rial,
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
            let reorder_threshold = p
                .get("reorder_threshold")
                .and_then(Value::as_f64)
                .unwrap_or_else(|| (daily_burn * (lead as f64 + 5.0)).max(20.0));
            // Triggers strictly BEFORE zero stock (never >= 0 inversion)
            let low_stock_alert =
                status == "RED" || (net_avail > 0.0 && net_avail <= reorder_threshold) || net_avail <= 0.0;
            let substitutes = p
                .get("substitutes")
                .cloned()
                .unwrap_or_else(|| json!([]));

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
                "lowStockAlert": low_stock_alert,
                "reorderThreshold": reorder_threshold.round() as i64,
                "substitutes": substitutes,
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
    pub firmware_notes: Option<String>,
    pub strict_match: Option<bool>,
}

/// Altium CSV BOM Importer + Text-Only Firmware Notes + Atomic Read-Only ECO Revision Archival.
#[post("/ops/bom/import")]
pub async fn import_altium_bom(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<BomImportBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:bom") {
        return resp;
    }

    // Text-only firmware notes policy: block raw Intel HEX / binary firmware payloads
    if let Some(ref fw) = body.firmware_notes {
        let lower = fw.to_ascii_lowercase();
        let looks_like_hex = fw
            .lines()
            .filter(|l| l.trim().starts_with(':') && l.trim().len() >= 11)
            .count()
            >= 3;
        if looks_like_hex || lower.contains(".hex") || lower.contains(".bin") || fw.len() > 8192 {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "فقط یادداشت متنی نسخه فریم‌ور مجاز است (بارگذاری فایل .hex یا باینری ممنوع است).",
                "errorEn": "Only text-based firmware release notes are allowed; binary/.hex firmware uploads are rejected."
            }));
        }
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
    let mut missing_parts: Vec<String> = Vec::new();
    let mut matched_count = 0usize;
    for (idx, line) in body.csv_text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || (idx == 0 && trimmed.to_ascii_lowercase().contains("designator")) {
            continue;
        }
        let cols: Vec<&str> = trimmed
            .split(',')
            .map(|c| c.trim().trim_matches('"'))
            .collect();
        if cols.len() < 2 {
            continue;
        }
        let designator = cols[0].to_string();
        let part_code = cols[1].to_ascii_uppercase();
        if part_code.is_empty() {
            continue;
        }
        let qty = cols
            .get(2)
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(1)
            .max(1);
        let scrap = cols
            .get(3)
            .and_then(|s| s.parse::<f64>().ok())
            .unwrap_or(1.5)
            .clamp(1.0, 5.0);
        let matched = known.contains(&part_code);
        if matched {
            matched_count += 1;
        } else if !missing_parts.contains(&part_code) {
            missing_parts.push(part_code.clone());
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

    if parsed_items.is_empty() {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "فایل CSV آلتیوم فاقد ردیف معتبر قطعه است.",
            "errorEn": "Altium CSV contains no valid BOM lines."
        }));
    }

    if body.strict_match.unwrap_or(true) && !missing_parts.is_empty() {
        return HttpResponse::UnprocessableEntity().json(json!({
            "errorFa": "قطعات ناشناخته در BOM یافت شد؛ ابتدا آن‌ها را در انبار قطعات تعریف کنید.",
            "errorEn": "BOM import rejected: unknown part codes missing from Stores inventory.",
            "missingParts": missing_parts,
        }));
    }

    let line_count = parsed_items.len() as i64;
    let tx = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE bom_revisions SET status = 'ARCHIVED', read_only = true, archived_at = $now
                 WHERE kit_id = $kid AND status = 'ACTIVE';
             CREATE bom_revisions CONTENT {
                 id: $rid, kit_id: $kid, revision: $rev, source: 'Altium CSV Import',
                 firmware_notes: $fw, status: 'ACTIVE', read_only: false,
                 line_count: $cnt, created_by: $actor, created_at: $now
             };
             FOR $item IN $items {
                 CREATE bom_items CONTENT $item;
             };
             COMMIT TRANSACTION;",
        )
        .bind(("rid", rev_id.clone()))
        .bind(("kid", body.kit_id.clone()))
        .bind(("rev", body.revision.clone()))
        .bind(("fw", body.firmware_notes.clone().unwrap_or_default()))
        .bind(("cnt", line_count))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .bind(("items", parsed_items))
        .await;

    if let Err(err) = tx.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "ثبت اتمیک نسخه جدید BOM و بایگانی نسخه قبلی با خطا مواجه شد.",
            "errorEn": format!("Atomic BOM ECO transaction rolled back: {}", err)
        }));
    }

    state.bump_generation();
    HttpResponse::Created().json(json!({
        "ok": true,
        "revisionId": rev_id,
        "lineCount": line_count,
        "matchedCount": matched_count,
        "previousRevisionsArchived": true,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordPurchaseBody {
    pub part_code: String,
    pub qty: i64,
    pub unit_price_irr: i64,
    pub freight_irr: Option<i64>,
    pub supplier: Option<String>,
}

/// Records component purchase and capitalizes inbound freight/shipping (باربری خرید)
/// directly into the exact integer landed unit cost.
#[post("/ops/purchases/record")]
pub async fn record_ops_purchase(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<RecordPurchaseBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:inventory") {
        return resp;
    }
    let freight_irr = body.freight_irr.unwrap_or(0);
    if body.qty <= 0 || body.unit_price_irr <= 0 || freight_irr < 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "تعداد و قیمت واحد باید مثبت و هزینه باربری غیرمنفی باشد.",
            "errorEn": "Quantity and unit price must be positive and freight must be non-negative."
        }));
    }

    let total_goods = (body.qty as i128).saturating_mul(body.unit_price_irr as i128);
    let total_landed = total_goods.saturating_add(freight_irr as i128);
    let landed_unit_irr = ((total_landed + (body.qty as i128 / 2)) / (body.qty as i128)) as i64;

    let now = Utc::now().to_rfc3339();
    let aid = format!("PA-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let tx = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE stores_parts SET stock_qty += $qty, last_buy_unit_irr = $landed WHERE part_code = $code;
             CREATE purchase_alerts CONTENT {
                 id: $aid, part_code: $code, qty: $qty, unit_price_irr: $uprice,
                 freight_irr: $freight, landed_unit_irr: $landed,
                 supplier: $sup, actor: $actor, created_at: $now
             };
             COMMIT TRANSACTION;",
        )
        .bind(("qty", body.qty))
        .bind(("uprice", body.unit_price_irr))
        .bind(("freight", freight_irr))
        .bind(("landed", landed_unit_irr))
        .bind(("code", body.part_code.clone()))
        .bind(("aid", aid.clone()))
        .bind(("sup", body.supplier.clone().unwrap_or_else(|| "Direct Market".into())))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .await;

    if let Err(err) = tx.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "ثبت خرید و سرمایه‌گذاری هزینه باربری با خطا مواجه شد.",
            "errorEn": format!("Atomic purchase recording rolled back: {}", err)
        }));
    }

    state.bump_generation();
    HttpResponse::Created().json(json!({
        "ok": true,
        "id": aid,
        "freightIrr": freight_irr,
        "landedUnitIrr": landed_unit_irr,
    }))
}

#[derive(Deserialize)]
pub struct RmaStatusBody {
    pub status: String,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RmaSparePartInput {
    pub part_code: String,
    pub qty: i64,
    pub unit_cost_irr: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletePaidRmaBody {
    pub party_name: String,
    pub labor_hours: f64,
    pub invoice_amount_irr: i64,
    pub spare_parts: Vec<RmaSparePartInput>,
    pub notes: Option<String>,
}

/// Atomic Paid Customer Field Repair (RMA) Completion:
/// Single SurrealDB transaction issuing spare parts from `Stores - OX`, logging labor hours,
/// generating a Non-VAT (0% tax) invoice, and posting a 128-bit verified balanced integer GL entry.
#[post("/ops/rma/{id}/complete")]
pub async fn complete_paid_rma(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<CompletePaidRmaBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("ops:rma") {
        return resp;
    }
    if body.invoice_amount_irr < 0 || body.labor_hours < 0.0 || !body.labor_hours.is_finite() {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "مبلغ فاکتور و ساعت تعمیر باید غیرمنفی باشند.",
            "errorEn": "Invoice amount and labor hours must be non-negative."
        }));
    }

    let mut spare_cost_irr: i64 = 0;
    let mut part_issues: Vec<Value> = Vec::new();
    for sp in &body.spare_parts {
        if sp.qty <= 0 || sp.unit_cost_irr < 0 {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "تعداد قطعه مصرفی باید مثبت و بهای واحد غیرمنفی باشد.",
                "errorEn": "Spare part quantity must be positive and unit cost non-negative."
            }));
        }
        let line_cost = sp.qty.saturating_mul(sp.unit_cost_irr);
        spare_cost_irr = spare_cost_irr.saturating_add(line_cost);
        part_issues.push(json!({
            "part_code": sp.part_code.trim().to_ascii_uppercase(),
            "qty": sp.qty,
            "unit_cost_irr": sp.unit_cost_irr,
            "line_cost_irr": line_cost,
        }));
    }

    let rma_id = path.into_inner();
    let inv_id = format!("INV-RMA-{}", &uuid::Uuid::new_v4().simple().to_string()[..6].to_uppercase());
    let je_id = format!("JE-RMA-{}", &uuid::Uuid::new_v4().simple().to_string()[..6].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let period_key = Utc::now().format("%Y-%m").to_string();

    let mut debits = Vec::new();
    let mut credits = Vec::new();
    let mut gl_lines = Vec::new();
    if body.invoice_amount_irr > 0 {
        debits.push(Rial::new(body.invoice_amount_irr));
        credits.push(Rial::new(body.invoice_amount_irr));
        gl_lines.push(json!({
            "journal_id": je_id, "account_code": "1200",
            "debit_irr": body.invoice_amount_irr, "credit_irr": 0i64,
            "memo": format!("Paid RMA {} Non-VAT Receivable ({})", rma_id, body.party_name)
        }));
        gl_lines.push(json!({
            "journal_id": je_id, "account_code": "4100",
            "debit_irr": 0i64, "credit_irr": body.invoice_amount_irr,
            "memo": format!("Paid RMA {} Field Repair Revenue", rma_id)
        }));
    }
    if spare_cost_irr > 0 {
        debits.push(Rial::new(spare_cost_irr));
        credits.push(Rial::new(spare_cost_irr));
        gl_lines.push(json!({
            "journal_id": je_id, "account_code": "5100",
            "debit_irr": spare_cost_irr, "credit_irr": 0i64,
            "memo": format!("RMA {} Spare Parts Consumed from Stores - OX", rma_id)
        }));
        gl_lines.push(json!({
            "journal_id": je_id, "account_code": "1400",
            "debit_irr": 0i64, "credit_irr": spare_cost_irr,
            "memo": format!("Stores - OX Inventory Issue for RMA {}", rma_id)
        }));
    }

    let total_gl_irr = if !debits.is_empty() {
        match verify_double_entry_balanced(&debits, &credits) {
            Ok(sum) => sum.try_into_rial().map(|r| r.as_i64()).unwrap_or(0),
            Err(err) => {
                return HttpResponse::BadRequest().json(json!({
                    "errorFa": "خطای تراز سند حسابداری تعمیر.",
                    "errorEn": err.to_string()
                }));
            }
        }
    } else {
        0
    };

    let tx = state
        .db
        .query(
            "BEGIN TRANSACTION;
             FOR $sp IN $parts {
                 UPDATE stores_parts SET stock_qty -= $sp.qty WHERE part_code = $sp.part_code;
             };
             UPDATE rma_repairs SET
                 status = 'COMPLETED', labor_hours = $hours,
                 spare_cost_irr = $sp_cost, invoice_irr = $inv_amt,
                 invoice_id = $inv_id, notes = $notes, completed_at = $now
                 WHERE id = $rma_id;
             IF $inv_amt > 0 {
                 CREATE invoices CONTENT {
                     id: $inv_id, ref_type: 'RMA_REPAIR', ref_id: $rma_id,
                     party_name: $party, subtotal_irr: $inv_amt, tax_pct: 0.0,
                     tax_irr: 0, total_irr: $inv_amt, paid_irr: 0,
                     status: 'ISSUED', non_vat: true, created_by: $actor, created_at: $now
                 };
             };
             IF $gl_total > 0 {
                 CREATE journal_entries CONTENT {
                     id: $je_id, voucher_type: 'RMA_REPAIR',
                     memo: $je_memo, period_key: $pk, party_name: $party,
                     total_irr: $gl_total, actor: $actor, created_at: $now
                 };
                 FOR $line IN $gl_lines {
                     CREATE journal_lines CONTENT $line;
                 };
             };
             COMMIT TRANSACTION;",
        )
        .bind(("parts", part_issues))
        .bind(("hours", body.labor_hours))
        .bind(("sp_cost", spare_cost_irr))
        .bind(("inv_amt", body.invoice_amount_irr))
        .bind(("inv_id", inv_id.clone()))
        .bind(("notes", body.notes.clone().unwrap_or_default()))
        .bind(("rma_id", rma_id.clone()))
        .bind(("party", body.party_name.clone()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .bind(("gl_total", total_gl_irr))
        .bind(("je_id", je_id.clone()))
        .bind(("je_memo", format!("Atomic Paid RMA {} Repair + Spare Issue", rma_id)))
        .bind(("pk", period_key))
        .bind(("gl_lines", gl_lines))
        .await;

    if let Err(err) = tx.and_then(|r| r.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "ثبت اتمیک تعمیر، خروج قطعه و سند مالی با خطا مواجه شد.",
            "errorEn": format!("Atomic Paid RMA transaction rolled back: {}", err)
        }));
    }

    state.bump_generation();
    state.emit_event("rma", &rma_id, &auth.user.full_name_en, "Completed Paid RMA repair atomically");
    HttpResponse::Ok().json(json!({
        "ok": true,
        "rmaId": rma_id,
        "invoiceId": if body.invoice_amount_irr > 0 { Some(inv_id) } else { None },
        "journalId": if total_gl_irr > 0 { Some(je_id) } else { None },
        "spareCostIrr": spare_cost_irr,
        "nonVatInvoiceIrr": body.invoice_amount_irr,
    }))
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
        .service(complete_paid_rma)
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
