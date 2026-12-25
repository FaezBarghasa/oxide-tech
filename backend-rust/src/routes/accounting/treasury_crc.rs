use crate::db::surreal::AppState;
use crate::math::oxide_math::{
    calculate_cash_advance_rollover, verify_double_entry_balanced, Rial, RialSum,
};
use crate::routes::auth::AuthUser;
use actix_web::{delete, get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCheckBody {
    pub sayadi_id: String,
    pub direction: String,
    pub party_name: String,
    pub bank_name: String,
    pub amount_irr: i64,
    pub due_date: String,
}

#[post("/accounting/v2/checks")]
pub async fn create_check(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateCheckBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let id = format!("CHK-{}", &uuid::Uuid::new_v4().simple().to_string()[..8].to_uppercase());
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE sayadi_checks CONTENT { id: $id, sayadi_id: $sid, direction: $dir, party_name: $pn, bank_name: $bn, amount_irr: $amt, due_date: $due, status: 'REGISTERED', created_at: $now };")
        .bind(("id", id.clone()))
        .bind(("sid", body.sayadi_id.clone()))
        .bind(("dir", body.direction.to_ascii_uppercase()))
        .bind(("pn", body.party_name.clone()))
        .bind(("bn", body.bank_name.clone()))
        .bind(("amt", body.amount_irr))
        .bind(("due", body.due_date.clone()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchCheckStatusBody {
    pub status: String,
    pub reason: Option<String>,
}

#[patch("/accounting/v2/checks/{id}/status")]
pub async fn patch_check_status(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchCheckStatusBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let id = path.into_inner();
    let next_status = body.status.trim().to_ascii_uppercase();
    if !matches!(
        next_status.as_str(),
        "PENDING" | "CLEARED" | "BOUNCED" | "ENDORSED" | "CANCELLED"
    ) {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "وضعیت چک نامعتبر است.",
            "errorEn": "Invalid Sayadi check status."
        }));
    }

    let Ok(mut cur_res) = state
        .db
        .query("SELECT * FROM sayadi_checks WHERE id = $id LIMIT 1;")
        .bind(("id", id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = cur_res.take(0).unwrap_or_default();
    let Some(check) = rows.first() else {
        return HttpResponse::NotFound().json(json!({
            "errorFa": "چک صیادی مورد نظر یافت نشد.",
            "errorEn": "Sayadi check not found."
        }));
    };

    let prev_status = check
        .get("status")
        .and_then(|v| v.as_str())
        .unwrap_or("PENDING")
        .to_ascii_uppercase();

    if next_status == "BOUNCED" && prev_status != "BOUNCED" {
        let amount_irr = check
            .get("amount_irr")
            .and_then(|v| v.as_i64())
            .or_else(|| check.get("amount_irr").and_then(|v| v.as_f64()).map(|n| n.round() as i64))
            .unwrap_or(0);
        if amount_irr <= 0 {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "مبلغ چک برای ثبت سند برگشتی باید بزرگ‌تر از صفر باشد.",
                "errorEn": "Check amount must be greater than zero for bounce reversal."
            }));
        }

        let amount = Rial::new(amount_irr);
        if let Err(err) = verify_double_entry_balanced(&[amount], &[amount]) {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "عدم تراز در سند برگشت چک.",
                "errorEn": err.to_string()
            }));
        }

        let direction = check
            .get("direction")
            .and_then(|v| v.as_str())
            .unwrap_or("RECEIVABLE")
            .to_ascii_uppercase();
        let party_name = check
            .get("party_name")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown Party")
            .to_string();
        let sayadi_id = check
            .get("sayadi_id")
            .and_then(|v| v.as_str())
            .unwrap_or(&id)
            .to_string();

        // Iranian GL reversal:
        // Receivable bounce -> Dr 1200 (AR reinstated) / Cr 1120 (Checks Receivable reversed)
        // Payable bounce    -> Dr 2120 (Checks Payable reversed) / Cr 2000 (AP reinstated)
        let (debit_code, credit_code, memo_fa) = if direction == "PAYABLE" {
            (
                "2120",
                "2000",
                format!("سند برگشت چک صیادی پرداختنی {} ({})", sayadi_id, party_name),
            )
        } else {
            (
                "1200",
                "1120",
                format!("سند برگشت چک صیادی دریافتنی {} ({})", sayadi_id, party_name),
            )
        };

        let now = Utc::now().to_rfc3339();
        let period_key = Utc::now().format("%Y-%m").to_string();
        let je_id = format!("JE-BNC-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
        let todo_id = format!("TD-BNC-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
        let reason_note = body.reason.clone().unwrap_or_default();

        let lines = vec![
            json!({
                "journal_id": je_id,
                "account_code": debit_code,
                "debit_irr": amount.as_i64(),
                "credit_irr": 0_i64,
                "memo": memo_fa,
            }),
            json!({
                "journal_id": je_id,
                "account_code": credit_code,
                "debit_irr": 0_i64,
                "credit_irr": amount.as_i64(),
                "memo": memo_fa,
            }),
        ];

        let tx_res = state
            .db
            .query(
                "BEGIN TRANSACTION;
                 UPDATE sayadi_checks SET status = 'BOUNCED', bounced_at = $now, bounce_reason = $reason, reversal_journal_id = $je_id WHERE id = $id;
                 CREATE journal_entries CONTENT {
                     id: $je_id, voucher_type: 'SAYADI_BOUNCE_REVERSAL', memo: $memo, period_key: $pk,
                     party_name: $party, total_irr: $amt, actor: $actor, created_at: $now
                 };
                 FOR $line IN $lines {
                     CREATE journal_lines CONTENT $line;
                 };
                 CREATE todos CONTENT {
                     id: $todo_id,
                     title_fa: $t_fa,
                     title_en: $t_en,
                     assignee_id: 'usr-admin-01',
                     priority: 'URGENT',
                     status: 'OPEN',
                     source_type: 'BOUNCED_CHECK',
                     source_id: $id,
                     created_at: $now
                 };
                 COMMIT TRANSACTION;",
            )
            .bind(("id", id.clone()))
            .bind(("now", now))
            .bind(("reason", reason_note))
            .bind(("je_id", je_id.clone()))
            .bind(("memo", memo_fa))
            .bind(("pk", period_key))
            .bind(("party", party_name.clone()))
            .bind(("amt", amount.as_i64()))
            .bind(("actor", auth.user.full_name_en.clone()))
            .bind(("lines", lines))
            .bind(("todo_id", todo_id.clone()))
            .bind(("t_fa", format!("چک صیادی برگشتی {} — {} ({} ریال)", sayadi_id, party_name, amount.as_i64())))
            .bind(("t_en", format!("Bounced Sayadi Check {} — {} ({} IRR)", sayadi_id, party_name, amount.as_i64())))
            .await;

        if let Err(err) = tx_res.and_then(|res| res.check()) {
            return HttpResponse::InternalServerError().json(json!({
                "errorFa": "ثبت اتمیک برگشت چک و سند معکوس با خطا مواجه شد.",
                "errorEn": format!("Atomic bounced-check GL reversal failed: {}", err)
            }));
        }

        state.bump_generation();
        state
            .record_audit(
                &auth.user.full_name_en,
                &auth.user.role,
                &format!("ثبت برگشت چک صیادی {} با سند معکوس {}", sayadi_id, je_id),
                &format!("Bounced Sayadi check {} reversed via {}", sayadi_id, je_id),
                &je_id,
                "warning",
                None,
            )
            .await;

        return HttpResponse::Ok().json(json!({
            "ok": true,
            "id": id,
            "status": "BOUNCED",
            "reversalJournalId": je_id,
            "debitAccount": debit_code,
            "creditAccount": credit_code,
            "reversedAmountIrr": amount.as_i64(),
            "todoId": todo_id,
        }));
    }

    let upd = state
        .db
        .query("UPDATE sayadi_checks SET status = $st WHERE id = $id;")
        .bind(("st", next_status.clone()))
        .bind(("id", id.clone()))
        .await;
    if let Err(err) = upd.and_then(|res| res.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "به‌روزرسانی وضعیت چک ناموفق بود.",
            "errorEn": format!("Failed to update check status: {}", err)
        }));
    }
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id, "status": next_status }))
}

