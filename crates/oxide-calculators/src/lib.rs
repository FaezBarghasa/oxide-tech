use oxide_core::money::Rial;
use serde::{Deserialize, Serialize};

/// 3-Strike Quality Policy: Strikes 1..=3 issue training warning (0 IRR); Strike 4+ deducts penalty.
pub fn compute_strike_penalty_irr(next_strike_number: u32, base_board_labor_irr: i64) -> i64 {
    if next_strike_number <= 3 {
        0
    } else {
        base_board_labor_irr.max(0)
    }
}

pub fn compute_strike_penalty(next_strike_number: u32, base_board_labor: Rial) -> Rial {
    Rial(compute_strike_penalty_irr(
        next_strike_number,
        base_board_labor.0,
    ))
}

/// MRP scrap-inflated gross component requirement.
pub fn compute_gross_component_qty(order_qty: u64, bom_qty: u64, scrap_pct: f64) -> u64 {
    let safe_scrap = scrap_pct.max(0.0);
    ((order_qty as f64) * (bom_qty as f64) * (1.0 + safe_scrap / 100.0)).ceil() as u64
}

pub fn compute_net_shortage(
    gross_qty: u64,
    on_hand_stores: u64,
    incoming_po_qty: u64,
    reserved_qty: u64,
) -> u64 {
    let available = on_hand_stores
        .saturating_add(incoming_po_qty)
        .saturating_sub(reserved_qty);
    gross_qty.saturating_sub(available)
}

pub fn compute_station_load_pct(
    queued_units: u64,
    cycle_time_sec_per_unit: u64,
    available_shift_sec: u64,
) -> u64 {
    if available_shift_sec == 0 {
        return 0;
    }
    (((queued_units as f64) * (cycle_time_sec_per_unit as f64) / (available_shift_sec as f64))
        * 100.0)
        .round() as u64
}

pub fn compute_weighted_daily_burn(u30: f64, u60: f64, u90: f64) -> f64 {
    let raw = 0.5 * u30 + 0.3 * u60 + 0.2 * u90;
    (raw * 100.0).round() / 100.0
}

pub fn compute_runway_days(
    available_stock: f64,
    in_transit_po_qty: f64,
    daily_burn: f64,
    scheduled_orders_daily_burn: f64,
) -> i64 {
    let denom = daily_burn + scheduled_orders_daily_burn;
    if denom <= 0.01 {
        return 999;
    }
    ((available_stock + in_transit_po_qty) / denom).round() as i64
}

pub fn get_runway_status(runway_days: i64, supplier_lead_time_days: i64) -> &'static str {
    if runway_days <= supplier_lead_time_days + 5 {
        "RED"
    } else if runway_days <= 21 {
        "AMBER"
    } else {
        "GREEN"
    }
}

