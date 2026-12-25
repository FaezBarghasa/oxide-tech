pub mod migrations;
pub mod seed;
pub mod models;

pub use models::*;

use std::path::PathBuf;
use std::sync::Arc;
use surrealdb::engine::any::{self, Any};
use surrealdb::opt::auth::Root;
use surrealdb::Surreal;
use tracing::info;

#[derive(Debug, Clone)]
pub struct DbConfig {
    pub url: String,
    pub namespace: String,
    pub database: String,
    pub user: Option<String>,
    pub pass: Option<String>,
    pub cache_mb: u64,
    pub memtable_mb: u64,
    pub fixtures_dir: Option<PathBuf>,
}

impl Default for DbConfig {
    fn default() -> Self {
        Self {
            url: std::env::var("SURREALDB_URL")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "surrealkv://data/oxide-os.surrealkv".to_string()),
            namespace: std::env::var("SURREALDB_NS")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "oxide".to_string()),
            database: std::env::var("SURREALDB_DB")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "erp".to_string()),
            user: std::env::var("SURREALDB_USER")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            pass: std::env::var("SURREALDB_PASS")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            cache_mb: std::env::var("SURREALDB_CACHE_MB")
                .ok()
                .and_then(|s| s.trim().parse::<u64>().ok())
                .filter(|&v| v > 0)
                .unwrap_or(128),
            memtable_mb: std::env::var("SURREALDB_MEMTABLE_MB")
                .ok()
                .and_then(|s| s.trim().parse::<u64>().ok())
                .filter(|&v| v > 0)
                .unwrap_or(64),
            fixtures_dir: None,
        }
    }
}

/// Embedded SurrealDB 4.1.5 handle shared in-process across all services.
/// Zero external DB server required.
#[derive(Clone)]
pub struct OxideDb {
    pub inner: Surreal<Any>,
    pub config: Arc<DbConfig>,
}

impl OxideDb {
    pub async fn connect(config: DbConfig) -> Result<Self, surrealdb::Error> {
        let db = any::connect(&config.url).await?;

        if let (Some(user), Some(pass)) = (&config.user, &config.pass) {
            db.signin(Root {
                username: user.clone(),
                password: pass.clone(),
            })
            .await?;
        }

        db.use_ns(&config.namespace)
            .use_db(&config.database)
            .await?;

        define_core_schema(&db).await?;
        seed::define_full_schema(&db).await?;
        migrations::run_pending_migrations(&db).await?;
        seed::seed_defaults(&db).await?;
        seed::seed_enterprise_fixtures(&db).await?;

        info!(
            "OxideDb ready (ns={} db={} url={} cache_mb={} memtable_mb={})",
            config.namespace, config.database, config.url, config.cache_mb, config.memtable_mb
        );

        Ok(Self {
            inner: db,
            config: Arc::new(config),
        })
    }

    /// Opens an isolated in-memory SurrealDB instance (ideal for unit & integration tests).
    pub async fn connect_memory() -> Result<Self, surrealdb::Error> {
        Self::connect(DbConfig {
            url: "mem://".to_string(),
            namespace: "oxide_test".to_string(),
            database: "erp_test".to_string(),
            user: None,
            pass: None,
            cache_mb: 32,
            memtable_mb: 16,
            fixtures_dir: None,
        })
        .await
    }

    pub async fn is_healthy(&self) -> bool {
        self.inner.query("RETURN true;").await.is_ok()
    }
}

async fn define_core_schema(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    db.query(
        r#"
        DEFINE TABLE IF NOT EXISTS users SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_users_id ON users FIELDS id UNIQUE;
        DEFINE INDEX IF NOT EXISTS idx_users_username ON users FIELDS username UNIQUE;
        DEFINE INDEX IF NOT EXISTS idx_users_email ON users FIELDS email;
        DEFINE INDEX IF NOT EXISTS idx_users_role ON users FIELDS role;
        DEFINE TABLE IF NOT EXISTS sessions SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_sessions_hash ON sessions FIELDS token_hash UNIQUE;
        DEFINE INDEX IF NOT EXISTS idx_sessions_user ON sessions FIELDS user_id;
        DEFINE TABLE IF NOT EXISTS system_settings SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_settings_key ON system_settings FIELDS key UNIQUE;
        DEFINE TABLE IF NOT EXISTS audit_logs SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs FIELDS timestamp;
        DEFINE TABLE IF NOT EXISTS kits SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_kits_id ON kits FIELDS id UNIQUE;
        DEFINE INDEX IF NOT EXISTS idx_kits_code ON kits FIELDS code;
        DEFINE TABLE IF NOT EXISTS stores_parts SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_parts_code ON stores_parts FIELDS part_code UNIQUE;
        DEFINE TABLE IF NOT EXISTS accounts SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_accounts_code ON accounts FIELDS code UNIQUE;
        DEFINE TABLE IF NOT EXISTS journal_entries SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_je_id ON journal_entries FIELDS id UNIQUE;
        DEFINE TABLE IF NOT EXISTS journal_lines SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_jl_journal ON journal_lines FIELDS journal_id;
        DEFINE INDEX IF NOT EXISTS idx_jl_account ON journal_lines FIELDS account_code;
        DEFINE TABLE IF NOT EXISTS production_orders SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_orders_client ON production_orders FIELDS client_user_id;
        DEFINE INDEX IF NOT EXISTS idx_orders_created ON production_orders FIELDS created_at;
        DEFINE TABLE IF NOT EXISTS procurement_margin_logs SCHEMALESS;
        DEFINE TABLE IF NOT EXISTS crm_leads SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_crm_updated ON crm_leads FIELDS updated_at;
        DEFINE TABLE IF NOT EXISTS cms_entries SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_cms_status ON cms_entries FIELDS status;
        DEFINE TABLE IF NOT EXISTS hardware_telemetry SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_telemetry_ts ON hardware_telemetry FIELDS recorded_at;
        DEFINE TABLE IF NOT EXISTS event_stream SCHEMALESS;
        "#,
    )
    .await?;
    Ok(())
}
