use chrono::Utc;
use serde_json::json;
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
        DEFINE INDEX IF NOT EXISTS idx_vsc_client ON vip_store_credits FIELDS client_name;
        DEFINE TABLE IF NOT EXISTS hardware_telemetry SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_hw_node ON hardware_telemetry FIELDS node_id UNIQUE;
        "#,
    )
    .await?;
    Ok(())
}

pub async fn seed_defaults(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    let now = Utc::now().to_rfc3339();

    let default_settings: &[(&str, &str, &str, &str, &str, &str)] = &[
        ("require_sms_verification", "false", "boolean", "AUTH", "تایید پیامکی (اختیاری — پیش‌فرض تایید توسط مدیر)", "SMS OTP Verification (Optional — Admin-verified by default)"),
        ("allow_webauthn_biometrics", "true", "boolean", "AUTH", "فعال‌سازی ورود بیومتریک / Passkey", "Allow WebAuthn Biometric Passkey Login"),
        ("session_ttl_hours", "12", "number", "AUTH", "مدت اعتبار نشست کاربری (ساعت)", "User Session TTL (Hours)"),
        ("max_login_attempts", "5", "number", "AUTH", "حداکثر تلاش ناموفق ورود", "Max Failed Login Attempts"),
        ("monthly_mts_buffer_target", "100", "number", "MANUFACTURING", "هدف بافر ماهانه Sub-Assembly", "Monthly MTS Sub-Assembly Buffer Target"),
        ("quality_strike_limit", "3", "number", "MANUFACTURING", "آستانه جریمه کیفیت (قانون ۳ اخطار)", "Quality Strike Penalty Threshold (3-Strike Rule)"),
        ("strike_penalty_rate_irr", "150000", "number", "MANUFACTURING", "نرخ جریمه اخطار سوم (ریال)", "3rd-Strike Quality Penalty Rate (IRR)"),
        ("default_prepayment_pct", "50", "number", "SALES", "درصد پیش‌پرداخت سفارش OEM (%)", "Default OEM Order Prepayment (%)"),
        ("prepayment_deadline_days", "5", "number", "SALES", "مهلت واریز پیش‌پرداخت (روز)", "Prepayment Deadline (Days)"),
        ("delivery_grace_hold_days", "10", "number", "SALES", "مهلت تسویه و تحویل (روز)", "Delivery Hold Grace Window (Days)"),
        ("default_tax_pct", "0", "number", "SALES", "نرخ مالیات ارزش‌افزوده پیش‌فرض (%)", "Default Invoice Tax / VAT Rate (%)"),
        ("default_inflation_buffer_pct", "15", "number", "PRICING", "حاشیه اطمینان تورم (%)", "Default Macro Inflation Buffer (%)"),
        ("default_currency_display", "TOMAN", "string", "PRICING", "واحد نمایش پیش‌فرض مبالغ", "Default Currency Display (TOMAN / IRR)"),
    ];

    for (key, value, value_type, category, label_fa, label_en) in default_settings {
        let mut check = db
            .query("SELECT key FROM system_settings WHERE key = $key LIMIT 1;")
            .bind(("key", (*key).to_string()))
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
                .bind(("key", (*key).to_string()))
                .bind(("value", (*value).to_string()))
                .bind(("value_type", (*value_type).to_string()))
                .bind(("category", (*category).to_string()))
                .bind(("label_fa", (*label_fa).to_string()))
                .bind(("label_en", (*label_en).to_string()))
                .bind(("now", now.clone()))
                .await;
        }
    }

    // Seed initial Super Admin record for first-run claim (no hardcoded plaintext password)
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

    // Seed core double-entry Chart of Accounts if empty
    let mut acc_check = db.query("SELECT code FROM accounts LIMIT 1;").await?;
    let accs: Vec<serde_json::Value> = acc_check.take(0)?;
    if accs.is_empty() {
        for (code, name_fa, name_en, account_type) in [
            ("1010", "بانک ملت (حساب اصلی)", "Bank Mellat (Primary)", "ASSET"),
            ("1110", "حساب‌های دریافتنی OEM", "OEM Accounts Receivable", "ASSET"),
            ("1200", "موجودی انبار قطعات و برد", "Inventory (Stores & WIP)", "ASSET"),
            ("1300", "مساعده و تنخواه پرسنل", "Worker Advances & Receivables", "ASSET"),
            ("2010", "پیش‌دریافت مشتریان VIP", "VIP Client Prepayments", "LIABILITY"),
            ("4010", "درآمد فروش برد و کیت صنعتی", "Industrial Board Sales Revenue", "REVENUE"),
            ("4300", "سود حاشیه تدارکات (GL 4300)", "Procurement Profit Margin (GL 4300)", "REVENUE"),
            ("5010", "بهای تمام‌شده قطعات و مونتاژ", "COGS & Assembly Labor", "EXPENSE"),
        ] {
            let _ = db
                .query(
                    "CREATE accounts CONTENT {
                        code: $code, name_fa: $name_fa, name_en: $name_en,
                        account_type: $account_type, is_active: true
                    };",
                )
                .bind(("code", code.to_string()))
                .bind(("name_fa", name_fa.to_string()))
                .bind(("name_en", name_en.to_string()))
                .bind(("account_type", account_type.to_string()))
                .await;
        }
    }

    Ok(())
}

