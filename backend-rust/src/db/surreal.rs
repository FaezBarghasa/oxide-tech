use crate::config::AppConfig;
use crate::security::{hash_session_token, RateLimiter};
use actix_web::{
    http::{
        header::{self, HeaderValue},
        StatusCode,
    },
    web::Bytes,
    HttpRequest, HttpResponse,
};
use chrono::Utc;
use dashmap::DashMap;
use flate2::{write::GzEncoder, Compression};
use serde::{Deserialize, Serialize};
use std::env;
use std::io::Write;
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use surrealdb::engine::any::{self, Any};
use surrealdb::opt::auth::Root;
use surrealdb::types::SurrealValue;
use surrealdb::Surreal;
use tokio::sync::broadcast;
use tracing::info;

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct SystemSettingRecord {
    pub key: String,
    pub value: String,
    pub value_type: String,
    pub category: String,
    pub label_fa: String,
    pub label_en: String,
    pub updated_by: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct UserRecord {
    pub id: String,
    pub username: String,
    pub full_name_fa: String,
    pub full_name_en: String,
    pub email: String,
    pub role: String,
    pub department_fa: String,
    pub department_en: String,
    pub employee_code: String,
    pub phone: Option<String>,
    pub phone_verified: bool,
    pub custom_permissions: Option<Vec<String>>,
    pub password_hash: Option<String>,
    pub status: String,
    pub created_at: String,
    pub last_login_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct SessionRecord {
    pub token_hash: String,
    pub user_id: String,
    pub expires_at: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, SurrealValue)]
pub struct RealtimeEvent {
    pub topic: String,
    pub entity_id: String,
    pub actor: String,
    pub summary: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Default)]
pub struct RuntimeIntegrationConfig {
    pub sms_provider_url: String,
    pub sms_api_key: String,
    pub sms_sender: String,
    pub bale_webhook_url: String,
    pub telegram_bot_token: String,
    pub telegram_chat_id: String,
    pub whatsapp_webhook_url: String,
    pub backup_encryption_passphrase: String,
    pub backup_remote_target: String,
}

#[derive(Debug, Clone)]
pub struct CachedAuthSession {
    /// Arc-wrapped UserRecord eliminates 12+ heap String clones on every authenticated request.
    pub user: Arc<UserRecord>,
    /// Unix epoch seconds — enables O(1) integer comparison instead of allocating RFC3339 strings.
    pub session_expires_epoch: i64,
    pub cached_until: Instant,
}

#[derive(Debug, Clone)]
pub struct CachedHttpPayload {
    pub generation: u64,
    pub cached_until: Instant,
    pub content_type: HeaderValue,
    pub etag: HeaderValue,
    pub raw: Bytes,
    pub gz: Option<Bytes>,
}

pub struct AppState {
    pub db: Surreal<Any>,
    pub config: AppConfig,
    pub settings_cache: DashMap<String, SystemSettingRecord>,
    pub auth_cache: DashMap<String, CachedAuthSession>,
    pub token_hash_cache: DashMap<String, String>,
    pub read_cache: DashMap<String, CachedHttpPayload>,
    pub db_generation: AtomicU64,
    pub last_health_check_epoch: AtomicI64,
    pub last_health_ok: AtomicBool,
    pub rate_limiter: RateLimiter,
    pub http_client: reqwest::Client,
    pub events_tx: broadcast::Sender<RealtimeEvent>,
}

fn fast_etag_value(bytes: &[u8], generation: u64) -> HeaderValue {
    let mut h1: u64 = 0xcbf29ce484222325 ^ generation;
    for &b in bytes {
        h1 ^= b as u64;
        h1 = h1.wrapping_mul(0x100000001b3);
    }
    let s = format!("W/\"{:x}-{}\"", h1, bytes.len());
    HeaderValue::from_str(&s).unwrap_or_else(|_| HeaderValue::from_static("W/\"0\""))
}

