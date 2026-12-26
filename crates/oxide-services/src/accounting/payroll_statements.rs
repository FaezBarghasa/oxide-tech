use super::{
    JournalEntryInput, JournalLineInput, PayrollInput, PayrollRunRecord, PnlSummary,
    post_journal_entry,
};
use crate::OxideContext;
use crate::error::{ServiceError, ServiceResult};
use chrono::Utc;
use oxide_calculators::calculate_cash_advance_rollover;
use oxide_core::money::Rial;
use oxide_db::UserRecord;
use uuid::Uuid;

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
    let advance_offset = input
        .earned_piecework_irr
        .saturating_sub(calc.net_payable_irr);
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
pub async fn get_pnl_summary(ctx: &OxideContext, crc_buffer_bps: i64) -> ServiceResult<PnlSummary> {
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
    let rev_rows: Vec<i64> = res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let pm_rows: Vec<i64> = res
        .take(1)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let exp_rows: Vec<i64> = res
        .take(2)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;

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
