use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;

mod journals;
mod payroll_statements;
mod treasury_sayadi;

pub use journals::{
    ensure_period_open, get_party_statement, get_trial_balance, lock_fiscal_period,
    post_journal_entry,
};
pub use payroll_statements::{get_pnl_summary, run_worker_payroll};
pub use treasury_sayadi::{
    list_accounts, list_sayadi_checks, list_wallets, register_sayadi_check, transition_sayadi_check,
};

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

pub(crate) fn jline(code: &str, name: &str, party: &str, dr: i64, cr: i64) -> JournalLineInput {
    JournalLineInput {
        account_code: code.into(),
        account_name: name.into(),
        party_name: Some(party.into()),
        debit_irr: dr,
        credit_irr: cr,
    }
}
