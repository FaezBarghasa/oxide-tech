use chrono::Utc;
use std::path::{Path, PathBuf};
use surrealdb::engine::any::Any;
use surrealdb::Surreal;

pub async fn define_full_schema(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    db.query(
        r#"
        DEFINE TABLE IF NOT EXISTS bom_revisions SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_bom_rev_id ON bom_revisions FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS bom_items SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_bom_items_rev ON bom_items FIELDS revision_id;
        DEFINE INDEX IF NOT EXISTS idx_bom_items_part ON bom_items FIELDS part_code;

        DEFINE TABLE IF NOT EXISTS purchase_alerts SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS rma_repairs SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_rma_id ON rma_repairs FIELDS id UNIQUE;

        DEFINE TABLE IF NOT EXISTS price_proposals SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_prop_id ON price_proposals FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS macro_indices SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_macro_code ON macro_indices FIELDS code UNIQUE;
        DEFINE TABLE IF NOT EXISTS historical_board_costs SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS monthly_scrap_metrics SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS worker_metrics SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_worker_metrics_id ON worker_metrics FIELDS worker_id UNIQUE;

        DEFINE TABLE IF NOT EXISTS workorders SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_wo_id ON workorders FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS mes_lots SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_mes_lot_id ON mes_lots FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS mes_routing_steps SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_mes_step_lot ON mes_routing_steps FIELDS lot_id;
        DEFINE TABLE IF NOT EXISTS mes_andon_alerts SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS sops SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_sop_id ON sops FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS test_jig_runs SCHEMALESS;

        DEFINE TABLE IF NOT EXISTS bank_petty_wallets SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_wallet_id ON bank_petty_wallets FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS sayadi_checks SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_check_id ON sayadi_checks FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS fiscal_period_locks SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_lock_key ON fiscal_period_locks FIELDS period_key UNIQUE;
        DEFINE TABLE IF NOT EXISTS invoices SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_inv_id ON invoices FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS worker_advances SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS inventory_transfers SCHEMALESS;

        DEFINE TABLE IF NOT EXISTS crm_accounts SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_crm_acc_id ON crm_accounts FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS crm_contacts SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_crm_cnt_acc ON crm_contacts FIELDS account_id;
        DEFINE TABLE IF NOT EXISTS crm_machine_fleet SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_crm_flt_acc ON crm_machine_fleet FIELDS account_id;
        DEFINE TABLE IF NOT EXISTS crm_samples SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_crm_smp_acc ON crm_samples FIELDS account_id;
        DEFINE TABLE IF NOT EXISTS crm_quotes SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_crm_qt_acc ON crm_quotes FIELDS account_id;
        DEFINE TABLE IF NOT EXISTS crm_activities SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_crm_act_lead ON crm_activities FIELDS lead_id;

        DEFINE TABLE IF NOT EXISTS vip_cart SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_vip_cart_user ON vip_cart FIELDS user_id;
        DEFINE TABLE IF NOT EXISTS inquiries SCHEMALESS;

        DEFINE TABLE IF NOT EXISTS shipments SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_ship_id ON shipments FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS supplier_rfqs SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_rfq_id ON supplier_rfqs FIELDS id UNIQUE;
        DEFINE INDEX IF NOT EXISTS idx_rfq_token ON supplier_rfqs FIELDS magic_token UNIQUE;

        DEFINE TABLE IF NOT EXISTS projects SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_proj_id ON projects FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS project_tasks SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_ptask_proj ON project_tasks FIELDS project_id;

        DEFINE TABLE IF NOT EXISTS time_entries SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS attendance_logs SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS leave_requests SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS equipment_calibrations SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_cal_id ON equipment_calibrations FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS todos SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_todo_id ON todos FIELDS id UNIQUE;

        DEFINE TABLE IF NOT EXISTS comms_threads SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS webauthn_credentials SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_wa_user ON webauthn_credentials FIELDS user_id;
        DEFINE TABLE IF NOT EXISTS webauthn_challenges SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_wa_challenge ON webauthn_challenges FIELDS challenge UNIQUE;
        DEFINE TABLE IF NOT EXISTS schema_migrations SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_mig_version ON schema_migrations FIELDS version UNIQUE;
        DEFINE TABLE IF NOT EXISTS sms_otps SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_otp_phone ON sms_otps FIELDS phone;

        DEFINE TABLE IF NOT EXISTS quality_strike_proposals SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_qsp_id ON quality_strike_proposals FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS vip_store_credits SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_vsc_client ON vip_store_credits FIELDS client_name UNIQUE;
        DEFINE TABLE IF NOT EXISTS hardware_telemetry SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_hw_node ON hardware_telemetry FIELDS node_id UNIQUE;
        "#,
    )
    .await?;
    Ok(())
}

