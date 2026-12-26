use chrono::Utc;
use std::path::{Path, PathBuf};
use surrealdb::Surreal;
use surrealdb::engine::any::Any;

pub async fn define_full_schema(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    crate::migrations::run_pending_migrations(db).await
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

async fn is_table_empty(db: &Surreal<Any>, table: &str) -> Result<bool, surrealdb::Error> {
    let q = format!("SELECT id FROM {table} LIMIT 1;");
    let mut res = db.query(&q).await?.check()?;
    let rows: Vec<serde_json::Value> = res.take(0)?;
    Ok(rows.is_empty())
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
                db.query("CREATE system_settings CONTENT $rec;")
                    .bind(("rec", rec))
                    .await?
                    .check()?;
            }
        }
    } else {
        for (key, value, value_type, category, label_fa, label_en) in [
            (
                "require_sms_verification",
                "false",
                "boolean",
                "AUTH",
                "تایید پیامکی",
                "SMS OTP Verification",
            ),
            (
                "allow_webauthn_biometrics",
                "true",
                "boolean",
                "AUTH",
                "ورود بیومتریک",
                "Allow WebAuthn Biometrics",
            ),
            (
                "session_ttl_hours",
                "12",
                "number",
                "AUTH",
                "مدت اعتبار نشست",
                "Session TTL (Hours)",
            ),
            (
                "max_login_attempts",
                "10",
                "number",
                "AUTH",
                "حداکثر تلاش ناموفق",
                "Max Failed Login Attempts",
            ),
            (
                "prepayment_deadline_days",
                "5",
                "number",
                "SALES",
                "مهلت پیش‌پرداخت",
                "Prepayment Deadline (Business Days)",
            ),
            (
                "delivery_grace_hold_days",
                "10",
                "number",
                "SALES",
                "مهلت تسویه تحویل",
                "Delivery Hold Grace Window (Days)",
            ),
            (
                "default_inflation_buffer_pct",
                "15",
                "number",
                "PRICING",
                "حاشیه اطمینان تورم",
                "Default Macro Inflation Buffer (%)",
            ),
        ] {
            let mut check = db
                .query("SELECT key FROM system_settings WHERE key = $key LIMIT 1;")
                .bind(("key", key.to_string()))
                .await?;
            let existing: Vec<serde_json::Value> = check.take(0)?;
            if existing.is_empty() {
                db.query(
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
                .await?
                .check()?;
            }
        }
    }

    // Seed initial password-less Super Admin record for first-run claim.
    let mut admin_check = db
        .query("SELECT id FROM users WHERE role = 'super_admin' LIMIT 1;")
        .await?;
    let admins: Vec<serde_json::Value> = admin_check.take(0)?;
    if admins.is_empty() {
        db.query("CREATE users CONTENT { id: 'usr-fateh-01', username: 'fateh', full_name_fa: 'فاتح برق‌آسا', full_name_en: 'Fateh Barghasa', email: 'fateh@oxide-tech.com', role: 'super_admin', department_fa: 'مدیریت کل و معماری سیستم', department_en: 'Executive & Architecture', employee_code: 'OX-ADM-001', phone: NONE, phone_verified: false, phone_verified_by: NONE, custom_permissions: NONE, password_hash: NONE, status: 'active', created_at: $now, last_login_at: NONE };")
            .bind(("now", now.clone()))
            .await?
            .check()?;
    }

    if is_table_empty(db, "accounts").await?
        && let Some(dir) = fixtures_dir.as_deref()
        && let Some(items) = read_json_array(dir, "accounts.json")
    {
        for rec in items {
            db.query("CREATE accounts CONTENT $rec;")
                .bind(("rec", rec))
                .await?
                .check()?;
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
        ("warehouses.json", "warehouses"),
        ("workstations.json", "workstations"),
        ("operations.json", "operations"),
        ("suppliers.json", "suppliers"),
        ("quality_checklists.json", "quality_checklists"),
        ("users.json", "users"),
    ];

    for (file_name, table) in allowed_tables {
        let can_load = if *table == "users" {
            let mut res = db
                .query("SELECT id FROM users WHERE role != 'super_admin' LIMIT 1;")
                .await?;
            let rows: Vec<serde_json::Value> = res.take(0)?;
            rows.is_empty()
        } else {
            is_table_empty(db, table).await?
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
            db.query(&query).bind(("rec", rec)).await?.check()?;
        }
    }

    Ok(())
}
