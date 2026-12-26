use chrono::Utc;
use serde_json::Value;
use surrealdb::engine::any::Any;
use surrealdb::Surreal;
use tracing::info;

struct Migration {
    version: &'static str,
    description: &'static str,
    surql: &'static str,
}

const MIGRATIONS: &[Migration] = &[
    Migration {
        version: "000_init_schema",
        description: "Baseline Oxide-OS ERP, MES, WMS, CRM, Accounting v2, and Auth schema tables & unique indexes",
        surql: include_str!("../migrations/000_init_schema.surql"),
    },
    Migration {
        version: "001_hardening_and_sla",
        description: "Schema migrations ledger, WebAuthn single-use challenges, 3-strike approval gate, VIP store credits, and hardware telemetry",
        surql: include_str!("../migrations/001_hardening_and_sla.surql"),
    },
    Migration {
        version: "002_phase2_wms_tables",
        description: "Phase 2 WMS 7-warehouse balances, transfers, cycle counts, substitutes, ECO BOMs, and pack PO drafts",
        surql: include_str!("../migrations/002_phase2_wms_tables.surql"),
    },
    Migration {
        version: "003_phase3_accounting_pricing",
        description: "Phase 3 Accounting v2 fiscal locks, payroll runs, part reference prices, and BOM kit cascade links",
        surql: include_str!("../migrations/003_phase3_accounting_pricing.surql"),
    },
    Migration {
        version: "004_phase4_crm_vip_sla_cms",
        description: "Phase 4 OEM leads, VIP persistent carts, engineering samples, CMS slugs, and order indexes",
        surql: include_str!("../migrations/004_phase4_crm_vip_sla_cms.surql"),
    },
    Migration {
        version: "005_full_schema",
        description: "Full enterprise ERP/MES/CRM/Accounting/RMA/SLA schema tables and indexes",
        surql: include_str!("../migrations/005_full_schema.surql"),
    },
    Migration {
        version: "006_webauthn_comms_logistics_hr",
        description: "Forward-only fixture tables (warehouses, workstations, operations, suppliers, quality_checklists), WebAuthn credentials, comms threads, shipments, calibration, and attendance",
        surql: include_str!("../migrations/006_webauthn_comms_logistics_hr.surql"),
    },
];

/// Runs all unapplied versioned SurrealQL migrations transactionally on startup.
pub async fn run_pending_migrations(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    db.query(
        "DEFINE TABLE IF NOT EXISTS schema_migrations SCHEMALESS;
         DEFINE INDEX IF NOT EXISTS idx_mig_version ON schema_migrations FIELDS version UNIQUE;",
    )
    .await?
    .check()?;

    let mut existing = db
        .query("SELECT VALUE version FROM schema_migrations;")
        .await?;
    let applied: Vec<String> = existing.take(0).unwrap_or_default();

    for mig in MIGRATIONS {
        if applied.iter().any(|v| v == mig.version) {
            continue;
        }
        let now = Utc::now().to_rfc3339();
        let tx = format!(
            "BEGIN TRANSACTION;
             {}
             CREATE schema_migrations CONTENT {{
                 version: $ver,
                 description: $desc,
                 applied_at: $now
             }};
             COMMIT TRANSACTION;",
            mig.surql
        );
        let res: Result<_, surrealdb::Error> = db
            .query(tx)
            .bind(("ver", mig.version))
            .bind(("desc", mig.description))
            .bind(("now", now))
            .await
            .and_then(|r| r.check());

        if let Err(err) = res {
            // If another worker applied concurrently, verify presence before failing
            let check_rows: Vec<Value> = db
                .query("SELECT version FROM schema_migrations WHERE version = $ver LIMIT 1;")
                .bind(("ver", mig.version))
                .await
                .ok()
                .and_then(|mut r| r.take(0).ok())
                .unwrap_or_default();
            if check_rows.is_empty() {
                return Err(err);
            }
        } else {
            info!("Applied SurrealDB migration {}", mig.version);
        }
    }
    Ok(())
}