pub async fn seed_defaults(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    let now = Utc::now().to_rfc3339();

    let default_settings: &[(&str, &str, &str, &str, &str, &str)] = &[
        ("require_sms_verification", "false", "boolean", "AUTH", "تایید پیامکی (اختیاری — پیش‌فرض تایید توسط مدیر)", "SMS OTP Verification (Optional — Admin-verified by default)"),
        ("allow_webauthn_biometrics", "true", "boolean", "AUTH", "فعال‌سازی ورود بیومتریک / Passkey", "Allow WebAuthn Biometric Passkey Login"),
        ("session_ttl_hours", "12", "number", "AUTH", "مدت اعتبار نشست کاربری (ساعت)", "User Session TTL (Hours)"),
        ("max_login_attempts", "5", "number", "AUTH", "حداکثر تلاش ناموفق ورود", "Max Failed Login Attempts"),
        ("monthly_mts_buffer_target", "100", "number", "MANUFACTURING", "هدف بافر ماهانه Sub-Assembly", "Monthly MTS Sub-Assembly Buffer Target"),
        ("quality_strike_limit", "3", "number", "MANUFACTURING", "آستانه جریمه کیفیت (قانون ۳ اخطار)", "Quality Strike Penalty Threshold (3-Strike Rule)"),
        ("strike_penalty_rate_irr", "150000", "number", "MANUFACTURING", "نرخ جریمه اخطار سوم (ریال)", "3rd-Strike Quality Penalty Rate (IRR)"),
        ("default_prepayment_pct", "50", "number", "SALES", "درصد پیش‌پرداخت سفارش OEM (%)", "Default OEM Order Prepayment (%)"),
        ("prepayment_deadline_days", "5", "number", "SALES", "مهلت واریز پیش‌پرداخت (روز)", "Prepayment Deadline (Days)"),
        ("delivery_grace_hold_days", "10", "number", "SALES", "مهلت تسویه و تحویل (روز)", "Delivery Hold Grace Window (Days)"),
        ("default_tax_pct", "0", "number", "SALES", "نرخ مالیات ارزش‌افزوده پیش‌فرض (%)", "Default Invoice Tax / VAT Rate (%)"),
        ("default_inflation_buffer_pct", "15", "number", "PRICING", "حاشیه اطمینان تورم (%)", "Default Macro Inflation Buffer (%)"),
        ("default_currency_display", "TOMAN", "string", "PRICING", "واحد نمایش پیش‌فرض مبالغ", "Default Currency Display (TOMAN / IRR)"),
    ];

    for (key, value, value_type, category, label_fa, label_en) in default_settings {
        let mut check = db
            .query("SELECT key FROM system_settings WHERE key = $key LIMIT 1;")
            .bind(("key", (*key).to_string()))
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
                .bind(("key", (*key).to_string()))
                .bind(("value", (*value).to_string()))
                .bind(("value_type", (*value_type).to_string()))
                .bind(("category", (*category).to_string()))
                .bind(("label_fa", (*label_fa).to_string()))
                .bind(("label_en", (*label_en).to_string()))
                .bind(("now", now.clone()))
                .await;
        }
    }

    // Seed initial Super Admin record for first-run claim (no hardcoded plaintext password)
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

    // Seed core double-entry Chart of Accounts if empty
    let mut acc_check = db.query("SELECT code FROM accounts LIMIT 1;").await?;
    let accs: Vec<serde_json::Value> = acc_check.take(0)?;
    if accs.is_empty() {
        for (code, name_fa, name_en, account_type) in [
            ("1010", "بانک ملت (حساب اصلی)", "Bank Mellat (Primary)", "ASSET"),
            ("1110", "حساب‌های دریافتنی OEM", "OEM Accounts Receivable", "ASSET"),
            ("1200", "موجودی انبار قطعات و برد", "Inventory (Stores & WIP)", "ASSET"),
            ("1300", "مساعده و تنخواه پرسنل", "Worker Advances & Receivables", "ASSET"),
            ("2010", "پیش‌دریافت مشتریان VIP", "VIP Client Prepayments", "LIABILITY"),
            ("4010", "درآمد فروش برد و کیت صنعتی", "Industrial Board Sales Revenue", "REVENUE"),
            ("4300", "سود حاشیه تدارکات (GL 4300)", "Procurement Profit Margin (GL 4300)", "REVENUE"),
            ("5010", "بهای تمام‌شده قطعات و مونتاژ", "COGS & Assembly Labor", "EXPENSE"),
        ] {
            let _ = db
                .query(
                    "CREATE accounts CONTENT {
                        code: $code, name_fa: $name_fa, name_en: $name_en,
                        account_type: $account_type, is_active: true
                    };",
                )
                .bind(("code", code.to_string()))
                .bind(("name_fa", name_fa.to_string()))
                .bind(("name_en", name_en.to_string()))
                .bind(("account_type", account_type.to_string()))
                .await;
        }
    }

    Ok(())
}

async fn is_table_empty(db: &Surreal<Any>, table: &str) -> bool {
    let q = format!("SELECT id FROM {} LIMIT 1;", table);
    match db.query(&q).await {
        Ok(mut res) => {
            let rows: Vec<serde_json::Value> = res.take(0).unwrap_or_default();
            rows.is_empty()
        }
        Err(_) => false,
    }
}

/// Loads external domain fixtures from `OXIDE_FIXTURES_DIR` (e.g., `erpnext-configs/fixtures/`).
/// Enforces zero-hardcode policy in production: strips any password fields from fixture users
/// so credentials are only ever set via Admin Bootstrap or Scrypt/Argon2id flows.
async fn try_load_external_fixtures(db: &Surreal<Any>) -> bool {
    let Ok(dir_str) = std::env::var("OXIDE_FIXTURES_DIR") else {
        return false;
    };
    let dir = std::path::Path::new(dir_str.trim());
    if !dir.is_dir() {
        return false;
    }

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

    let mut loaded_any = false;
    for (file_name, table) in allowed_tables {
        let path = dir.join(file_name);
        if !path.is_file() || !is_table_empty(db, table).await {
            continue;
        }
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        let query = format!("CREATE {} CONTENT $rec;", table);
        for mut rec in items {
            if *table == "users" {
                if let Some(obj) = rec.as_object_mut() {
                    obj.remove("password");
                    obj.insert("password_hash".to_string(), serde_json::Value::Null);
                }
            }
            let _ = db.query(&query).bind(("rec", rec)).await;
        }
        loaded_any = true;
    }
    loaded_any
}

