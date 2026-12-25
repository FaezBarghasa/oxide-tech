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
use server_fns::{
    claim_admin_action, get_bootstrap_status, get_executive_summary_action, get_health,
    list_kits_action, list_parts_action, list_workorders_action, login_action, SessionInfo,
};

const GLOBAL_CSS: &str = r#"
@font-face {
  font-family: 'Vazirmatn Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url('/assets/fonts/vazirmatn-arabic-wght-normal.woff2') format('woff2');
  unicode-range: U+0600-06FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFF;
}
@font-face {
  font-family: 'Vazirmatn Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url('/assets/fonts/vazirmatn-latin-wght-normal.woff2') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
  font-family: 'Outfit Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url('/assets/fonts/outfit-latin-wght-normal.woff2') format('woff2');
}
@font-face {
  font-family: 'JetBrains Mono Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 800;
  src: url('/assets/fonts/jetbrains-mono-latin-wght-normal.woff2') format('woff2');
}
:root {
  --ox-bg: #09090b;
  --ox-card: #111114;
  --ox-border: rgba(255,255,255,0.08);
  --ox-fg: #f8f8fa;
  --ox-muted: #b8b5be;
  --ox-copper: #c1552c;
  --ox-copper-bright: #ff7f41;
  --ox-emerald: #10b981;
}
html, body {
  margin: 0;
  padding: 0;
  min-height: 100dvh;
  background: var(--ox-bg);
  color: var(--ox-fg);
  font-family: 'Vazirmatn Variable', 'Outfit Variable', system-ui, -apple-system, sans-serif;
  line-height: 1.75;
  -webkit-font-smoothing: antialiased;
}
html[dir="rtl"] h1, html[dir="rtl"] h2, html[dir="rtl"] h3, html[dir="rtl"] p, html[dir="rtl"] a, html[dir="rtl"] button, html[dir="rtl"] label, html[dir="rtl"] input {
  letter-spacing: 0 !important;
}
*, *::before, *::after { box-sizing: border-box; }
.ox-shell { min-height: 100dvh; background: #09090b; color: #f8f8fa; direction: rtl; }
.ox-nav { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 24px; border-bottom: 1px solid rgba(255,255,255,0.08); background: rgba(9,9,11,0.92); }
.ox-brand { font-weight: 700; font-size: 1.05rem; color: #f8f8fa; text-decoration: none; direction: ltr; }
.ox-brand span { color: #ff7f41; }
.ox-links { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
.ox-link { color: #b8b5be; text-decoration: none; font-size: 0.9rem; }
.ox-link:hover { color: #f8f8fa; }
.ox-btn { display: inline-flex; align-items: center; justify-content: center; padding: 10px 18px; border-radius: 7px; border: none; background: #c1552c; color: #fff; font-weight: 600; font-size: 0.92rem; text-decoration: none; cursor: pointer; }
.ox-btn:hover { background: #d9531e; }
.ox-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.ox-btn-ghost { background: transparent; border: 1px solid rgba(255,255,255,0.14); color: #f8f8fa; }
.ox-card { background: #111114; border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 24px; }
.ox-field { display: flex; flex-direction: column; gap: 6px; }
.ox-label { font-size: 0.85rem; color: #b8b5be; }
.ox-input { padding: 10px 12px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.14); background: #09090b; color: #f8f8fa; font-size: 0.95rem; }
.ox-input:focus { outline: 2px solid #ff7f41; outline-offset: 1px; }
.ox-mono { font-family: 'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; direction: ltr; text-align: left; }
"#;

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
    #[route("/workbench")]
    Workbench {},
    #[route("/vip-portal")]
    VipPortal {},
    #[route("/:..segments")]
    NotFound { segments: Vec<String> },
}

#[component]
pub fn App() -> Element {
    rsx! {
        document::Title { "Oxide-OS v2.0 | سیستم یکپارچه صنعتی اکساید تک" }
        document::Style { "{GLOBAL_CSS}" }
        Router::<Route> {}
    }
}

#[component]
fn Navbar() -> Element {
    rsx! {
        header { class: "ox-nav",
            Link { to: Route::Home {}, class: "ox-brand", "oxide-" span { "tech" } }
            nav { class: "ox-links",
                Link { to: Route::Home {}, class: "ox-link", "خانه" }
                Link { to: Route::Executive {}, class: "ox-link", "مدیریت" }
                Link { to: Route::Ops {}, class: "ox-link", "عملیات" }
                Link { to: Route::Workbench {}, class: "ox-link", "کارگاه" }
                Link { to: Route::VipPortal {}, class: "ox-link", "پرتال OEM" }
                Link { to: Route::Login {}, class: "ox-btn", "ورود به پرتال" }
            }
        }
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
        div { class: "ox-shell", dir: "rtl", lang: "fa",
            Navbar {}
            main { style: "max-width:1120px;margin:0 auto;padding:48px 24px;",
                div { style: "max-width:760px;",
                    div { style: "color:#ff7f41;font-size:0.85rem;font-weight:600;margin-bottom:12px;", "سیستم‌های نهفته صنعتی · Rust no_std · RTIC v2" }
                    h1 { style: "font-size:clamp(2rem,4vw,3.1rem);line-height:1.3;margin:0 0 16px;",
                        "نسل جدید سیستم‌های نهفته و صنعتی؛ یک هسته یکپارچه با Rust"
                    }
                    p { style: "color:#b8b5be;font-size:1.05rem;margin:0 0 28px;max-width:62ch;",
                        "معماری تمام‌راست Oxide-OS v2.0: یک باینری مستقل، دیتابیس داخلی SurrealDB، کنترل دسترسی RBAC و تایید شماره موبایل بدون نیاز به پیامک."
                    }
                    div { style: "display:flex;flex-wrap:wrap;gap:12px;margin-bottom:36px;",
                        Link { to: Route::Login {}, class: "ox-btn", "ورود به سامانه" }
                        Link { to: Route::VipPortal {}, class: "ox-btn ox-btn-ghost", "پرتال مشتریان OEM" }
                    }
                }
                div { class: "ox-card",
                    div { style: "font-size:0.82rem;color:#7e7b86;margin-bottom:8px;", "وضعیت هسته سیستم (In-Process)" }
                    div { class: "ox-mono", style: "font-size:0.88rem;color:#10b981;word-break:break-word;", "{health_label}" }
                }
                div { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-top:20px;",
                    div { class: "ox-card",
                        div { style: "font-size:1.5rem;font-weight:700;color:#ff7f41;", "۲۳+ سال" }
                        div { style: "font-size:0.88rem;color:#b8b5be;", "طراحی برد و EMI/EMC صنعتی" }
                    }
                    div { class: "ox-card",
                        div { style: "font-size:1.5rem;font-weight:700;color:#10b981;", "0 B" }
                        div { style: "font-size:0.88rem;color:#b8b5be;", "مصرف هیپ در فریمورک no_std" }
                    }
                    div { class: "ox-card",
                        div { style: "font-size:1.5rem;font-weight:700;color:#f8f8fa;", "100% بومی" }
                        div { style: "font-size:0.88rem;color:#b8b5be;", "ذخیره‌سازی مستقل SurrealKV" }
                    }
                }
            }
        }
    }
}

#[component]
fn Login() -> Element {
    let mut bootstrap = use_server_future(get_bootstrap_status)?;
    let mut ident = use_signal(String::new);
    let mut pass = use_signal(String::new);
    let mut confirm_pass = use_signal(String::new);
    let mut busy = use_signal(|| false);
    let mut status = use_signal(|| Option::<(bool, String)>::None);
    let mut session = use_signal(|| Option::<SessionInfo>::None);

    let claim_required = bootstrap
        .read()
        .as_ref()
        .and_then(|r| r.as_ref().ok())
        .map(|b| b.admin_claim_required)
        .unwrap_or(false);

    let on_claim = move |ev: FormEvent| {
        ev.prevent_default();
        let u = ident.read().clone();
        let p = pass.read().clone();
        let c = confirm_pass.read().clone();
        if p.len() < 8 {
            status.set(Some((false, "رمز عبور باید حداقل ۸ کاراکتر باشد.".into())));
            return;
        }
        if p != c {
            status.set(Some((false, "رمز عبور و تکرار آن مطابقت ندارند.".into())));
            return;
        }
        busy.set(true);
        status.set(None);
        spawn(async move {
            let opt_u = if u.trim().is_empty() { None } else { Some(u.trim().to_string()) };
            match claim_admin_action(opt_u, p).await {
                Ok(()) => {
                    status.set(Some((true, "حساب مدیر کل با موفقیت فعال شد. اکنون وارد شوید.".into())));
                    pass.set(String::new());
                    confirm_pass.set(String::new());
                    bootstrap.restart();
                }
                Err(e) => status.set(Some((false, e.to_string()))),
            }
            busy.set(false);
        });
    };

    let on_login = move |ev: FormEvent| {
        ev.prevent_default();
        let u = ident.read().clone();
        let p = pass.read().clone();
        busy.set(true);
        status.set(None);
        spawn(async move {
            match login_action(u, p).await {
                Ok(s) => {
                    status.set(Some((true, format!("خوش آمدید {}", s.full_name_fa))));
                    session.set(Some(s));
                }
                Err(e) => status.set(Some((false, e.to_string()))),
            }
            busy.set(false);
        });
    };

    rsx! {
        div { class: "ox-shell", dir: "rtl", lang: "fa",
            Navbar {}
            main { style: "max-width:460px;margin:48px auto;padding:0 20px;",
                div { class: "ox-card",
                    h1 { style: "font-size:1.5rem;margin:0 0 8px;",
                        if claim_required { "راه‌اندازی اولیه مدیر کل" } else { "ورود به Oxide-OS" }
                    }
                    p { style: "color:#b8b5be;font-size:0.88rem;margin:0 0 20px;",
                        if claim_required {
                            "نام کاربری و رمز عبور مدیر کل را تنظیم کنید. پس از ثبت این بخش قفل می‌شود."
                        } else {
                            "ورود با نام کاربری و رمز عبور (تایید شماره موبایل توسط مدیر انجام می‌شود — بدون نیاز به پیامک)"
                        }
                    }

                    if claim_required {
                        form { onsubmit: on_claim, style: "display:flex;flex-direction:column;gap:14px;",
                            div { class: "ox-field",
                                label { r#for: "claim-user", class: "ox-label", "نام کاربری مدیر کل" }
                                input {
                                    id: "claim-user", class: "ox-input", r#type: "text",
                                    placeholder: "fateh", value: "{ident}",
                                    oninput: move |e| ident.set(e.value()),
                                }
                            }
                            div { class: "ox-field",
                                label { r#for: "claim-pass", class: "ox-label", "رمز عبور (حداقل ۸ کاراکتر)" }
                                input {
                                    id: "claim-pass", class: "ox-input", r#type: "password",
                                    value: "{pass}", oninput: move |e| pass.set(e.value()),
                                }
                            }
                            div { class: "ox-field",
                                label { r#for: "claim-confirm", class: "ox-label", "تکرار رمز عبور" }
                                input {
                                    id: "claim-confirm", class: "ox-input", r#type: "password",
                                    value: "{confirm_pass}", oninput: move |e| confirm_pass.set(e.value()),
                                }
                            }
                            button { r#type: "submit", class: "ox-btn", disabled: *busy.read(),
                                if *busy.read() { "در حال ثبت..." } else { "فعال‌سازی حساب مدیر کل" }
                            }
                        }
                    } else {
                        form { onsubmit: on_login, style: "display:flex;flex-direction:column;gap:14px;",
                            div { class: "ox-field",
                                label { r#for: "login-ident", class: "ox-label", "نام کاربری یا ایمیل" }
                                input {
                                    id: "login-ident", class: "ox-input", r#type: "text",
                                    value: "{ident}", oninput: move |e| ident.set(e.value()),
                                }
                            }
                            div { class: "ox-field",
                                label { r#for: "login-pass", class: "ox-label", "رمز عبور" }
                                input {
                                    id: "login-pass", class: "ox-input", r#type: "password",
                                    value: "{pass}", oninput: move |e| pass.set(e.value()),
                                }
                            }
                            button { r#type: "submit", class: "ox-btn", disabled: *busy.read(),
                                if *busy.read() { "در حال ورود..." } else { "ورود" }
                            }
                        }
                    }

                    if let Some((ok, msg)) = status.read().as_ref() {
                        p { style: if *ok { "margin-top:14px;color:#10b981;font-size:0.9rem;" } else { "margin-top:14px;color:#ff7f41;font-size:0.9rem;" }, "{msg}" }
                    }
                    if let Some(s) = session.read().as_ref() {
                        div { style: "margin-top:14px;font-size:0.86rem;color:#10b981;display:flex;flex-direction:column;gap:8px;",
                            div {
                                "نقش: {s.role} · وضعیت موبایل: "
                                if s.phone_verified { "تایید شده توسط مدیر" } else { "در انتظار تایید مدیر" }
                            }
                            div { style: "display:flex;gap:8px;flex-wrap:wrap;",
                                Link { to: Route::Executive {}, class: "ox-btn ox-btn-ghost", "داشبورد مدیریت" }
                                Link { to: Route::Ops {}, class: "ox-btn ox-btn-ghost", "عملیات" }
                                Link { to: Route::Workbench {}, class: "ox-btn ox-btn-ghost", "کارگاه" }
                            }
                        }
                    }
                    div { style: "margin-top:20px;border-top:1px solid rgba(255,255,255,0.08);padding-top:12px;",
                        Link { to: Route::Home {}, class: "ox-link", "→ بازگشت به صفحه اصلی" }
                    }
                }
            }
        }
    }
}

#[component]
fn Executive() -> Element {
    let summary = use_server_future(get_executive_summary_action)?;
    rsx! {
        div { class: "ox-shell", dir: "rtl", lang: "fa",
            Navbar {}
            main { style: "max-width:1120px;margin:0 auto;padding:36px 24px;",
                h1 { style: "font-size:1.7rem;margin:0 0 8px;", "داشبورد مدیریت کل" }
                p { style: "color:#b8b5be;margin:0 0 24px;", "نمای زنده تعداد رکوردهای هسته SurrealDB." }
                match &*summary.read() {
                    Some(Ok(s)) => rsx! {
                        div { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;",
                            div { class: "ox-card", div { style: "color:#7e7b86;font-size:0.85rem;", "کاربران" } div { class: "ox-mono", style: "font-size:1.8rem;color:#ff7f41;", "{s.users_count}" } }
                            div { class: "ox-card", div { style: "color:#7e7b86;font-size:0.85rem;", "کیت‌ها و بردها" } div { class: "ox-mono", style: "font-size:1.8rem;color:#10b981;", "{s.kits_count}" } }
                            div { class: "ox-card", div { style: "color:#7e7b86;font-size:0.85rem;", "قطعات انبار" } div { class: "ox-mono", style: "font-size:1.8rem;color:#f8f8fa;", "{s.parts_count}" } }
                            div { class: "ox-card", div { style: "color:#7e7b86;font-size:0.85rem;", "سفارش‌های تولید" } div { class: "ox-mono", style: "font-size:1.8rem;color:#eab308;", "{s.orders_count}" } }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:#ff7f41;", "خطا: {e}" } },
                    None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
                }
            }
        }
    }
}

#[component]
fn Ops() -> Element {
    let parts = use_server_future(list_parts_action)?;
    rsx! {
        div { class: "ox-shell", dir: "rtl", lang: "fa",
            Navbar {}
            main { style: "max-width:1120px;margin:0 auto;padding:36px 24px;",
                h1 { style: "font-size:1.7rem;margin:0 0 8px;", "عملیات، انبار و تولید" }
                p { style: "color:#b8b5be;margin:0 0 24px;", "موجودی زنده قطعات الکترونیک انبار مرکزی." }
                match &*parts.read() {
                    Some(Ok(rows)) => rsx! {
                        div { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;",
                            for p in rows {
                                div { class: "ox-card",
                                    div { class: "ox-mono", style: "font-size:0.8rem;color:#ff7f41;", "{p.part_code}" }
                                    div { style: "font-weight:600;margin:6px 0;", "{p.name_fa}" }
                                    div { style: "font-size:0.85rem;color:#b8b5be;", "موجودی: {p.stock_qty} · رزرو: {p.reserved_qty} · قفسه: {p.bin_location}" }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:#ff7f41;", "خطا: {e}" } },
                    None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
                }
            }
        }
    }
}

#[component]
fn Workbench() -> Element {
    let wos = use_server_future(list_workorders_action)?;
    rsx! {
        div { class: "ox-shell", dir: "rtl", lang: "fa",
            Navbar {}
            main { style: "max-width:1120px;margin:0 auto;padding:36px 24px;",
                h1 { style: "font-size:1.7rem;margin:0 0 8px;", "میز کارگاه SMT" }
                p { style: "color:#b8b5be;margin:0 0 24px;", "دستور کارهای فعال خط مونتاژ و تست." }
                match &*wos.read() {
                    Some(Ok(rows)) => rsx! {
                        div { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;",
                            for w in rows {
                                div { class: "ox-card",
                                    div { class: "ox-mono", style: "font-size:0.8rem;color:#10b981;", "{w.kit_code} · {w.status}" }
                                    div { style: "font-weight:600;margin:6px 0;", "مرحله: {w.stage}" }
                                    div { style: "font-size:0.85rem;color:#b8b5be;", "اپراتور: {w.worker_name} · پیشرفت: {w.qty_done}/{w.qty_target}" }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:#ff7f41;", "خطا: {e}" } },
                    None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
                }
            }
        }
    }
}

#[component]
fn VipPortal() -> Element {
    let kits = use_server_future(list_kits_action)?;
    rsx! {
        div { class: "ox-shell", dir: "rtl", lang: "fa",
            Navbar {}
            main { style: "max-width:1120px;margin:0 auto;padding:36px 24px;",
                h1 { style: "font-size:1.7rem;margin:0 0 8px;", "پرتال مشتریان OEM" }
                p { style: "color:#b8b5be;margin:0 0 24px;", "کاتالوگ زنده کیت‌ها و بردهای صنعتی Oxide-Tech." }
                match &*kits.read() {
                    Some(Ok(rows)) => rsx! {
                        div { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;",
                            for k in rows {
                                div { class: "ox-card",
                                    div { class: "ox-mono", style: "font-size:0.8rem;color:#ff7f41;", "{k.code}" }
                                    div { style: "font-weight:600;margin:6px 0;", "{k.name_fa}" }
                                    div { style: "font-size:0.85rem;color:#b8b5be;", "موجودی آماده: {k.stock_qty} · دسته: {k.category}" }
                                    div { class: "ox-mono", style: "font-size:0.9rem;color:#10b981;margin-top:8px;", "{k.sale_price_irr} IRR" }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:#ff7f41;", "خطا: {e}" } },
                    None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
                }
            }
        }
    }
}

#[component]
fn NotFound(segments: Vec<String>) -> Element {
    let path = segments.join("/");
    rsx! {
        div { class: "ox-shell", dir: "rtl", lang: "fa",
            Navbar {}
            main { style: "max-width:600px;margin:64px auto;padding:0 24px;text-align:center;",
                div { class: "ox-card",
                    div { class: "ox-mono", style: "font-size:2.5rem;color:#ff7f41;text-align:center;", "404" }
                    h1 { style: "font-size:1.3rem;margin:8px 0;", "صفحه مورد نظر یافت نشد" }
                    p { style: "color:#7e7b86;font-size:0.9rem;margin:0 0 20px;", "/{path}" }
                    Link { to: Route::Home {}, class: "ox-btn", "بازگشت به خانه" }
                }
            }
        }
    }
}
