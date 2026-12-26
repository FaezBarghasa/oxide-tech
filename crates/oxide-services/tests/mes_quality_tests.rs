use oxide_db::{DbConfig, OxideDb, UserRecord};
use oxide_services::OxideContext;
use oxide_services::mes::{
    TriageInput, decide_strike_proposal, record_quality_strike, record_triage,
};
use oxide_services::timetracker::{
    OfflineStopEvent, list_user_sessions, start_session, stop_session, sync_offline_batch,
};
use oxide_services::todos::{create_personal, inject_factory_alert, list_for_user, toggle_done};
use std::sync::Arc;

async fn setup_ctx() -> Arc<OxideContext> {
    let cfg = DbConfig {
        url: "mem://".to_string(),
        namespace: "oxide".to_string(),
        database: format!("phase1_{}", uuid::Uuid::new_v4().simple()),
        user: None,
        pass: None,
        fixtures_dir: None,
    };
    let db = OxideDb::connect(cfg).await.expect("connect mem surrealdb");
    OxideContext::init(db).await.expect("init ctx")
}

fn actor(id: &str, role: &str) -> UserRecord {
    UserRecord {
        id: id.to_string(),
        username: id.to_ascii_lowercase(),
        full_name_fa: id.to_string(),
        full_name_en: id.to_string(),
        email: format!("{id}@oxide-tech.com"),
        role: role.to_string(),
        department_fa: "تولید".to_string(),
        department_en: "Production".to_string(),
        employee_code: id.to_string(),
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
async fn mes_triage_good_fixable_dead_and_negative_stock_lock() {
    let ctx = setup_ctx().await;
    let worker = actor("USR-FATEMEH", "worker");

    ctx.db
        .inner
        .query(
            "CREATE stores_parts CONTENT { part_code: 'RES-1K', name_fa: 'مقاومت', stock_qty: 5 };",
        )
        .await
        .expect("seed part");

    // good -> Finished Goods / Sub-Assembly
    let good = record_triage(
        &ctx,
        &worker,
        TriageInput {
            workorder_id: "WO-1".into(),
            worker_id: worker.id.clone(),
            outcome: "good".into(),
            qty: 10,
            spare_part_code: None,
            spare_part_qty: None,
            fault_note: None,
        },
    )
    .await
    .expect("good triage");
    assert_eq!(good.outcome, "good");

    // fixable -> deducts 2 from RES-1K (5 -> 3)
    let fix = record_triage(
        &ctx,
        &worker,
        TriageInput {
            workorder_id: "WO-1".into(),
            worker_id: worker.id.clone(),
            outcome: "fixable".into(),
            qty: 1,
            spare_part_code: Some("RES-1K".into()),
            spare_part_qty: Some(2),
            fault_note: Some("cold joint".into()),
        },
    )
    .await
    .expect("fixable triage");
    assert_eq!(fix.remaining_spare_qty, Some(3));

    // fixable requesting 10 (> 3) must fail (negative-stock lock)
    let err = record_triage(
        &ctx,
        &worker,
        TriageInput {
            workorder_id: "WO-1".into(),
            worker_id: worker.id.clone(),
            outcome: "fixable".into(),
            qty: 1,
            spare_part_code: Some("RES-1K".into()),
            spare_part_qty: Some(10),
            fault_note: None,
        },
    )
    .await;
    assert!(err.is_err());

    // dead -> scrapped_items
    let dead = record_triage(
        &ctx,
        &worker,
        TriageInput {
            workorder_id: "WO-1".into(),
            worker_id: worker.id.clone(),
            outcome: "dead".into(),
            qty: 1,
            spare_part_code: None,
            spare_part_qty: None,
            fault_note: Some("burnt PCB".into()),
        },
    )
    .await
    .expect("dead triage");
    assert_eq!(dead.outcome, "dead");
}

#[tokio::test]
async fn mes_three_strike_warning_then_approval_gate() {
    let ctx = setup_ctx().await;
    let worker = actor("USR-MARJAN", "worker");
    let approver = actor("USR-FAEZ", "super_admin");

    for expected in 1..=3 {
        let s = record_quality_strike(&ctx, &worker, &worker.id, "solder bridge", None)
            .await
            .expect("strike 1..3");
        assert_eq!(s.strike_number, expected);
        assert!(!s.penalty_pending);
        assert!(s.proposal_id.is_none());
    }

    // Strike 4 without fault photo must be rejected
    let no_photo = record_quality_strike(&ctx, &worker, &worker.id, "repeat fault", None).await;
    assert!(no_photo.is_err(), "strike > 3 must require fault photo");

    // Strike 4 with fault photo creates PENDING proposal requiring approval
    let s4 = record_quality_strike(
        &ctx,
        &worker,
        &worker.id,
        "repeat fault",
        Some("https://local/faults/s4.jpg"),
    )
    .await
    .expect("strike 4");
    assert!(s4.penalty_pending);
    let pid = s4.proposal_id.expect("proposal id");

    // Conflict-of-interest lock: worker (Karen/Marjan) cannot self-approve a 4th-strike penalty
    let self_err = decide_strike_proposal(&ctx, &worker, &pid, true).await;
    assert!(matches!(
        self_err,
        Err(oxide_services::ServiceError::Forbidden(_))
    ));

    // Even if a manager record shares the same worker_id, self-approval is blocked
    let mut self_mgr = worker.clone();
    self_mgr.role = "operations".into();
    let self_mgr_err = decide_strike_proposal(&ctx, &self_mgr, &pid, true).await;
    assert!(matches!(
        self_mgr_err,
        Err(oxide_services::ServiceError::Forbidden(_))
    ));

    // Approve by Faez/super_admin
    let decided = decide_strike_proposal(&ctx, &approver, &pid, true)
        .await
        .expect("decide");
    assert_eq!(decided.status, "APPROVED");

    // Immediate off-BOM piecework accrual with dormant lot QR flag default false
    let acc =
        oxide_services::mes::accrue_piecework(&ctx, &approver, &worker.id, "WO-50", 50, 12_000)
            .await
            .expect("accrue piecework");
    assert_eq!(acc.total_irr, 600_000);
    assert!(!acc.lot_qr_enabled);
}

#[tokio::test]
async fn timetracker_offline_idempotency_and_todos() {
    let ctx = setup_ctx().await;
    let worker = actor("USR-KAREN", "worker");

    let s1 = start_session(&ctx, &worker, "EVT-001", "Solder Pot")
        .await
        .expect("start");
    let s1_dup = start_session(&ctx, &worker, "EVT-001", "Solder Pot")
        .await
        .expect("dup start");
    assert!(s1_dup.id.contains(&s1.id));

    let stopped = stop_session(&ctx, &worker, &s1.id, 600)
        .await
        .expect("stop");
    assert_eq!(stopped.duration_secs, 600);

    let synced = sync_offline_batch(
        &ctx,
        &worker,
        vec![
            OfflineStopEvent {
                client_event_id: "EVT-001".into(),
                task_label: "Solder Pot".into(),
                started_at: "2026-01-01T08:00:00Z".into(),
                stopped_at: Some("2026-01-01T08:10:00Z".into()),
                duration_secs: 600,
            },
            OfflineStopEvent {
                client_event_id: "EVT-002".into(),
                task_label: "Final Test".into(),
                started_at: "2026-01-01T09:00:00Z".into(),
                stopped_at: Some("2026-01-01T09:20:00Z".into()),
                duration_secs: 1200,
            },
        ],
    )
    .await
    .expect("sync");
    assert_eq!(synced, 1);
    let all = list_user_sessions(&ctx, &worker.id, 50)
        .await
        .expect("list");
    assert_eq!(all.len(), 2);

    // Smart To-Do Hub
    let t = create_personal(&ctx, &worker, "Check solder tip", "normal")
        .await
        .expect("todo");
    let _alert = inject_factory_alert(&ctx, &worker.id, "Low stock RES-1K", true)
        .await
        .expect("alert");
    let toggled = toggle_done(&ctx, &worker, &t.id, true)
        .await
        .expect("toggle");
    assert!(toggled.done);
    assert_eq!(
        list_for_user(&ctx, &worker.id).await.expect("todos").len(),
        2
    );
}