fn precompress_gzip(raw: &[u8]) -> Option<Bytes> {
    if raw.len() < 512 {
        return None;
    }
    let mut enc = GzEncoder::new(Vec::with_capacity(raw.len() / 2), Compression::fast());
    if enc.write_all(raw).is_err() {
        return None;
    }
    let compressed = enc.finish().ok()?;
    if compressed.len() + 32 < raw.len() {
        Some(Bytes::from(compressed))
    } else {
        None
    }
}

impl AppState {
    pub async fn init(config: AppConfig) -> Result<Arc<Self>, Box<dyn std::error::Error>> {
        let db = any::connect(&config.surreal_url).await?;

        if let (Some(user), Some(pass)) = (&config.surreal_user, &config.surreal_pass) {
            db.signin(Root {
                username: user.clone(),
                password: pass.clone(),
            })
            .await?;
        }

        db.use_ns(&config.surreal_ns).use_db(&config.surreal_db).await?;

        define_schema(&db).await?;
        crate::db::seed::define_full_schema(&db).await?;
        crate::db::migrations::run_pending_migrations(&db).await?;
        seed_defaults(&db).await?;
        crate::db::seed::seed_enterprise_fixtures(&db).await?;

        let http_client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(8))
            .redirect(reqwest::redirect::Policy::none())
            .build()?;

        let (events_tx, _) = broadcast::channel(if config.low_mem { 128 } else { 512 });

        let state = Arc::new(Self {
            db,
            config,
            settings_cache: DashMap::new(),
            auth_cache: DashMap::new(),
            token_hash_cache: DashMap::new(),
            read_cache: DashMap::new(),
            db_generation: AtomicU64::new(1),
            last_health_check_epoch: AtomicI64::new(0),
            last_health_ok: AtomicBool::new(true),
            rate_limiter: RateLimiter::default(),
            http_client,
            events_tx,
        });

