use oxide_db::{DbConfig, OxideDb, UserRecord};
use oxide_services::accounting::{
    get_pnl_summary, get_trial_balance, lock_fiscal_period, post_journal_entry,
    register_sayadi_check, run_worker_payroll, transition_sayadi_check, JournalEntryInput,
    JournalLineInput, PayrollInput, RegisterSayadiInput,
};
use oxide_services::pricing::{
    evaluate_purchase_against_reference, link_part_to_kit_bom, list_price_proposals,
    set_part_reference_price, suggest_price_from_index, upsert_macro_index,
    PurchaseEvaluationInput, UpsertMacroIndexInput,
};
use oxide_services::todos::list_for_user;
use oxide_services::OxideContext;
use std::sync::Arc;

async fn setup_ctx() -> Arc<OxideContext> {
    let cfg = DbConfig {
        url: "mem://".to_string(),
        namespace: "oxide".to_string(),
        database: format!("phase3_{}", uuid::Uuid::new_v4().simple()),
        user: None,
        pass: None,
        fixtures_dir: None,
    };
    let db = OxideDb::connect(cfg).await.expect("connect mem surrealdb");
    OxideContext::init(db).await.expect("init ctx")
}

fn fateh_actor() -> UserRecord {
    UserRecord {
        id: "USR-FATEH".to_string(),
        username: "fateh".to_string(),
        full_name_fa: "فاتح".to_string(),
        full_name_en: "Fateh Executive".to_string(),
        email: "fateh@oxide-tech.com".to_string(),
        role: "super_admin".to_string(),
        department_fa: "مدیریت".to_string(),
        department_en: "Executive".to_string(),
        employee_code: "EMP-001".to_string(),
        phone: None,
        phone_verified: false,
        phone_verified_by: None,
        custom_permissions: None,
        status: "active".to_string(),
        password_hash: None,
        created_at: "2026-01-01T00:00:00Z".to_string(),
        last_login_at: None,
    }
}

#[tokio::test]
async fn gl_double_entry_imbalance_and_period_lock() {
    let ctx = setup_ctx().await;
    let actor = fateh_actor();

    // Unbalanced entry must be rejected
    let bad = post_journal_entry(
        &ctx,
        &actor,
        JournalEntryInput {
            description: "unbalanced".into(),
            reference_id: "REF-1".into(),
            period_key: "1405-01".into(),
            lines: vec![
                JournalLineInput {
                    account_code: "1010".into(),
                    account_name: "Bank".into(),
                    party_name: None,
                    debit_irr: 1_000_000,
                    credit_irr: 0,
                },
                JournalLineInput {
                    account_code: "4000".into(),
                    account_name: "Sales".into(),
                    party_name: None,
                    debit_irr: 0,
                    credit_irr: 999_999,
                },
            ],
        },
    )
    .await;
    assert!(bad.is_err(), "expected imbalance rejection");

    // Balanced entry succeeds
    post_journal_entry(
        &ctx,
        &actor,
        JournalEntryInput {
            description: "valid sale".into(),
            reference_id: "REF-2".into(),
            period_key: "1405-01".into(),
            lines: vec![
                JournalLineInput {
                    account_code: "1010".into(),
                    account_name: "Bank".into(),
                    party_name: Some("Shakibaei".into()),
                    debit_irr: 50_000_000,
                    credit_irr: 0,
                },
                JournalLineInput {
                    account_code: "4000".into(),
                    account_name: "Sales".into(),
                    party_name: Some("Shakibaei".into()),
                    debit_irr: 0,
                    credit_irr: 50_000_000,
                },
            ],
        },
    )
    .await
    .expect("balanced je");

    let tb = get_trial_balance(&ctx).await.expect("tb");
    assert!(tb.balanced);
    assert_eq!(tb.total_debit_irr, 50_000_000);
    assert_eq!(tb.total_credit_irr, 50_000_000);

    // Lock period and verify rejection
    lock_fiscal_period(&ctx, &actor, "1405-01")
        .await
        .expect("lock");
    let locked_err = post_journal_entry(
        &ctx,
        &actor,
        JournalEntryInput {
            description: "after lock".into(),
            reference_id: "REF-3".into(),
            period_key: "1405-01".into(),
            lines: vec![
                JournalLineInput {
                    account_code: "1010".into(),
                    account_name: "Bank".into(),
                    party_name: None,
                    debit_irr: 100,
                    credit_irr: 0,
                },
                JournalLineInput {
                    account_code: "4000".into(),
                    account_name: "Sales".into(),
                    party_name: None,
                    debit_irr: 0,
                    credit_irr: 100,
                },
            ],
        },
    )
    .await;
    assert!(locked_err.is_err(), "expected fiscal lock rejection");
}

#[tokio::test]
async fn sayadi_check_cleared_and_bounced_with_reversal_and_todo() {
    let ctx = setup_ctx().await;
    let actor = fateh_actor();

    let c1 = register_sayadi_check(
        &ctx,
        &actor,
        RegisterSayadiInput {
            sayadi_id: "1111222233334444".into(),
            direction: "RECEIVABLE".into(),
            party_name: "Tashakor OEM".into(),
            bank_name: "Mellat".into(),
            amount_irr: 100_000_000,
            due_date: "1405-03-01".into(),
        },
    )
    .await
    .expect("reg c1");
    let cleared = transition_sayadi_check(&ctx, &actor, &c1.id, "CLEARED", "1405-03")
        .await
        .expect("clear c1");
    assert_eq!(cleared.status, "CLEARED");

    let c2 = register_sayadi_check(
        &ctx,
        &actor,
        RegisterSayadiInput {
            sayadi_id: "9999888877776666".into(),
            direction: "RECEIVABLE".into(),
            party_name: "Monzavi OEM".into(),
            bank_name: "Saman".into(),
            amount_irr: 80_000_000,
            due_date: "1405-03-10".into(),
        },
    )
    .await
    .expect("reg c2");
    let bounced = transition_sayadi_check(&ctx, &actor, &c2.id, "BOUNCED", "1405-03")
        .await
        .expect("bounce c2");
    assert_eq!(bounced.status, "BOUNCED");

    let tb = get_trial_balance(&ctx).await.expect("tb");
    assert!(tb.balanced);

    let todos = list_for_user(&ctx, &actor.id).await.expect("todos");
    assert!(
        todos.iter().any(|t| t.title.contains("9999888877776666")),
        "expected bounce alert todo"
    );
}

