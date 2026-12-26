use crate::OxideContext;
use crate::accounting::{JournalEntryInput, JournalLineInput, post_journal_entry};
use crate::error::{ServiceError, ServiceResult};
use crate::todos::inject_factory_alert;
use chrono::Utc;
use oxide_calculators::{
    calculate_bom_cascade_delta, calculate_dynamic_suggested_price, evaluate_asymmetric_purchase,
};
use oxide_core::invariants::NonNegativeQty;
use oxide_core::money::Rial;
use oxide_db::UserRecord;
use serde::{Deserialize, Serialize};
use surrealdb::types::SurrealValue;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct MacroIndexRecord {
    pub code: String,
    pub name_fa: String,
    pub name_en: String,
    pub base_value: f64,
    pub current_value: f64,
    pub unit: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpsertMacroIndexInput {
    pub code: String,
    pub name_fa: String,
    pub name_en: String,
    pub base_value: f64,
    pub current_value: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct PriceProposal {
    pub id: String,
    pub kit_id: String,
    pub kit_name: String,
    pub trigger_reason: String,
    pub old_price_irr: i64,
    pub proposed_price_irr: i64,
    pub crc_buffer_pct: f64,
    pub status: String,
    pub created_by: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurchaseEvaluationInput {
    pub part_code: String,
    pub qty: i64,
    pub buy_unit_irr: i64,
    pub period_key: String,
    pub crc_buffer_pct: f64,
    pub margin_pct: f64,
    pub notify_user_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurchaseEvaluationResult {
    pub rule: String,
    pub old_reference_price_irr: i64,
    pub new_reference_price_irr: i64,
    pub procurement_margin_irr: i64,
    pub cascaded_kits: Vec<String>,
    pub protected_board_prices: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
struct BomKitLink {
    part_code: String,
    kit_code: String,
    qty_per_kit: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
struct KitPriceRow {
    code: String,
    sale_price_irr: i64,
}

pub async fn list_macro_indices(ctx: &OxideContext) -> ServiceResult<Vec<MacroIndexRecord>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT code, name_fa, name_en, base_value, current_value, unit, updated_at \
             FROM macro_indices ORDER BY code ASC;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}

/// Create or update a macro index (Gold, USD/IRR, or any custom admin input).
/// Supports both increasing and decreasing values.
pub async fn upsert_macro_index(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: UpsertMacroIndexInput,
) -> ServiceResult<MacroIndexRecord> {
    let code = input.code.trim().to_ascii_uppercase();
    if code.is_empty() || input.base_value <= 0.0 || input.current_value <= 0.0 {
        return Err(ServiceError::BadRequest(
            "Valid code, base_value > 0, and current_value > 0 are required.".into(),
        ));
    }
    let now = Utc::now().to_rfc3339();
    let mut upd = ctx
        .db
        .inner
        .query(
            "UPDATE macro_indices SET name_fa = $nfa, name_en = $nen, \
             base_value = $bv, current_value = $cv, unit = $u, updated_at = $now \
             WHERE code = $code RETURN VALUE code;",
        )
        .bind(("code", code.clone()))
        .bind(("nfa", input.name_fa.trim().to_string()))
        .bind(("nen", input.name_en.trim().to_string()))
        .bind(("bv", input.base_value))
        .bind(("cv", input.current_value))
        .bind(("u", input.unit.trim().to_string()))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let updated: Vec<String> = upd
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if updated.is_empty() {
        ctx.db
            .inner
            .query(
                "CREATE macro_indices CONTENT { \
                    code: $code, name_fa: $nfa, name_en: $nen, \
                    base_value: $bv, current_value: $cv, unit: $u, updated_at: $now \
                 };",
            )
            .bind(("code", code.clone()))
            .bind(("nfa", input.name_fa.trim().to_string()))
            .bind(("nen", input.name_en.trim().to_string()))
            .bind(("bv", input.base_value))
            .bind(("cv", input.current_value))
            .bind(("u", input.unit.trim().to_string()))
            .bind(("now", now.clone()))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
    }

    ctx.record_audit(
        &actor.full_name_en,
        &actor.role,
        "بروزرسانی شاخص کلان",
        &format!("Macro index {} -> {}", code, input.current_value),
        &code,
        "info",
    )
    .await;

    Ok(MacroIndexRecord {
        code,
        name_fa: input.name_fa.trim().to_string(),
        name_en: input.name_en.trim().to_string(),
        base_value: input.base_value,
        current_value: input.current_value,
        unit: input.unit.trim().to_string(),
        updated_at: now,
    })
}

/// Suggests a kit price using a macro index + CRC inflation buffer (supports both up & down).
pub fn suggest_price_from_index(
    base_cost_irr: i64,
    index: &MacroIndexRecord,
    crc_buffer_pct: f64,
    margin_pct: f64,
) -> oxide_calculators::DynamicSuggestedPrice {
    calculate_dynamic_suggested_price(
        base_cost_irr,
        index.base_value,
        index.current_value,
        crc_buffer_pct,
        margin_pct,
    )
}

pub async fn set_part_reference_price(
    ctx: &OxideContext,
    part_code: &str,
    ref_price_irr: i64,
) -> ServiceResult<()> {
    let code = part_code.trim();
    if code.is_empty() || ref_price_irr <= 0 {
        return Err(ServiceError::BadRequest(
            "Valid part_code and ref_price_irr > 0 are required.".into(),
        ));
    }
    let now = Utc::now().to_rfc3339();
    let mut upd = ctx
        .db
        .inner
        .query(
            "UPDATE part_reference_prices SET ref_price_irr = $p, updated_at = $now \
             WHERE part_code = $code RETURN VALUE part_code;",
        )
        .bind(("code", code.to_string()))
        .bind(("p", ref_price_irr))
        .bind(("now", now.clone()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let rows: Vec<String> = upd
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    if rows.is_empty() {
        ctx.db
            .inner
            .query(
                "CREATE part_reference_prices CONTENT { \
                    part_code: $code, ref_price_irr: $p, updated_at: $now \
                 };",
            )
            .bind(("code", code.to_string()))
            .bind(("p", ref_price_irr))
            .bind(("now", now))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
    }
    Ok(())
}

pub async fn link_part_to_kit_bom(
    ctx: &OxideContext,
    part_code: &str,
    kit_code: &str,
    qty_per_kit: i64,
) -> ServiceResult<()> {
    ctx.db
        .inner
        .query(
            "CREATE bom_kit_links CONTENT { \
                part_code: $p, kit_code: $k, qty_per_kit: $q \
             };",
        )
        .bind(("p", part_code.trim().to_string()))
        .bind(("k", kit_code.trim().to_string()))
        .bind(("q", qty_per_kit.max(1)))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(())
}

/// Asymmetric Part Reference Price Engine:
/// - **Buy cheaper than Reference (`buy < ref`):** protects board/kit prices and books exact savings
///   to GL `4300 Procurement Profit Margin`.
/// - **Buy higher than Reference (`buy > ref`):** upgrades reference price, walks all linked BOMs
///   upward, creates `price_proposals`, updates `kits.sale_price_irr` (VIP E-Shop push), and injects
///   a review To-Do alert.
pub async fn evaluate_purchase_against_reference(
    ctx: &OxideContext,
    actor: &UserRecord,
    input: PurchaseEvaluationInput,
) -> ServiceResult<PurchaseEvaluationResult> {
    let code = input.part_code.trim();
    let qty = u64::try_from(input.qty)
        .map(NonNegativeQty::new)
        .map_err(|_| ServiceError::BadRequest("qty must be >= 0.".into()))?;
    if code.is_empty() || qty.as_u64() == 0 || input.buy_unit_irr <= 0 {
        return Err(ServiceError::BadRequest(
            "Valid part_code, qty > 0, and buy_unit_irr > 0 are required.".into(),
        ));
    }
    let buy_unit = Rial(input.buy_unit_irr);
    buy_unit
        .checked_mul(input.qty)
        .map_err(|e| ServiceError::BadRequest(format!("Purchase total overflow: {e}")))?;

    let mut ref_res = ctx
        .db
        .inner
        .query("SELECT VALUE ref_price_irr FROM part_reference_prices WHERE part_code = $code LIMIT 1;")
        .bind(("code", code.to_string()))
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let ref_rows: Vec<i64> = ref_res
        .take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    let old_ref = ref_rows.into_iter().next().unwrap_or(input.buy_unit_irr);

    let eval = evaluate_asymmetric_purchase(input.qty, old_ref, input.buy_unit_irr);
    let now = Utc::now().to_rfc3339();
    let mut cascaded_kits = Vec::new();

    if eval.procurement_margin_irr > 0 {
        // Rule #1: Buy cheaper -> protect board price, book savings to GL 4300
        post_journal_entry(
            ctx,
            actor,
            JournalEntryInput {
                description: format!("Procurement margin saved on {code} (buy < ref)"),
                reference_id: code.to_string(),
                period_key: input.period_key.clone(),
                lines: vec![
                    JournalLineInput {
                        account_code: "1400".into(),
                        account_name: "Inventory Valuation Reserve".into(),
                        party_name: None,
                        debit_irr: eval.procurement_margin_irr,
                        credit_irr: 0,
                    },
                    JournalLineInput {
                        account_code: "4300".into(),
                        account_name: "Procurement Profit Margin".into(),
                        party_name: None,
                        debit_irr: 0,
                        credit_irr: eval.procurement_margin_irr,
                    },
                ],
            },
        )
        .await?;
    } else if eval.should_cascade_up {
        // Rule #3: Buy higher -> upgrade ref price, walk BOMs upward, push new kit price, notify Fateh
        set_part_reference_price(ctx, code, eval.new_reference_price_irr).await?;

        let mut link_res = ctx
            .db
            .inner
            .query("SELECT part_code, kit_code, qty_per_kit FROM bom_kit_links WHERE part_code = $code;")
            .bind(("code", code.to_string()))
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        let links: Vec<BomKitLink> = link_res
            .take(0)
            .map_err(|e| ServiceError::Internal(e.to_string()))?;

        for link in links {
            let mut k_res = ctx
                .db
                .inner
                .query("SELECT code, sale_price_irr FROM kits WHERE code = $k LIMIT 1;")
                .bind(("k", link.kit_code.clone()))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?;
            let kits: Vec<KitPriceRow> = k_res
                .take(0)
                .map_err(|e| ServiceError::Internal(e.to_string()))?;
            let Some(kit) = kits.into_iter().next() else {
                continue;
            };

            let delta = calculate_bom_cascade_delta(
                kit.sale_price_irr,
                link.qty_per_kit,
                old_ref,
                eval.new_reference_price_irr,
                input.crc_buffer_pct,
                input.margin_pct,
            );

            ctx.db
                .inner
                .query("UPDATE kits SET sale_price_irr = $np WHERE code = $k;")
                .bind(("np", delta.proposed_sale_price_irr))
                .bind(("k", kit.code.clone()))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?;

            let pid = format!("PROP-{}", &Uuid::new_v4().simple().to_string()[..8]);
            ctx.db
                .inner
                .query(
                    "CREATE price_proposals CONTENT { \
                        id: $id, kit_id: $k, kit_name: $k, \
                        trigger_reason: $reason, old_price_irr: $old, \
                        proposed_price_irr: $new_p, crc_buffer_pct: $crc, \
                        status: 'APPLIED', created_by: $by, created_at: $now \
                     };",
                )
                .bind(("id", pid))
                .bind(("k", kit.code.clone()))
                .bind((
                    "reason",
                    format!(
                        "{code} ref raised {old_ref} -> {}",
                        eval.new_reference_price_irr
                    ),
                ))
                .bind(("old", kit.sale_price_irr))
                .bind(("new_p", delta.proposed_sale_price_irr))
                .bind(("crc", input.crc_buffer_pct))
                .bind(("by", actor.full_name_en.clone()))
                .bind(("now", now.clone()))
                .await
                .map_err(|e| ServiceError::Internal(e.to_string()))?;

            cascaded_kits.push(kit.code);
        }

        let target_uid = input.notify_user_id.as_deref().unwrap_or(&actor.id);
        if let Err(e) = inject_factory_alert(
            ctx,
            target_uid,
            &format!(
                "افزایش قیمت مرجع {}: {} -> {} IRR (بررسی قیمت {} کیت)",
                code,
                old_ref,
                eval.new_reference_price_irr,
                cascaded_kits.len()
            ),
            true,
        )
        .await
        {
            tracing::error!(part_code = %code, user_id = %target_uid, error = %e, "Failed to inject reference price hike alert");
        }
    }

    Ok(PurchaseEvaluationResult {
        rule: eval.rule,
        old_reference_price_irr: old_ref,
        new_reference_price_irr: eval.new_reference_price_irr,
        procurement_margin_irr: eval.procurement_margin_irr,
        cascaded_kits,
        protected_board_prices: !eval.should_cascade_up,
    })
}

pub async fn list_price_proposals(ctx: &OxideContext) -> ServiceResult<Vec<PriceProposal>> {
    let mut res = ctx
        .db
        .inner
        .query(
            "SELECT type::string(id) AS id, kit_id, kit_name, trigger_reason, old_price_irr, \
             proposed_price_irr, crc_buffer_pct, status, created_by, created_at \
             FROM price_proposals ORDER BY created_at DESC LIMIT 100;",
        )
        .await
        .map_err(|e| ServiceError::Internal(e.to_string()))?;
    res.take(0)
        .map_err(|e| ServiceError::Internal(e.to_string()))
}
