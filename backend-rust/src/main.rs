mod config;
mod db;
mod jobs;
mod kernel;
mod math;
mod realtime;
mod routes;
mod security;
mod services;
mod static_cache;

use crate::config::AppConfig;
use crate::db::surreal::AppState;
use crate::security::security_headers;
use crate::static_cache::StaticAssetCache;
use actix_cors::Cors;
use actix_web::{http::header, middleware::DefaultHeaders, web, App, HttpRequest, HttpResponse, HttpServer};
use mimalloc::MiMalloc;
use rustls::ServerConfig;
use serde_json::json;
use std::fs::File;
use std::io::BufReader;
use std::path::PathBuf;
use tracing::info;
use tracing_subscriber::EnvFilter;

#[global_allocator]
static GLOBAL: MiMalloc = MiMalloc;

async fn api_not_found() -> HttpResponse {
    HttpResponse::NotFound().json(json!({
        "errorFa": "مسیر API یافت نشد.",
        "errorEn": "API route not found."
    }))
}

async fn serve_ram_static(
    req: HttpRequest,
    cache: web::Data<StaticAssetCache>,
) -> HttpResponse {
    cache.serve(&req)
}

fn load_rustls_config(cert_path: &str, key_path: &str) -> std::io::Result<ServerConfig> {
    let cert_file = &mut BufReader::new(File::open(cert_path)?);
    let key_file = &mut BufReader::new(File::open(key_path)?);

    let cert_chain = rustls_pemfile::certs(cert_file).collect::<Result<Vec<_>, _>>()?;
    let private_key = rustls_pemfile::private_key(key_file)?.ok_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "No valid private key found in TLS_KEY_PATH",
        )
    })?;

    let mut cfg = ServerConfig::builder()
        .with_no_client_auth()
        .with_single_cert(cert_chain, private_key)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e.to_string()))?;
    cfg.alpn_protocols = vec![b"h2".to_vec(), b"http/1.1".to_vec()];
    Ok(cfg)
}

