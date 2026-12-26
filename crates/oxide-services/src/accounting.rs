use crate::error::{ServiceError, ServiceResult};
use crate::todos::inject_factory_alert;
use crate::OxideContext;
use chrono::Utc;
use oxide_calculators::calculate_cash_advance_rollover;
use oxide_core::money::{Rial, RialSum};
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct AccountNode {
    pub code: String,
    pub name_fa: String,
    pub name_en: String,
    pub account_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct BankWallet {
    pub id: String,
    pub name_fa: String,
    pub name_en: String,
    pub wallet_type: String,
    pub account_code: String,
    pub balance_irr: i64,
    pub iban: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JournalLineInput {
    pub account_code: String,
    pub account_name: String,
    pub party_name: Option<String>,
    pub debit_irr: i64,
    pub credit_irr: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JournalEntryInput {
    pub description: String,
    pub reference_id: String,
    /// Period key such as `"1405-02"` or `"2026-12"`. Rejected if locked.
    pub period_key: String,
    pub lines: Vec<JournalLineInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct JournalEntrySummary {
    pub entry_id: String,
    pub description: String,
    pub reference_id: String,
    pub period_key: String,
    pub total_debit_irr: i64,
    pub total_credit_irr: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrialBalance {
    pub total_debit_irr: i128,
    pub total_credit_irr: i128,
    pub balanced: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct PartyStatementLine {
    pub entry_id: String,
    pub account_code: String,
    pub account_name: String,
    pub party_name: String,
    pub debit_irr: i64,
    pub credit_irr: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct SayadiCheck {
    pub id: String,
    pub sayadi_id: String,
    pub direction: String, // "RECEIVABLE" | "PAYABLE"
    pub party_name: String,
    pub bank_name: String,
    pub amount_irr: i64,
    pub due_date: String,
    pub status: String, // "REGISTERED" | "IN_SAFE" | "CLEARED" | "BOUNCED"
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegisterSayadiInput {
    pub sayadi_id: String,
    pub direction: String,
    pub party_name: String,
    pub bank_name: String,
    pub amount_irr: i64,
    pub due_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PayrollInput {
    pub worker_id: String,
    pub worker_name: String,
    pub period_key: String,
    pub earned_piecework_irr: i64,
    pub penalties_irr: i64,
    pub prior_debt_irr: i64,
    pub new_advance_irr: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct PayrollRunRecord {
    pub id: String,
    pub worker_id: String,
    pub worker_name: String,
    pub period_key: String,
    pub earned_piecework_irr: i64,
    pub penalties_irr: i64,
    pub prior_debt_irr: i64,
    pub new_advance_irr: i64,
    pub net_payable_irr: i64,
    pub next_debt_rollover_irr: i64,
    pub journal_entry_id: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PnlSummary {
    pub revenue_irr: i64,
    pub procurement_margin_irr: i64,
    pub expenses_irr: i64,
    pub historical_profit_irr: i64,
    pub crc_buffer_bps: i64,
    pub crc_real_margin_irr: i64,
}

pub async fn list_accounts(ctx: &OxideContext) -> ServiceResult<Vec<AccountNode>> {
    let mut res = ctx
        .db
        .inner
        .query("SELECT code, name_fa, name_en, account_type FROM accounts ORDER BY code ASC;")
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

pub async fn list_wallets(ctx: &OxideContext) -> ServiceResult<Vec<BankWallet>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, name_fa, name_en, wallet_type, account_code, balance_irr, iban, updated_at \
             FROM bank_petty_wallets ORDER BY id ASC;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

pub async fn lock_fiscal_period(
    ctx: &OxideContext,
    actor: &UserRecord,
    period_key: &str,
) -> ServiceResult<()> {
    let pk = period_key.trim();
    if pk.is_empty() {
        return Err(ServiceError::BadRequest("period_key is required.".into()));
    }
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE fiscal_period_locks CONTENT { \
                period_key: $pk, locked_by: $by, locked_at: $now \
             };",
        )
        .bind(("pk", pk.to_string()))
        .bind(("by", actor.id.clone()))
        .bind(("now", now))
        .await
        .map_err(|e| ServiceError::Conflict(format!("Period '{pk}' is already locked: {e}")))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "قفل دوره مالی",
        &format!("Locked fiscal period {pk}"),
        pk,
        "warning",
    )
    .await;
    Ok(())
}

async fn ensure_period_open(ctx: &OxideContext, period_key: &str) -> ServiceResult<()> {
    let pk = period_key.trim();
    if pk.is_empty() {
        return Ok(());
    }
    let mut res = ctx
        .db
        .inner
        .query("SELECT VALUE period_key FROM fiscal_period_locks WHERE period_key = $pk LIMIT 1;")
        .bind(("pk", pk.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let locked: Vec<String> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if !locked.is_empty() {
        return Err(ServiceError::Conflict(format!(
            "Fiscal period '{pk}' is locked; posting rejected."
        )));
    }
    Ok(())
}

/// Strict integer `Rial(i64)` double-entry posting.
/// Enforces `sum(debit) == sum(credit)` via `RialSum(i128)` inside a SurrealDB transaction.
pub async fn post_journal_entry(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: JournalEntryInput,
) -> ServiceResult<JournalEntrySummary> {
    if input.lines.is_empty() {
        return Err(ServiceError::BadRequest(
            "Journal entry must contain at least one line.".into(),
        ));
    }
    ensure_period_open(ctx, &input.period_key).await?;

    let mut total_debit = RialSum::ZERO;
    let mut total_credit = RialSum::ZERO;
    for line in &input.lines {
        if line.debit_irr < 0 || line.credit_irr < 0 {
            return Err(ServiceError::BadRequest(
                "Debit and credit amounts must be non-negative.".into(),
            ));
        }
        if line.debit_irr == 0 && line.credit_irr == 0 {
            return Err(ServiceError::BadRequest(
                "Journal line cannot have both debit=0 and credit=0.".into(),
            ));
        }
        total_debit = RialSum(total_debit.0.saturating_add(line.debit_irr as i128));
        total_credit = RialSum(total_credit.0.saturating_add(line.credit_irr as i128));
    }
    if total_debit != total_credit {
        return Err(ServiceError::BadRequest(format!(
            "Double-entry imbalance: debit={} IRR != credit={} IRR (diff={}).",
            total_debit.0,
            total_credit.0,
            total_debit.0 - total_credit.0
        )));
    }

    let entry_id = format!("JE-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    let total_debit_i64 = total_debit.0.clamp(0, i64::MAX as i128) as i64;
    let total_credit_i64 = total_credit.0.clamp(0, i64::MAX as i128) as i64;

    // Build a single atomic transaction containing both header and all journal lines.
    let mut sql = String::from(
        "BEGIN TRANSACTION; \
         CREATE journal_entries CONTENT { \
             entry_id: $eid, description: $desc, reference_id: $ref_id, \
             period_key: $pk, total_debit_irr: $td, total_credit_irr: $tc, \
             actor_id: $actor_id, created_at: $now \
         }; ",
    );
    for i in 0..input.lines.len() {
        sql.push_str(&format!(
            "CREATE journal_lines CONTENT {{ \
                entry_id: $eid, account_code: $ac_{i}, account_name: $an_{i}, \
                party_name: $party_{i}, debit_irr: $dr_{i}, credit_irr: $cr_{i}, created_at: $now \
             }}; "
        ));
    }
    sql.push_str("COMMIT TRANSACTION;");

    let mut q = ctx
        .db
        .inner
        .query(sql)
        .bind(("eid", entry_id.clone()))
        .bind(("desc", input.description.trim().to_string()))
        .bind(("ref_id", input.reference_id.trim().to_string()))
        .bind(("pk", input.period_key.trim().to_string()))
        .bind(("td", total_debit_i64))
        .bind(("tc", total_credit_i64))
        .bind(("actor_id", actor.id.clone()))
        .bind(("now", now.clone()));
    for (i, line) in input.lines.iter().enumerate() {
        q = q
            .bind((format!("ac_{i}"), line.account_code.trim().to_string()))
            .bind((format!("an_{i}"), line.account_name.trim().to_string()))
            .bind((
                format!("party_{i}"),
                line.party_name.clone().unwrap_or_default().trim().to_string(),
            ))
            .bind((format!("dr_{i}"), line.debit_irr))
            .bind((format!("cr_{i}"), line.credit_irr));
    }
    q.await
        .map_err(|e| ServiceError::Internal(e.to_string()))?
        .check()
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ثبت سند حسابداری",
        &format!("Posted balanced GL {} ({} IRR)", entry_id, total_debit_i64),
        &entry_id,
        "info",
    )
    .await;

    Ok(JournalEntrySummary {
        entry_id,
        description: input.description.trim().to_string(),
        reference_id: input.reference_id.trim().to_string(),
        period_key: input.period_key.trim().to_string(),
        total_debit_irr: total_debit_i64,
        total_credit_irr: total_credit_i64,
        created_at: now,
    })
}

pub async fn get_trial_balance(ctx: &OxideContext) -> ServiceResult<TrialBalance> {
    let mut res = ctx
        .db
        .inner
        .query("SELECT VALUE debit_irr FROM journal_lines; SELECT VALUE credit_irr FROM journal_lines;")
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let debits: Vec<i64> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let credits: Vec<i64> = res
        .take(1)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let total_debit_irr: i128 = debits.into_iter().map(|v| v as i128).sum();
    let total_credit_irr: i128 = credits.into_iter().map(|v| v as i128).sum();
    Ok(TrialBalance {
        total_debit_irr,
        total_credit_irr,
        balanced: total_debit_irr == total_credit_irr,
    })
}

pub async fn get_party_statement(
    ctx: &OxideContext,
    party_name: &str,
) -> ServiceResult<Vec<PartyStatementLine>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT entry_id, account_code, account_name, party_name, debit_irr, credit_irr, created_at \
             FROM journal_lines WHERE party_name = $p ORDER BY created_at DESC LIMIT 200;",
        )
        .bind(("p", party_name.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

pub async fn list_sayadi_checks(ctx: &OxideContext) -> ServiceResult<Vec<SayadiCheck>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, sayadi_id, direction, party_name, bank_name, amount_irr, due_date, status, created_at \
             FROM sayadi_checks ORDER BY due_date ASC LIMIT 200;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

pub async fn register_sayadi_check(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: RegisterSayadiInput,
) -> ServiceResult<SayadiCheck> {
    if input.amount_irr <= 0 {
        return Err(ServiceError::BadRequest(
            "Check amount must be > 0.".into(),
        ));
    }
    let dir = input.direction.trim().to_ascii_uppercase();
    if dir != "RECEIVABLE" && dir != "PAYABLE" {
        return Err(ServiceError::BadRequest(
            "direction must be RECEIVABLE or PAYABLE.".into(),
        ));
    }
    let sayadi_clean = oxide_core::validation::normalize_digits_to_ascii(&input.sayadi_id);
    if !oxide_core::validation::is_valid_sayadi_id(&sayadi_clean) {
        return Err(ServiceError::BadRequest(
            "Sayadi check ID must be exactly 16 digits.".into(),
        ));
    }
    let id = format!("CHK-{}", &Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE sayadi_checks CONTENT { \
                id: $id, sayadi_id: $sid, direction: $dir, party_name: $party, \
                bank_name: $bank, amount_irr: $amt, due_date: $due, \
                status: 'REGISTERED', created_at: $now \
             };",
        )
        .bind(("id", id.clone()))
        .bind(("sid", sayadi_clean.clone()))
        .bind(("dir", dir.clone()))
        .bind(("party", input.party_name.trim().to_string()))
        .bind(("bank", input.bank_name.trim().to_string()))
        .bind(("amt", input.amount_irr))
        .bind(("due", input.due_date.trim().to_string()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "ثبت چک صیادی",
        &format!("Registered Sayadi check {} ({} IRR)", id, input.amount_irr),
        &id,
        "info",
    )
    .await;

    Ok(SayadiCheck {
        id,
        sayadi_id: input.sayadi_id.trim().to_string(),
        direction: dir,
        party_name: input.party_name.trim().to_string(),
        bank_name: input.bank_name.trim().to_string(),
        amount_irr: input.amount_irr,
        due_date: input.due_date.trim().to_string(),
        status: "REGISTERED".to_string(),
        created_at: now,
    })
}

/// Transitions a Sayadi check to `CLEARED` or `BOUNCED`.
/// - `CLEARED`: posts balanced GL settlement entry.
/// - `BOUNCED`: posts automatic reversal GL entry and injects an urgent To-Do alert.
pub async fn transition_sayadi_check(
    ctx: &OxideContext,
    actor: &UserRecord,
    check_id: &str,
    next_status: &str,
    period_key: &str,
) -> ServiceResult<SayadiCheck> {
    let status = next_status.trim().to_ascii_uppercase();
    if status != "CLEARED" && status != "BOUNCED" {
        return Err(ServiceError::BadRequest(
            "Sayadi check transition must be CLEARED or BOUNCED.".into(),
        ));
    }

    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, sayadi_id, direction, party_name, bank_name, amount_irr, due_date, status, created_at \
             FROM sayadi_checks WHERE type::string(id) = $id OR id = type::record('sayadi_checks', $id) OR string::contains(type::string(id), $id) LIMIT 1;",
        )
        .bind(("id", check_id.trim().to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<SayadiCheck> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let mut chk = rows
        .into_iter()
        .next()
        .ok_or_else(|| ServiceError::NotFound(format!("Sayadi check '{check_id}' not found.")))?;

    if chk.status == "CLEARED" || chk.status == "BOUNCED" {
        return Err(ServiceError::Conflict(format!(
            "Sayadi check '{check_id}' is already finalized ({}).",
            chk.status
        )));
    }

    let mut upd = ctx
        .db
        .inner
        .query("UPDATE sayadi_checks SET status = $st WHERE type::string(id) = $id RETURN VALUE type::string(id);")
        .bind(("st", status.clone()))
        .bind(("id", chk.id.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let updated: Vec<String> = upd
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if updated.is_empty() {
        return Err(ServiceError::NotFound("Check update failed.".into()));
    }

    let amt = chk.amount_irr;
    let lines = if status == "CLEARED" {
        if chk.direction == "RECEIVABLE" {
            vec![
                JournalLineInput {
                    account_code: "1010".into(),
                    account_name: "Bank Mellat Checking".into(),
                    party_name: Some(chk.party_name.clone()),
                    debit_irr: amt,
                    credit_irr: 0,
                },
                JournalLineInput {
                    account_code: "1150".into(),
                    account_name: "Sayadi Checks Receivable".into(),
                    party_name: Some(chk.party_name.clone()),
                    debit_irr: 0,
                    credit_irr: amt,
                },
            ]
        } else {
            vec![
                JournalLineInput {
                    account_code: "2150".into(),
                    account_name: "Sayadi Checks Payable".into(),
                    party_name: Some(chk.party_name.clone()),
                    debit_irr: amt,
                    credit_irr: 0,
                },
                JournalLineInput {
                    account_code: "1010".into(),
                    account_name: "Bank Mellat Checking".into(),
                    party_name: Some(chk.party_name.clone()),
                    debit_irr: 0,
                    credit_irr: amt,
                },
            ]
        }
    } else {
        // Automatic reversal on bounce
        vec![
            JournalLineInput {
                account_code: "1200".into(),
                account_name: "Accounts Receivable".into(),
                party_name: Some(chk.party_name.clone()),
                debit_irr: amt,
                credit_irr: 0,
            },
            JournalLineInput {
                account_code: "1150".into(),
                account_name: "Sayadi Checks Receivable".into(),
                party_name: Some(chk.party_name.clone()),
                debit_irr: 0,
                credit_irr: amt,
            },
        ]
    };

    post_journal_entry(
        ctx,
        actor,
        JournalEntryInput {
            description: format!("Sayadi check {} -> {}", chk.id, status),
            reference_id: chk.id.clone(),
            period_key: period_key.to_string(),
            lines,
        },
    )
    .await?;

    if status == "BOUNCED" {
        let _ = inject_factory_alert(
            ctx,
            &actor.id,
            &format!(
                "چک صیادی برگشت خورد: {} ({} - {} IRR)",
                chk.sayadi_id, chk.party_name, amt
            ),
            true,
        )
        .await;
    }

    chk.status = status;
    Ok(chk)
}

/// Off-BOM piecework payroll with automatic Cash-Advance Debt Rollover
/// (`Worker Advances and Receivables`).
pub async fn run_worker_payroll(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: PayrollInput,
) -> ServiceResult<PayrollRunRecord> {
    if input.earned_piecework_irr < 0
        || input.penalties_irr < 0
        || input.prior_debt_irr < 0
        || input.new_advance_irr < 0
    {
        return Err(ServiceError::BadRequest(
            "Payroll amounts cannot be negative.".into(),
        ));
    }

    let calc = calculate_cash_advance_rollover(
        input.earned_piecework_irr,
        input.penalties_irr,
        input.prior_debt_irr,
        input.new_advance_irr,
    );
    let total_deduction = input
        .penalties_irr
        .saturating_add(input.prior_debt_irr)
        .saturating_add(input.new_advance_irr);

    let mut lines = Vec::new();
    if input.earned_piecework_irr > 0 {
        lines.push(JournalLineInput {
            account_code: "5100".into(),
            account_name: "Piecework Wages Expense".into(),
            party_name: Some(input.worker_name.clone()),
            debit_irr: input.earned_piecework_irr,
            credit_irr: 0,
        });
    }
    if calc.net_payable_irr > 0 {
        lines.push(JournalLineInput {
            account_code: "2100".into(),
            account_name: "Wages Payable".into(),
            party_name: Some(input.worker_name.clone()),
            debit_irr: 0,
            credit_irr: calc.net_payable_irr,
        });
    }
    let advance_offset = input.earned_piecework_irr.saturating_sub(calc.net_payable_irr);
    if advance_offset > 0 {
        lines.push(JournalLineInput {
            account_code: "1350".into(),
            account_name: "Worker Advances and Receivables".into(),
            party_name: Some(input.worker_name.clone()),
            debit_irr: 0,
            credit_irr: advance_offset,
        });
    }
    if lines.is_empty() {
        // Keep entry balanced even if total deduction exceeds earned wage
        let _ = total_deduction;
        lines.push(JournalLineInput {
            account_code: "1350".into(),
            account_name: "Worker Advances and Receivables".into(),
            party_name: Some(input.worker_name.clone()),
            debit_irr: calc.next_debt_rollover_irr.max(1),
            credit_irr: 0,
        });
        lines.push(JournalLineInput {
            account_code: "2100".into(),
            account_name: "Wages Payable".into(),
            party_name: Some(input.worker_name.clone()),
            debit_irr: 0,
            credit_irr: calc.next_debt_rollover_irr.max(1),
        });
    }

    let id = format!("PAY-{}", &Uuid::new_v4().simple().to_string()[..10]);
    let je = post_journal_entry(
        ctx,
        actor,
        JournalEntryInput {
            description: format!("Payroll {} for {}", input.period_key, input.worker_name),
            reference_id: id.clone(),
            period_key: input.period_key.clone(),
            lines,
        },
    )
    .await?;

    let now = Utc::now().to_rfc3339();
    ctx.db
        .inner
        .query(
            "CREATE payroll_runs CONTENT { \
                id: $id, worker_id: $wid, worker_name: $wname, period_key: $pk, \
                earned_piecework_irr: $earned, penalties_irr: $pen, \
                prior_debt_irr: $prior, new_advance_irr: $adv, \
                net_payable_irr: $net, next_debt_rollover_irr: $roll, \
                journal_entry_id: $je, created_at: $now \
             };",
        )
        .bind(("id", id.clone()))
        .bind(("wid", input.worker_id.clone()))
        .bind(("wname", input.worker_name.clone()))
        .bind(("pk", input.period_key.clone()))
        .bind(("earned", input.earned_piecework_irr))
        .bind(("pen", input.penalties_irr))
        .bind(("prior", input.prior_debt_irr))
        .bind(("adv", input.new_advance_irr))
        .bind(("net", calc.net_payable_irr))
        .bind(("roll", calc.next_debt_rollover_irr))
        .bind(("je", je.entry_id.clone()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

    Ok(PayrollRunRecord {
        id,
        worker_id: input.worker_id,
        worker_name: input.worker_name,
        period_key: input.period_key,
        earned_piecework_irr: input.earned_piecework_irr,
        penalties_irr: input.penalties_irr,
        prior_debt_irr: input.prior_debt_irr,
        new_advance_irr: input.new_advance_irr,
        net_payable_irr: calc.net_payable_irr,
        next_debt_rollover_irr: calc.next_debt_rollover_irr,
        journal_entry_id: je.entry_id,
        created_at: now,
    })
}

/// P&L comparing **Historical Profit** vs. **CRC Real Margin** (applying exact bps buffer).
pub async fn get_pnl_summary(
    ctx: &OxideContext,
    crc_buffer_bps: i64,
) -> ServiceResult<PnlSummary> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT VALUE credit_irr FROM journal_lines WHERE account_code = '4200' OR account_code = '4000' OR account_code = '4100'; \
             SELECT VALUE credit_irr FROM journal_lines WHERE account_code = '4300'; \
             SELECT VALUE debit_irr FROM journal_lines WHERE account_code = '5100' OR account_code = '5000';",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rev_rows: Vec<i64> = res.take(0).map_err(|e| ServiceError::Internal(e.to_string()))?;
    let pm_rows: Vec<i64> = res.take(1).map_err(|e| ServiceError::Internal(e.to_string()))?;
    let exp_rows: Vec<i64> = res.take(2).map_err(|e| ServiceError::Internal(e.to_string()))?;

    let revenue_irr: i64 = rev_rows.into_iter().sum();
    let procurement_margin_irr: i64 = pm_rows.into_iter().sum();
    let expenses_irr: i64 = exp_rows.into_iter().sum();
    let historical_profit_irr = revenue_irr
        .saturating_add(procurement_margin_irr)
        .saturating_sub(expenses_irr);

    let replacement_cost = Rial(expenses_irr)
        .apply_bps(10_000 + crc_buffer_bps)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let crc_real_margin_irr = revenue_irr
        .saturating_add(procurement_margin_irr)
        .saturating_sub(replacement_cost.0);

    Ok(PnlSummary {
        revenue_irr,
        procurement_margin_irr,
        expenses_irr,
        historical_profit_irr,
        crc_buffer_bps,
        crc_real_margin_irr,
    })
}
