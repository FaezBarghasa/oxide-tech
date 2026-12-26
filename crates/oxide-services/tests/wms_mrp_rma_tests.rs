use oxide_db::{DbConfig, OxideDb, UserRecord};
use oxide_services::altium::{import_altium_bom, list_bom_revisions, AltiumImportInput};
use oxide_services::mrp::{compute_mrp_plan, MrpDemandLine, MrpInput, StationCapacityInput};
use oxide_services::rma::{create_paid_rma_repair, list_rma_repairs, RmaPartUsage, RmaRepairInput};
use oxide_services::wms::{
    check_subassembly_buffer, draft_pack_purchase_order, get_warehouse_balance,
    record_cycle_count, register_substitute, transfer_stock, CycleCountInput, PurchaseDraftInput,
    TransferInput, WAREHOUSES,
};
use oxide_services::OxideContext;
use std::sync::Arc;

async fn setup_ctx() -> Arc<OxideContext> {
    let cfg = DbConfig {
        url: "mem://".to_string(),
        namespace: "oxide".to_string(),
        database: format!("phase2_{}", uuid::Uuid::new_v4().simple()),
        user: None,
        pass: None,
        fixtures_dir: None,
    };
    let db = OxideDb::connect(cfg).await.expect("connect mem surrealdb");
    OxideContext::init(db).await.expect("init ctx")
}