#[tokio::test]
async fn payroll_cash_advance_debt_rollover() {
    let ctx = setup_ctx().await;
    let actor = fateh_actor();

    let run = run_worker_payroll(
        &ctx,
        &actor,
        PayrollInput {
            worker_id: "USR-KAREN".into(),
            worker_name: "Karen".into(),
            period_key: "1405-02".into(),
            earned_piecework_irr: 10_000_000,
            penalties_irr: 150_000,
            prior_debt_irr: 4_000_000,
            new_advance_irr: 8_000_000,
        },
    )
    .await
    .expect("payroll");
    assert_eq!(run.net_payable_irr, 0);
    assert_eq!(run.next_debt_rollover_irr, 2_150_000);

    let tb = get_trial_balance(&ctx).await.expect("tb");
    assert!(tb.balanced);
}

#[tokio::test]
async fn asymmetric_pricing_cheaper_margin_vs_expensive_bom_cascade_and_macro_index() {
    let ctx = setup_ctx().await;
    let actor = fateh_actor();

    // Seed a kit with known price
    ctx.db
        .inner
        .query("CREATE kits CONTENT { code: 'OX-TEST-KIT', name_fa: 'تست', name_en: 'Test', category: 'HMI', sale_price_irr: 10_000_000, stock_qty: 5, spec_summary: '' };")
        .await
        .expect("seed kit");
    set_part_reference_price(&ctx, "MCU-TEST", 1_000_000)
        .await
        .expect("set ref");
    link_part_to_kit_bom(&ctx, "MCU-TEST", "OX-TEST-KIT", 2)
        .await
        .expect("link bom");

    // 1. Buy cheaper than ref -> protect kit price, book GL 4300 Procurement Profit Margin
    let cheaper = evaluate_purchase_against_reference(
        &ctx,
        &actor,
        PurchaseEvaluationInput {
            part_code: "MCU-TEST".into(),
            qty: 50,
            buy_unit_irr: 800_000,
            period_key: "1405-02".into(),
            crc_buffer_pct: 15.0,
            margin_pct: 30.0,
            notify_user_id: Some(actor.id.clone()),
        },
    )
    .await
    .expect("cheaper");
    assert!(cheaper.protected_board_prices);
    assert_eq!(cheaper.procurement_margin_irr, 10_000_000);
    assert!(cheaper.cascaded_kits.is_empty());

    let pnl = get_pnl_summary(&ctx, 1_500).await.expect("pnl");
    assert_eq!(pnl.procurement_margin_irr, 10_000_000);

    // 2. Buy higher than ref -> upgrade ref price, cascade BOM upward, create proposal, notify Fateh
    let higher = evaluate_purchase_against_reference(
        &ctx,
        &actor,
        PurchaseEvaluationInput {
            part_code: "MCU-TEST".into(),
            qty: 10,
            buy_unit_irr: 1_500_000,
            period_key: "1405-02".into(),
            crc_buffer_pct: 15.0,
            margin_pct: 30.0,
            notify_user_id: Some(actor.id.clone()),
        },
    )
    .await
    .expect("higher");
    assert!(!higher.protected_board_prices);
    assert_eq!(higher.new_reference_price_irr, 1_500_000);
    assert_eq!(higher.cascaded_kits, vec!["OX-TEST-KIT".to_string()]);

    let props = list_price_proposals(&ctx).await.expect("props");
    assert!(props.iter().any(|p| p.kit_id == "OX-TEST-KIT"));

    let todos = list_for_user(&ctx, &actor.id).await.expect("todos");
    assert!(todos.iter().any(|t| t.title.contains("MCU-TEST")));

    // 3. Macro index supports both up and down suggestions
    let idx_up = upsert_macro_index(
        &ctx,
        &actor,
        UpsertMacroIndexInput {
            code: "CUSTOM_IDX".into(),
            name_fa: "شاخص سفارشی".into(),
            name_en: "Custom Admin Index".into(),
            base_value: 100.0,
            current_value: 120.0,
            unit: "PTS".into(),
        },
    )
    .await
    .expect("idx up");
    let p_up = suggest_price_from_index(10_000_000, &idx_up, 15.0, 30.0);
    assert_eq!(p_up.suggested_price_irr, 17_940_000);

    let idx_down = upsert_macro_index(
        &ctx,
        &actor,
        UpsertMacroIndexInput {
            code: "CUSTOM_IDX".into(),
            name_fa: "شاخص سفارشی".into(),
            name_en: "Custom Admin Index".into(),
            base_value: 100.0,
            current_value: 80.0,
            unit: "PTS".into(),
        },
    )
    .await
    .expect("idx down");
    let p_down = suggest_price_from_index(10_000_000, &idx_down, 15.0, 30.0);
    assert!(p_down.suggested_price_irr < p_up.suggested_price_irr);
}
