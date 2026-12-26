use chrono::{Duration, Utc};
use oxide_db::OxideDb;
use oxide_services::auth::{bootstrap_status, claim_super_admin, login, verify_session};
use oxide_services::pdf_tools::{PdfInvoiceInput, PdfInvoiceLine, generate_non_vat_invoice_pdf};
use oxide_services::sales::{
    PlaceOrderInput, list_vip_orders_for_client, place_vip_order, upload_bank_slip_for_client,
};
use oxide_services::settings::update_setting;
use oxide_services::sla_worker::run_sla_sweep;
use oxide_services::users::{CreateUserInput, create_user};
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

    // Both 005_full_schema and forward-only 006_webauthn_comms_logistics_hr must be recorded
    let mut res = db
        .inner
        .query("SELECT VALUE version FROM schema_migrations WHERE version IN ['005_full_schema', '006_webauthn_comms_logistics_hr'] ORDER BY version ASC;")
        .await
        .expect("query schema_migrations");
    let versions: Vec<String> = res.take(0).unwrap_or_default();
    assert_eq!(
        versions,
        vec![
            "005_full_schema".to_string(),
            "006_webauthn_comms_logistics_hr".to_string()
        ]
    );

    // Verify full erpnext-configs fixture tables loaded from fixtures/*.json
    let parts_before = count_table(&db, "stores_parts").await;
    let boms_before = count_table(&db, "bom_revisions").await;
    let bom_items_before = count_table(&db, "bom_items").await;
    let hist_before = count_table(&db, "historical_board_costs").await;
    let crm_before = count_table(&db, "crm_accounts").await;
    let wh_before = count_table(&db, "warehouses").await;
    let ws_before = count_table(&db, "workstations").await;
    let op_before = count_table(&db, "operations").await;
    let sup_before = count_table(&db, "suppliers").await;
    let qc_before = count_table(&db, "quality_checklists").await;

    assert_eq!(
        parts_before, 40,
        "expected 40 stores_parts from erpnext-configs"
    );
    assert_eq!(
        boms_before, 10,
        "expected 10 bom_revisions from erpnext-configs"
    );
    assert_eq!(
        bom_items_before, 47,
        "expected 47 bom_items from erpnext-configs"
    );
    assert!(
        hist_before >= 100,
        "expected >= 100 historical_board_costs (1400-1405)"
    );
    assert_eq!(crm_before, 7, "expected 7 VIP OEM crm_accounts");
    assert_eq!(wh_before, 7, "expected 7 warehouses fixture rows");
    assert_eq!(ws_before, 4, "expected 4 workstations fixture rows");
    assert!(op_before >= 6, "expected >= 6 operations fixture rows");
    assert_eq!(sup_before, 3, "expected 3 suppliers fixture rows");
    assert!(
        qc_before >= 1,
        "expected >= 1 quality checklist fixture row"
    );

    // Running seed a second time must be strictly idempotent (zero duplicate rows)
    oxide_db::seed::seed_enterprise_fixtures(&db.inner)
        .await
        .expect("second seed run");
    assert_eq!(count_table(&db, "stores_parts").await, parts_before);
    assert_eq!(count_table(&db, "bom_revisions").await, boms_before);
    assert_eq!(count_table(&db, "bom_items").await, bom_items_before);
    assert_eq!(
        count_table(&db, "historical_board_costs").await,
        hist_before
    );
    assert_eq!(count_table(&db, "crm_accounts").await, crm_before);
    assert_eq!(count_table(&db, "warehouses").await, wh_before);
    assert_eq!(count_table(&db, "workstations").await, ws_before);
    assert_eq!(count_table(&db, "operations").await, op_before);
    assert_eq!(count_table(&db, "suppliers").await, sup_before);
    assert_eq!(count_table(&db, "quality_checklists").await, qc_before);

    // Confirm zero plaintext password hashes in seeded fixture users
    let mut pw_res = db
        .inner
        .query("SELECT id FROM users WHERE role != 'super_admin' AND password_hash IS NOT NULL AND password_hash IS NOT NONE;")
        .await
        .expect("check fixture passwords");
    let with_pw: Vec<serde_json::Value> = pw_res.take(0).unwrap_or_default();
    assert!(
        with_pw.is_empty(),
        "fixture users must not carry password hashes"
    );
}