        state.reload_settings_cache().await?;
        info!(
            "SurrealDB native Rust engine ready (ns={} db={} url={} low_mem={})",
            state.config.surreal_ns,
            state.config.surreal_db,
            state.config.surreal_url,
            state.config.low_mem
        );
        Ok(state)
    }

    pub fn generation(&self) -> u64 {
        self.db_generation.load(Ordering::Acquire)
    }

    pub fn bump_generation(&self) -> u64 {
        let next = self.db_generation.fetch_add(1, Ordering::AcqRel) + 1;
        self.read_cache.clear();
        next
    }

    pub fn resolve_token_hash(&self, raw_token: &str) -> String {
        if let Some(hit) = self.token_hash_cache.get(raw_token) {
            return hit.value().clone();
        }
        let hashed = hash_session_token(raw_token);
        let cap = if self.config.low_mem { 256 } else { 2048 };
        if self.token_hash_cache.len() >= cap {
            self.token_hash_cache.clear();
        }
        self.token_hash_cache
            .insert(raw_token.to_string(), hashed.clone());
        hashed
    }

    pub fn invalidate_auth_token(&self, token_hash: &str) {
        self.auth_cache.remove(token_hash);
        self.token_hash_cache.retain(|_, v| v != token_hash);
    }

    /// Immediately revokes all L1 cached auth sessions for a specific user (on password reset, role change, or deletion).
    pub fn invalidate_user_sessions(&self, user_id: &str) {
        let mut evicted_hashes = Vec::new();
        self.auth_cache.retain(|k, v| {
            if v.user.id == user_id {
                evicted_hashes.push(k.clone());
                false
            } else {
                true
            }
        });
        if !evicted_hashes.is_empty() {
            self.token_hash_cache
                .retain(|_, h| !evicted_hashes.iter().any(|e| e == h));
        }
    }

    /// 1-second cached DB liveness probe — avoids querying SurrealKV on every load-balancer ping.
    pub async fn check_db_healthy_cached(&self) -> bool {
        let now_sec = Utc::now().timestamp();
        let last = self.last_health_check_epoch.load(Ordering::Acquire);
        if now_sec - last < 1 {
            return self.last_health_ok.load(Ordering::Acquire);
        }
        let ok = self.db.query("RETURN true;").await.is_ok();
        self.last_health_ok.store(ok, Ordering::Release);
        self.last_health_check_epoch.store(now_sec, Ordering::Release);
        ok
    }

    /// Serves a strongly-consistent, pre-compressed, ETag-304 HTTP response from L1 RAM cache.
    /// Zero JSON serialization, zero zlib compression, and zero DB queries on cache hits.
    pub fn try_serve_cached(&self, req: &HttpRequest, key: &str) -> Option<HttpResponse> {
        let generation = self.generation();
        let entry = self.read_cache.get(key)?;
        if entry.generation != generation || entry.cached_until <= Instant::now() {
            return None;
        }
        Some(Self::build_http_response_from_cached(req, entry.value()))
    }

    pub fn store_and_serve_json(
        &self,
        req: &HttpRequest,
        key: String,
        payload: &serde_json::Value,
        ttl: Duration,
    ) -> HttpResponse {
        let raw = Bytes::from(serde_json::to_vec(payload).unwrap_or_else(|_| b"{}".to_vec()));
        self.store_and_serve_bytes(
            req,
            key,
            raw,
            HeaderValue::from_static("application/json; charset=utf-8"),
            ttl,
        )
    }

    pub fn store_and_serve_bytes(
        &self,
        req: &HttpRequest,
        key: String,
        raw: Bytes,
        content_type: HeaderValue,
        ttl: Duration,
    ) -> HttpResponse {
        let generation = self.generation();
        let gz = precompress_gzip(&raw);
        let etag = fast_etag_value(&raw, generation);
        let cached = CachedHttpPayload {
            generation,
            cached_until: Instant::now() + ttl,
            content_type,
            etag,
            raw,
            gz,
        };
        let resp = Self::build_http_response_from_cached(req, &cached);
        let max_body = if self.config.low_mem {
            128 * 1024
        } else {
            1024 * 1024
        };
        if cached.raw.len() <= max_body {
            if self.read_cache.len() >= self.config.read_cache_cap {
                self.read_cache.clear();
            }
            self.read_cache.insert(key, cached);
        }
        resp
    }

    fn build_http_response_from_cached(
        req: &HttpRequest,
        entry: &CachedHttpPayload,
    ) -> HttpResponse {
        if let Some(inm) = req.headers().get(header::IF_NONE_MATCH) {
            if inm == entry.etag {
                return HttpResponse::build(StatusCode::NOT_MODIFIED)
                    .insert_header((header::ETAG, entry.etag.clone()))
                    .insert_header((
                        header::CACHE_CONTROL,
                        HeaderValue::from_static("no-store, private"),
                    ))
                    .insert_header((
                        header::VARY,
                        HeaderValue::from_static("Authorization, Cookie, Accept-Encoding"),
                    ))
                    .finish();
            }
        }

        let wants_gzip = entry.gz.is_some()
            && req
                .headers()
                .get(header::ACCEPT_ENCODING)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.contains("gzip"))
                .unwrap_or(false);

        let mut builder = HttpResponse::Ok();
        builder
            .insert_header((header::CONTENT_TYPE, entry.content_type.clone()))
            .insert_header((
                header::CACHE_CONTROL,
                HeaderValue::from_static("no-store, private"),
            ))
            .insert_header((
                header::VARY,
                HeaderValue::from_static("Authorization, Cookie, Accept-Encoding"),
            ))
            .insert_header((header::ETAG, entry.etag.clone()));

        if wants_gzip {
            if let Some(ref gz) = entry.gz {
                builder.insert_header((header::CONTENT_ENCODING, HeaderValue::from_static("gzip")));
                return builder.body(gz.clone());
            }
        }
        builder.body(entry.raw.clone())
    }

    pub async fn reload_settings_cache(&self) -> Result<(), surrealdb::Error> {
        let mut res = self
            .db
            .query("SELECT key, value, value_type, category, label_fa, label_en, updated_by, updated_at FROM system_settings ORDER BY category ASC, key ASC;")
            .await?;
        let rows: Vec<SystemSettingRecord> = res.take(0)?;
        self.settings_cache.clear();
        for row in rows {
            self.settings_cache.insert(row.key.clone(), row);
        }
        Ok(())
    }

    pub fn get_setting(&self, key: &str, fallback: &str) -> String {
        self.settings_cache
            .get(key)
            .map(|entry| entry.value.clone())
            .unwrap_or_else(|| fallback.to_string())
    }

    pub fn get_setting_bool(&self, key: &str, fallback: bool) -> bool {
        self.settings_cache
            .get(key)
            .map(|entry| {
                let v = entry.value.trim().to_ascii_lowercase();
                v == "true" || v == "1"
            })
            .unwrap_or(fallback)
    }

    pub fn get_setting_f64(&self, key: &str, fallback: f64) -> f64 {
        self.settings_cache
            .get(key)
            .and_then(|entry| entry.value.trim().parse::<f64>().ok())
            .filter(|n| n.is_finite())
            .unwrap_or(fallback)
    }

    pub fn resolve_integration_config(&self) -> RuntimeIntegrationConfig {
        let resolve = |db_key: &str, env_key: &str, default_val: &str| -> String {
            if let Some(entry) = self.settings_cache.get(db_key) {
                let trimmed = entry.value.trim();
                if !trimmed.is_empty() {
                    return trimmed.to_string();
                }
            }
            if let Ok(env_val) = env::var(env_key) {
                let trimmed = env_val.trim();
                if !trimmed.is_empty() {
                    return trimmed.to_string();
                }
            }
            default_val.to_string()
        };

        RuntimeIntegrationConfig {
            sms_provider_url: resolve("sms_provider_url", "SMS_PROVIDER_URL", ""),
            sms_api_key: resolve("sms_api_key", "SMS_API_KEY", ""),
            sms_sender: resolve("sms_sender", "SMS_SENDER", "OxideTech"),
            bale_webhook_url: resolve("bale_webhook_url", "BALE_WEBHOOK_URL", ""),
            telegram_bot_token: resolve("telegram_bot_token", "TELEGRAM_BOT_TOKEN", ""),
            telegram_chat_id: resolve("telegram_chat_id", "TELEGRAM_CHAT_ID", ""),
            whatsapp_webhook_url: resolve("whatsapp_webhook_url", "WHATSAPP_WEBHOOK_URL", ""),
            backup_encryption_passphrase: resolve(
                "backup_encryption_passphrase",
                "BACKUP_ENCRYPTION_PASSPHRASE",
                "",
            ),
            backup_remote_target: resolve("backup_remote_target", "BACKUP_REMOTE_TARGET", ""),
        }
    }

    pub fn emit_event(&self, topic: &str, entity_id: &str, actor: &str, summary: &str) {
        let evt = RealtimeEvent {
            topic: topic.to_string(),
            entity_id: entity_id.to_string(),
            actor: actor.to_string(),
            summary: summary.to_string(),
            timestamp: Utc::now().to_rfc3339(),
        };
        let _ = self.events_tx.send(evt.clone());

        let db = self.db.clone();
        tokio::spawn(async move {
            let _ = db
                .query("CREATE event_stream CONTENT $evt;")
                .bind(("evt", evt))
                .await;
        });
    }

    pub async fn record_audit(
        &self,
        actor_name: &str,
        actor_role: &str,
        action_fa: &str,
        action_en: &str,
        target: &str,
        severity: &str,
        diff_json: Option<String>,
    ) {
        let id = format!("AUD-{}", &uuid::Uuid::new_v4().simple().to_string()[..10]);
        let now = Utc::now().to_rfc3339();
        let _ = self
            .db
            .query(
                "CREATE audit_logs CONTENT {
                    id: $id,
                    timestamp: $ts,
                    actor_name: $actor_name,
                    actor_role: $actor_role,
                    action_fa: $action_fa,
                    action_en: $action_en,
                    target: $target,
                    severity: $severity,
                    diff_json: $diff_json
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
            .bind(("diff_json", diff_json))
            .await;
    }
}

