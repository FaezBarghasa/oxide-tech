use crate::db::surreal::AppState;
use crate::math::oxide_math::calculate_cash_advance_rollover;
use crate::routes::auth::AuthUser;
use actix_web::{delete, get, patch, post, web, HttpRequest, HttpResponse};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

#[get("/accounting/accounts")]
pub async fn list_accounts(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:view") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "acc:accounts") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query("SELECT * FROM accounts ORDER BY code ASC;")
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let accounts: Vec<Value> = res.take(0).unwrap_or_default();
    state.store_and_serve_json(
        &req,
        "acc:accounts".into(),
        &json!({ "accounts": accounts }),
        Duration::from_secs(20),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalLineInput {
    pub account_code: String,
    pub debit_irr: i64,
    pub credit_irr: i64,
    pub memo: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostJournalBody {
    pub voucher_type: Option<String>,
    pub memo: String,
    pub period_key: Option<String>,
    pub party_name: Option<String>,
    pub lines: Vec<JournalLineInput>,
}

#[post("/accounting/journals")]
pub async fn post_journal(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<PostJournalBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    if body.lines.len() < 2 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "سند حسابداری باید حداقل ۲ ردیف بدهکار و بستانکار داشته باشد.",
            "errorEn": "Journal entry must contain at least 2 lines."
        }));
    }

    let mut total_debit: i64 = 0;
    let mut total_credit: i64 = 0;
    for l in &body.lines {
        if l.debit_irr < 0 || l.credit_irr < 0 {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "مبالغ بدهکار و بستانکار نمی‌توانند منفی باشند.",
                "errorEn": "Debit and credit amounts must be non-negative."
            }));
        }
        total_debit = total_debit.saturating_add(l.debit_irr);
        total_credit = total_credit.saturating_add(l.credit_irr);
    }
    if total_debit <= 0 || total_debit != total_credit {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "تراز سند برقرار نیست: جمع بدهکار باید دقیقاً برابر جمع بستانکار باشد.",
            "errorEn": format!("Unbalanced journal entry: debit ({}) != credit ({}).", total_debit, total_credit)
        }));
    }

    let period_key = body
        .period_key
        .clone()
        .unwrap_or_else(|| Utc::now().format("%Y-%m").to_string());
    if let Ok(mut lres) = state
        .db
        .query("SELECT period_key FROM fiscal_period_locks WHERE period_key = $pk LIMIT 1;")
        .bind(("pk", period_key.clone()))
        .await
    {
        let locks: Vec<Value> = lres.take(0).unwrap_or_default();
        if !locks.is_empty() {
            return HttpResponse::Conflict().json(json!({
                "errorFa": format!("دوره مالی {} قفل شده و امکان ثبت سند جدید وجود ندارد.", period_key),
                "errorEn": format!("Fiscal period '{}' is locked against journal posting.", period_key)
            }));
        }
    }

    let je_id = format!("JE-{}", &uuid::Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    let line_records: Vec<Value> = body
        .lines
        .iter()
        .map(|l| {
            json!({
                "journal_id": je_id,
                "account_code": l.account_code,
                "debit_irr": l.debit_irr,
                "credit_irr": l.credit_irr,
                "memo": l.memo.clone().unwrap_or_default(),
            })
        })
        .collect();

    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             CREATE journal_entries CONTENT {
                 id: $id, voucher_type: $vt, memo: $memo, period_key: $pk,
                 party_name: $party, total_irr: $tot, actor: $actor, created_at: $now
             };
             FOR $line IN $lines {
                 CREATE journal_lines CONTENT $line;
             };
             COMMIT TRANSACTION;",
        )
        .bind(("id", je_id.clone()))
        .bind(("vt", body.voucher_type.clone().unwrap_or_else(|| "GENERAL".into())))
        .bind(("memo", body.memo.clone()))
        .bind(("pk", period_key))
        .bind(("party", body.party_name.clone().unwrap_or_default()))
        .bind(("tot", total_debit))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("now", now))
        .bind(("lines", line_records))
        .await;

    state.bump_generation();
    state
        .record_audit(
            &auth.user.full_name_en,
            &auth.user.role,
            &format!("ثبت سند حسابداری {} ({} ریال)", je_id, total_debit),
            &format!("Posted balanced journal {} ({} IRR)", je_id, total_debit),
            &je_id,
            "info",
            None,
        )
        .await;
    HttpResponse::Created().json(json!({ "ok": true, "id": je_id, "totalIrr": total_debit }))
}

#[get("/accounting/overview")]
pub async fn accounting_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    accounting_v2_overview(req, auth, state).await
}

