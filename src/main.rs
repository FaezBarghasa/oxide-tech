//! Oxide-OS v2.0 — Single Monolithic Rust Application Entrypoint
//!
//! One build, one binary, one embedded SurrealDB 4.1.5 (SurrealKV 1.4.0),
//! direct in-process function calls (`oxide-ui` -> `oxide-services` -> `oxide-db` -> `oxide-calculators` -> `oxide-core`).

fn main() {
    #[cfg(feature = "server")]
    {
        let env_filter = tracing_subscriber::EnvFilter::try_from_default_env()
            .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info"));
        let log_json = std::env::var("OXIDE_LOG_FORMAT")
            .map(|v| v.eq_ignore_ascii_case("json"))
            .unwrap_or(false);
        if log_json {
            tracing_subscriber::fmt()
                .with_env_filter(env_filter)
                .json()
                .init();
        } else {
            tracing_subscriber::fmt()
                .with_env_filter(env_filter)
                .init();
        }

        if std::env::var("OXIDE_ENV")
            .map(|v| v.eq_ignore_ascii_case("production"))
            .unwrap_or(false)
        {
            let secret = std::env::var("SESSION_SECRET").unwrap_or_default();
            if secret.len() < 32 {
                eprintln!(
                    "FATAL: SESSION_SECRET must be set to at least 32 bytes when OXIDE_ENV=production."
                );
                std::process::exit(1);
            }
        }
    }

    dioxus::launch(oxide_ui::App);
}
