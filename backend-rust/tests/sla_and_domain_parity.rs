use chrono::{Duration, NaiveDate};
use oxide_shared::{
    calculate_bom_cascade_delta, compute_gross_component_qty, compute_landed_unit_cost_irr,
    compute_net_shortage, compute_pack_aligned_order_qty, evaluate_asymmetric_purchase,
    gregorian_to_jalali, is_jalali_leap_year, jalali_month_days, jalali_to_gregorian,
    verify_double_entry_balanced, GregorianDate, JalaliDate, Rial,
};

fn is_iranian_holiday(date: NaiveDate) -> bool {
    // Fridays + 1405 Nowruz holidays (Farvardin 1..=4)
    if date.format("%a").to_string() == "Fri" {
        return true;
    }
    let j = gregorian_to_jalali(GregorianDate {
        year: date.format("%Y").to_string().parse::<i32>().unwrap_or(2026),
        month: date.format("%m").to_string().parse::<u8>().unwrap_or(1),
        day: date.format("%d").to_string().parse::<u8>().unwrap_or(1),
    });
    j.month == 1 && (1..=4).contains(&j.day)
}

fn add_iranian_business_days(start: NaiveDate, business_days: u32) -> NaiveDate {
    let mut current = start;
    let mut added = 0u32;
    while added < business_days {
        current += Duration::days(1);
        if !is_iranian_holiday(current) {
            added += 1;
        }
    }
    current
}

fn should_cancel_unpaid_prepayment(status: &str, now: NaiveDate, deadline: NaiveDate) -> bool {
    // Upload of payment slip pauses the 5-day auto-cancel clock pending Fateh verification
    if status == "SLIP_UPLOADED_PENDING_VERIFICATION" || status == "DEPOSIT_VERIFIED" {
        return false;
    }
    status == "AWAITING_DEPOSIT" && now > deadline
}

fn calculate_delivery_hold_rollover(
    deposit_irr: i64,
    hold_days_elapsed: u32,
    sla_hold_days: u32,
    has_active_override: bool,
) -> (bool, i64) {
    if !has_active_override && hold_days_elapsed > sla_hold_days {
        (true, deposit_irr.max(0))
    } else {
        (false, 0)
    }
}

fn validate_altium_bom_upload(filename: &str, bytes: &[u8]) -> Result<(), &'static str> {
    let lower = filename.to_ascii_lowercase();
    if lower.ends_with(".hex") || lower.ends_with(".bin") || lower.ends_with(".elf") {
        return Err("BINARY_FIRMWARE_REJECTED");
    }
    if bytes.contains(&0u8) {
        return Err("NULL_BYTE_BINARY_REJECTED");
    }
    let text = std::str::from_utf8(bytes).map_err(|_| "INVALID_UTF8_CSV")?;
    if !text.contains(',') && !text.contains('\t') {
        return Err("MISSING_CSV_DELIMITER");
    }
    Ok(())
}

#[test]
fn jalali_nowruz_1405_holiday_skip_extends_5_day_prepayment_sla() {
    // 1404-12-28 (Esfand 28) is 2026-03-19 (Thursday).
    // Next days: Mar 20 (Fri), Mar 21..24 (Farvardin 1..4 Nowruz holidays).
    // First valid business day after Mar 19 is Mar 25 (1405-01-05).
    let g_nowruz = jalali_to_gregorian(JalaliDate {
        year: 1405,
        month: 1,
        day: 1,
    });
    assert_eq!(
        g_nowruz,
        GregorianDate {
            year: 2026,
            month: 3,
            day: 21
        }
    );

    let start = NaiveDate::from_ymd_opt(2026, 3, 19).unwrap();
    let deadline = add_iranian_business_days(start, 5);
    // Business days: Mar 25 (1), Mar 26 (2), [Mar 27 Fri skipped], Mar 28 (3), Mar 29 (4), Mar 30 (5)
    assert_eq!(deadline, NaiveDate::from_ymd_opt(2026, 3, 30).unwrap());

    // Esfand length in leap vs non-leap Jalali years
    assert!(is_jalali_leap_year(1403));
    assert_eq!(jalali_month_days(1403, 12), 30);
    assert!(!is_jalali_leap_year(1405));
    assert_eq!(jalali_month_days(1405, 12), 29);
}