/// Pure integer (Rial i64 / RialSum i128) Current Replacement Cost (CRC) Real Margin
/// vs. Historical Cost Profit analysis — zero floating-point drift.
#[get("/accounting/v2/crc-margin-analysis")]
pub async fn crc_margin_analysis(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:view") {
        return resp;
    }

    let crc_pct = state.get_setting_f64("crc_inflation_buffer_pct", 15.0);
    let crc_bps: i64 = (crc_pct * 100.0).round().clamp(0.0, 50_000.0) as i64;
    let multiplier_bps: i64 = 10_000_i64.saturating_add(crc_bps);

    let Ok(mut res) = state
        .db
        .query("SELECT * FROM kits; SELECT * FROM invoices;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let kits: Vec<Value> = res.take(0).unwrap_or_default();
    let invoices: Vec<Value> = res.take(1).unwrap_or_default();

    let mut total_historical_cost = RialSum::ZERO;
    let mut total_crc_cost = RialSum::ZERO;
    let mut total_selling_price = RialSum::ZERO;
    let mut total_historical_profit = RialSum::ZERO;
    let mut total_crc_real_margin = RialSum::ZERO;
    let mut total_inflation_erosion = RialSum::ZERO;

    let mut kit_rows: Vec<Value> = Vec::with_capacity(kits.len());
    for kit in &kits {
        let code = kit
            .get("code")
            .and_then(|v| v.as_str())
            .unwrap_or("KIT")
            .to_string();
        let name_fa = kit
            .get("name_fa")
            .and_then(|v| v.as_str())
            .unwrap_or(&code)
            .to_string();
        let historical_unit_irr = kit
            .get("historical_cost_irr")
            .or_else(|| kit.get("base_cost_irr"))
            .or_else(|| kit.get("bom_cost_irr"))
            .and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|n| n.round() as i64)))
            .unwrap_or(0)
            .max(0);
        let selling_unit_irr = kit
            .get("selling_price_irr")
            .or_else(|| kit.get("list_price_irr"))
            .or_else(|| kit.get("price_irr"))
            .and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|n| n.round() as i64)))
            .unwrap_or(0)
            .max(0);
        let qty = kit
            .get("stock_qty")
            .or_else(|| kit.get("monthly_volume"))
            .and_then(|v| v.as_i64())
            .unwrap_or(1)
            .max(1);

        let hist_unit = Rial::new(historical_unit_irr);
        let sell_unit = Rial::new(selling_unit_irr);
        let crc_unit = hist_unit.apply_bps(multiplier_bps).unwrap_or(hist_unit);

        let hist_total = hist_unit.saturating_mul(qty);
        let crc_total = crc_unit.saturating_mul(qty);
        let sell_total = sell_unit.saturating_mul(qty);

        let hist_profit = sell_total.saturating_sub(hist_total);
        let crc_margin = sell_total.saturating_sub(crc_total);
        let erosion = hist_profit.saturating_sub(crc_margin);

        let crc_margin_bps: i64 = if sell_total.as_i64() > 0 {
            ((crc_margin.as_i128() * 10_000) / sell_total.as_i128()) as i64
        } else {
            0
        };

        total_historical_cost = total_historical_cost
            .checked_add(hist_total)
            .unwrap_or(total_historical_cost);
        total_crc_cost = total_crc_cost
            .checked_add(crc_total)
            .unwrap_or(total_crc_cost);
        total_selling_price = total_selling_price
            .checked_add(sell_total)
            .unwrap_or(total_selling_price);
        total_historical_profit = total_historical_profit
            .checked_add(hist_profit)
            .unwrap_or(total_historical_profit);
        total_crc_real_margin = total_crc_real_margin
            .checked_add(crc_margin)
            .unwrap_or(total_crc_real_margin);
        total_inflation_erosion = total_inflation_erosion
            .checked_add(erosion)
            .unwrap_or(total_inflation_erosion);

        kit_rows.push(json!({
            "code": code,
            "nameFa": name_fa,
            "qty": qty,
            "historicalUnitCostIrr": hist_unit.as_i64(),
            "crcUnitCostIrr": crc_unit.as_i64(),
            "sellingUnitPriceIrr": sell_unit.as_i64(),
            "historicalProfitIrr": hist_profit.as_i64(),
            "crcRealMarginIrr": crc_margin.as_i64(),
            "inflationErosionIrr": erosion.as_i64(),
            "crcRealMarginBps": crc_margin_bps,
        }));
    }

    let mut invoiced_revenue = RialSum::ZERO;
    let mut invoiced_collected = RialSum::ZERO;
    for inv in &invoices {
        let tot = inv
            .get("total_irr")
            .and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|n| n.round() as i64)))
            .unwrap_or(0)
            .max(0);
        let paid = inv
            .get("paid_irr")
            .and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|n| n.round() as i64)))
            .unwrap_or(0)
            .max(0);
        invoiced_revenue = invoiced_revenue
            .checked_add(Rial::new(tot))
            .unwrap_or(invoiced_revenue);
        invoiced_collected = invoiced_collected
            .checked_add(Rial::new(paid))
            .unwrap_or(invoiced_collected);
    }

    let portfolio_crc_margin_bps: i64 = if total_selling_price.0 > 0 {
        ((total_crc_real_margin.0 * 10_000) / total_selling_price.0) as i64
    } else {
        0
    };

    HttpResponse::Ok().json(json!({
        "crcBufferBps": crc_bps,
        "integerEngine": "Rial(i64)/RialSum(i128)",
        "historicalCostIrr": total_historical_cost.0,
        "crcBufferedCostIrr": total_crc_cost.0,
        "sellingValueIrr": total_selling_price.0,
        "historicalProfitIrr": total_historical_profit.0,
        "crcRealMarginIrr": total_crc_real_margin.0,
        "inflationErosionIrr": total_inflation_erosion.0,
        "portfolioCrcMarginBps": portfolio_crc_margin_bps,
        "invoicedRevenueIrr": invoiced_revenue.0,
        "invoicedCollectedIrr": invoiced_collected.0,
        "invoicedReceivableIrr": invoiced_revenue.0.saturating_sub(invoiced_collected.0),
        "kits": kit_rows,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockPeriodBody {
    pub period_key: String,
    pub note: Option<String>,
}

#[post("/accounting/v2/periods/lock")]
pub async fn lock_fiscal_period(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<LockPeriodBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE fiscal_period_locks CONTENT { period_key: $pk, locked_by: $actor, note: $note, locked_at: $now };")
        .bind(("pk", body.period_key.trim().to_string()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("note", body.note.clone().unwrap_or_default()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "periodKey": body.period_key }))
}

#[delete("/accounting/v2/periods/{periodKey}")]
pub async fn unlock_fiscal_period(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
) -> HttpResponse {
    if auth.user.role != "super_admin" {
        return HttpResponse::Forbidden().json(json!({
            "errorFa": "باز کردن قفل دوره مالی فقط توسط مدیر کل مجاز است.",
            "errorEn": "Only Super Admin may unlock a fiscal period."
        }));
    }
    let pk = path.into_inner();
    let _ = state
        .db
        .query("DELETE fiscal_period_locks WHERE period_key = $pk;")
        .bind(("pk", pk))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[derive(Deserialize)]
pub struct PartyStatementQuery {
    pub party: Option<String>,
}

#[get("/accounting/v2/party-statement")]
pub async fn party_statement(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    query: web::Query<PartyStatementQuery>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:view") {
        return resp;
    }
    let party = query.party.clone().unwrap_or_default();
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM invoices WHERE $p = '' OR string::contains(string::lowercase(party_name), string::lowercase($p));
             SELECT * FROM sayadi_checks WHERE $p = '' OR string::contains(string::lowercase(party_name), string::lowercase($p));",
        )
        .bind(("p", party.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let invoices: Vec<Value> = res.take(0).unwrap_or_default();
    let checks: Vec<Value> = res.take(1).unwrap_or_default();
    HttpResponse::Ok().json(json!({
        "party": party,
        "invoices": invoices,
        "checks": checks,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PayInvoiceBody {
    pub amount_irr: Option<i64>,
}

#[patch("/invoices/{id}/pay")]
pub async fn pay_invoice(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PayInvoiceBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let id = path.into_inner();
    let amt = body.amount_irr.unwrap_or(0);
    if amt > 0 {
        let _ = state
            .db
            .query("UPDATE invoices SET paid_irr += $amt, status = IF paid_irr + $amt >= total_irr THEN 'PAID' ELSE 'PARTIALLY_PAID' END WHERE id = $id;")
            .bind(("amt", amt))
            .bind(("id", id.clone()))
            .await;
    } else {
        let _ = state
            .db
            .query("UPDATE invoices SET paid_irr = total_irr, status = 'PAID' WHERE id = $id;")
            .bind(("id", id.clone()))
            .await;
    }
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

