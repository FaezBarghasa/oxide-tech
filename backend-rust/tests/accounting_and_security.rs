use oxide_shared::{
    calculate_bom_cascade_delta, calculate_cash_advance_rollover, calculate_dynamic_suggested_price,
    compute_strike_penalty_irr, evaluate_asymmetric_purchase, gregorian_to_jalali, is_rtl,
    is_safe_backup_remote_target, jalali_to_gregorian, t, user_has_permission,
    verify_double_entry_balanced, GregorianDate, JalaliDate, Lang, MoneyError, Rial, RialSum,
    UiKey,
};

#[test]
fn trial_balance_holds_exact_zero_residual_across_1000_randomized_entries() {
    let mut seed: u64 = 0x5EED_1405_2026;
    let mut next_u64 = || {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        seed
    };

    let mut grand_debit = RialSum::ZERO;
    let mut grand_credit = RialSum::ZERO;

    for _ in 0..1000 {
        let a = ((next_u64() % 50_000_000) + 1_000) as i64;
        let b = ((next_u64() % 25_000_000) + 1_000) as i64;
        let total = a + b;

        let debits = [Rial::new(a), Rial::new(b)];
        let credits = [Rial::new(total)];
        let sum = verify_double_entry_balanced(&debits, &credits)
            .expect("balanced integer journal must succeed");
        assert_eq!(sum.0, total as i128);

        grand_debit = grand_debit.checked_add(Rial::new(a)).unwrap();
        grand_debit = grand_debit.checked_add(Rial::new(b)).unwrap();
        grand_credit = grand_credit.checked_add(Rial::new(total)).unwrap();
    }

    assert_eq!(grand_debit, grand_credit, "1000-entry trial balance must have exact 0 residual");

    // Unbalanced by 1 Rial must fail
    let bad = verify_double_entry_balanced(&[Rial::new(10_000_000)], &[Rial::new(9_999_999)]);
    assert!(matches!(bad, Err(MoneyError::UnbalancedLedger { diff: 1, .. })));

    // Negative line must fail
    let neg = verify_double_entry_balanced(&[Rial::new(-100)], &[Rial::new(-100)]);
    assert!(matches!(neg, Err(MoneyError::NegativeNotAllowed(-100))));
}

#[test]
fn dynamic_pricing_asymmetric_rules_and_crc_integer_buffer() {
    // Rule #1: Buy cheaper than reference -> book savings to GL 4300, kit price unchanged
    let r1 = evaluate_asymmetric_purchase(200, 120_000, 95_000);
    assert_eq!(r1.rule, "CHEAPER_BUY_MARGIN_CAPTURED");
    assert_eq!(r1.procurement_margin_irr, 5_000_000);
    assert_eq!(r1.new_reference_price_irr, 120_000);
    assert!(!r1.should_cascade_up);

    // Rule #3: Buy higher than reference -> upgrade reference & walk BOM upward
    let r3 = evaluate_asymmetric_purchase(100, 120_000, 160_000);
    assert_eq!(r3.rule, "OVER_REF_BOARD_CASCADE");
    assert_eq!(r3.procurement_margin_irr, 0);
    assert_eq!(r3.new_reference_price_irr, 160_000);
    assert!(r3.should_cascade_up);

    let cascade = calculate_bom_cascade_delta(20_000_000, 4, 120_000, 160_000, 15.0, 30.0);
    assert_eq!(cascade.delta_cost_irr, 160_000);
    assert_eq!(cascade.new_base_cost_irr, 20_160_000);

    // Downward & upward index scaling (Gold/USD/IRR)
    let up = calculate_dynamic_suggested_price(10_000_000, 100.0, 125.0, 15.0, 20.0);
    let down = calculate_dynamic_suggested_price(10_000_000, 100.0, 80.0, 15.0, 20.0);
    assert!(up.suggested_price_irr > down.suggested_price_irr);

    // Integer basis-points CRC calculation (+15% = 11_500 bps)
    assert_eq!(Rial::new(40_000_000).apply_bps(11_500), Ok(Rial::new(46_000_000)));
}

#[test]
fn strike_policy_and_cash_advance_rollover() {
    // Strikes 1..=3 never deduct pay; strike 4+ uses configured rate (default 0 until approved)
    assert_eq!(compute_strike_penalty_irr(1, 150_000), 0);
    assert_eq!(compute_strike_penalty_irr(3, 150_000), 0);
    assert_eq!(compute_strike_penalty_irr(4, 0), 0);
    assert_eq!(compute_strike_penalty_irr(4, 150_000), 150_000);

    // Cash-advance debt rollover when advances exceed earned piecework
    let roll = calculate_cash_advance_rollover(12_000_000, 0, 5_000_000, 10_000_000);
    assert_eq!(roll.net_payable_irr, 0);
    assert_eq!(roll.next_debt_rollover_irr, 3_000_000);
}

#[test]
fn rbac_cross_role_isolation_and_command_injection_defense() {
    // Worker (Karen/Fatemeh/Marjan) must NEVER access Fateh's finance, pricing, or admin users
    assert!(user_has_permission("worker", None, "workorders:execute"));
    assert!(!user_has_permission("worker", None, "finance:view"));
    assert!(!user_has_permission("worker", None, "finance:manage"));
    assert!(!user_has_permission("worker", None, "pricing:master"));
    assert!(!user_has_permission("worker", None, "users:manage"));

    // VIP OEM client must NEVER access internal inventory, finance, or pricing engine
    assert!(!user_has_permission("vip_client", None, "ops:inventory"));
    assert!(!user_has_permission("vip_client", None, "finance:view"));
    assert!(!user_has_permission("vip_client", None, "pricing:master"));

    // Operations (Faez/Monib) can manage inventory/strike approvals but not unlock super_admin users
    assert!(user_has_permission("operations", None, "ops:inventory"));
    assert!(!user_has_permission("operations", None, "users:manage"));

    // Backup remote target must reject shell injection metacharacters
    assert!(is_safe_backup_remote_target("s3://oxide-backups/prod"));
    assert!(is_safe_backup_remote_target("backup@192.168.100.50:/srv/oxide-backups"));
    assert!(!is_safe_backup_remote_target("s3://bucket; rm -rf /"));
    assert!(!is_safe_backup_remote_target("user@host:/dir$(whoami)"));
}

#[test]
fn jalali_nowruz_and_bilingual_i18n_parity() {
    // 1405-01-01 Nowruz == 2026-03-21
    let g = jalali_to_gregorian(JalaliDate { year: 1405, month: 1, day: 1 });
    assert_eq!(g, GregorianDate { year: 2026, month: 3, day: 21 });
    assert_eq!(gregorian_to_jalali(g), JalaliDate { year: 1405, month: 1, day: 1 });

    assert!(is_rtl(Lang::Fa));
    assert!(!is_rtl(Lang::En));
    assert!(!t(Lang::Fa, UiKey::AccBouncedSayadiCheck).is_empty());
    assert!(!t(Lang::En, UiKey::AccBouncedSayadiCheck).is_empty());
}