#[get("/accounting/v2/overview")]
pub async fn accounting_v2_overview(
    req: HttpRequest,
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:view") {
        return resp;
    }
    if let Some(hit) = state.try_serve_cached(&req, "acc:v2:overview") {
        return hit;
    }
    let Ok(mut res) = state
        .db
        .query(
            "SELECT * FROM accounts ORDER BY code ASC;
             SELECT * FROM journal_entries ORDER BY created_at DESC LIMIT 80;
             SELECT * FROM journal_lines LIMIT 400;
             SELECT * FROM bank_petty_wallets ORDER BY name_en ASC;
             SELECT * FROM sayadi_checks ORDER BY due_date ASC;
             SELECT * FROM fiscal_period_locks ORDER BY period_key DESC;
             SELECT * FROM invoices ORDER BY created_at DESC LIMIT 80;
             SELECT * FROM worker_metrics;
             SELECT * FROM worker_advances ORDER BY created_at DESC LIMIT 50;",
        )
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let accounts: Vec<Value> = res.take(0).unwrap_or_default();
    let journals: Vec<Value> = res.take(1).unwrap_or_default();
    let journal_lines: Vec<Value> = res.take(2).unwrap_or_default();
    let wallets: Vec<Value> = res.take(3).unwrap_or_default();
    let checks: Vec<Value> = res.take(4).unwrap_or_default();
    let fiscal_locks: Vec<Value> = res.take(5).unwrap_or_default();
    let invoices: Vec<Value> = res.take(6).unwrap_or_default();
    let worker_metrics: Vec<Value> = res.take(7).unwrap_or_default();
    let worker_advances: Vec<Value> = res.take(8).unwrap_or_default();

    let total_cash_irr: i64 = wallets
        .iter()
        .map(|w| w.get("balance_irr").and_then(Value::as_i64).unwrap_or(0))
        .sum();
    let receivable_checks_irr: i64 = checks
        .iter()
        .filter(|c| c.get("direction").and_then(Value::as_str) == Some("RECEIVABLE"))
        .map(|c| c.get("amount_irr").and_then(Value::as_i64).unwrap_or(0))
        .sum();

    state.store_and_serve_json(
        &req,
        "acc:v2:overview".into(),
        &json!({
            "accounts": accounts,
            "journals": journals,
            "journalLines": journal_lines,
            "wallets": wallets,
            "checks": checks,
            "fiscalLocks": fiscal_locks,
            "invoices": invoices,
            "workerMetrics": worker_metrics,
            "workerAdvances": worker_advances,
            "summary": {
                "totalCashIrr": total_cash_irr,
                "receivableChecksIrr": receivable_checks_irr,
                "lockedPeriodsCount": fiscal_locks.len(),
                "defaultTaxPct": state.get_setting_f64("default_tax_pct", 0.0),
            }
        }),
        Duration::from_secs(12),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkerAdvanceBody {
    pub worker_id: String,
    pub amount_irr: i64,
    pub note: Option<String>,
}

#[post("/accounting/advance")]
pub async fn record_worker_advance(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<WorkerAdvanceBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    if body.amount_irr <= 0 {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "مبلغ مساعده باید مثبت باشد.",
            "errorEn": "Advance amount must be positive."
        }));
    }
    let Ok(mut res) = state
        .db
        .query("SELECT earned_piecework_irr, penalties_irr, advance_debt_irr FROM worker_metrics WHERE worker_id = $wid LIMIT 1;")
        .bind(("wid", body.worker_id.clone()))
        .await
    else {
        return HttpResponse::InternalServerError().finish();
    };
    let rows: Vec<Value> = res.take(0).unwrap_or_default();
    let earned = rows.first().and_then(|r| r.get("earned_piecework_irr")).and_then(Value::as_i64).unwrap_or(0);
    let penalties = rows.first().and_then(|r| r.get("penalties_irr")).and_then(Value::as_i64).unwrap_or(0);
    let prior_debt = rows.first().and_then(|r| r.get("advance_debt_irr")).and_then(Value::as_i64).unwrap_or(0);
    let rollover = calculate_cash_advance_rollover(earned, penalties, prior_debt, body.amount_irr);

    let adv_id = format!("ADV-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let je_id = format!("JE-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query(
            "BEGIN TRANSACTION;
             UPDATE worker_metrics SET advance_debt_irr = $next_debt WHERE worker_id = $wid;
             CREATE worker_advances CONTENT {
                 id: $aid, worker_id: $wid, amount_irr: $amt, note: $note, actor: $actor, created_at: $now
             };
             CREATE journal_entries CONTENT {
                 id: $je, voucher_type: 'WORKER_ADVANCE', memo: $memo, actor: $actor, total_irr: $amt, created_at: $now
             };
             CREATE journal_lines CONTENT { journal_id: $je, account_code: '1300', debit_irr: $amt, credit_irr: 0 };
             CREATE journal_lines CONTENT { journal_id: $je, account_code: '1010', debit_irr: 0, credit_irr: $amt };
             COMMIT TRANSACTION;",
        )
        .bind(("next_debt", rollover.next_debt_rollover_irr))
        .bind(("wid", body.worker_id.clone()))
        .bind(("aid", adv_id.clone()))
        .bind(("amt", body.amount_irr))
        .bind(("note", body.note.clone().unwrap_or_default()))
        .bind(("actor", auth.user.full_name_en.clone()))
        .bind(("je", je_id))
        .bind(("memo", format!("Cash advance to {}", body.worker_id)))
        .bind(("now", now))
        .await;

    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": adv_id, "rollover": rollover }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAccountBody {
    pub code: String,
    pub name_fa: String,
    pub name_en: String,
    pub account_type: String,
}

