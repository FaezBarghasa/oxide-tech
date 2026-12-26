use oxide_db::{DbConfig, OxideDb, UserRecord};
use oxide_services::accounting::{post_journal_entry, JournalEntryInput, JournalLineInput};
use oxide_services::analytics::{
    build_backup_snapshot, export_bi_csv, get_executive_bi_snapshot, verify_backup_snapshot,
};
use oxide_services::predictions::{predict_stock_runway, StockPredictionInput};
use oxide_services::OxideContext;
use std::sync::Arc;

async fn setup_ctx() -> Arc<OxideContext> {
    let cfg = DbConfig {
        url: "mem://".to_string(),
        namespace: "oxide".to_string(),
        database: format!("phase5_{}", uuid::Uuid::new_v4().simple()),
        user: None,
        pass: None,
        fixtures_dir: None,
    };
    let db = OxideDb::connect(cfg).await.expect("connect mem surrealdb");
    OxideContext::init(db).await.expect("init ctx")
}

fn admin_actor() -> UserRecord {
    UserRecord {
        id: "USR-ADMIN".to_string(),
        username: "admin".to_string(),
        full_name_fa: "مدیر".to_string(),
        full_name_en: "Admin".to_string(),
        email: "admin@oxide-tech.com".to_string(),
        role: "super_admin".to_string(),
        department_fa: "مدیریت".to_string(),
        department_en: "Exec".to_string(),
        employee_code: "EMP-000".to_string(),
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
async fn bi_snapshot_csv_export_and_sha256_backup_verification() {
    let ctx = setup_ctx().await;
    let actor = admin_actor();

    post_journal_entry(
        &ctx,
        &actor,
        JournalEntryInput {
            description: "sale".into(),
            reference_id: "REF-BI".into(),
            period_key: "1405-02".into(),
            lines: vec![
                JournalLineInput {
                    account_code: "1010".into(),
                    account_name: "Bank".into(),
                    party_name: None,
                    debit_irr: 25_000_000,
                    credit_irr: 0,
                },
                JournalLineInput {
                    account_code: "4000".into(),
                    account_name: "Revenue".into(),
                    party_name: None,
                    debit_irr: 0,
                    credit_irr: 25_000_000,
                },
            ],
        },
    )
    .await
    .expect("je");

    let bi = get_executive_bi_snapshot(&ctx).await.expect("bi");
    assert!(bi.trial_balance_ok);
    assert_eq!(bi.historical_profit_irr, 25_000_000);
    let csv = export_bi_csv(&bi);
    assert!(csv.contains("trial_balance_ok,true"));
    assert!(csv.contains("historical_profit_irr,25000000"));

    // Clean snapshot export & SHA-256 + Trial Balance verification
    let mut snap = build_backup_snapshot(&ctx).await.expect("snap");
    assert_eq!(snap.trial_balance_debit_irr, 25_000_000);
    assert_eq!(snap.trial_balance_credit_irr, 25_000_000);
    assert!(verify_backup_snapshot(&snap));

    // Tampered snapshot must fail verification
    snap.payload_json.push(' ');
    assert!(!verify_backup_snapshot(&snap));
}

#[test]
fn warehouse_prediction_stockout_and_dead_stock_alerts() {
    let urgent = predict_stock_runway(&StockPredictionInput {
        part_code: "STM32F407".into(),
        available_stock: 50.0,
        in_transit_po_qty: 0.0,
        daily_burn_30: 10.0,
        daily_burn_60: 10.0,
        daily_burn_90: 10.0,
        lead_time_days: 7,
        days_since_last_move: 2,
    });
    assert_eq!(urgent.runway_days, 5);
    assert_eq!(urgent.runway_status, "RED");
    assert!(!urgent.is_dead_stock);

    let dead = predict_stock_runway(&StockPredictionInput {
        part_code: "OLD-CONN-99".into(),
        available_stock: 400.0,
        in_transit_po_qty: 0.0,
        daily_burn_30: 0.0,
        daily_burn_60: 0.0,
        daily_burn_90: 0.0,
        lead_time_days: 14,
        days_since_last_move: 180,
    });
    assert!(dead.is_dead_stock);
    assert_eq!(dead.runway_status, "GREEN");
}
