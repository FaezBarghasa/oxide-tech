#![allow(unreachable_code)]

#[cfg(feature = "server")]
pub mod server_ctx {
    use oxide_db::{DbConfig, OxideDb};
    use oxide_services::OxideContext;
    use std::sync::Arc;
    use tokio::sync::OnceCell;

    static GLOBAL_CTX: OnceCell<Arc<OxideContext>> = OnceCell::const_new();

    pub async fn init_global(config: DbConfig) -> Result<Arc<OxideContext>, String> {
        GLOBAL_CTX
            .get_or_try_init(|| async move {
                let db = OxideDb::connect(config).await.map_err(|e| e.to_string())?;
                let ctx = OxideContext::init(db).await.map_err(|e| e.to_string())?;
                // Spawn hourly two-step payment SLA background worker once at server startup.
                oxide_services::sla_worker::spawn_sla_worker(Arc::clone(&ctx), 3600);
                Ok(ctx)
            })
            .await
            .cloned()
    }

    pub async fn get_context() -> Result<Arc<OxideContext>, String> {
        if let Some(ctx) = GLOBAL_CTX.get() {
            return Ok(Arc::clone(ctx));
        }
        init_global(DbConfig::default()).await
    }
}

pub mod browser_bridge;
mod components;
mod pages;
pub mod server_fns;
mod theme;

use dioxus::prelude::*;
use components::chrome::Navbar;
pub use components::chrome::{AuthRequiredCard, WorkspaceChrome};
use pages::accounting::Accounting;
use pages::admin::Admin;
use pages::crm_vip::CrmVip;
use pages::executive::Executive;
use pages::home::Home;
use pages::login::Login;
use pages::ops::Ops;
use pages::pricing::Pricing;
use pages::vip_portal::VipPortal;
use pages::workbench::Workbench;
use server_fns::{get_session_action, SessionInfo};
use theme::build_stylesheet;
#[derive(Routable, Clone, Debug, PartialEq)]
pub enum Route {
    #[route("/")]
    Home {},
    #[route("/login")]
    Login {},
    #[route("/executive")]
    Executive {},
    #[route("/ops")]
    Ops {},
    #[route("/accounting")]
    Accounting {},
    #[route("/pricing")]
    Pricing {},
    #[route("/crm")]
    CrmVip {},
    #[route("/admin")]
    Admin {},
    #[route("/workbench")]
    Workbench {},
    #[route("/vip-portal")]
    VipPortal {},
    #[route("/:..segments")]
    NotFound { segments: Vec<String> },
}

#[derive(Clone, Copy)]
struct AppState {
    session: Signal<Option<SessionInfo>>,
    lang_fa: Signal<bool>,
}

#[component]
pub fn App() -> Element {
    let mut session = use_signal(|| Option::<SessionInfo>::None);
    let lang_fa = use_signal(|| true);
    use_context_provider(|| AppState { session, lang_fa });

    // Rehydrate session solely from the HttpOnly `oxide_session` cookie (zero localStorage tokens).
    use_effect(move || {
        spawn(async move {
            if let Ok(s) = get_session_action().await {
                session.set(Some(s));
            }
        });
    });

    let css = use_memo(build_stylesheet);
    let apple_icon_asset = asset!("/assets/apple-touch-icon.png");
    let pwa_192 = asset!("/assets/pwa-192x192.png");
    let pwa_512 = asset!("/assets/pwa-512x512.png");
    let pwa_mask = asset!("/assets/pwa-maskable-512x512.png");
    let sw_asset = asset!("/assets/sw.js");
    // Build manifest inline with the exact Dioxus-hashed asset URLs (zero 404 icon paths).
    let manifest_json = format!(
        r##"{{"name":"Oxide-OS — Industrial ERP & MES","short_name":"Oxide-OS","start_url":"/","display":"standalone","background_color":"#0b0d11","theme_color":"#c97a3a","dir":"rtl","lang":"fa","icons":[{{"src":"{pwa_192}","sizes":"192x192","type":"image/png","purpose":"any"}},{{"src":"{pwa_512}","sizes":"512x512","type":"image/png","purpose":"any"}},{{"src":"{pwa_mask}","sizes":"512x512","type":"image/png","purpose":"maskable"}}]}}"##
    );
    let manifest_href = format!("data:application/manifest+json;charset=utf-8,{manifest_json}");
    let sw_reg = format!(
        "if ('serviceWorker' in navigator) {{ window.addEventListener('load', () => navigator.serviceWorker.register('{sw_asset}', {{ scope: '/' }}).catch(() => {{}})); }}"
    );

    rsx! {
        document::Title { "اکساید تک | نسل جدید سیستم‌های نهفته و صنعتی با Rust" }
        document::Meta { name: "theme-color", content: "#c97a3a" }
        document::Link { rel: "manifest", href: manifest_href }
        document::Link { rel: "apple-touch-icon", href: apple_icon_asset }
        document::Style { "{css}" }
        document::Script { "{sw_reg}" }
        Router::<Route> {}
    }
}

#[component]
fn NotFound(segments: Vec<String>) -> Element {
    let path = segments.join("/");
    rsx! {
        div { class: "ox-shell", dir: "rtl", lang: "fa",
            Navbar {}
            main { style: "max-width:560px;margin:64px auto;padding:0 24px;text-align:center;",
                div { class: "ox-card",
                    div { class: "ox-mono", style: "font-size:2.8rem;color:var(--accent-bright);text-align:center;", "404" }
                    h1 { style: "font-size:1.3rem;margin:8px 0;", "صفحه مورد نظر یافت نشد" }
                    p { class: "ox-mono", style: "color:var(--text-subtle);font-size:0.86rem;margin:0 0 20px;text-align:center;", "/{path}" }
                    Link { to: Route::Home {}, class: "ox-btn", "بازگشت به خانه" }
                }
            }
        }
    }
}