#[tokio::test]
async fn migration_006_upgrades_from_005_only_db() {
    let raw = surrealdb::engine::any::connect("mem://")
        .await
        .expect("raw mem db");
    raw.use_ns("oxide_mig_test")
        .use_db("upgrade_005")
        .await
        .expect("ns/db");

    // Simulate an existing DB stopped at 005_full_schema
    raw.query(
        "DEFINE TABLE IF NOT EXISTS schema_migrations SCHEMALESS;
         DEFINE INDEX IF NOT EXISTS idx_mig_version ON schema_migrations FIELDS version UNIQUE;
         CREATE schema_migrations CONTENT { version: '000_init_schema', description: 'seed', applied_at: '2026-01-01T00:00:00Z' };
         CREATE schema_migrations CONTENT { version: '001_hardening_and_sla', description: 'seed', applied_at: '2026-01-01T00:00:00Z' };
         CREATE schema_migrations CONTENT { version: '002_phase2_wms_tables', description: 'seed', applied_at: '2026-01-01T00:00:00Z' };
         CREATE schema_migrations CONTENT { version: '003_phase3_accounting_pricing', description: 'seed', applied_at: '2026-01-01T00:00:00Z' };
         CREATE schema_migrations CONTENT { version: '004_phase4_crm_vip_sla_cms', description: 'seed', applied_at: '2026-01-01T00:00:00Z' };
         CREATE schema_migrations CONTENT { version: '005_full_schema', description: 'seed', applied_at: '2026-01-01T00:00:00Z' };",
    )
    .await
    .expect("seed 000..005 ledger")
    .check()
    .expect("check 000..005 ledger");

    oxide_db::migrations::run_pending_migrations(&raw)
        .await
        .expect("upgrade 005 -> 006");

    let mut res = raw
        .query("SELECT VALUE version FROM schema_migrations WHERE version = '006_webauthn_comms_logistics_hr';")
        .await
        .expect("check 006 ledger");
    let versions: Vec<String> = res.take(0).unwrap_or_default();
    assert_eq!(
        versions,
        vec!["006_webauthn_comms_logistics_hr".to_string()]
    );

    // Verify new tables from 006 exist and accept writes cleanly
    raw.query("CREATE warehouses CONTENT { code: 'WH-TEST', name: 'Test' }; CREATE webauthn_credentials CONTENT { credential_id: 'cred-1', user_id: 'u1', sign_count: 0 };")
        .await
        .expect("write 006 tables")
        .check()
        .expect("check 006 writes");
}

