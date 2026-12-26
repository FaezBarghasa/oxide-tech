use chrono::{DateTime, NaiveDate, Utc};
use oxide_core::rbac::{AppRoute, can_access_route};
use oxide_db::{DbConfig, OxideDb, UserRecord};
use oxide_services::OxideContext;
use oxide_services::cms::{UpsertCmsInput, list_cms_entries, upsert_cms_entry};
use oxide_services::crm::{
    OEM_PROFILES, PublicLeadInput, compute_oem_health_score, compute_volume_tier_price_irr,
    create_engineering_sample, graduate_lead_to_vip, list_engineering_samples, list_oem_leads,
    submit_public_oem_lead,
};
use oxide_services::sales::{
    PlaceOrderInput, get_vip_store_credit, mark_awaiting_balance, place_vip_order, upload_bank_slip,
};
use oxide_services::sla_worker::{count_iranian_business_days, is_iranian_holiday, run_sla_sweep};
use std::sync::Arc;

async fn setup_ctx() -> Arc<OxideContext> {
    let cfg = DbConfig {
        url: "mem://".to_string(),
        namespace: "oxide".to_string(),
        database: format!("phase4_{}", uuid::Uuid::new_v4().simple()),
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
        full_name_fa: "مدیر کل".to_string(),
        full_name_en: "Super Admin".to_string(),
        email: "admin@oxide-tech.com".to_string(),
        role: "super_admin".to_string(),
        department_fa: "مدیریت".to_string(),
        department_en: "Executive".to_string(),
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
async fn sla_5d_prepayment_slip_pause_nowruz_and_10d_store_credit() {
    let ctx = setup_ctx().await;
    let actor = admin_actor();

    // Nowruz 1405-01-01 (2026-03-21) through 1405-01-04 (2026-03-24) are holidays
    let nowruz_start = NaiveDate::from_ymd_opt(2026, 3, 21).expect("date");
    assert!(is_iranian_holiday(nowruz_start));
    // From 2026-03-20 (Fri) through 2026-03-24 (Tue, Nowruz 4) -> 0 business days!
    assert_eq!(
        count_iranian_business_days(
            NaiveDate::from_ymd_opt(2026, 3, 20).expect("d1"),
            NaiveDate::from_ymd_opt(2026, 3, 24).expect("d2")
        ),
        0
    );

    // Order A: unpaid > 5 business days -> auto-cancelled
    let ord_a = place_vip_order(
        &ctx,
        &actor,
        PlaceOrderInput {
            client_name: "Shakibaei".into(),
            kit_code: "OX-LAM-PRO".into(),
            variant_label: "Option-B 24V".into(),
            qty: 2,
            unit_price_irr: 10_000_000,
            created_at_override: Some("2026-05-01T10:00:00Z".into()),
        },
    )
    .await
    .expect("ord a");

    // Order B: unpaid > 5 business days, BUT bank slip uploaded -> PAUSED!
    let ord_b = place_vip_order(
        &ctx,
        &actor,
        PlaceOrderInput {
            client_name: "Tashakor".into(),
            kit_code: "OX-LAM-PRO".into(),
            variant_label: "Option-B 24V".into(),
            qty: 1,
            unit_price_irr: 10_000_000,
            created_at_override: Some("2026-05-01T10:00:00Z".into()),
        },
    )
    .await
    .expect("ord b");
    upload_bank_slip(&ctx, &actor, &ord_b.order_id, "SLIP-9988")
        .await
        .expect("upload slip");

    // Order C: Step 2 awaiting balance past 10 days -> cancelled & 50% deposit -> VIP store credit
    let ord_c = place_vip_order(
        &ctx,
        &actor,
        PlaceOrderInput {
            client_name: "Monzavi".into(),
            kit_code: "OX-VFD-15K".into(),
            variant_label: "Std".into(),
            qty: 1,
            unit_price_irr: 20_000_000,
            created_at_override: Some("2026-05-01T10:00:00Z".into()),
        },
    )
    .await
    .expect("ord c");
    mark_awaiting_balance(&ctx, &ord_c.order_id, 10_000_000, "2026-05-01T10:00:00Z")
        .await
        .expect("mark bal");

    let now: DateTime<Utc> = "2026-05-15T10:00:00Z".parse().expect("now");
    let summary = run_sla_sweep(&ctx, now).await.expect("sweep");
    assert!(summary.step1_cancelled.contains(&ord_a.order_id));
    assert!(summary.step1_paused_for_slip.contains(&ord_b.order_id));
    assert!(summary.step2_cancelled_to_credit.contains(&ord_c.order_id));

    // Verify 50% deposit moved to VIP Store Credit and auto-applies on next order!
    assert_eq!(
        get_vip_store_credit(&ctx, "Monzavi").await.expect("cred"),
        10_000_000
    );
    let ord_next = place_vip_order(
        &ctx,
        &actor,
        PlaceOrderInput {
            client_name: "Monzavi".into(),
            kit_code: "OX-VFD-15K".into(),
            variant_label: "Std".into(),
            qty: 1,
            unit_price_irr: 20_000_000,
            created_at_override: None,
        },
    )
    .await
    .expect("next order");
    assert_eq!(ord_next.store_credit_applied_irr, 10_000_000);
    assert_eq!(
        get_vip_store_credit(&ctx, "Monzavi").await.expect("cred2"),
        0
    );
}

#[tokio::test]
async fn crm_lead_graduation_samples_health_score_cms_and_rbac() {
    let ctx = setup_ctx().await;
    let actor = admin_actor();
    assert_eq!(OEM_PROFILES.len(), 7);

    let lead = submit_public_oem_lead(
        &ctx,
        PublicLeadInput {
            company_name: "Kerman Precision".into(),
            contact_name: "Rezaei".into(),
            phone: "09131234567".into(),
            email: "rezaei@kerman-oem.ir".into(),
            machine_fleet_note: "12 CNC lines".into(),
        },
    )
    .await
    .expect("submit lead");
    assert_eq!(list_oem_leads(&ctx).await.expect("leads").len(), 1);

    let grad = graduate_lead_to_vip(&ctx, &actor, &lead.lead_id)
        .await
        .expect("graduate");
    assert_eq!(grad.role, "vip_client");

    create_engineering_sample(
        &ctx,
        &actor,
        "Kerman Precision",
        "OX-LAM-PRO",
        2,
        "Field test",
    )
    .await
    .expect("sample");
    assert_eq!(
        list_engineering_samples(&ctx).await.expect("samples").len(),
        1
    );

    assert_eq!(compute_oem_health_score(4, 100, true), 100);
    assert_eq!(compute_volume_tier_price_irr(1_000_000, 50), 850_000);

    // Headless bilingual CMS
    upsert_cms_entry(
        &ctx,
        &actor,
        UpsertCmsInput {
            slug: "home-hero".into(),
            title_fa: "اکساید تک".into(),
            title_en: "Oxide Tech".into(),
            body_fa: "اتوماسیون صنعتی".into(),
            body_en: "Industrial Automation".into(),
            datasheet_url: "/datasheets/laminar.pdf".into(),
        },
    )
    .await
    .expect("cms");
    let entries = list_cms_entries(&ctx).await.expect("cms list");
    assert!(entries.iter().any(|c| c.slug == "home-hero"));

    // RBAC isolation checks
    assert!(!can_access_route("worker", AppRoute::Executive, None));
    assert!(!can_access_route("worker", AppRoute::Accounting, None));
    assert!(!can_access_route("worker", AppRoute::Pricing, None));
    assert!(!can_access_route("worker", AppRoute::Admin, None));
    assert!(can_access_route("super_admin", AppRoute::Admin, None));
}