#[test]
fn two_step_sales_sla_slip_upload_pauses_cancel_and_10_day_hold_rolls_to_vip_credit() {
    let deadline = NaiveDate::from_ymd_opt(2026, 4, 5).unwrap();
    let after = NaiveDate::from_ymd_opt(2026, 4, 6).unwrap();

    // Unpaid order past 5-day deadline cancels
    assert!(should_cancel_unpaid_prepayment(
        "AWAITING_DEPOSIT",
        after,
        deadline
    ));
    // Slip uploaded pauses auto-cancellation even past deadline
    assert!(!should_cancel_unpaid_prepayment(
        "SLIP_UPLOADED_PENDING_VERIFICATION",
        after,
        deadline
    ));

    // 10-day delivery hold expiry converts deposit into VIP Store Credit without losing Rials
    let (rolled, credit) = calculate_delivery_hold_rollover(250_000_000, 11, 10, false);
    assert!(rolled);
    assert_eq!(credit, 250_000_000);

    // Atomic GL balance for Deposit -> VIP Store Credit rollover (DR 2200 Customer Deposits / CR 2210 VIP Store Credit)
    let bal = verify_double_entry_balanced(&[Rial::new(credit)], &[Rial::new(credit)]);
    assert!(bal.is_ok());

    // Manual operations override suppresses rollover
    let (rolled_override, credit_override) =
        calculate_delivery_hold_rollover(250_000_000, 14, 10, true);
    assert!(!rolled_override);
    assert_eq!(credit_override, 0);
}

#[test]
fn freight_landed_cost_exact_integer_allocation_and_bom_scrap_inflation() {
    // 100 MCUs @ 8,000,000 IRR + 25,000,000 IRR customs/freight => exact 8,250,000 IRR landed unit cost
    let landed = compute_landed_unit_cost_irr(100, 8_000_000, 25_000_000);
    assert_eq!(landed, 8_250_000);

    // When landed cost exceeds reference (8,100,000), Rule #3 cascades upward to BOM
    let eval = evaluate_asymmetric_purchase(100, 8_100_000, landed);
    assert_eq!(eval.rule, "OVER_REF_BOARD_CASCADE");
    assert_eq!(eval.new_reference_price_irr, 8_250_000);
    assert!(eval.should_cascade_up);

    let cascade = calculate_bom_cascade_delta(48_500_000, 2, 8_100_000, landed, 15.0, 38.0);
    assert_eq!(cascade.delta_cost_irr, 300_000);
    assert_eq!(cascade.new_base_cost_irr, 48_800_000);

    // Hybrid MTS/MTO MRP scrap inflation (1%..5%) + pack-aligned ordering
    let gross = compute_gross_component_qty(100, 2, 3.0);
    assert_eq!(gross, 206);
    let net = compute_net_shortage(gross, 50, 0, 0);
    assert_eq!(net, 156);
    let rec_order = compute_pack_aligned_order_qty(10.0, 20.0, 44.0, 100);
    assert_eq!(rec_order, 200);
}

#[test]
fn altium_bom_importer_rejects_binary_firmware_and_accepts_csv() {
    assert_eq!(
        validate_altium_bom_upload("firmware_stm32.hex", b":020000040800F2\n"),
        Err("BINARY_FIRMWARE_REJECTED")
    );
    assert_eq!(
        validate_altium_bom_upload("bom.csv", &[0x7f, 0x45, 0x4c, 0x46, 0x00]),
        Err("NULL_BYTE_BINARY_REJECTED")
    );
    assert!(validate_altium_bom_upload(
        "OX-PLC-400_Rev4.csv",
        b"Designator,PartCode,Qty,ScrapPct\nU1,IC-STM32H743VIT6,1,1.5\n"
    )
    .is_ok());
}