pub fn compute_pack_aligned_order_qty(
    daily_burn: f64,
    target_coverage_days: f64,
    net_stock: f64,
    pack_size: u64,
) -> u64 {
    let clamped_pack = pack_size.clamp(100, 500) as f64;
    let raw_needed = daily_burn * target_coverage_days - net_stock;
    if raw_needed <= 0.0 {
        return 0;
    }
    ((raw_needed / clamped_pack).ceil() * clamped_pack) as u64
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DynamicSuggestedPrice {
    pub index_multiplier: f64,
    pub indexed_cost_irr: i64,
    pub buffered_cost_irr: i64,
    pub suggested_price_irr: i64,
}

pub fn calculate_dynamic_suggested_price(
    base_cost_irr: i64,
    base_index_value: f64,
    current_index_value: f64,
    crc_buffer_pct: f64,
    margin_pct: f64,
) -> DynamicSuggestedPrice {
    let base_idx = if base_index_value > 0.0 {
        base_index_value
    } else {
        1.0
    };
    let current_idx = if current_index_value > 0.0 {
        current_index_value
    } else {
        base_idx
    };
    let index_multiplier = ((current_idx / base_idx) * 10_000.0).round() / 10_000.0;
    let indexed_cost_irr = ((base_cost_irr as f64) * index_multiplier).round() as i64;
    let buffered_cost_irr =
        ((indexed_cost_irr as f64) * (1.0 + crc_buffer_pct / 100.0)).round() as i64;
    let suggested_price_irr =
        ((buffered_cost_irr as f64) * (1.0 + margin_pct / 100.0)).round() as i64;

    DynamicSuggestedPrice {
        index_multiplier,
        indexed_cost_irr,
        buffered_cost_irr,
        suggested_price_irr,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AsymmetricPurchaseEvaluation {
    pub rule: String,
    pub procurement_margin_irr: i64,
    pub new_reference_price_irr: i64,
    pub should_cascade_up: bool,
}

/// Asymmetric Purchase Price Rule:
/// - Rule #1 (buy < ref): Book savings to GL 4300 Procurement Profit Margin; never lower kit prices.
/// - Rule #3 (buy > ref): Upgrade reference price and cascade board/kit prices upward.
pub fn evaluate_asymmetric_purchase(
    qty: i64,
    ref_unit_irr: i64,
    buy_unit_irr: i64,
) -> AsymmetricPurchaseEvaluation {
    let q = qty.max(0);
    let r = ref_unit_irr.max(0);
    let b = buy_unit_irr.max(0);

    if b < r {
        AsymmetricPurchaseEvaluation {
            rule: "CHEAPER_BUY_MARGIN_CAPTURED".to_string(),
            procurement_margin_irr: (r - b).saturating_mul(q),
            new_reference_price_irr: r,
            should_cascade_up: false,
        }
    } else if b > r {
        AsymmetricPurchaseEvaluation {
            rule: "EXPENSIVE_BUY_CASCADE_UP".to_string(),
            procurement_margin_irr: 0,
            new_reference_price_irr: b,
            should_cascade_up: true,
        }
    } else {
        AsymmetricPurchaseEvaluation {
            rule: "AT_REFERENCE".to_string(),
            procurement_margin_irr: 0,
            new_reference_price_irr: r,
            should_cascade_up: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BomCascadeDelta {
    pub delta_cost_irr: i64,
    pub new_base_cost_irr: i64,
    pub crc_buffered_cost_irr: i64,
    pub proposed_sale_price_irr: i64,
}

pub fn calculate_bom_cascade_delta(
    old_kit_base_cost_irr: i64,
    part_qty_per_kit: i64,
    old_part_unit_irr: i64,
    new_part_unit_irr: i64,
    crc_buffer_pct: f64,
    margin_pct: f64,
) -> BomCascadeDelta {
    let delta_cost_irr =
        ((new_part_unit_irr - old_part_unit_irr).saturating_mul(part_qty_per_kit.max(1))).max(0);
    let new_base_cost_irr = old_kit_base_cost_irr.saturating_add(delta_cost_irr);
    let crc_buffered_cost_irr =
        ((new_base_cost_irr as f64) * (1.0 + crc_buffer_pct / 100.0)).round() as i64;
    let proposed_sale_price_irr =
        ((crc_buffered_cost_irr as f64) * (1.0 + margin_pct / 100.0)).round() as i64;

    BomCascadeDelta {
        delta_cost_irr,
        new_base_cost_irr,
        crc_buffered_cost_irr,
        proposed_sale_price_irr,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CashAdvanceRollover {
    pub net_before_advance_irr: i64,
    pub net_payable_irr: i64,
    pub next_debt_rollover_irr: i64,
}

pub fn calculate_cash_advance_rollover(
    earned_piecework_irr: i64,
    penalties_irr: i64,
    prior_debt_irr: i64,
    new_advance_irr: i64,
) -> CashAdvanceRollover {
    let net_before_advance_irr = earned_piecework_irr.saturating_sub(penalties_irr);
    let total_claims = prior_debt_irr.saturating_add(new_advance_irr);
    let balance = net_before_advance_irr.saturating_sub(total_claims);
    if balance >= 0 {
        CashAdvanceRollover {
            net_before_advance_irr,
            net_payable_irr: balance,
            next_debt_rollover_irr: 0,
        }
    } else {
        CashAdvanceRollover {
            net_before_advance_irr,
            net_payable_irr: 0,
            next_debt_rollover_irr: balance.saturating_abs(),
        }
    }
}

/// Allocates customs/freight landed costs across received units using exact integer math.
/// Formula: `floor((qty * unit_price_irr + freight_irr) / qty)` via `i128` to prevent overflow.
pub fn compute_landed_unit_cost_irr(qty: i64, unit_price_irr: i64, freight_irr: i64) -> i64 {
    if qty <= 0 {
        return unit_price_irr.max(0);
    }
    let total = (qty as i128)
        .saturating_mul(unit_price_irr.max(0) as i128)
        .saturating_add(freight_irr.max(0) as i128);
    (total / (qty as i128)).clamp(0, i64::MAX as i128) as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_golden_parity_with_ts_oracle() {
        // Golden vector #1: Asymmetric Purchase Rule #1 & #3
        let cheaper = evaluate_asymmetric_purchase(50, 1_000_000, 800_000);
        assert_eq!(cheaper.rule, "CHEAPER_BUY_MARGIN_CAPTURED");
        assert_eq!(cheaper.procurement_margin_irr, 10_000_000);
        assert!(!cheaper.should_cascade_up);

        let expensive = evaluate_asymmetric_purchase(20, 1_000_000, 1_350_000);
        assert_eq!(expensive.rule, "EXPENSIVE_BUY_CASCADE_UP");
        assert_eq!(expensive.new_reference_price_irr, 1_350_000);
        assert!(expensive.should_cascade_up);

        // Golden vector #2: 3-Strike Policy
        assert_eq!(compute_strike_penalty_irr(1, 150_000), 0);
        assert_eq!(compute_strike_penalty_irr(3, 150_000), 0);
        assert_eq!(compute_strike_penalty_irr(4, 150_000), 150_000);

        // Golden vector #3: MRP Scrap + Pack-Aligned Reorder
        assert_eq!(compute_gross_component_qty(100, 4, 2.5), 410);
        assert_eq!(compute_net_shortage(410, 200, 50, 20), 180);
        assert_eq!(compute_pack_aligned_order_qty(12.0, 30.0, 110.0, 250), 250);

        // Golden vector #4: Dynamic CRC +15% + 30% Margin Pricing
        let dyn_p = calculate_dynamic_suggested_price(10_000_000, 100.0, 120.0, 15.0, 30.0);
        assert_eq!(dyn_p.indexed_cost_irr, 12_000_000);
        assert_eq!(dyn_p.buffered_cost_irr, 13_800_000);
        assert_eq!(dyn_p.suggested_price_irr, 17_940_000);

        // Golden vector #5: Off-BOM Cash Advance Debt Rollover
        let res = calculate_cash_advance_rollover(10_000_000, 150_000, 4_000_000, 8_000_000);
        assert_eq!(res.net_before_advance_irr, 9_850_000);
        assert_eq!(res.net_payable_irr, 0);
        assert_eq!(res.next_debt_rollover_irr, 2_150_000);
    }
}