fn ops_actor() -> UserRecord {
    UserRecord {
        id: "USR-OPS-1".to_string(),
        username: "ops".to_string(),
        full_name_fa: "مدیر عملیات".to_string(),
        full_name_en: "Ops Manager".to_string(),
        email: "ops@oxide-tech.com".to_string(),
        role: "ops_manager".to_string(),
        department_fa: "عملیات".to_string(),
        department_en: "Operations".to_string(),
        employee_code: "EMP-OPS".to_string(),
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
async fn wms_7_warehouses_negative_stock_cycle_count_and_landed_cost_po() {
    let ctx = setup_ctx().await;
    let actor = ops_actor();
    assert_eq!(WAREHOUSES.len(), 7);

    // Seed Stores balance via cycle count
    let c1 = record_cycle_count(
        &ctx,
        &actor,
        CycleCountInput {
            warehouse: "Stores".into(),
            item_code: "STM32F407".into(),
            counted_qty: 120,
            note: Some("initial count".into()),
        },
    )
    .await
    .expect("cycle count");
    assert_eq!(c1.variance, 120);

    // Transfer 45 to Sub-Assembly
    let tr = transfer_stock(
        &ctx,
        &actor,
        TransferInput {
            from_warehouse: "Stores".into(),
            to_warehouse: "Sub-Assembly".into(),
            item_code: "STM32F407".into(),
            qty: 45,
            note: None,
        },
    )
    .await
    .expect("transfer stock");
    assert_eq!(tr.from_remaining, 75);
    assert_eq!(tr.to_new_qty, 45);

    // Negative-stock lock rejects transferring more than remaining (75)
    let err = transfer_stock(
        &ctx,
        &actor,
        TransferInput {
            from_warehouse: "Stores".into(),
            to_warehouse: "WIP".into(),
            item_code: "STM32F407".into(),
            qty: 200,
            note: None,
        },
    )
    .await;
    assert!(err.is_err(), "expected negative-stock lock rejection");
    assert_eq!(
        get_warehouse_balance(&ctx, "Stores", "STM32F407")
            .await
            .expect("bal"),
        75
    );

    // 100-board buffer check
    let buf = check_subassembly_buffer(&ctx, "STM32F407", None)
        .await
        .expect("buffer");
    assert_eq!(buf.target_buffer, 100);
    assert_eq!(buf.on_hand, 45);
    assert_eq!(buf.shortage, 55);

    // Substitute + 100-500 pack PO draft + freight landed cost allocation
    register_substitute(&ctx, &actor, "STM32F407", "GD32F407", "pin-compatible")
        .await
        .expect("substitute");
    let po = draft_pack_purchase_order(
        &ctx,
        &actor,
        PurchaseDraftInput {
            part_code: "STM32F407".into(),
            supplier: "Tehran Lalehzar".into(),
            daily_burn: 10.0,
            target_coverage_days: 30.0,
            net_stock: 75.0,
            pack_size: 100,
            unit_price_irr: 1_000_000,
            freight_irr: 300_000,
        },
    )
    .await
    .expect("draft po");
    assert_eq!(po.order_qty, 300); // ceil((300 - 75)/100) * 100 = 300
    assert_eq!(po.landed_unit_cost_irr, 1_001_000); // (300*1_000_000 + 300_000) / 300
    assert_eq!(po.substitutes, vec!["GD32F407".to_string()]);
}

#[tokio::test]
async fn altium_csv_import_matches_parts_and_archives_prior_eco() {
    let ctx = setup_ctx().await;
    let actor = ops_actor();

    ctx.db
        .inner
        .query("CREATE stores_parts CONTENT { part_code: 'R-10K-0603', name_fa: 'مقاومت', stock_qty: 500 };")
        .await
        .expect("seed part");

    let csv_v1 = "Designator,Part Code,Description,Quantity,Note\nR1,R-10K-0603,10k resistor,4,boot pullup\nU1,ESP32-S3,MCU,1,fw v1\n";
    let res1 = import_altium_bom(
        &ctx,
        &actor,
        AltiumImportInput {
            kit_code: "OX-LAM-PRO".into(),
            revision: "Rev 1.0".into(),
            firmware_notes: "Initial FW 1.0.0".into(),
            csv_content: csv_v1.into(),
        },
    )
    .await
    .expect("import v1");
    assert_eq!(res1.matched_parts, 1);
    assert_eq!(res1.unmatched_parts, 1);
    assert!(res1.archived_bom_ids.is_empty());

    let res2 = import_altium_bom(
        &ctx,
        &actor,
        AltiumImportInput {
            kit_code: "OX-LAM-PRO".into(),
            revision: "Rev 2.0".into(),
            firmware_notes: "FW 2.1.0 sensor calibration".into(),
            csv_content: csv_v1.into(),
        },
    )
    .await
    .expect("import v2");
    assert_eq!(res2.archived_bom_ids, vec![res1.bom_id.clone()]);

    let revs = list_bom_revisions(&ctx, Some("OX-LAM-PRO"))
        .await
        .expect("list revs");
    assert_eq!(revs.len(), 2);
    let old = revs.iter().find(|r| r.bom_id == res1.bom_id).expect("old");
    assert_eq!(old.status, "ARCHIVED");
    assert!(old.read_only);
}

#[tokio::test]
async fn mrp_hybrid_mts_mto_scrap_and_capacity_check() {
    let ctx = setup_ctx().await;
    ctx.db
        .inner
        .query("CREATE stores_parts CONTENT { part_code: 'CAP-100UF', name_fa: 'خازن', stock_qty: 100 };")
        .await
        .expect("seed cap");

    let plan = compute_mrp_plan(
        &ctx,
        MrpInput {
            kit_code: "OX-LAM-PRO".into(),
            order_qty: 40,
            subassembly_target_buffer: Some(100),
            current_subassembly_qty: 60, // needs 40 replenishment => total build = 80
            lines: vec![MrpDemandLine {
                part_code: "CAP-100UF".into(),
                bom_qty_per_unit: 2,
                scrap_pct: 5.0, // 80 * 2 * 1.05 = 168
                daily_burn_30: 10.0,
                daily_burn_60: 10.0,
                daily_burn_90: 10.0,
                incoming_po_qty: 0,
                reserved_qty: 0,
                lead_time_days: 7,
                pack_size: 100,
                target_coverage_days: 20.0,
            }],
            stations: vec![
                StationCapacityInput {
                    worker_name: "Fatemeh".into(),
                    stage: "Hand Pick & Place".into(),
                    queued_units: 80,
                    cycle_time_sec_per_unit: 300,
                    available_shift_sec: 28_800,
                },
                StationCapacityInput {
                    worker_name: "Karen".into(),
                    stage: "Final Testing".into(),
                    queued_units: 120,
                    cycle_time_sec_per_unit: 300,
                    available_shift_sec: 28_800,
                },
            ],
        },
    )
    .await
    .expect("mrp plan");

    assert_eq!(plan.buffer_replenishment_qty, 40);
    assert_eq!(plan.total_build_qty, 80);
    assert_eq!(plan.parts[0].gross_qty, 168);
    assert_eq!(plan.parts[0].net_shortage, 68);
    assert_eq!(plan.parts[0].recommended_pack_po_qty, 300);
    assert!(!plan.stations[0].overloaded);
    assert!(plan.stations[1].overloaded);
}

#[tokio::test]
async fn paid_rma_deducts_stock_and_posts_non_vat_invoice_and_balanced_gl() {
    let ctx = setup_ctx().await;
    let actor = ops_actor();
    ctx.db
        .inner
        .query("CREATE stores_parts CONTENT { part_code: 'RELAY-12V', name_fa: 'رله', stock_qty: 10 };")
        .await
        .expect("seed relay");

    let rma = create_paid_rma_repair(
        &ctx,
        &actor,
        RmaRepairInput {
            customer_name: "Fars Lab OEM".into(),
            device_model: "Oxide Laminar V2".into(),
            fault_summary: "Relay contact welded".into(),
            parts: vec![RmaPartUsage {
                part_code: "RELAY-12V".into(),
                qty: 2,
                unit_price_irr: 500_000,
            }],
            labor_hours: 3,
            hourly_rate_irr: 400_000,
        },
    )
    .await
    .expect("paid rma");

    assert_eq!(rma.parts_total_irr, 1_000_000);
    assert_eq!(rma.labor_total_irr, 1_200_000);
    assert_eq!(rma.total_irr, 2_200_000);
    assert_eq!(rma.vat_irr, 0);

    // Stock deducted 10 -> 8
    let mut s_res = ctx
        .db
        .inner
        .query("SELECT VALUE stock_qty FROM stores_parts WHERE part_code = 'RELAY-12V' LIMIT 1;")
        .await
        .expect("stock q");
    let stock: Vec<i64> = s_res.take(0).expect("stock take");
    assert_eq!(stock, vec![8]);

    // GL journal entry balanced (debit == credit == 2_200_000)
    let mut gl_res = ctx
        .db
        .inner
        .query(
            "SELECT VALUE debit_irr FROM journal_lines WHERE entry_id = $je; \
             SELECT VALUE credit_irr FROM journal_lines WHERE entry_id = $je;",
        )
        .bind(("je", rma.journal_entry_id.clone()))
        .await
        .expect("gl q");
    let debits: Vec<i64> = gl_res.take(0).expect("debits");
    let credits: Vec<i64> = gl_res.take(1).expect("credits");
    assert_eq!(debits.iter().sum::<i64>(), 2_200_000);
    assert_eq!(credits.iter().sum::<i64>(), 2_200_000);

    let list = list_rma_repairs(&ctx).await.expect("list rma");
    assert_eq!(list.len(), 1);
}