fn resolve_fixtures_dir() -> Option<PathBuf> {
    if let Ok(dir_str) = std::env::var("OXIDE_FIXTURES_DIR") {
        let p = PathBuf::from(dir_str.trim());
        if p.is_dir() {
            return Some(p);
        }
    }
    for candidate in ["fixtures", "../../fixtures"] {
        let p = PathBuf::from(candidate);
        if p.is_dir() {
            return Some(p);
        }
    }
    None
}

fn read_json_array(dir: &Path, file_name: &str) -> Option<Vec<serde_json::Value>> {
    let path = dir.join(file_name);
    let raw = std::fs::read_to_string(path).ok()?;
    match serde_json::from_str::<serde_json::Value>(&raw).ok()? {
        serde_json::Value::Array(items) => Some(items),
        _ => None,
    }
}

async fn is_table_empty(db: &Surreal<Any>, table: &str) -> bool {
    let q = format!("SELECT id FROM {table} LIMIT 1;");
    match db.query(&q).await {
        Ok(mut res) => {
            let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
            rows.is_empty()
        }
        Err(_) => false,
    }
}

/// Seeds core `system_settings`, the password-less `super_admin` record for first-run claim,
/// and core Chart of Accounts (`accounts.json` when available).
pub async fn seed_defaults(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    let now = Utc::now().to_rfc3339();
    let fixtures_dir = resolve_fixtures_dir();

    if let Some(dir) = fixtures_dir.as_deref()
        && let Some(items) = read_json_array(dir, "system_settings.json")
    {
        for mut rec in items {
            let Some(key) = rec.get("key").and_then(|v| v.as_str()).map(str::to_string) else {
                continue;
            };
            let mut check = db
                .query("SELECT key FROM system_settings WHERE key = $key LIMIT 1;")
                .bind(("key", key))
                .await?;
            let existing: Vec<serde_json::Value> = check.take(0)?;
            if existing.is_empty()
                && let Some(obj) = rec.as_object_mut()
            {
                obj.entry("updated_by")
                    .or_insert_with(|| serde_json::Value::String("System Seed".into()));
                obj.entry("updated_at")
                    .or_insert_with(|| serde_json::Value::String(now.clone()));
                let _ = db
                    .query("CREATE system_settings CONTENT $rec;")
                    .bind(("rec", rec))
                    .await;
            }
        }
    } else {
        for (key, value, value_type, category, label_fa, label_en) in [
            ("require_sms_verification", "false", "boolean", "AUTH", "تایید پیامکی", "SMS OTP Verification"),
            ("allow_webauthn_biometrics", "true", "boolean", "AUTH", "ورود بیومتریک", "Allow WebAuthn Biometrics"),
            ("session_ttl_hours", "12", "number", "AUTH", "مدت اعتبار نشست", "Session TTL (Hours)"),
            ("max_login_attempts", "10", "number", "AUTH", "حداکثر تلاش ناموفق", "Max Failed Login Attempts"),
            ("prepayment_deadline_days", "5", "number", "SALES", "مهلت پیش‌پرداخت", "Prepayment Deadline (Business Days)"),
            ("delivery_grace_hold_days", "10", "number", "SALES", "مهلت تسویه تحویل", "Delivery Hold Grace Window (Days)"),
            ("default_inflation_buffer_pct", "15", "number", "PRICING", "حاشیه اطمینان تورم", "Default Macro Inflation Buffer (%)"),
        ] {
            let mut check = db
                .query("SELECT key FROM system_settings WHERE key = $key LIMIT 1;")
                .bind(("key", key.to_string()))
                .await?;
            let existing: Vec<serde_json::Value> = check.take(0)?;
            if existing.is_empty() {
                let _ = db
                    .query(
                        "CREATE system_settings CONTENT {
                            key: $key, value: $value, value_type: $value_type,
                            category: $category, label_fa: $label_fa, label_en: $label_en,
                            updated_by: 'System Seed', updated_at: $now
                        };",
                    )
                    .bind(("key", key.to_string()))
                    .bind(("value", value.to_string()))
                    .bind(("value_type", value_type.to_string()))
                    .bind(("category", category.to_string()))
                    .bind(("label_fa", label_fa.to_string()))
                    .bind(("label_en", label_en.to_string()))
                    .bind(("now", now.clone()))
                    .await;
            }
        }
    }

    // Seed initial password-less Super Admin record for first-run claim.
    let mut admin_check = db
        .query("SELECT id FROM users WHERE role = 'super_admin' LIMIT 1;")
        .await?;
    let admins: Vec<serde_json::Value> = admin_check.take(0)?;
    if admins.is_empty() {
        let _ = db
            .query(
                "CREATE users CONTENT {
                    id: 'usr-fateh-01',
                    username: 'fateh',
                    full_name_fa: 'فاتح برق‌آسا',
                    full_name_en: 'Fateh Barghasa',
                    email: 'fateh@oxide-tech.com',
                    role: 'super_admin',
                    department_fa: 'مدیریت کل و معماری سیستم',
                    department_en: 'Executive & Architecture',
                    employee_code: 'OX-ADM-001',
                    phone: NONE,
                    phone_verified: false,
                    phone_verified_by: NONE,
                    custom_permissions: NONE,
                    password_hash: NONE,
                    status: 'active',
                    created_at: $now,
                    last_login_at: NONE
                };",
            )
            .bind(("now", now.clone()))
            .await;
    }

    if is_table_empty(db, "accounts").await
        && let Some(dir) = fixtures_dir.as_deref()
        && let Some(items) = read_json_array(dir, "accounts.json")
    {
        for rec in items {
            let _ = db
                .query("CREATE accounts CONTENT $rec;")
                .bind(("rec", rec))
                .await;
        }
    }

    Ok(())
}

