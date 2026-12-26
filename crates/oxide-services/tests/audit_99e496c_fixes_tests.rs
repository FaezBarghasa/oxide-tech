use chrono::{Duration, Utc};
use oxide_db::OxideDb;
use oxide_services::auth::{bootstrap_status, claim_super_admin, login, verify_session};
use oxide_services::pdf_tools::{generate_non_vat_invoice_pdf, PdfInvoiceInput, PdfInvoiceLine};
use oxide_services::sales::{create_vip_order, VipOrderInput};
use oxide_services::settings::set_setting;
use oxide_services::sla_worker::run_sla_sweep;
use oxide_services::users::{create_user, CreateUserInput};
use oxide_services::{OxideContext, ServiceError};

async fn count_table(db: &OxideDb, table: &str) -> i64 {
    let mut res = db
        .inner
        .query(format!("SELECT count() AS c FROM {table} GROUP ALL;"))
        .await
        .expect("count query");
    let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
    rows.first()
        .and_then(|v| v.get("c"))
        .and_then(|v| v.as_i64())
        .unwrap_or(0)
}

#[tokio::test]
async fn migration_005_ledger_and_idempotent_fixtures() {
    let db = OxideDb::connect_memory().await.expect("in-memory db");

    // 005_full_schema must be recorded in schema_migrations ledger
    let mut res = db
        .inner
        .query("SELECT VALUE version FROM schema_migrations WHERE version = '005_full_schema';")
        .await
        .expect("query schema_migrations");
    let versions: Vec<String> = res.take(0).unwrap_or_default();
    assert_eq!(versions, vec!["005_full_schema".to_string()]);

    // Verify all 5 previously missing fixture tables loaded from fixtures/*.json
    let wh_before = count_table(&db, "warehouses").await;
    let ws_before = count_table(&db, "workstations").await;
    let op_before = count_table(&db, "operations").await;
    let sup_before = count_table(&db, "suppliers").await;
    let qc_before = count_table(&db, "quality_checklists").await;

    assert_eq!(wh_before, 7, "expected 7 warehouses fixture rows");
    assert_eq!(ws_before, 4, "expected 4 workstations fixture rows");
    assert!(op_before >= 6, "expected >= 6 operations fixture rows");
    assert_eq!(sup_before, 3, "expected 3 suppliers fixture rows");
    assert!(qc_before >= 1, "expected >= 1 quality checklist fixture row");

    // Running seed a second time must be strictly idempotent (zero duplicate rows)
    oxide_db::seed::seed_enterprise_fixtures(&db.inner)
        .await
        .expect("second seed run");
    assert_eq!(count_table(&db, "warehouses").await, wh_before);
    assert_eq!(count_table(&db, "workstations").await, ws_before);
    assert_eq!(count_table(&db, "operations").await, op_before);
    assert_eq!(count_table(&db, "suppliers").await, sup_before);
    assert_eq!(count_table(&db, "quality_checklists").await, qc_before);

    // Confirm zero plaintext password hashes in seeded fixture users
    let mut pw_res = db
        .inner
        .query("SELECT id FROM users WHERE role != 'super_admin' AND password_hash != NONE;")
        .await
        .expect("check fixture passwords");
    let with_pw: Vec<serde_json::Value> = pw_res.take(0).unwrap_or_default();
    assert!(with_pw.is_empty(), "fixture users must not carry password hashes");
}