fn load_daemon_env() {
    // Support `--config=/etc/oxide-os/oxide-os.env` or `OXIDE_ENV_FILE` or local `.env`
    for arg in std::env::args().skip(1) {
        if let Some(path) = arg.strip_prefix("--config=") {
            let _ = dotenvy::from_path(path);
            return;
        }
    }
    if let Ok(path) = std::env::var("OXIDE_ENV_FILE") {
        if !path.trim().is_empty() {
            let _ = dotenvy::from_path(path.trim());
            return;
        }
    }
    let _ = dotenvy::dotenv();
}

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    load_daemon_env();
    let env_filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt()
        .with_env_filter(env_filter)
        .with_target(true)
        .init();

    let cfg = AppConfig::from_env();
    let bind_addr = format!("{}:{}", cfg.host, cfg.port);
    let tls_addr = format!("{}:{}", cfg.host, cfg.tls_port);
    let tls_pair = match (&cfg.tls_cert_path, &cfg.tls_key_path) {
        (Some(c), Some(k)) => Some((c.clone(), k.clone())),
        _ => None,
    };
    let dist_path = PathBuf::from(&cfg.dist_dir);
    let allowed_origins = cfg.allowed_origins.clone();
    let workers = cfg.workers;
    let max_connections = cfg.max_connections;
    let backlog = cfg.backlog;
    let low_mem = cfg.low_mem;

    let static_cache = StaticAssetCache::load(&dist_path, low_mem);
    if static_cache.len() > 0 {
        info!(
            "Oxide-OS Static Engine loaded {} assets (source={} · low_mem={})",
            static_cache.len(),
            if static_cache.is_embedded {
                "embedded-rodata-zero-copy"
            } else {
                "disk-ram-cache"
            },
            low_mem
        );
    }

    let cli_args: Vec<String> = std::env::args().collect();
    if cli_args.get(1).map(String::as_str) == Some("seed") {
        let mut fixtures_path: Option<String> = None;
        for pair in cli_args.windows(2) {
            if pair[0] == "--fixtures" && !pair[1].trim().is_empty() {
                fixtures_path = Some(pair[1].trim().to_string());
            }
        }
        if let Some(dir) = fixtures_path {
            std::env::set_var("OXIDE_FIXTURES_DIR", &dir);
            info!("CLI seed mode: loading external JSON fixtures from {}", dir);
        } else {
            info!("CLI seed mode: running migrations + idempotent fixture check");
        }
        let _state = AppState::init(cfg)
            .await
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e.to_string()))?;
        info!("Oxide-OS CLI seed completed cleanly.");
        return Ok(());
    }

    let state = AppState::init(cfg)
        .await
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e.to_string()))?;

    crate::jobs::sla_worker::spawn_sla_worker(state.clone());

    let has_static = static_cache.len() > 0;

    let mut server = HttpServer::new(move || {
        let mut cors = Cors::default()
            .allowed_methods(vec!["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"])
            .allowed_headers(vec![
                header::AUTHORIZATION,
                header::CONTENT_TYPE,
                header::ACCEPT,
                header::HeaderName::from_static("x-csrf-token"),
                header::HeaderName::from_static("x-preview-role"),
                header::HeaderName::from_static("x-request-id"),
            ])
            .supports_credentials()
            .max_age(3600);

        if allowed_origins.is_empty() {
            cors = cors.allowed_origin_fn(|origin, req_head| {
                let Ok(origin_str) = origin.to_str() else {
                    return false;
                };
                if origin_str.starts_with("http://localhost:")
                    || origin_str.starts_with("http://127.0.0.1:")
                {
                    return true;
                }
                if let Some(host) = req_head
                    .headers
                    .get(header::HOST)
                    .and_then(|v| v.to_str().ok())
                {
                    return origin_str == format!("https://{}", host)
                        || origin_str == format!("http://{}", host);
                }
                false
            });
        } else {
            for origin in &allowed_origins {
                cors = cors.allowed_origin(origin);
            }
        }

        // All /api/* endpoints default strictly to `Cache-Control: no-store, private`
        // to eliminate any possibility of cross-role cache poisoning.
        let api_scope = web::scope("/api")
            .wrap(
                DefaultHeaders::new()
                    .add((header::CACHE_CONTROL, "no-store, private"))
                    .add((header::VARY, "Authorization, Cookie")),
            )
            .configure(routes::erp::configure_all)
            .default_service(web::route().to(api_not_found));

        let mut app = App::new()
            .app_data(web::Data::new(state.clone()))
            .app_data(web::Data::new(static_cache.clone()))
            .app_data(web::JsonConfig::default().limit(256 * 1024))
            .wrap(security_headers())
            .wrap(cors)
            .service(api_scope);

        if has_static {
            app = app.default_service(web::get().to(serve_ram_static));
        }

        app
    })
    .workers(workers)
    .backlog(backlog)
    .max_connections(max_connections)
    .shutdown_timeout(15)
    .keep_alive(std::time::Duration::from_secs(if low_mem { 30 } else { 75 }));

    if let Some((cert_path, key_path)) = tls_pair {
        let tls_cfg = load_rustls_config(&cert_path, &key_path)?;
        info!(
            "Oxide-OS single-binary daemon listening natively on https://{} (HTTP/2 + TLS 1.3 · workers={} low_mem={})",
            tls_addr, workers, low_mem
        );
        server = server.bind_rustls_0_23(&tls_addr, tls_cfg)?;
        // Also bind HTTP port if distinct (e.g. 80) for local probes or reverse proxies
        if tls_addr != bind_addr {
            server = server.bind(&bind_addr)?;
        }
    } else {
        info!(
            "Oxide-OS single-binary daemon listening on http://{} (workers={} max_conn={} low_mem={})",
            bind_addr, workers, max_connections, low_mem
        );
        server = server.bind(&bind_addr)?;
    }

    server.run().await
}