/// Idempotent JSON fixture loader reading from `OXIDE_FIXTURES_DIR`, `./fixtures`, or `../../fixtures`.
/// Strips any plaintext passwords from user fixtures so credentials are never hardcoded.
pub async fn seed_enterprise_fixtures(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    if std::env::var("OXIDE_SKIP_DEMO_SEED")
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false)
    {
        return Ok(());
    }
    let Some(dir) = resolve_fixtures_dir() else {
        return Ok(());
    };
    let now = Utc::now().to_rfc3339();

    let allowed_tables: &[(&str, &str)] = &[
        ("kits.json", "kits"),
        ("stores_parts.json", "stores_parts"),
        ("crm_accounts.json", "crm_accounts"),
        ("accounts.json", "accounts"),
        ("macro_indices.json", "macro_indices"),
        ("bom_revisions.json", "bom_revisions"),
        ("bom_items.json", "bom_items"),
        ("historical_board_costs.json", "historical_board_costs"),
        ("sops.json", "sops"),
        ("users.json", "users"),
    ];

    for (file_name, table) in allowed_tables {
        let can_load = if *table == "users" {
            let mut res = db
                .query("SELECT id FROM users WHERE role != 'super_admin' LIMIT 1;")
                .await?;
            let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
            rows.is_empty()
        } else {
            is_table_empty(db, table).await
        };
        if !can_load {
            continue;
        }
        let Some(items) = read_json_array(&dir, file_name) else {
            continue;
        };
        let query = format!("CREATE {table} CONTENT $rec;");
        for mut rec in items {
            if let Some(obj) = rec.as_object_mut() {
                obj.entry("created_at")
                    .or_insert_with(|| serde_json::Value::String(now.clone()));
                if *table == "users" {
                    obj.remove("password");
                    obj.insert("password_hash".to_string(), serde_json::Value::Null);
                }
            }
            let _ = db.query(&query).bind(("rec", rec)).await;
        }
    }

    Ok(())
}
