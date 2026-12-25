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
                OxideContext::init(db).await.map_err(|e| e.to_string())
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

pub mod server_fns;

use dioxus::prelude::*;
use server_fns::{get_bootstrap_status, get_health, login_action, SessionInfo};

#[derive(Routable, Clone, Debug, PartialEq)]
pub enum Route {
    #[route("/")]
    Home {},
    #[route("/login")]
    Login {},
}

#[component]
pub fn App() -> Element {
    rsx! {
        document::Title { "Oxide-OS v2.0 | Monolithic Rust ERP" }
        Router::<Route> {}
    }
}

#[component]
fn Home() -> Element {
    let health = use_server_future(get_health)?;
    let health_label = match &*health.read() {
        Some(Ok(h)) => format!("{} · db_ok={} · {}", h.status, h.db_ok, h.architecture),
        Some(Err(e)) => format!("error: {}", e),
        None => "checking...".to_string(),
    };

    rsx! {
        main {
            dir: "rtl",
            style: "min-height:100vh;background:#08080a;color:#f6f6f8;font-family:system-ui,sans-serif;padding:32px;max-width:960px;margin:0 auto;",
            h1 { style: "font-size:2rem;color:#ff7f41;margin-bottom:8px;", "Oxide-OS v2.0" }
            p { style: "color:#a8a6b2;margin-bottom:24px;",
                "معماری یکپارچه تمام‌راست (یک باینری، یک دیتابیس داخلی SurrealDB، بدون API داخلی اضافی و بدون هزینه پیامک)"
            }
            div {
                style: "background:#0f0f13;border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:20px;margin-bottom:20px;",
                div { style: "font-size:0.85rem;color:#9492a0;", "System Health (in-process)" }
                div { style: "font-family:monospace;margin-top:8px;direction:ltr;text-align:left;", "{health_label}" }
            }
            Link {
                to: Route::Login {},
                style: "display:inline-block;padding:10px 20px;background:#d65e2d;color:#fff;border-radius:7px;text-decoration:none;font-weight:600;",
                "ورود به سامانه"
            }
        }
    }
}

#[component]
fn Login() -> Element {
    let bootstrap = use_server_future(get_bootstrap_status)?;
    let mut ident = use_signal(String::new);
    let mut pass = use_signal(String::new);
    let mut status = use_signal(|| Option::<String>::None);
    let mut session = use_signal(|| Option::<SessionInfo>::None);

    let claim_required = bootstrap
        .read()
        .as_ref()
        .and_then(|r| r.as_ref().ok())
        .map(|b| b.admin_claim_required)
        .unwrap_or(false);

    let on_login = move |ev: FormEvent| {
        ev.prevent_default();
        let u = ident.read().clone();
        let p = pass.read().clone();
        spawn(async move {
            match login_action(u, p).await {
                Ok(s) => {
                    status.set(Some(format!("خوش آمدید {}", s.full_name_fa)));
                    session.set(Some(s));
                }
                Err(e) => status.set(Some(e.to_string())),
            }
        });
    };

    rsx! {
        main {
            dir: "rtl",
            style: "min-height:100vh;background:#08080a;color:#f6f6f8;font-family:system-ui,sans-serif;padding:32px;max-width:440px;margin:0 auto;",
            h1 { style: "font-size:1.5rem;margin-bottom:8px;", "ورود به Oxide-OS" }
            p { style: "color:#9492a0;font-size:0.85rem;margin-bottom:20px;",
                if claim_required {
                    "تنظیم اولیه رمز عبور مدیر کل مورد نیاز است."
                } else {
                    "ورود با نام کاربری و رمز عبور (تایید شماره موبایل توسط مدیر انجام می‌شود — بدون نیاز به پیامک)"
                }
            }
            form {
                onsubmit: on_login,
                style: "display:flex;flex-direction:column;gap:12px;",
                input {
                    r#type: "text",
                    placeholder: "نام کاربری یا ایمیل",
                    value: "{ident}",
                    oninput: move |e| ident.set(e.value()),
                    style: "padding:10px;border-radius:6px;border:1px solid rgba(255,255,255,0.14);background:#0f0f13;color:#f6f6f8;",
                }
                input {
                    r#type: "password",
                    placeholder: "رمز عبور",
                    value: "{pass}",
                    oninput: move |e| pass.set(e.value()),
                    style: "padding:10px;border-radius:6px;border:1px solid rgba(255,255,255,0.14);background:#0f0f13;color:#f6f6f8;",
                }
                button {
                    r#type: "submit",
                    style: "padding:10px;border-radius:6px;border:none;background:#d65e2d;color:#fff;font-weight:600;cursor:pointer;",
                    "ورود"
                }
            }
            if let Some(msg) = status.read().as_ref() {
                p { style: "margin-top:14px;color:#ff7f41;", "{msg}" }
            }
            if let Some(s) = session.read().as_ref() {
                div { style: "margin-top:14px;font-size:0.85rem;color:#10b981;",
                    "نقش: {s.role} · وضعیت موبایل: "
                    if s.phone_verified { "تایید شده توسط مدیر" } else { "در انتظار تایید مدیر" }
                }
            }
        }
    }
}
