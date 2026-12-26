use chrono::{Duration, NaiveDate, Utc};
use oxide_db::OxideDb;
use oxide_services::attendance::{check_in, check_out};
use oxide_services::audit::{ChainedAuditRecord, compute_chain_hash, verify_hash_chain};
use oxide_services::auth::{claim_super_admin, login, verify_session};
use oxide_services::calibration::{list_overdue_calibrations, record_calibration};
use oxide_services::comms::{CommsChannel, enqueue_message, list_thread};
use oxide_services::logistics::{
    DispatchShipmentInput, dispatch_shipment, list_shipments_for_order,
};
use oxide_services::{OxideContext, ServiceError};

async fn init_admin() -> (std::sync::Arc<OxideContext>, oxide_db::UserRecord) {
    let db = OxideDb::connect_memory().await.expect("in-memory db");
    let ctx = OxideContext::init(db).await.expect("ctx");
    claim_super_admin(&ctx, Some("fateh".into()), None, "StrongPass123!".into())
        .await
        .expect("claim admin");
    let sess = login(&ctx, "fateh", "StrongPass123!", "test")
        .await
        .expect("login");
    let admin = verify_session(&ctx, &sess.token).await.expect("verify");
    (ctx, (*admin).clone())
}

#[tokio::test]
async fn phase17_comms_and_logistics_waybill_tracking() {
    let (ctx, admin) = init_admin().await;

    // SMS disabled by default -> non-blocking SKIPPED_DISABLED
    let sms = enqueue_message(
        &ctx,
        &admin,
        CommsChannel::KavenegarSms,
        "09000000000",
        "ORD-100",
        "Order dispatched",
    )
    .await
    .expect("enqueue sms");
    assert_eq!(sms.status, "SKIPPED_DISABLED");

    // Internal @mention thread always queues
    let note = enqueue_message(
        &ctx,
        &admin,
        CommsChannel::InternalThread,
        "@faez",
        "ORD-100",
        "Check Triac polarity before packing",
    )
    .await
    .expect("enqueue note");
    assert_eq!(note.status, "QUEUED");
    assert_eq!(list_thread(&ctx, "ORD-100").await.expect("thread").len(), 2);

    // Invalid carrier rejected
    let bad = dispatch_shipment(
        &ctx,
        &admin,
        DispatchShipmentInput {
            order_id: "ORD-100".into(),
            client_name: "Shakibaei OEM".into(),
            carrier: "UnknownCarrier".into(),
            waybill_number: "WB-1".into(),
            shipping_cost_irr: 100_000,
        },
    )
    .await;
    assert!(matches!(bad, Err(ServiceError::BadRequest(_))));

    // Valid Tipax dispatch persisted
    let shp = dispatch_shipment(
        &ctx,
        &admin,
        DispatchShipmentInput {
            order_id: "ORD-100".into(),
            client_name: "Shakibaei OEM".into(),
            carrier: "Tipax".into(),
            waybill_number: "TPX-1405-881".into(),
            shipping_cost_irr: 450_000,
        },
    )
    .await
    .expect("dispatch tipax");
    assert_eq!(shp.status, "DISPATCHED");
    assert_eq!(
        list_shipments_for_order(&ctx, "ORD-100")
            .await
            .expect("list shipments")
            .len(),
        1
    );
}

#[tokio::test]
async fn phase18_calibration_overdue_and_attendance_duration() {
    let (ctx, admin) = init_admin().await;

    record_calibration(
        &ctx,
        &admin,
        "HIPOT-01",
        "1500V Hipot Tester",
        "WS-FINAL-TEST",
        "2025-01-01",
        "2026-01-01",
    )
    .await
    .expect("record overdue hipot");
    record_calibration(
        &ctx,
        &admin,
        "BATH-37",
        "37C Calibration Bath",
        "WS-FINAL-TEST",
        "2026-10-01",
        "2027-10-01",
    )
    .await
    .expect("record ok bath");

    let overdue = list_overdue_calibrations(&ctx, NaiveDate::from_ymd_opt(2026, 12, 26).unwrap())
        .await
        .expect("list overdue");
    assert_eq!(overdue.len(), 1);
    assert_eq!(overdue[0].tool_code, "HIPOT-01");

    let ci = check_in(&ctx, &admin, "webauthn").await.expect("check in");
    let co = check_out(
        &ctx,
        &admin,
        &ci.log_id,
        Some(Utc::now() + Duration::minutes(480)),
    )
    .await
    .expect("check out");
    assert!(co.worked_minutes >= 479);
}

#[test]
fn phase22_audit_sha256_hash_chain_detects_tampering() {
    let h1 = compute_chain_hash(
        "GENESIS",
        "AUD-1",
        "2026-12-26T10:00:00Z",
        "karen",
        "triage",
        "WO-1",
    );
    let h2 = compute_chain_hash(
        &h1,
        "AUD-2",
        "2026-12-26T10:05:00Z",
        "faez",
        "approve_strike",
        "STR-4",
    );
    let mut chain = vec![
        ChainedAuditRecord {
            id: "AUD-1".into(),
            timestamp: "2026-12-26T10:00:00Z".into(),
            actor_name: "karen".into(),
            action_en: "triage".into(),
            target: "WO-1".into(),
            prev_hash: "GENESIS".into(),
            entry_hash: h1.clone(),
        },
        ChainedAuditRecord {
            id: "AUD-2".into(),
            timestamp: "2026-12-26T10:05:00Z".into(),
            actor_name: "faez".into(),
            action_en: "approve_strike".into(),
            target: "STR-4".into(),
            prev_hash: h1.clone(),
            entry_hash: h2,
        },
    ];
    assert!(verify_hash_chain(&chain).is_ok());

    // Tamper with a single character in record 1
    chain[0].target = "WO-999".into();
    assert_eq!(verify_hash_chain(&chain), Err("AUD-1".into()));
}