#[tokio::test]
async fn admin_create_user_with_sms_disabled_and_rbac_lock() {
    let db = OxideDb::connect_memory().await.expect("in-memory db");
    let ctx = OxideContext::init(db).await.expect("oxide context");

    let status = bootstrap_status(&ctx).await.expect("bootstrap_status");
    assert!(
        !status.require_sms_verification,
        "SMS verification defaults to false"
    );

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
    assert!(
        text.starts_with("%PDF-1.4\n"),
        "must start with PDF-1.4 header"
    );
    assert!(
        text.contains(r"VAT: 0 IRR \(Non-VAT\)"),
        "must mark Non-VAT"
    );
    assert!(
        text.contains("TOTAL DUE: 310000000 IRR"),
        "exact integer total"
    );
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
    update_setting(&ctx, &admin, "prepayment_deadline_days", "2")
        .await
        .expect("set prepayment_deadline_days");

    let order = place_vip_order(
        &ctx,
        &admin,
        PlaceOrderInput {
            client_name: "Shakibaei OEM".into(),
            kit_code: "OX-LAM-PRO".into(),
            variant_label: "LED 7-Seg | NTC 75cm | Triac 16A".into(),
            qty: 10,
            unit_price_irr: 10_000_000,
            created_at_override: None,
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

#[tokio::test]
async fn vip_portal_orders_and_slip_upload_are_owner_scoped() {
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

    for (u, name, code) in [
        ("vip.shakibaei", "Shakibaei OEM", "VIP-A"),
        ("vip.tashakor", "Tashakor OEM", "VIP-B"),
    ] {
        create_user(
            &ctx,
            &admin,
            CreateUserInput {
                username: u.into(),
                full_name_fa: name.into(),
                full_name_en: name.into(),
                email: format!("{u}@example.com"),
                role: "vip_client".into(),
                phone: None,
                department_fa: "OEM".into(),
                department_en: "OEM".into(),
                employee_code: code.into(),
                password: "VipPass123!".into(),
            },
        )
        .await
        .expect("create vip");
    }

    let order_a = place_vip_order(
        &ctx,
        &admin,
        PlaceOrderInput {
            client_name: "Shakibaei OEM".into(),
            kit_code: "OX-LAM-PRO".into(),
            variant_label: "LED".into(),
            qty: 10,
            unit_price_irr: 10_000_000,
            created_at_override: None,
        },
    )
    .await
    .expect("order A");
    let order_b = place_vip_order(
        &ctx,
        &admin,
        PlaceOrderInput {
            client_name: "Tashakor OEM".into(),
            kit_code: "OX-LAM-PRO".into(),
            variant_label: "OLED".into(),
            qty: 5,
            unit_price_irr: 10_000_000,
            created_at_override: None,
        },
    )
    .await
    .expect("order B");

    let a_orders = list_vip_orders_for_client(&ctx, "Shakibaei OEM")
        .await
        .expect("list A");
    assert_eq!(a_orders.len(), 1);
    assert_eq!(a_orders[0].order_id, order_a.order_id);

    let vip_a_sess = login(&ctx, "vip.shakibaei", "VipPass123!", "phone-a")
        .await
        .expect("vip A login");
    let vip_a = verify_session(&ctx, &vip_a_sess.token)
        .await
        .expect("verify vip A");

    // Cross-OEM slip upload MUST be rejected (403 Forbidden)
    let idor = upload_bank_slip_for_client(&ctx, &vip_a, &order_b.order_id, "SLIP-HACK").await;
    assert!(matches!(idor, Err(ServiceError::Forbidden(_))));

    // Owner slip upload succeeds
    upload_bank_slip_for_client(&ctx, &vip_a, &order_a.order_id, "SLIP-A-001")
        .await
        .expect("owner slip upload");
}

#[tokio::test]
async fn webauthn_single_use_challenge_and_sign_count_rollback_protection() {
    use oxide_services::webauthn::{
        WebAuthnAssertion, issue_challenge, register_credential, verify_assertion,
    };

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

    let rp = "erp.oxide-tech.com";
    let origin = "https://erp.oxide-tech.com";

    // Build a real CBOR/COSE ES256 (P-256) keypair + assertion signer
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD as B64_URL;
    use p256::ecdsa::signature::Signer;
    use p256::ecdsa::{Signature, SigningKey};
    use sha2::{Digest, Sha256};

    let mut seed = [7u8; 32];
    seed[0] = 42;
    let sk = SigningKey::from_slice(&seed).expect("p256 key");
    let real_cose_b64 = {
        use ciborium::Value as CborValue;
        let pt = sk.verifying_key().to_encoded_point(false);
        let cose_map = CborValue::Map(vec![
            (CborValue::Integer(1.into()), CborValue::Integer(2.into())),
            (
                CborValue::Integer(3.into()),
                CborValue::Integer((-7).into()),
            ),
            (
                CborValue::Integer((-1).into()),
                CborValue::Integer(1.into()),
            ),
            (
                CborValue::Integer((-2).into()),
                CborValue::Bytes(pt.x().unwrap().to_vec()),
            ),
            (
                CborValue::Integer((-3).into()),
                CborValue::Bytes(pt.y().unwrap().to_vec()),
            ),
        ]);
        let mut buf = Vec::new();
        ciborium::into_writer(&cose_map, &mut buf).unwrap();
        B64_URL.encode(&buf)
    };

    let sign_assertion = |ch_hex: &str, count: u32| -> WebAuthnAssertion {
        let ch_b64 = B64_URL.encode(hex::decode(ch_hex).unwrap());
        let client_json = serde_json::json!({
            "type": "webauthn.get",
            "challenge": ch_b64,
            "origin": origin
        })
        .to_string();
        let mut auth_data = Vec::with_capacity(37);
        auth_data.extend_from_slice(&Sha256::digest(rp.as_bytes()));
        auth_data.push(0x05); // UP + UV
        auth_data.extend_from_slice(&count.to_be_bytes());
        let mut signed = auth_data.clone();
        signed.extend_from_slice(&Sha256::digest(client_json.as_bytes()));
        let sig: Signature = sk.sign(&signed);
        WebAuthnAssertion {
            credential_id: "cred-fateh-01".into(),
            client_data_json_b64: B64_URL.encode(client_json.as_bytes()),
            authenticator_data_b64: B64_URL.encode(&auth_data),
            signature_b64: B64_URL.encode(sig.to_der().as_bytes()),
        }
    };

    // Registration challenge is single-use
    let reg_ch = issue_challenge(&ctx, &admin.id, "register", rp, origin)
        .await
        .expect("issue reg challenge");
    let cred = register_credential(
        &ctx,
        &admin,
        &reg_ch.challenge,
        "cred-fateh-01",
        &real_cose_b64,
        5,
        rp,
        origin,
    )
    .await
    .expect("register credential");
    assert_eq!(cred.sign_count, 5);

    // Replaying consumed registration challenge MUST fail (401)
    let replay = register_credential(
        &ctx,
        &admin,
        &reg_ch.challenge,
        "cred-replay",
        &real_cose_b64,
        0,
        rp,
        origin,
    )
    .await;
    assert!(matches!(replay, Err(ServiceError::Unauthorized(_))));

    // Authentication counter rollback (got 5 <= stored 5) MUST fail (401)
    let auth_ch1 = issue_challenge(&ctx, &admin.id, "authenticate", rp, origin)
        .await
        .expect("auth ch 1");
    let rollback = verify_assertion(
        &ctx,
        &auth_ch1.challenge,
        rp,
        origin,
        true,
        &sign_assertion(&auth_ch1.challenge, 5),
    )
    .await;
    assert!(matches!(rollback, Err(ServiceError::Unauthorized(_))));

    // Strictly higher counter (got 6 > stored 5) succeeds with real ES256 signature
    let auth_ch2 = issue_challenge(&ctx, &admin.id, "authenticate", rp, origin)
        .await
        .expect("auth ch 2");
    let bumped = verify_assertion(
        &ctx,
        &auth_ch2.challenge,
        rp,
        origin,
        true,
        &sign_assertion(&auth_ch2.challenge, 6),
    )
    .await
    .expect("verify ES256 and bump sign_count");
    assert_eq!(bumped.sign_count, 6);
}
