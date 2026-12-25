//! Oxide-OS v2.0 — Single Monolithic Rust Application Entrypoint
//!
//! One build, one binary, one embedded SurrealDB 4.1.5 (SurrealKV 1.4.0),
//! direct in-process function calls (`oxide-ui` -> `oxide-services` -> `oxide-db` -> `oxide-calculators` -> `oxide-core`).

fn main() {
    #[cfg(feature = "server")]
    {
        tracing_subscriber::fmt()
            .with_env_filter(
                tracing_subscriber::EnvFilter::try_from_default_env()
                    .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
            )
            .init();
    }

    dioxus::launch(oxide_ui::App);
}
