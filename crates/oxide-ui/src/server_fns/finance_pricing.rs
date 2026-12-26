use dioxus::prelude::*;
use serde::{Deserialize, Serialize};
#[cfg(feature = "server")]
use super::{require_route_access, service_err};

// ---------- Phase 3: Accounting v2 & Dynamic Price Management Engine ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BankWalletDto {
    pub id: String,
    pub name_fa: String,
    pub name_en: String,
    pub wallet_type: String,
    pub account_code: String,
    pub balance_irr: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SayadiCheckDto {
    pub id: String,
    pub sayadi_id: String,
    pub direction: String,
    pub party_name: String,
    pub bank_name: String,
    pub amount_irr: i64,
    pub due_date: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccountingOverviewDto {
    pub total_debit_irr: i128,
    pub total_credit_irr: i128,
    pub balanced: bool,
    pub revenue_irr: i64,
    pub procurement_margin_irr: i64,
    pub expenses_irr: i64,
    pub historical_profit_irr: i64,
    pub crc_real_margin_irr: i64,
    pub wallets: Vec<BankWalletDto>,
    pub checks: Vec<SayadiCheckDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MacroIndexDto {
    pub code: String,
    pub name_fa: String,
    pub name_en: String,
    pub base_value: f64,
    pub current_value: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PriceProposalDto {
    pub id: String,
    pub kit_id: String,
    pub trigger_reason: String,
    pub old_price_irr: i64,
    pub proposed_price_irr: i64,
    pub crc_buffer_pct: f64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PricingOverviewDto {
    pub indices: Vec<MacroIndexDto>,
    pub proposals: Vec<PriceProposalDto>,
}

#[server]
pub async fn get_accounting_overview_action() -> Result<AccountingOverviewDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Accounting).await?;
        let tb = oxide_services::accounting::get_trial_balance(&ctx)
            .await
            .map_err(service_err)?;
        let pnl = oxide_services::accounting::get_pnl_summary(&ctx, 1_500)
            .await
            .map_err(service_err)?;
        let wallets = oxide_services::accounting::list_wallets(&ctx)
            .await
            .map_err(service_err)?;
        let checks = oxide_services::accounting::list_sayadi_checks(&ctx)
            .await
            .map_err(service_err)?;
        Ok(AccountingOverviewDto {
            total_debit_irr: tb.total_debit_irr,
            total_credit_irr: tb.total_credit_irr,
            balanced: tb.balanced,
            revenue_irr: pnl.revenue_irr,
            procurement_margin_irr: pnl.procurement_margin_irr,
            expenses_irr: pnl.expenses_irr,
            historical_profit_irr: pnl.historical_profit_irr,
            crc_real_margin_irr: pnl.crc_real_margin_irr,
            wallets: wallets
                .into_iter()
                .map(|w| BankWalletDto {
                    id: w.id,
                    name_fa: w.name_fa,
                    name_en: w.name_en,
                    wallet_type: w.wallet_type,
                    account_code: w.account_code,
                    balance_irr: w.balance_irr,
                })
                .collect(),
            checks: checks
                .into_iter()
                .map(|c| SayadiCheckDto {
                    id: c.id,
                    sayadi_id: c.sayadi_id,
                    direction: c.direction,
                    party_name: c.party_name,
                    bank_name: c.bank_name,
                    amount_irr: c.amount_irr,
                    due_date: c.due_date,
                    status: c.status,
                })
                .collect(),
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn transition_sayadi_check_action(
    check_id: String,
    next_status: String,
    period_key: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Accounting).await?;
        let chk = oxide_services::accounting::transition_sayadi_check(
            &ctx,
            &user,
            &check_id,
            &next_status,
            &period_key,
        )
        .await
        .map_err(service_err)?;
        Ok(format!("{} -> {}", chk.id, chk.status))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn get_pricing_overview_action() -> Result<PricingOverviewDto, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, _user) = require_route_access(oxide_core::rbac::AppRoute::Pricing).await?;
        let indices = oxide_services::pricing::list_macro_indices(&ctx)
            .await
            .map_err(service_err)?;
        let proposals = oxide_services::pricing::list_price_proposals(&ctx)
            .await
            .map_err(service_err)?;
        Ok(PricingOverviewDto {
            indices: indices
                .into_iter()
                .map(|i| MacroIndexDto {
                    code: i.code,
                    name_fa: i.name_fa,
                    name_en: i.name_en,
                    base_value: i.base_value,
                    current_value: i.current_value,
                    unit: i.unit,
                })
                .collect(),
            proposals: proposals
                .into_iter()
                .map(|p| PriceProposalDto {
                    id: p.id,
                    kit_id: p.kit_id,
                    trigger_reason: p.trigger_reason,
                    old_price_irr: p.old_price_irr,
                    proposed_price_irr: p.proposed_price_irr,
                    crc_buffer_pct: p.crc_buffer_pct,
                    status: p.status,
                })
                .collect(),
        })
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

#[server]
pub async fn update_macro_index_action(
    code: String,
    name_fa: String,
    name_en: String,
    base_value: f64,
    current_value: f64,
    unit: String,
) -> Result<String, ServerFnError> {
    #[cfg(feature = "server")]
    {
        let (ctx, user) = require_route_access(oxide_core::rbac::AppRoute::Pricing).await?;
        let idx = oxide_services::pricing::upsert_macro_index(
            &ctx,
            &user,
            oxide_services::pricing::UpsertMacroIndexInput {
                code,
                name_fa,
                name_en,
                base_value,
                current_value,
                unit,
            },
        )
        .await
        .map_err(service_err)?;
        Ok(format!("{}: {}", idx.code, idx.current_value))
    }
    #[cfg(not(feature = "server"))]
    {
        unreachable!()
    }
}