#[post("/accounting/v2/accounts")]
pub async fn create_account(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateAccountBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let _ = state
        .db
        .query("CREATE accounts CONTENT { code: $c, name_fa: $fa, name_en: $en, account_type: $t, is_active: true };")
        .bind(("c", body.code.trim().to_string()))
        .bind(("fa", body.name_fa.trim().to_string()))
        .bind(("en", body.name_en.trim().to_string()))
        .bind(("t", body.account_type.to_ascii_uppercase()))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "code": body.code }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchAccountBody {
    pub name_fa: Option<String>,
    pub name_en: Option<String>,
    pub is_active: Option<bool>,
}

#[patch("/accounting/v2/accounts/{code}")]
pub async fn patch_account(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<PatchAccountBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let code = path.into_inner();
    let _ = state
        .db
        .query(
            "UPDATE accounts SET
                name_fa = IF $fa != NONE THEN $fa ELSE name_fa END,
                name_en = IF $en != NONE THEN $en ELSE name_en END,
                is_active = IF $act != NONE THEN $act ELSE is_active END
             WHERE code = $c;",
        )
        .bind(("fa", body.name_fa.clone()))
        .bind(("en", body.name_en.clone()))
        .bind(("act", body.is_active))
        .bind(("c", code))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateWalletBody {
    pub name_fa: String,
    pub name_en: String,
    pub wallet_type: String,
    pub account_code: Option<String>,
    pub balance_irr: i64,
    pub iban: Option<String>,
}

#[post("/accounting/v2/wallets")]
pub async fn create_wallet(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    body: web::Json<CreateWalletBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let id = format!("wal-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("CREATE bank_petty_wallets CONTENT { id: $id, name_fa: $fa, name_en: $en, wallet_type: $wt, account_code: $ac, balance_irr: $bal, iban: $iban, updated_at: $now };")
        .bind(("id", id.clone()))
        .bind(("fa", body.name_fa.clone()))
        .bind(("en", body.name_en.clone()))
        .bind(("wt", body.wallet_type.clone()))
        .bind(("ac", body.account_code.clone().unwrap_or_else(|| "1010".into())))
        .bind(("bal", body.balance_irr))
        .bind(("iban", body.iban.clone().unwrap_or_default()))
        .bind(("now", now))
        .await;
    state.bump_generation();
    HttpResponse::Created().json(json!({ "ok": true, "id": id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplenishWalletBody {
    pub amount_irr: i64,
    pub memo: Option<String>,
}

#[post("/accounting/v2/wallets/{id}/replenish")]
pub async fn replenish_wallet(
    auth: AuthUser,
    state: web::Data<Arc<AppState>>,
    path: web::Path<String>,
    body: web::Json<ReplenishWalletBody>,
) -> HttpResponse {
    if let Err(resp) = auth.require_permission("finance:manage") {
        return resp;
    }
    let id = path.into_inner();
    let now = Utc::now().to_rfc3339();
    let _ = state
        .db
        .query("UPDATE bank_petty_wallets SET balance_irr += $amt, updated_at = $now WHERE id = $id;")
        .bind(("amt", body.amount_irr))
        .bind(("now", now))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id }))
}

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
pub struct PatchCheckStatusBody {
    pub status: String,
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
    let _ = state
        .db
        .query("UPDATE sayadi_checks SET status = $st WHERE id = $id;")
        .bind(("st", body.status.to_ascii_uppercase()))
        .bind(("id", id.clone()))
        .await;
    state.bump_generation();
    HttpResponse::Ok().json(json!({ "ok": true, "id": id, "status": body.status }))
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

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(list_accounts)
        .service(post_journal)
        .service(accounting_overview)
        .service(accounting_v2_overview)
        .service(record_worker_advance)
        .service(create_account)
        .service(patch_account)
        .service(create_wallet)
        .service(replenish_wallet)
        .service(create_check)
        .service(patch_check_status)
        .service(lock_fiscal_period)
        .service(unlock_fiscal_period)
        .service(party_statement)
        .service(pay_invoice);
}
