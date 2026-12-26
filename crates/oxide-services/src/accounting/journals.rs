use super::{JournalEntryInput, JournalEntrySummary, PartyStatementLine, TrialBalance};
use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_core::money::RialSum;
use oxide_db::UserRecord;
use uuid::Uuid;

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

pub async fn ensure_period_open(ctx: &OxideContext, period_key: &str) -> ServiceResult<()> {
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
                line.party_name
                    .clone()
                    .unwrap_or_default()
                    .trim()
                    .to_string(),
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
