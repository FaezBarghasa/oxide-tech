use oxide_calculators::{
    AsymmetricPurchaseEvaluation, BomCascadeDelta, CashAdvanceRollover, DynamicSuggestedPrice,
    calculate_bom_cascade_delta, calculate_cash_advance_rollover,
    calculate_dynamic_suggested_price, compute_gross_component_qty, compute_net_shortage,
    compute_pack_aligned_order_qty, compute_runway_days, compute_station_load_pct,
    compute_strike_penalty_irr, compute_weighted_daily_burn, evaluate_asymmetric_purchase,
    get_runway_status,
};
use oxide_core::{irr_to_toman, toman_to_irr};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoldenFixture {
    count: usize,
    vectors: Vec<GoldenVector>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoldenVector {
    id: usize,
    toman: i64,
    expected_toman_to_irr: i64,
    irr_sample: i64,
    expected_irr_to_toman: i64,
    strike_num: u32,
    strike_base: i64,
    expected_strike_penalty_irr: i64,
    mrp: MrpVec,
    forecast: ForecastVec,
    dynamic_price: DynamicPriceVec,
    asymmetric: AsymmetricVec,
    bom_cascade: BomCascadeVec,
    cash_advance: CashAdvanceVec,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MrpVec {
    order_qty: u64,
    bom_qty: u64,
    scrap_pct: f64,
    on_hand: u64,
    incoming_po: u64,
    reserved: u64,
    shift_sec: u64,
    cycle_sec: u64,
    expected_gross_qty: u64,
    expected_net_shortage: u64,
    expected_station_load_pct: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ForecastVec {
    u30: f64,
    u60: f64,
    u90: f64,
    on_hand: f64,
    incoming_po: f64,
    sched_burn: f64,
    lead_days: i64,
    pack_size: u64,
    expected_weighted_burn: f64,
    expected_runway_days: i64,
    expected_runway_status: String,
    expected_pack_order_qty: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DynamicPriceVec {
    base_cost: i64,
    base_idx: f64,
    cur_idx: f64,
    crc_pct: f64,
    margin_pct: f64,
    expected: DynamicSuggestedPrice,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AsymmetricVec {
    qty: i64,
    ref_unit: i64,
    buy_unit: i64,
    expected: AsymmetricPurchaseEvaluation,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BomCascadeVec {
    old_kit_base_cost: i64,
    part_qty_per_kit: i64,
    old_part_unit: i64,
    new_part_unit: i64,
    crc_pct: f64,
    margin_pct: f64,
    expected: BomCascadeDelta,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CashAdvanceVec {
    earned: i64,
    penalties: i64,
    prior_debt: i64,
    new_adv: i64,
    expected: CashAdvanceRollover,
}

#[test]
fn verify_500_golden_vectors_match_ts_oracle_bit_for_bit() {
    let fixture: GoldenFixture = serde_json::from_str(include_str!("golden_math_vectors.json"))
        .expect("valid golden_math_vectors.json");
    assert_eq!(fixture.count, 500);
    assert_eq!(fixture.vectors.len(), 500);

    for v in &fixture.vectors {
        assert_eq!(
            toman_to_irr(v.toman),
            v.expected_toman_to_irr,
            "vector #{} toman_to_irr mismatch",
            v.id
        );
        assert_eq!(
            irr_to_toman(v.irr_sample),
            v.expected_irr_to_toman,
            "vector #{} irr_to_toman mismatch",
            v.id
        );
        assert_eq!(
            compute_strike_penalty_irr(v.strike_num, v.strike_base),
            v.expected_strike_penalty_irr,
            "vector #{} strike_penalty mismatch",
            v.id
        );
        assert_eq!(
            compute_gross_component_qty(v.mrp.order_qty, v.mrp.bom_qty, v.mrp.scrap_pct),
            v.mrp.expected_gross_qty,
            "vector #{} gross_component_qty mismatch",
            v.id
        );
        assert_eq!(
            compute_net_shortage(
                v.mrp.expected_gross_qty,
                v.mrp.on_hand,
                v.mrp.incoming_po,
                v.mrp.reserved
            ),
            v.mrp.expected_net_shortage,
            "vector #{} net_shortage mismatch",
            v.id
        );
        assert_eq!(
            compute_station_load_pct(v.mrp.order_qty, v.mrp.cycle_sec, v.mrp.shift_sec),
            v.mrp.expected_station_load_pct,
            "vector #{} station_load_pct mismatch",
            v.id
        );

        let burn = compute_weighted_daily_burn(v.forecast.u30, v.forecast.u60, v.forecast.u90);
        assert!(
            (burn - v.forecast.expected_weighted_burn).abs() < 1e-9,
            "vector #{} weighted_burn mismatch",
            v.id
        );
        let runway = compute_runway_days(
            v.forecast.on_hand,
            v.forecast.incoming_po,
            burn,
            v.forecast.sched_burn,
        );
        assert_eq!(
            runway, v.forecast.expected_runway_days,
            "vector #{} runway mismatch",
            v.id
        );
        assert_eq!(
            get_runway_status(runway, v.forecast.lead_days),
            v.forecast.expected_runway_status,
            "vector #{} runway_status mismatch",
            v.id
        );
        assert_eq!(
            compute_pack_aligned_order_qty(
                burn,
                30.0,
                v.forecast.on_hand + v.forecast.incoming_po,
                v.forecast.pack_size
            ),
            v.forecast.expected_pack_order_qty,
            "vector #{} pack_aligned_order_qty mismatch",
            v.id
        );

        let dp = calculate_dynamic_suggested_price(
            v.dynamic_price.base_cost,
            v.dynamic_price.base_idx,
            v.dynamic_price.cur_idx,
            v.dynamic_price.crc_pct,
            v.dynamic_price.margin_pct,
        );
        assert_eq!(
            dp, v.dynamic_price.expected,
            "vector #{} dynamic_price mismatch",
            v.id
        );

        let asym = evaluate_asymmetric_purchase(
            v.asymmetric.qty,
            v.asymmetric.ref_unit,
            v.asymmetric.buy_unit,
        );
        assert_eq!(
            asym, v.asymmetric.expected,
            "vector #{} asymmetric mismatch",
            v.id
        );

        let casc = calculate_bom_cascade_delta(
            v.bom_cascade.old_kit_base_cost,
            v.bom_cascade.part_qty_per_kit,
            v.bom_cascade.old_part_unit,
            v.bom_cascade.new_part_unit,
            v.bom_cascade.crc_pct,
            v.bom_cascade.margin_pct,
        );
        assert_eq!(
            casc, v.bom_cascade.expected,
            "vector #{} bom_cascade mismatch",
            v.id
        );

        let adv = calculate_cash_advance_rollover(
            v.cash_advance.earned,
            v.cash_advance.penalties,
            v.cash_advance.prior_debt,
            v.cash_advance.new_adv,
        );
        assert_eq!(
            adv, v.cash_advance.expected,
            "vector #{} cash_advance mismatch",
            v.id
        );
    }
}
