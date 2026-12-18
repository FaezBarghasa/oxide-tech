use std::env;
use std::fs;

fn detect_low_memory_host() -> bool {
    if let Ok(v) = env::var("OXIDE_LOW_MEM") {
        let lower = v.trim().to_ascii_lowercase();
        if lower == "1" || lower == "true" || lower == "yes" {
            return true;
        }
        if lower == "0" || lower == "false" || lower == "no" {
            return false;
        }
    }
    // Auto-detect <= 1.5 GiB physical RAM on Linux via /proc/meminfo
    if let Ok(meminfo) = fs::read_to_string("/proc/meminfo") {
        for line in meminfo.lines() {
            if let Some(rest) = line.strip_prefix("MemTotal:") {
                if let Some(kb_str) = rest.split_whitespace().next() {
                    if let Ok(kb) = kb_str.parse::<u64>() {
                        return kb <= 1_600_000;
                    }
                }
            }
        }
    }
    false
}

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub host: String,
    pub port: u16,
    pub tls_port: u16,
    pub tls_cert_path: Option<String>,
    pub tls_key_path: Option<String>,
    pub surreal_url: String,
    pub surreal_ns: String,
    pub surreal_db: String,
    pub surreal_user: Option<String>,
    pub surreal_pass: Option<String>,
    pub admin_passcode: Option<String>,
    pub dist_dir: String,
    pub allowed_origins: Vec<String>,
    pub is_production: bool,
    pub low_mem: bool,
    pub workers: usize,
    pub max_connections: usize,
    pub backlog: u32,
    pub read_cache_cap: usize,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let low_mem = detect_low_memory_host();
        let host = env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
        let port = env::var("PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(8080);

        let tls_port = env::var("TLS_PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(443);

        let tls_cert_path = env::var("TLS_CERT_PATH")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let tls_key_path = env::var("TLS_KEY_PATH")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let surreal_url = env::var("SURREALDB_URL")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "surrealkv://data/oxide-rust.surrealkv".to_string());

        let surreal_ns = env::var("SURREALDB_NS")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "oxide".to_string());

        let surreal_db = env::var("SURREALDB_DB")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "erp".to_string());

        let surreal_user = env::var("SURREALDB_USER")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let surreal_pass = env::var("SURREALDB_PASS")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let admin_passcode = env::var("OXIDE_ADMIN_PASSCODE")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let dist_dir = env::var("DIST_DIR").unwrap_or_else(|_| "../dist".to_string());

        let allowed_origins = env::var("ALLOWED_ORIGINS")
            .unwrap_or_default()
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let is_production = env::var("NODE_ENV")
            .map(|v| v.eq_ignore_ascii_case("production"))
            .unwrap_or(false)
            || env::var("RUST_ENV")
                .map(|v| v.eq_ignore_ascii_case("production"))
                .unwrap_or(false);

        let detected_cpus = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(2);
        let default_workers = if low_mem {
            detected_cpus.min(2)
        } else {
            detected_cpus
        };
        let workers = env::var("OXIDE_WORKERS")
            .ok()
            .and_then(|v| v.parse::<usize>().ok())
            .filter(|&w| w >= 1 && w <= 64)
            .unwrap_or(default_workers);

        let max_connections = env::var("OXIDE_MAX_CONNECTIONS")
            .ok()
            .and_then(|v| v.parse::<usize>().ok())
            .filter(|&c| c >= 64)
            .unwrap_or(if low_mem { 2048 } else { 65535 });

        let backlog = if low_mem { 512 } else { 4096 };
        let read_cache_cap = if low_mem { 128 } else { 1024 };

        Self {
            host,
            port,
            tls_port,
            tls_cert_path,
            tls_key_path,
            surreal_url,
            surreal_ns,
            surreal_db,
            surreal_user,
            surreal_pass,
            admin_passcode,
            dist_dir,
            allowed_origins,
            is_production,
            low_mem,
            workers,
            max_connections,
            backlog,
            read_cache_cap,
        }
    }
}