async fn define_schema(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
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
        DEFINE TABLE IF NOT EXISTS comms_notifications SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_comms_created ON comms_notifications FIELDS created_at;
        DEFINE TABLE IF NOT EXISTS hardware_telemetry SCHEMALESS;
        DEFINE INDEX IF NOT EXISTS idx_telemetry_ts ON hardware_telemetry FIELDS recorded_at;
        DEFINE TABLE IF NOT EXISTS event_stream SCHEMALESS;
        "#,
    )
    .await?;
    Ok(())
}

async fn seed_defaults(db: &Surreal<Any>) -> Result<(), surrealdb::Error> {
    let now = Utc::now().to_rfc3339();

    // Seed zero-hardcode system_settings (including all 9 optional messaging & backup fields)
    let default_settings: &[(&str, &str, &str, &str, &str, &str)] = &[
        ("require_sms_verification", "false", "boolean", "AUTH", "اجباری‌سازی تایید پیامکی (SMS OTP) در ورود", "Require SMS OTP Verification on Login"),
        ("allow_webauthn_biometrics", "true", "boolean", "AUTH", "فعال‌سازی ورود اثرانگشت / Passkey (WebAuthn)", "Allow WebAuthn Biometric Passkey Login"),
        ("session_ttl_hours", "12", "number", "AUTH", "مدت اعتبار نشست کاربری (ساعت)", "User Session TTL (Hours)"),
        ("max_login_attempts", "5", "number", "AUTH", "حداکثر تلاش ناموفق ورود پیش از محدودسازی", "Max Failed Login Attempts"),
        ("monthly_mts_buffer_target", "100", "number", "MANUFACTURING", "هدف بافر ماهانه Sub-Assembly (تعداد برد)", "Monthly MTS Sub-Assembly Buffer Target (Boards)"),
        ("quality_strike_limit", "3", "number", "MANUFACTURING", "آستانه جریمه کیفیت (قانون ۳ اخطار)", "Quality Strike Penalty Threshold (3-Strike Rule)"),
        ("strike_penalty_rate_irr", "150000", "number", "MANUFACTURING", "نرخ جریمه اخطار سوم (ریال)", "3rd-Strike Quality Penalty Rate (IRR)"),
        ("enable_lot_qr_stickers", "false", "boolean", "MANUFACTURING", "فعال‌سازی برچسب QR بچ و سریال‌دهی اختیاری", "Enable Optional Lot QR Sticker Generation"),
        ("default_prepayment_pct", "50", "number", "SALES", "درصد پیش‌پرداخت استاندارد سفارش OEM (%)", "Default OEM Order Prepayment (%)"),
        ("prepayment_deadline_days", "5", "number", "SALES", "مهلت واریز پیش‌پرداخت پیش از لغو خودکار (روز)", "Prepayment Deadline Before Auto-Cancel (Days)"),
        ("delivery_grace_hold_days", "10", "number", "SALES", "مهلت تسویه و تحویل پیش از تبدیل به اعتبار (روز)", "Delivery Hold Grace Window (Days)"),
        ("default_tax_pct", "0", "number", "SALES", "نرخ مالیات ارزش‌افزوده پیش‌فرض (٪ - غیرمشمول ۰٪)", "Default Invoice Tax / VAT Rate (% — 0% Non-VAT)"),
        ("default_inflation_buffer_pct", "15", "number", "PRICING", "حاشیه اطمینان تورم و نوسان ارز/طلا (%)", "Default Macro Inflation & Scrap Buffer (%)"),
        ("default_currency_display", "TOMAN", "string", "PRICING", "واحد نمایش پیش‌فرض مبالغ (TOMAN / IRR)", "Default Currency Display (TOMAN / IRR)"),
        ("sms_provider_url", "", "url", "INTEGRATIONS", "آدرس HTTPS درگاه پیامک (اختیاری — SMS_PROVIDER_URL)", "SMS Gateway HTTPS Endpoint (Optional — SMS_PROVIDER_URL)"),
        ("sms_api_key", "", "secret", "INTEGRATIONS", "کلید API درگاه پیامک (اختیاری — SMS_API_KEY)", "SMS Gateway API Key (Optional — SMS_API_KEY)"),
        ("sms_sender", "", "string", "INTEGRATIONS", "شماره یا نام فرستنده پیامک (اختیاری — SMS_SENDER)", "SMS Sender ID / Line Number (Optional — SMS_SENDER)"),
        ("bale_webhook_url", "", "url", "INTEGRATIONS", "آدرس وب‌هوک پیام‌رسان بله (اختیاری — BALE_WEBHOOK_URL)", "Bale Messenger Webhook URL (Optional — BALE_WEBHOOK_URL)"),
        ("telegram_bot_token", "", "secret", "INTEGRATIONS", "توکن ربات تلگرام (اختیاری — TELEGRAM_BOT_TOKEN)", "Telegram Bot Token (Optional — TELEGRAM_BOT_TOKEN)"),
        ("telegram_chat_id", "", "string", "INTEGRATIONS", "شناسه چت یا کانال تلگرام (اختیاری — TELEGRAM_CHAT_ID)", "Telegram Chat / Channel ID (Optional — TELEGRAM_CHAT_ID)"),
        ("whatsapp_webhook_url", "", "url", "INTEGRATIONS", "آدرس وب‌هوک واتساپ (اختیاری — WHATSAPP_WEBHOOK_URL)", "WhatsApp Webhook URL (Optional — WHATSAPP_WEBHOOK_URL)"),
        ("backup_encryption_passphrase", "", "secret", "BACKUPS", "گذرواژه رمزنگاری بکاپ AES-256 (اختیاری — BACKUP_ENCRYPTION_PASSPHRASE)", "Backup AES-256 Encryption Passphrase (Optional — BACKUP_ENCRYPTION_PASSPHRASE)"),
        ("backup_remote_target", "", "string", "BACKUPS", "مقصد بکاپ راه‌دور rclone/rsync (اختیاری — BACKUP_REMOTE_TARGET)", "Remote Backup Target rclone/rsync (Optional — BACKUP_REMOTE_TARGET)"),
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
                        key: $key,
                        value: $value,
                        value_type: $value_type,
                        category: $category,
                        label_fa: $label_fa,
                        label_en: $label_en,
                        updated_by: 'System Seed',
                        updated_at: $now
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

    // Ensure Super Admin record exists for first-run claim (no hardcoded plaintext password)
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
        let accounts = [
            ("1010", "بانک ملت (حساب اصلی)", "Bank Mellat (Primary)", "ASSET"),
            ("1110", "حساب‌های دریافتنی OEM", "OEM Accounts Receivable", "ASSET"),
            ("1200", "موجودی انبار قطعات و برد", "Inventory (Stores & WIP)", "ASSET"),
            ("1300", "مساعده و تنخواه پرسنل", "Worker Advances & Receivables", "ASSET"),
            ("2010", "پیش‌دریافت مشتریان VIP", "VIP Client Prepayments", "LIABILITY"),
            ("4010", "درآمد فروش برد و کیت صنعتی", "Industrial Board Sales Revenue", "REVENUE"),
            ("4300", "سود حاشیه تدارکات (GL 4300)", "Procurement Profit Margin (GL 4300)", "REVENUE"),
            ("5010", "بهای تمام‌شده قطعات و مونتاژ", "COGS & Assembly Labor", "EXPENSE"),
        ];
        for (code, name_fa, name_en, account_type) in accounts {
            let _ = db
                .query(
                    "CREATE accounts CONTENT {
                        code: $code,
                        name_fa: $name_fa,
                        name_en: $name_en,
                        account_type: $account_type,
                        is_active: true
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
