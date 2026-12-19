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

    let debits: Vec<Rial> = body.lines.iter().map(|l| Rial::new(l.debit_irr)).collect();
    let credits: Vec<Rial> = body.lines.iter().map(|l| Rial::new(l.credit_irr)).collect();
    let total_sum = match verify_double_entry_balanced(&debits, &credits) {
        Ok(sum) if sum.0 > 0 => sum,
        Ok(_) => {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "جمع سند حسابداری باید بزرگ‌تر از صفر باشد.",
                "errorEn": "Journal entry total must be greater than zero."
            }));
        }
        Err(err) => {
            return HttpResponse::BadRequest().json(json!({
                "errorFa": "تراز سند برقرار نیست: مبالغ باید غیرمنفی و جمع بدهکار دقیقاً برابر بستانکار باشد.",
                "errorEn": err.to_string()
            }));
        }
    };
    let Ok(total_rial) = total_sum.try_into_rial() else {
        return HttpResponse::BadRequest().json(json!({
            "errorFa": "جمع کل سند از سقف مجاز عددی بیشتر است.",
            "errorEn": "Journal entry total exceeds i64 Rial storage bounds."
        }));
    };
    let total_debit: i64 = total_rial.as_i64();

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

    let tx_res = state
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

    if let Err(err) = tx_res.and_then(|res| res.check()) {
        return HttpResponse::InternalServerError().json(json!({
            "errorFa": "ثبت اتمیک سند حسابداری با خطا مواجه شد و تراکنش بازگردانی گردید.",
            "errorEn": format!("Atomic journal transaction rolled back: {}", err)
        }));
    }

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
        .service(crc_margin_analysis)
        .service(lock_fiscal_period)
        .service(unlock_fiscal_period)
        .service(party_statement)
        .service(pay_invoice);
}