pub async fn seed_enterprise_fixtures(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    let now = Utc::now().to_rfc3339();

    // If production points OXIDE_FIXTURES_DIR to external JSON fixtures (e.g. erpnext-configs/fixtures),
    // load them cleanly and skip fallback demo literals when OXIDE_SKIP_DEMO_SEED=1.
    let loaded_external = try_load_external_fixtures(db).await;
    if loaded_external
        || std::env::var("OXIDE_SKIP_DEMO_SEED")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false)
    {
        return Ok(());
    }

    // 1. Additional Staff & VIP OEM Accounts (Super Admin has NO hardcoded password!)
    let mut non_admin_check = db
        .query("SELECT id FROM users WHERE role != 'super_admin' LIMIT 1;")
        .await?;
    let non_admins: Vec<serde_json::Value> = non_admin_check.take(0).unwrap_or_default();
    if non_admins.is_empty() {
        let staff_and_clients = vec![
            json!({
                "id": "usr-ops-01", "username": "sina.ops", "full_name_fa": "سینا راد (مدیر عملیات)", "full_name_en": "Sina Rad (Operations)",
                "email": "ops@oxide-tech.com", "role": "operations", "department_fa": "تولید و انبار مرکزی", "department_en": "Operations & Stores",
                "employee_code": "OX-OPS-002", "phone": "+989121000002", "phone_verified": true, "custom_permissions": serde_json::Value::Null,
                "password_hash": serde_json::Value::Null, "status": "active", "created_at": now, "last_login_at": serde_json::Value::Null
            }),
            json!({
                "id": "usr-acc-01", "username": "neda.fin", "full_name_fa": "ندا فرهادی (حسابدار ارشد)", "full_name_en": "Neda Farhadi (Senior Accountant)",
                "email": "finance@oxide-tech.com", "role": "accountant", "department_fa": "مالی و بهای تمام‌شده", "department_en": "Finance & Costing",
                "employee_code": "OX-FIN-003", "phone": "+989121000003", "phone_verified": true, "custom_permissions": serde_json::Value::Null,
                "password_hash": serde_json::Value::Null, "status": "active", "created_at": now, "last_login_at": serde_json::Value::Null
            }),
            json!({
                "id": "usr-wrk-01", "username": "ali.smt", "full_name_fa": "علی کریمی (تکنسین SMT)", "full_name_en": "Ali Karimi (SMT Technician)",
                "email": "ali@oxide-tech.com", "role": "worker", "department_fa": "خط مونتاژ SMT و تست", "department_en": "SMT & Test Floor",
                "employee_code": "OX-WRK-011", "phone": "+989121000011", "phone_verified": false, "custom_permissions": serde_json::Value::Null,
                "password_hash": serde_json::Value::Null, "status": "active", "created_at": now, "last_login_at": serde_json::Value::Null
            }),
            json!({
                "id": "usr-vip-01", "username": "pars.machinery", "full_name_fa": "پارس ماشین‌سازی صنعتی (VIP)", "full_name_en": "Pars Industrial Machinery (VIP)",
                "email": "procurement@parsmachinery.ir", "role": "vip_client", "department_fa": "مشتری OEM اولویت‌دار", "department_en": "VIP OEM Partner",
                "employee_code": "VIP-OEM-101", "phone": "+989122000101", "phone_verified": true, "custom_permissions": serde_json::Value::Null,
                "password_hash": serde_json::Value::Null, "status": "active", "created_at": now, "last_login_at": serde_json::Value::Null
            }),
        ];
        for rec in staff_and_clients {
            let _ = db.query("CREATE users CONTENT $rec;").bind(("rec", rec)).await;
        }
    }

    // 2. Hardware Kits (Oxide-Tech Flagship Boards & Power Modules)
    if is_table_empty(db, "kits").await {
        let kits = vec![
            json!({
                "id": "kit-plc-400", "code": "OX-PLC-400-IND", "name_fa": "کنترلر صنعتی Oxide PLC-400 (STM32H7)", "name_en": "Oxide PLC-400 Industrial Controller (STM32H7)",
                "category": "PLC_CONTROLLER", "base_cost_irr": 48_500_000i64, "sale_price_irr": 78_000_000i64, "crc_buffer_pct": 15.0,
                "margin_pct": 38.0, "stock_qty": 42i64, "mts_buffer_target": 50i64, "lead_time_days": 7i64, "spec_summary": "480MHz ARM Cortex-M7 · 16x Isolated DI · 12x Relay DO · RS485/CAN-FD"
            }),
            json!({
                "id": "kit-vfd-15k", "code": "OX-VFD-15K-DRV", "name_fa": "درایو برد قدرت اینورتر ۱۵ کیلووات", "name_en": "15kW Industrial VFD Power Drive Board",
                "category": "POWER_DRIVE", "base_cost_irr": 94_000_000i64, "sale_price_irr": 152_000_000i64, "crc_buffer_pct": 15.0,
                "margin_pct": 40.0, "stock_qty": 18i64, "mts_buffer_target": 25i64, "lead_time_days": 10i64, "spec_summary": "1200V IGBT Gate Driver · Isolated Current Sense · Thermal Trip Protection"
            }),
            json!({
                "id": "kit-hmi-7", "code": "OX-HMI-700-PRO", "name_fa": "ماژول HMI صنعتی ۷ اینچ لمسی", "name_en": "7-Inch Industrial Capacitive HMI Module",
                "category": "HMI_DISPLAY", "base_cost_irr": 61_000_000i64, "sale_price_irr": 98_500_000i64, "crc_buffer_pct": 15.0,
                "margin_pct": 39.0, "stock_qty": 31i64, "mts_buffer_target": 35i64, "lead_time_days": 8i64, "spec_summary": "IPS 1024x600 · Modbus RTU/TCP · IP65 Aluminum Bezel"
            }),
            json!({
                "id": "kit-psu-24v", "code": "OX-PSU-24V-20A", "name_fa": "منبع تغذیه سوئیچینگ ۲۴ ولت ۲۰ آمپر DIN", "name_en": "24V 20A DIN-Rail Industrial SMPS Module",
                "category": "POWER_SUPPLY", "base_cost_irr": 22_000_000i64, "sale_price_irr": 36_500_000i64, "crc_buffer_pct": 15.0,
                "margin_pct": 42.0, "stock_qty": 65i64, "mts_buffer_target": 60i64, "lead_time_days": 5i64, "spec_summary": "93.4% Efficiency · Active PFC · -25°C to +70°C Rated"
            }),
        ];
        for rec in kits {
            let _ = db.query("CREATE kits CONTENT $rec;").bind(("rec", rec)).await;
        }
    }

    // 3. Stores Parts Inventory (Electronic Components)
    if is_table_empty(db, "stores_parts").await {
        let parts = vec![
            json!({
                "id": "prt-mcu-h7", "part_code": "IC-STM32H743VIT6", "name_fa": "میکروکنترلر STM32H743VIT6 (LQFP100)", "name_en": "STM32H743VIT6 ARM Cortex-M7 MCU",
                "category": "SEMICONDUCTOR", "warehouse": "MAIN_STORES", "stock_qty": 320i64, "reserved_qty": 80i64, "incoming_po_qty": 200i64,
                "daily_burn_30d": 14.5, "daily_burn_60d": 12.0, "daily_burn_90d": 11.2, "lead_time_days": 14i64, "pack_size": 100i64,
                "ref_unit_price_irr": 8_200_000i64, "last_buy_unit_irr": 8_200_000i64, "bin_location": "A-01-04", "supplier": "Tehran Silicon Hub"
            }),
            json!({
                "id": "prt-igbt-1200", "part_code": "PWR-IKW40N120H3", "name_fa": "ترانزیستور IGBT 1200V 40A (Infineon)", "name_en": "Infineon IKW40N120H3 1200V 40A IGBT",
                "category": "POWER", "warehouse": "MAIN_STORES", "stock_qty": 110i64, "reserved_qty": 45i64, "incoming_po_qty": 0i64,
                "daily_burn_30d": 8.0, "daily_burn_60d": 7.5, "daily_burn_90d": 6.8, "lead_time_days": 12i64, "pack_size": 100i64,
                "ref_unit_price_irr": 4_600_000i64, "last_buy_unit_irr": 4_950_000i64, "bin_location": "B-02-01", "supplier": "Pars Power Semi"
            }),
            json!({
                "id": "prt-opto-iso", "part_code": "ISO-SI8642BB", "name_fa": "ایزولاتور دیجیتال ۴ کاناله Silicon Labs", "name_en": "Si8642BB 4-Channel Digital Isolator",
                "category": "ISOLATION", "warehouse": "SMT_FEEDER", "stock_qty": 950i64, "reserved_qty": 120i64, "incoming_po_qty": 500i64,
                "daily_burn_30d": 22.0, "daily_burn_60d": 20.5, "daily_burn_90d": 18.0, "lead_time_days": 10i64, "pack_size": 250i64,
                "ref_unit_price_irr": 1_350_000i64, "last_buy_unit_irr": 1_280_000i64, "bin_location": "C-04-02", "supplier": "Arya Elec Supply"
            }),
            json!({
                "id": "prt-pcb-4l", "part_code": "PCB-PLC400-REV4", "name_fa": "برد مدار چاپی ۴ لایه ENIG (PLC-400)", "name_en": "4-Layer ENIG Industrial PCB (PLC-400 Rev4)",
                "category": "PCB", "warehouse": "MAIN_STORES", "stock_qty": 85i64, "reserved_qty": 30i64, "incoming_po_qty": 100i64,
                "daily_burn_30d": 5.5, "daily_burn_60d": 5.0, "daily_burn_90d": 4.8, "lead_time_days": 11i64, "pack_size": 100i64,
                "ref_unit_price_irr": 6_400_000i64, "last_buy_unit_irr": 6_400_000i64, "bin_location": "P-01-01", "supplier": "Madar Gostar PCB"
            }),
            json!({
                "id": "prt-cap-450v", "part_code": "CAP-470UF-450V", "name_fa": "خازن الکترولیتی صنعتی ۴۷۰ میکرو ۴۵۰ ولت", "name_en": "470uF 450V 105C Industrial Electrolytic Cap",
                "category": "PASSIVE", "warehouse": "MAIN_STORES", "stock_qty": 160i64, "reserved_qty": 40i64, "incoming_po_qty": 0i64,
                "daily_burn_30d": 9.5, "daily_burn_60d": 9.0, "daily_burn_90d": 8.2, "lead_time_days": 9i64, "pack_size": 100i64,
                "ref_unit_price_irr": 1_900_000i64, "last_buy_unit_irr": 1_900_000i64, "bin_location": "D-03-07", "supplier": "Alborz Passives"
            }),
        ];
        for rec in parts {
            let _ = db.query("CREATE stores_parts CONTENT $rec;").bind(("rec", rec)).await;
        }
    }

    // 4. BOM Revisions & Items
    if is_table_empty(db, "bom_revisions").await {
        let _ = db.query("CREATE bom_revisions CONTENT $rec;").bind(("rec", json!({
            "id": "bom-plc400-r4", "kit_id": "kit-plc-400", "revision": "Rev 4.2", "source": "Altium Designer 24",
            "status": "ACTIVE", "line_count": 3i64, "created_at": now
        }))).await;
        for item in [
            json!({"id": "bi-1", "revision_id": "bom-plc400-r4", "designator": "U1", "part_code": "IC-STM32H743VIT6", "qty_per_board": 1i64, "scrap_pct": 1.5, "matched": true}),
            json!({"id": "bi-2", "revision_id": "bom-plc400-r4", "designator": "U4,U5", "part_code": "ISO-SI8642BB", "qty_per_board": 2i64, "scrap_pct": 2.0, "matched": true}),
            json!({"id": "bi-3", "revision_id": "bom-plc400-r4", "designator": "PCB1", "part_code": "PCB-PLC400-REV4", "qty_per_board": 1i64, "scrap_pct": 1.0, "matched": true}),
        ] {
            let _ = db.query("CREATE bom_items CONTENT $rec;").bind(("rec", item)).await;
        }
    }

    // 5. Macro Indices, Price Proposals, Historical Costs (1400-1405), Scrap & Worker Metrics
    if is_table_empty(db, "macro_indices").await {
        for idx in [
            json!({"code": "USD_FREE", "name_fa": "نرخ ارز آزاد (دلار)", "name_en": "Free Market USD/IRR", "base_value": 580_000.0, "current_value": 645_000.0, "unit": "IRR", "updated_at": now}),
            json!({"code": "GOLD_18K", "name_fa": "طلای ۱۸ عیار (پوشش ریسک تورم)", "name_en": "18K Gold Gram Index (Inflation Hedge)", "base_value": 36_000_000.0, "current_value": 42_500_000.0, "unit": "IRR/g", "updated_at": now}),
            json!({"code": "COPPER_LME", "name_fa": "مس جهانی LME (برد ۴ لایه)", "name_en": "LME Copper Ton (PCB Laminate)", "base_value": 8_600.0, "current_value": 9_420.0, "unit": "USD/t", "updated_at": now}),
        ] {
            let _ = db.query("CREATE macro_indices CONTENT $rec;").bind(("rec", idx)).await;
        }
    }

    if is_table_empty(db, "price_proposals").await {
        let _ = db.query("CREATE price_proposals CONTENT $rec;").bind(("rec", json!({
            "id": "prop-vfd-01", "kit_id": "kit-vfd-15k", "kit_name": "OX-VFD-15K-DRV",
            "trigger_reason": "IGBT IKW40N120H3 purchase exceeded reference (+7.6%) + USD index drift",
            "old_price_irr": 152_000_000i64, "proposed_price_irr": 168_500_000i64, "crc_buffer_pct": 15.0,
            "status": "PENDING", "created_by": "Asymmetric Pricing Engine", "created_at": now
        }))).await;
    }

    if is_table_empty(db, "historical_board_costs").await {
        for row in [
            json!({"id": "hbc-1400", "year_jalali": "1400", "avg_board_cost_irr": 18_200_000i64, "avg_sale_price_irr": 29_500_000i64, "margin_pct": 38.3}),
            json!({"id": "hbc-1401", "year_jalali": "1401", "avg_board_cost_irr": 26_400_000i64, "avg_sale_price_irr": 42_000_000i64, "margin_pct": 37.1}),
            json!({"id": "hbc-1402", "year_jalali": "1402", "avg_board_cost_irr": 34_800_000i64, "avg_sale_price_irr": 56_500_000i64, "margin_pct": 38.4}),
            json!({"id": "hbc-1403", "year_jalali": "1403", "avg_board_cost_irr": 43_100_000i64, "avg_sale_price_irr": 70_000_000i64, "margin_pct": 38.4}),
            json!({"id": "hbc-1404", "year_jalali": "1404", "avg_board_cost_irr": 48_500_000i64, "avg_sale_price_irr": 78_000_000i64, "margin_pct": 37.8}),
            json!({"id": "hbc-1405", "year_jalali": "1405", "avg_board_cost_irr": 53_200_000i64, "avg_sale_price_irr": 86_500_000i64, "margin_pct": 38.5}),
        ] {
            let _ = db.query("CREATE historical_board_costs CONTENT $rec;").bind(("rec", row)).await;
        }
    }

    if is_table_empty(db, "monthly_scrap_metrics").await {
        for row in [
            json!({"id": "scr-1", "month": "1404-10", "boards_built": 140i64, "scrap_count": 3i64, "scrap_pct": 2.14, "scrap_cost_irr": 12_400_000i64}),
            json!({"id": "scr-2", "month": "1404-11", "boards_built": 162i64, "scrap_count": 2i64, "scrap_pct": 1.23, "scrap_cost_irr": 8_100_000i64}),
            json!({"id": "scr-3", "month": "1404-12", "boards_built": 185i64, "scrap_count": 2i64, "scrap_pct": 1.08, "scrap_cost_irr": 7_900_000i64}),
        ] {
            let _ = db.query("CREATE monthly_scrap_metrics CONTENT $rec;").bind(("rec", row)).await;
        }
    }

    if is_table_empty(db, "worker_metrics").await {
        for row in [
            json!({"worker_id": "usr-wrk-01", "worker_name_fa": "علی کریمی", "worker_name_en": "Ali Karimi", "boards_completed": 84i64, "strikes": 1i64, "earned_piecework_irr": 142_000_000i64, "penalties_irr": 0i64, "advance_debt_irr": 15_000_000i64}),
            json!({"worker_id": "usr-wrk-02", "worker_name_fa": "مهدی صادقی", "worker_name_en": "Mehdi Sadeghi", "boards_completed": 69i64, "strikes": 3i64, "earned_piecework_irr": 118_500_000i64, "penalties_irr": 0i64, "advance_debt_irr": 0i64}),
        ] {
            let _ = db.query("CREATE worker_metrics CONTENT $rec;").bind(("rec", row)).await;
        }
    }

    // 6. Production Orders, MES Lots, Routing Steps, Andon Alerts, Workorders, SOPs, RMAs
    if is_table_empty(db, "production_orders").await {
        for ord in [
            json!({
                "id": "ORD-1405-001", "kit_id": "kit-plc-400", "kit_name": "OX-PLC-400-IND", "qty": 25i64, "unit_price_irr": 78_000_000i64,
                "total_irr": 1_950_000_000i64, "deposit_required_irr": 975_000_000i64, "deposit_verified": true, "balance_verified": false,
                "client_user_id": "usr-vip-01", "client_name": "پارس ماشین‌سازی صنعتی", "status": "IN_PRODUCTION",
                "sla_deadline": now, "created_at": now
            }),
            json!({
                "id": "ORD-1405-002", "kit_id": "kit-vfd-15k", "kit_name": "OX-VFD-15K-DRV", "qty": 10i64, "unit_price_irr": 152_000_000i64,
                "total_irr": 1_520_000_000i64, "deposit_required_irr": 760_000_000i64, "deposit_verified": false, "balance_verified": false,
                "client_user_id": "usr-vip-01", "client_name": "فولاد ابزار خراسان", "status": "AWAITING_DEPOSIT",
                "sla_deadline": now, "created_at": now
            }),
        ] {
            let _ = db.query("CREATE production_orders CONTENT $rec;").bind(("rec", ord)).await;
        }
    }

    if is_table_empty(db, "mes_lots").await {
        let _ = db.query("CREATE mes_lots CONTENT $rec;").bind(("rec", json!({
            "id": "LOT-2026-041", "order_id": "ORD-1405-001", "kit_id": "kit-plc-400", "kit_code": "OX-PLC-400-IND",
            "qty": 25i64, "current_stage": "SMT_REFLOW", "bom_verified": true, "status": "ACTIVE", "created_at": now
        }))).await;
        for (idx, (stage, status)) in [
            ("KITTING", "DONE"),
            ("SMT_REFLOW", "IN_PROGRESS"),
            ("THT_WAVE", "PENDING"),
            ("ICT_TEST_JIG", "PENDING"),
            ("BURN_IN_QA", "PENDING"),
        ].iter().enumerate() {
            let _ = db.query("CREATE mes_routing_steps CONTENT $rec;").bind(("rec", json!({
                "id": format!("STEP-041-{}", idx + 1), "lot_id": "LOT-2026-041", "sequence": (idx + 1) as i64,
                "stage": stage, "status": status, "operator": "Ali Karimi", "updated_at": now
            }))).await;
        }
    }

    if is_table_empty(db, "mes_andon_alerts").await {
        let _ = db.query("CREATE mes_andon_alerts CONTENT $rec;").bind(("rec", json!({
            "id": "ANDON-001", "station": "SMT Pick & Place #2", "severity": "WARNING",
            "message_fa": "کاهش فشار وکیوم نازل شماره ۳ — نیاز به کالیبراسیون", "message_en": "Nozzle #3 vacuum pressure drop — calibration requested",
            "status": "OPEN", "raised_by": "Ali Karimi", "created_at": now, "resolved_at": serde_json::Value::Null
        }))).await;
    }

    if is_table_empty(db, "workorders").await {
        let _ = db.query("CREATE workorders CONTENT $rec;").bind(("rec", json!({
            "id": "WO-400-11", "lot_id": "LOT-2026-041", "kit_code": "OX-PLC-400-IND", "assigned_to": "usr-wrk-01",
            "worker_name": "Ali Karimi", "stage": "SMT_REFLOW", "qty_target": 25i64, "qty_done": 14i64,
            "elapsed_sec": 7420i64, "status": "IN_PROGRESS", "updated_at": now
        }))).await;
    }

    if is_table_empty(db, "sops").await {
        for sop in [
            json!({"id": "SOP-SMT-01", "code": "SOP-SMT-001", "title_fa": "پروفایل دمایی ریفلو بدون سرب SAC305", "title_en": "Lead-Free SAC305 Reflow Thermal Profile", "category": "SMT", "revision": "v3.1", "steps": "Preheat 150C (90s) -> Soak 180C (60s) -> Peak 245C (45s) -> Cool <3C/s", "updated_at": now}),
            json!({"id": "SOP-TST-02", "code": "SOP-TST-002", "title_fa": "تست ایزولاسیون ۲۵۰۰ ولت برد قدرت VFD", "title_en": "2500V Hi-Pot Isolation Test for VFD Drive", "category": "QA_TEST", "revision": "v2.4", "steps": "Verify DC bus discharge -> Apply 2500VAC 60s -> Leakage < 1.5mA -> Log serial", "updated_at": now}),
        ] {
            let _ = db.query("CREATE sops CONTENT $rec;").bind(("rec", sop)).await;
        }
    }

    if is_table_empty(db, "rma_repairs").await {
        let _ = db.query("CREATE rma_repairs CONTENT $rec;").bind(("rec", json!({
            "id": "RMA-1405-09", "serial_no": "SN-PLC400-8831", "client_name": "پارس ماشین‌سازی صنعتی",
            "kit_code": "OX-PLC-400-IND", "fault_desc": "RS485 transceiver ESD surge damage on field bus",
            "status": "DIAGNOSING", "warranty": true, "created_at": now
        }))).await;
    }

    // 7. Accounting v2 Wallets, Sayadi Checks & Invoices
    if is_table_empty(db, "bank_petty_wallets").await {
        for w in [
            json!({"id": "wal-mellat-01", "name_fa": "حساب جاری بانک ملت (اصلی)", "name_en": "Bank Mellat Corporate Checking", "wallet_type": "BANK", "account_code": "1010", "balance_irr": 4_850_000_000i64, "iban": "IR120120000000004422110099", "updated_at": now}),
            json!({"id": "wal-petty-01", "name_fa": "تنخواه کارگاه و خریدهای فوری", "name_en": "Workshop Petty Cash Wallet", "wallet_type": "PETTY_CASH", "account_code": "1300", "balance_irr": 240_000_000i64, "iban": "", "updated_at": now}),
        ] {
            let _ = db.query("CREATE bank_petty_wallets CONTENT $rec;").bind(("rec", w)).await;
        }
    }

    if is_table_empty(db, "sayadi_checks").await {
        for chk in [
            json!({"id": "CHK-SAY-901", "sayadi_id": "4928173645102938", "direction": "RECEIVABLE", "party_name": "پارس ماشین‌سازی صنعتی", "bank_name": "بانک ملت", "amount_irr": 975_000_000i64, "due_date": "1405-02-15", "status": "REGISTERED", "created_at": now}),
            json!({"id": "CHK-SAY-902", "sayadi_id": "8817263549102847", "direction": "PAYABLE", "party_name": "مدار گستر PCB", "bank_name": "بانک سامان", "amount_irr": 420_000_000i64, "due_date": "1405-02-28", "status": "IN_SAFE", "created_at": now}),
        ] {
            let _ = db.query("CREATE sayadi_checks CONTENT $rec;").bind(("rec", chk)).await;
        }
    }

    if is_table_empty(db, "invoices").await {
        let _ = db.query("CREATE invoices CONTENT $rec;").bind(("rec", json!({
            "id": "INV-1405-001", "order_id": "ORD-1405-001", "party_name": "پارس ماشین‌سازی صنعتی",
            "subtotal_irr": 1_950_000_000i64, "tax_pct": 0.0, "total_irr": 1_950_000_000i64,
            "paid_irr": 975_000_000i64, "status": "PARTIALLY_PAID", "created_at": now
        }))).await;
    }

    // 8. CRM v2 360° Factory Accounts, Contacts, Machine Fleet, Samples, Quotes & Leads
    if is_table_empty(db, "crm_accounts").await {
        for acc in [
            json!({"id": "CRM-ACC-01", "name_fa": "پارس ماشین‌سازی صنعتی", "name_en": "Pars Industrial Machinery Co.", "city": "Tehran", "tier": "VIP_OEM", "health_score": 92i64, "annual_potential_irr": 24_000_000_000i64, "reorder_cycle_days": 30i64, "last_order_days_ago": 24i64, "status": "ACTIVE", "created_at": now}),
            json!({"id": "CRM-ACC-02", "name_fa": "فولاد ابزار خراسان", "name_en": "Khorasan Steel Tooling", "city": "Mashhad", "tier": "VIP_OEM", "health_score": 78i64, "annual_potential_irr": 18_500_000_000i64, "reorder_cycle_days": 45i64, "last_order_days_ago": 41i64, "status": "ACTIVE", "created_at": now}),
            json!({"id": "CRM-ACC-03", "name_fa": "اتوماسیون زاگرس اصفهان", "name_en": "Zagros Industrial Automation", "city": "Isfahan", "tier": "STRATEGIC", "health_score": 85i64, "annual_potential_irr": 12_000_000_000i64, "reorder_cycle_days": 60i64, "last_order_days_ago": 18i64, "status": "ACTIVE", "created_at": now}),
        ] {
            let _ = db.query("CREATE crm_accounts CONTENT $rec;").bind(("rec", acc)).await;
        }
        let _ = db.query("CREATE crm_contacts CONTENT $rec;").bind(("rec", json!({
            "id": "CNT-01", "account_id": "CRM-ACC-01", "full_name": "Eng. Reza Ahmadi", "title": "Head of R&D", "phone": "+989122000101", "email": "ahmadi@parsmachinery.ir", "is_primary": true
        }))).await;
        let _ = db.query("CREATE crm_machine_fleet CONTENT $rec;").bind(("rec", json!({
            "id": "FLT-01", "account_id": "CRM-ACC-01", "machine_model": "CNC Hydraulic Press 400T", "units_count": 14i64, "controller_board": "OX-PLC-400-IND", "notes": "Standardized on Oxide PLC-400 Rev4"
        }))).await;
        let _ = db.query("CREATE crm_samples CONTENT $rec;").bind(("rec", json!({
            "id": "SMP-01", "account_id": "CRM-ACC-02", "kit_code": "OX-VFD-15K-DRV", "qty": 2i64, "status": "FIELD_TRIAL", "shipped_at": now
        }))).await;
        let _ = db.query("CREATE crm_quotes CONTENT $rec;").bind(("rec", json!({
            "id": "QT-1405-07", "account_id": "CRM-ACC-03", "kit_id": "kit-hmi-7", "kit_code": "OX-HMI-700-PRO", "qty": 15i64,
            "unit_price_irr": 96_000_000i64, "total_irr": 1_440_000_000i64, "status": "SENT", "created_at": now
        }))).await;
    }

    if is_table_empty(db, "crm_leads").await {
        for lead in [
            json!({"id": "LEAD-01", "company_name": "تجهیزات بسته‌بندی البرز", "contact_name": "مهندس حسینی", "phone": "+989123334455", "stage": "TECHNICAL_EVAL", "estimated_value_irr": 3_200_000_000i64, "kit_interest": "OX-PLC-400-IND", "updated_at": now}),
            json!({"id": "LEAD-02", "company_name": "آسانسور و پله‌برقی سپاهان", "contact_name": "مهندس کاظمی", "phone": "+989131112233", "stage": "PROPOSAL", "estimated_value_irr": 5_400_000_000i64, "kit_interest": "OX-VFD-15K-DRV", "updated_at": now}),
        ] {
            let _ = db.query("CREATE crm_leads CONTENT $rec;").bind(("rec", lead)).await;
        }
    }

    // 9. Logistics Shipments, Supplier RFQs, R&D Projects, Calibrations, To-Dos, CMS, Telemetry
    if is_table_empty(db, "shipments").await {
        let _ = db.query("CREATE shipments CONTENT $rec;").bind(("rec", json!({
            "id": "SHP-1405-12", "order_id": "ORD-1405-001", "carrier": "Tipax Industrial Freight", "tracking_code": "TPX-88492011",
            "destination": "Tehran — Shamsabad Industrial Town", "status": "IN_TRANSIT", "updated_at": now
        }))).await;
    }

    if is_table_empty(db, "supplier_rfqs").await {
        let _ = db.query("CREATE supplier_rfqs CONTENT $rec;").bind(("rec", json!({
            "id": "RFQ-1405-04", "part_code": "PWR-IKW40N120H3", "qty": 300i64, "supplier_name": "Pars Power Semi",
            "target_unit_irr": 4_550_000i64, "quoted_unit_irr": serde_json::Value::Null, "magic_token": "oxrfq_demo_9f8a7b6c5d4e",
            "status": "OPEN", "created_at": now
        }))).await;
    }

    if is_table_empty(db, "projects").await {
        let _ = db.query("CREATE projects CONTENT $rec;").bind(("rec", json!({
            "id": "PRJ-RD-01", "code": "RD-CANFD-GW", "title_fa": "طراحی گیت‌وی CAN-FD به اترنت صنعتی", "title_en": "Industrial CAN-FD to Ethernet Gateway R&D",
            "lead_engineer": "Fateh Barghasa", "stage": "PROTOTYPE_EVT", "progress_pct": 68i64, "created_at": now
        }))).await;
        let _ = db.query("CREATE project_tasks CONTENT $rec;").bind(("rec", json!({
            "id": "TSK-01", "project_id": "PRJ-RD-01", "title": "Complete 4-layer EMI layout & Gerber export", "assignee": "Sina Rad", "status": "IN_PROGRESS", "updated_at": now
        }))).await;
    }

    if is_table_empty(db, "equipment_calibrations").await {
        for eq in [
            json!({"id": "CAL-OSC-01", "asset_code": "LAB-OSC-500M", "name_fa": "اسیلوسکوپ دیجیتال ۵۰۰ مگاهرتز ۴ کاناله", "name_en": "500MHz 4-Ch Digital Storage Oscilloscope", "status": "VALID", "last_calibrated": "1404-09-10", "next_due": "1405-09-10"}),
            json!({"id": "CAL-HIPOT-02", "asset_code": "QA-HIPOT-5KV", "name_fa": "تستر عایق ولتاژ بالا ۵ کیلوولت", "name_en": "5kV Dielectric Hi-Pot Insulation Tester", "status": "DUE_SOON", "last_calibrated": "1404-02-01", "next_due": "1405-02-01"}),
        ] {
            let _ = db.query("CREATE equipment_calibrations CONTENT $rec;").bind(("rec", eq)).await;
        }
    }

    if is_table_empty(db, "todos").await {
        let _ = db.query("CREATE todos CONTENT $rec;").bind(("rec", json!({
            "id": "TODO-01", "title": "Approve VFD-15K +15% CRC price proposal before Q2 batch", "priority": "HIGH", "owner": "usr-fateh-01", "done": false, "created_at": now
        }))).await;
    }

    if is_table_empty(db, "cms_entries").await {
        for entry in [
            json!({"id": "CMS-01", "slug": "oxide-plc-400-rev4-launch", "title_fa": "معرفی نسل چهارم کنترلر صنعتی Oxide PLC-400", "title_en": "Introducing Oxide PLC-400 Rev4 Industrial Controller", "summary_fa": "معماری ARM Cortex-M7 با ایزولاسیون گالوانیک ۲۵۰۰ ولت برای خطوط تولید سنگین.", "summary_en": "ARM Cortex-M7 architecture with 2500V galvanic isolation engineered for heavy industrial floors.", "category": "HARDWARE", "status": "PUBLISHED", "updated_at": now}),
            json!({"id": "CMS-02", "slug": "zero-downtime-smt-traceability", "title_fa": "ردیابی کامل بچ‌های SMT و تست خودکار جیگ", "title_en": "End-to-End SMT Lot Traceability & Automated Test Jigs", "summary_fa": "ثبت ۱۰۰٪ تست‌های ICT و Burn-in هر برد پیش از ارسال برای مشتریان OEM.", "summary_en": "100% automated ICT and burn-in telemetry logged per serialized board prior to OEM shipment.", "category": "ENGINEERING", "status": "PUBLISHED", "updated_at": now}),
        ] {
            let _ = db.query("CREATE cms_entries CONTENT $rec;").bind(("rec", entry)).await;
        }
    }

    if is_table_empty(db, "hardware_telemetry").await {
        for (idx, (v, a, t)) in [(24.1_f64, 14.2_f64, 41.5_f64), (24.0_f64, 15.8_f64, 43.2_f64), (23.9_f64, 17.4_f64, 46.0_f64)].iter().enumerate() {
            let _ = db.query("CREATE hardware_telemetry CONTENT $rec;").bind(("rec", json!({
                "id": format!("TEL-SEED-{}", idx + 1), "device_id": "OX-JIG-BURN01", "voltage_v": v, "current_a": a,
                "power_w": (v * a * 10.0).round() / 10.0, "temp_c": t, "efficiency_pct": 93.2, "status": "NOMINAL", "recorded_at": now
            }))).await;
        }
    }

    Ok(())
}

