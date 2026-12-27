pub mod accounting;
pub mod altium;
pub mod analytics;
pub mod attendance;
pub mod audit;
pub mod auth;
pub mod calibration;
pub mod cms;
pub mod comms;
pub mod crm;
pub mod error;
pub mod exports;
pub mod logistics;
pub mod mes;
pub mod mrp;
pub mod pdf_tools;
pub mod predictions;
pub mod pricing;
pub mod rma;
pub mod sales;
pub mod security;
pub mod settings;
pub mod sla_worker;
pub mod timetracker;
pub mod todos;
pub mod users;
pub mod webauthn;
pub mod wms;

pub use error::{ServiceError, ServiceResult};

use dashmap::DashMap;
use oxide_db::{OxideDb, RealtimeEvent, SystemSettingRecord, UserRecord};
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::broadcast;

#[derive(Debug, Clone)]
pub struct CachedSession {
    pub user: Arc<UserRecord>,
    pub expires_epoch: i64,
    pub cached_until: Instant,
}

/// Central in-process application context shared across all domain services and Dioxus `#[server]` fns.
/// Zero inner HTTP/REST/protobuf overhead — everything calls Rust methods directly.
pub struct OxideContext {
    pub db: OxideDb,
    pub settings_cache: DashMap<String, SystemSettingRecord>,
    pub auth_cache: DashMap<String, CachedSession>,
    pub rate_limiter: security::RateLimiter,
    pub events_tx: broadcast::Sender<RealtimeEvent>,
}

impl OxideContext {
    pub async fn init(db: OxideDb) -> Result<Arc<Self>, ServiceError> {
        let (events_tx, _) = broadcast::channel(256);
        let ctx = Arc::new(Self {
            db,
            settings_cache: DashMap::new(),
            auth_cache: DashMap::new(),
            rate_limiter: security::RateLimiter::default(),
            events_tx,
        });
        ctx.reload_settings_cache().await?;
        let _ = auth::bootstrap_admin_from_env(&ctx).await?;
        Ok(ctx)
    }

    pub async fn reload_settings_cache(&self) -> Result<(), ServiceError> {
        let mut res = self
            .db
            .inner
            .query("SELECT key, value, value_type, category, label_fa, label_en, updated_by, updated_at FROM system_settings ORDER BY category ASC, key ASC;")
            .await
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        let rows: Vec<SystemSettingRecord> = res.take(0).unwrap_or_default();
        self.settings_cache.clear();
        for row in rows {
            self.settings_cache.insert(row.key.clone(), row);
        }
        Ok(())
    }

    pub fn invalidate_user_sessions(&self, user_id: &str) {
        self.auth_cache.retain(|_, v| v.user.id != user_id);
    }

    /// Deletes all persisted sessions for `user_id` from SurrealDB and evicts them from `auth_cache`.
    pub async fn revoke_all_user_sessions(&self, user_id: &str) -> Result<(), ServiceError> {
        let raw = user_id.trim();
        let bare = raw.strip_prefix("users:").unwrap_or(raw).trim_matches('`');
        let prefixed = format!("users:{bare}");
        let backtick = format!("users:`{bare}`");
        self.db
            .inner
            .query("DELETE sessions WHERE user_id = $raw OR user_id = $prefixed OR user_id = $backtick OR user_id = $bare;")
            .bind(("raw", raw.to_string()))
            .bind(("prefixed", prefixed.clone()))
            .bind(("backtick", backtick.clone()))
            .bind(("bare", bare.to_string()))
            .await
            .and_then(|r| r.check())
            .map_err(|e| ServiceError::Internal(e.to_string()))?;
        self.auth_cache.retain(|_, v| {
            let vid = v.user.id.as_str();
            let vbare = vid.strip_prefix("users:").unwrap_or(vid).trim_matches('`');
            vbare != bare
        });
        Ok(())
    }

    pub async fn record_audit(
        &self,
        actor_name: &str,
        actor_role: &str,
        action_fa: &str,
        action_en: &str,
        target: &str,
        severity: &str,
    ) {
        let id = format!("AUD-{}", &uuid::Uuid::new_v4().simple().to_string()[..10]);
        let now = chrono::Utc::now().to_rfc3339();
        let prev_hash = match self
            .db
            .inner
            .query(
                "SELECT VALUE entry_hash FROM audit_logs \
                 WHERE entry_hash != NONE AND entry_hash != '' \
                 ORDER BY timestamp DESC LIMIT 1;",
            )
            .await
        {
            Ok(mut res) => res
                .take::<Vec<String>>(0)
                .ok()
                .and_then(|v| v.into_iter().next())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "GENESIS".to_string()),
            Err(_) => "GENESIS".to_string(),
        };
        let entry_hash =
            audit::compute_chain_hash(&prev_hash, &id, &now, actor_name, action_en, target);
        if let Err(e) = self
            .db
            .inner
            .query(
                "CREATE audit_logs CONTENT {
                    id: $id, timestamp: $ts, actor_name: $actor_name,
                    actor_role: $actor_role, action_fa: $action_fa,
                    action_en: $action_en, target: $target, severity: $severity,
                    prev_hash: $prev_hash, entry_hash: $entry_hash
                };",
            )
            .bind(("id", id))
            .bind(("ts", now))
            .bind(("actor_name", actor_name.to_string()))
            .bind(("actor_role", actor_role.to_string()))
            .bind(("action_fa", action_fa.to_string()))
            .bind(("action_en", action_en.to_string()))
            .bind(("target", target.to_string()))
            .bind(("severity", severity.to_string()))
            .bind(("prev_hash", prev_hash))
            .bind(("entry_hash", entry_hash))
            .await
        {
            tracing::error!(error = %e, "Failed to persist hash-chained audit_logs row");
        }
    }
}