#[tokio::test]
async fn admin_create_user_with_sms_disabled_and_rbac_lock() {
    let db = OxideDb::connect_memory().await.expect("in-memory db");
    let ctx = OxideContext::init(db).await.expect("oxide context");

    let status = bootstrap_status(&ctx).await.expect("bootstrap_status");
    assert!(!status.require_sms_verification, "SMS verification defaults to false");

    claim_super_admin(&ctx, Some("fateh".into()), None, "StrongPass123!".into())
        .await
        .expect("claim super_admin");
    let admin_sess = login(&ctx, "fateh", "StrongPass123!", "test")
        .await
        .expect("admin login");
    let admin = verify_session(&ctx, &admin_sess.token)
        .await
        .expect("verify admin");

    let worker = create_user(
        &ctx,
        &admin,
        CreateUserInput {
            username: "karen.test".into(),
            full_name_fa: "کارن تست".into(),
            full_name_en: "Karen Test".into(),
            email: "karen.test@oxide-tech.com".into(),
            role: "worker".into(),
            phone: None,
            department_fa: "لحیم‌کاری".into(),
            department_en: "WS-BOARD-SOLDER".into(),
            employee_code: "OX-T-001".into(),
            password: "WorkerPass123!".into(),
        },
    )
    .await
    .expect("admin creates worker");
    assert_eq!(worker.role, "worker");

    let vip = create_user(
        &ctx,
        &admin,
        CreateUserInput {
            username: "shakibaei.vip".into(),
            full_name_fa: "شکیبایی".into(),
            full_name_en: "Shakibaei OEM".into(),
            email: "vip@shakibaei.example".into(),
            role: "vip_client".into(),
            phone: None,
            department_fa: "مشتری OEM".into(),
            department_en: "OEM Client".into(),
            employee_code: "VIP-001".into(),
            password: "VipPass123!".into(),
        },
    )
    .await
    .expect("admin creates vip");
    assert_eq!(vip.role, "vip_client");

    // Both log in immediately without SMS OTP
    let worker_sess = login(&ctx, "karen.test", "WorkerPass123!", "phone-karen")
        .await
        .expect("worker login without SMS");
    let worker_verified = verify_session(&ctx, &worker_sess.token)
        .await
        .expect("verify worker");
    login(&ctx, "shakibaei.vip", "VipPass123!", "phone-vip")
        .await
        .expect("vip login without SMS");

    // Worker cannot create users (RBAC 403)
    let forbidden = create_user(
        &ctx,
        &worker_verified,
        CreateUserInput {
            username: "unauth.user".into(),
            full_name_fa: "غیرمجاز".into(),
            full_name_en: "Unauthorized".into(),
            email: "no@oxide-tech.com".into(),
            role: "worker".into(),
            phone: None,
            department_fa: "x".into(),
            department_en: "x".into(),
            employee_code: "OX-BAD".into(),
            password: "BadPass123!".into(),
        },
    )
    .await;
    assert!(matches!(forbidden, Err(ServiceError::Forbidden(_))));
}

#[test]
fn non_vat_invoice_pdf_is_valid_pdf_1_4() {
    let bytes = generate_non_vat_invoice_pdf(&PdfInvoiceInput {
        invoice_id: "INV-1405-001".into(),
        customer_name: "Shakibaei OEM".into(),
        issue_date: "1405/10/05".into(),
        lines: vec![
            PdfInvoiceLine {
                description: "OX-LAM-PRO Controller Kit".into(),
                qty: 20,
                unit_price_irr: 15_000_000,
            },
            PdfInvoiceLine {
                description: "NTC 75cm Sensor".into(),
                qty: 20,
                unit_price_irr: 500_000,
            },
        ],
    });
    let text = String::from_utf8_lossy(&bytes);
    assert!(text.starts_with("%PDF-1.4\n"), "must start with PDF-1.4 header");
    assert!(text.contains("VAT: 0 IRR (Non-VAT)"), "must mark Non-VAT");
    assert!(text.contains("TOTAL DUE: 310000000 IRR"), "exact integer total");
    assert!(text.contains("xref\n"), "must include xref table");
    assert!(text.trim_end().ends_with("%%EOF"), "must end with %%EOF");
}

#[tokio::test]
async fn sla_worker_honors_dynamic_settings_deadline() {
    let db = OxideDb::connect_memory().await.expect("in-memory db");
    let ctx = OxideContext::init(db).await.expect("oxide context");

    claim_super_admin(&ctx, Some("fateh".into()), None, "StrongPass123!".into())
        .await
        .expect("claim super_admin");
    let admin_sess = login(&ctx, "fateh", "StrongPass123!", "test")
        .await
        .expect("admin login");
    let admin = verify_session(&ctx, &admin_sess.token)
        .await
        .expect("verify admin");

    // Configure dynamic prepayment deadline to 2 business days via system_settings
    set_setting(&ctx, &admin, "prepayment_deadline_days", "2")
        .await
        .expect("set prepayment_deadline_days");

    let order = create_vip_order(
        &ctx,
        &admin,
        VipOrderInput {
            client_id: "oem-shakibaei".into(),
            client_name: "Shakibaei OEM".into(),
            kit_code: "OX-LAM-PRO".into(),
            qty: 10,
            unit_price_irr: 10_000_000,
        },
    )
    .await
    .expect("create vip order");

    // 4 calendar days later (> 2 business days even if a Friday falls inside)
    let future = Utc::now() + Duration::days(4);
    let summary = run_sla_sweep(&ctx, future).await.expect("run_sla_sweep");
    assert!(
        summary.step1_cancelled.contains(&order.order_id),
        "order should cancel under dynamic 2-day deadline"
    );
}