pub async fn seed_defaults(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    let now = Utc::now().to_rfc3339();

    let default_settings: &[(&str, &str, &str, &str, &str, &str)] = &[
        ("require_sms_verification", "false", "boolean", "AUTH", "تایید پیامکی (اختیاری — پیش‌فرض تایید توسط مدیر)", "SMS OTP Verification (Optional — Admin-verified by default)"),
        ("allow_webauthn_biometrics", "true", "boolean", "AUTH", "فعال‌سازی ورود بیومتریک / Passkey", "Allow WebAuthn Biometric Passkey Login"),
        ("session_ttl_hours", "12", "number", "AUTH", "مدت اعتبار نشست کاربری (ساعت)", "User Session TTL (Hours)"),
        ("max_login_attempts", "5", "number", "AUTH", "حداکثر تلاش ناموفق ورود", "Max Failed Login Attempts"),
        ("monthly_mts_buffer_target", "100", "number", "MANUFACTURING", "هدف بافر ماهانه Sub-Assembly", "Monthly MTS Sub-Assembly Buffer Target"),
        ("quality_strike_limit", "3", "number", "MANUFACTURING", "آستانه جریمه کیفیت (قانون ۳ اخطار)", "Quality Strike Penalty Threshold (3-Strike Rule)"),
        ("strike_penalty_rate_irr", "150000", "number", "MANUFACTURING", "نرخ جریمه اخطار سوم (ریال)", "3rd-Strike Quality Penalty Rate (IRR)"),
        ("default_prepayment_pct", "50", "number", "SALES", "درصد پیش‌پرداخت سفارش OEM (%)", "Default OEM Order Prepayment (%)"),
        ("prepayment_deadline_days", "5", "number", "SALES", "مهلت واریز پیش‌پرداخت (روز)", "Prepayment Deadline (Days)"),
        ("delivery_grace_hold_days", "10", "number", "SALES", "مهلت تسویه و تحویل (روز)", "Delivery Hold Grace Window (Days)"),
        ("default_tax_pct", "0", "number", "SALES", "نرخ مالیات ارزش‌افزوده پیش‌فرض (%)", "Default Invoice Tax / VAT Rate (%)"),
        ("default_inflation_buffer_pct", "15", "number", "PRICING", "حاشیه اطمینان تورم (%)", "Default Macro Inflation Buffer (%)"),
        ("default_currency_display", "TOMAN", "string", "PRICING", "واحد نمایش پیش‌فرض مبالغ", "Default Currency Display (TOMAN / IRR)"),
    ];

    for (key, value, value_type, category, label_fa, label_en) in default_settings {
        let mut check = db
            .query("SELECT key FROM system_settings WHERE key = $key LIMIT 1;")
            .bind(("key", (*key).to_string()))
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
                .bind(("key", (*key).to_string()))
                .bind(("value", (*value).to_string()))
                .bind(("value_type", (*value_type).to_string()))
                .bind(("category", (*category).to_string()))
                .bind(("label_fa", (*label_fa).to_string()))
                .bind(("label_en", (*label_en).to_string()))
                .bind(("now", now.clone()))
                .await;
        }
    }

    // Seed initial Super Admin record for first-run claim (no hardcoded plaintext password)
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

    // Seed core double-entry Chart of Accounts if empty
    let mut acc_check = db.query("SELECT code FROM accounts LIMIT 1;").await?;
    let accs: Vec<serde_json::Value> = acc_check.take(0)?;
    if accs.is_empty() {
        for (code, name_fa, name_en, account_type) in [
            ("1010", "بانک ملت (حساب اصلی)", "Bank Mellat (Primary)", "ASSET"),
            ("1110", "حساب‌های دریافتنی OEM", "OEM Accounts Receivable", "ASSET"),
            ("1200", "موجودی انبار قطعات و برد", "Inventory (Stores & WIP)", "ASSET"),
            ("1300", "مساعده و تنخواه پرسنل", "Worker Advances & Receivables", "ASSET"),
            ("2010", "پیش‌دریافت مشتریان VIP", "VIP Client Prepayments", "LIABILITY"),
            ("4010", "درآمد فروش برد و کیت صنعتی", "Industrial Board Sales Revenue", "REVENUE"),
            ("4300", "سود حاشیه تدارکات (GL 4300)", "Procurement Profit Margin (GL 4300)", "REVENUE"),
            ("5010", "بهای تمام‌شده قطعات و مونتاژ", "COGS & Assembly Labor", "EXPENSE"),
        ] {
            let _ = db
                .query(
                    "CREATE accounts CONTENT {
                        code: $code, name_fa: $name_fa, name_en: $name_en,
                        account_type: $account_type, is_active: true
                    };",
                )
                .bind(("code", code.to_string()))
                .bind(("name_fa", name_fa.to_string()))
                .bind(("name_en", name_en.to_string()))
                .bind(("account_type", account_type.to_string()))
                .await;
        }
    }

    Ok(())
}
