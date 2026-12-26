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
use oxide_core::money::{format_money, CurrencyDisplay};
use components::charts::{
    BarChart, ChartDatum, ColumnChart, FunnelChart, HeatmapGrid, LineAreaChart, LineSeries,
    RadialGauge, ScatterPlot, ScatterPoint, Sparkline,
};
use components::hologram_viewer::ViewerDevice;
use components::live_tickers::LiveStopwatchTicker;
use components::marketing::MarketingSections;
use components::webgl_cad_viewer::WebGlCadViewer;
use pages::accounting::Accounting;
use pages::admin::Admin;
use pages::crm_vip::CrmVip;
use pages::pricing::Pricing;
use server_fns::{
    adjust_part_stock_action, claim_admin_action, create_paid_rma_action, create_todo_action,
    draft_pack_po_action, get_bootstrap_status, get_executive_bi_action,
    get_executive_summary_action, get_session_action,
    import_altium_bom_action, list_audit_logs_action, list_bom_revisions_action, list_kits_action,
    list_parts_action, list_purchase_drafts_action, list_rma_repairs_action, list_todos_action,
    list_warehouse_balances_action, list_workorders_action, login_action, logout_action,
    record_strike_action, record_triage_action, sync_stopwatch_batch_action, toggle_todo_action,
    transfer_stock_action, update_workorder_progress_action, CreatePaidRmaRequest,
    DraftPackPoRequest, SessionInfo,
};
use theme::{
    build_stylesheet, IMG_AUTH_HERO, IMG_ENCLOSURE, IMG_EXEC_BANNER, IMG_LOGO, IMG_OSCILLOSCOPE,
    IMG_SILICON, IMG_VIP_BANNER,
};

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
fn Navbar() -> Element {
    let mut state = use_context::<AppState>();
    let mut menu_open = use_signal(|| false);
    let is_fa = *state.lang_fa.read();
    let logged_in = state.session.read().is_some();

    rsx! {
        header { class: "ox-nav",
            Link { to: Route::Home {}, class: "ox-brand",
                img { src: IMG_LOGO, alt: "Oxide-Tech Logo" }
                span { "oxide-" span { class: "ox-brand-accent", "tech" } }
            }
            nav { class: "ox-nav-center",
                a { href: "/#manifesto", class: "ox-nav-link", if is_fa { "اصول مهندسی" } else { "Manifesto" } }
                a { href: "/#techstack", class: "ox-nav-link", if is_fa { "معماری فنی" } else { "Architecture" } }
                a { href: "/#inventory", class: "ox-nav-link", if is_fa { "ماژول‌های سخت‌افزاری" } else { "Hardware" } }
                a { href: "/#architects", class: "ox-nav-link", if is_fa { "تیم رهبری" } else { "Team" } }
                a { href: "/#opensource", class: "ox-nav-link", if is_fa { "متن‌باز" } else { "Open Source" } }
            }
            div { class: "ox-nav-actions",
                button {
                    class: "ox-lang-btn",
                    r#type: "button",
                    onclick: move |_| state.lang_fa.set(!is_fa),
                    if is_fa { "EN" } else { "FA" }
                }
                Link { to: if logged_in { Route::Executive {} } else { Route::Login {} }, class: "ox-btn ox-btn-sm",
                    if logged_in {
                        if is_fa { "ورود به پنل" } else { "Workspace" }
                    } else if is_fa {
                        "ورود به پرتال"
                    } else {
                        "Portal Login"
                    }
                }
                button {
                    class: "ox-menu-btn",
                    r#type: "button",
                    aria_label: if is_fa { "منو" } else { "Menu" },
                    onclick: move |_| {
                        let cur = *menu_open.read();
                        menu_open.set(!cur);
                    },
                    "☰"
                }
            }
        }
        if *menu_open.read() {
            div { class: "ox-drawer",
                a { href: "/#manifesto", class: "ox-nav-link", onclick: move |_| menu_open.set(false), if is_fa { "اصول مهندسی" } else { "Manifesto" } }
                a { href: "/#techstack", class: "ox-nav-link", onclick: move |_| menu_open.set(false), if is_fa { "معماری فنی" } else { "Architecture" } }
                a { href: "/#inventory", class: "ox-nav-link", onclick: move |_| menu_open.set(false), if is_fa { "ماژول‌های سخت‌افزاری" } else { "Hardware" } }
                Link { to: Route::VipPortal {}, class: "ox-nav-link", onclick: move |_| menu_open.set(false), if is_fa { "پرتال مشتریان OEM" } else { "OEM Portal" } }
                Link { to: Route::Login {}, class: "ox-btn ox-btn-sm", onclick: move |_| menu_open.set(false), if is_fa { "ورود به پرتال" } else { "Portal Login" } }
            }
        }
    }
}

struct ShowcaseDevice {
    code: &'static str,
    title_fa: &'static str,
    badge: &'static str,
    short_fa: &'static str,
    img: Asset,
}

#[component]
fn Home() -> Element {
    let state = use_context::<AppState>();
    let is_fa = *state.lang_fa.read();
    let kits = use_server_future(list_kits_action)?;

    let device_idx = use_signal(|| 0usize);

    let devices = [
        ShowcaseDevice { code: "01", title_fa: "محفظه صنعتی لبه (Edge Enclosure)", badge: "IP65 · Anodized Aluminum", short_fa: "01 محفظه لبه", img: IMG_ENCLOSURE },
        ShowcaseDevice { code: "02", title_fa: "تست اسیلوسکوپ و کالیبراسیون", badge: "500MHz · Lab QA", short_fa: "02 اسیلوسکوپ", img: IMG_OSCILLOSCOPE },
        ShowcaseDevice { code: "03", title_fa: "معماری سیلیکون و برد ۴ لایه", badge: "STM32H743 · ENIG", short_fa: "03 معماری برد", img: IMG_SILICON },
        ShowcaseDevice { code: "04", title_fa: "مرکز فرماندهی و تله‌متری", badge: "Real-Time Telemetry", short_fa: "04 تله‌متری", img: IMG_EXEC_BANNER },
        ShowcaseDevice { code: "05", title_fa: "بنر تولید انبوه OEM", badge: "Series Production", short_fa: "05 تولید OEM", img: IMG_VIP_BANNER },
    ];
    let active = &devices[*device_idx.read() % devices.len()];

    rsx! {
        div { class: "ox-shell ox-pcb-bg", dir: if is_fa { "rtl" } else { "ltr" }, lang: if is_fa { "fa" } else { "en" },
            Navbar {}

            section { class: "ox-hero",
                div {
                    div { class: "ox-eyebrow",
                        span { class: "ox-eyebrow-line" }
                        span { if is_fa { "سیستم‌های نهفته صنعتی · RTIC v2 · Rust no_std" } else { "Industrial Embedded Systems · RTIC v2 · Rust no_std" } }
                    }
                    h1 {
                        if is_fa { "نسل جدید سیستم‌های نهفته و صنعتی؛" } else { "Next-Generation Embedded & Industrial Systems;" }
                        span { class: "ox-hero-accent",
                            if is_fa { "از پردازش لبه‌ای (Edge) تا هوش مصنوعی مستقل" } else { "From Edge Compute to Sovereign AI" }
                        }
                    }
                    div { class: "ox-hero-ticker",
                        strong { if is_fa { "زبان Rust (no_std)" } else { "Rust (no_std)" } }
                        span { "—" }
                        span { dir: "ltr", style: "unicode-bidi:isolate;", "{active.code} / 05" }
                    }
                    p { class: "ox-hero-lead",
                        if is_fa {
                            "ترکیب ۲۳ سال تجربه در طراحی سخت‌افزار با ایمنی و کارایی زبان Rust. ما سیستم‌هایی می‌سازیم که هوشمند، فوق‌العاده سریع و برای کارکرد دائمی در حساس‌ترین محیط‌های صنعتی و آزمایشگاهی طراحی شده‌اند."
                        } else {
                            "Combining 23+ years of industrial hardware design with Rust safety and determinism. Built for continuous operation in mission-critical factory and laboratory environments."
                        }
                    }
                    div { class: "ox-hero-ctas",
                        a { href: "#inventory", class: "ox-btn", if is_fa { "مشاهده راهکارهای فنی ←" } else { "Explore Hardware →" } }
                        Link { to: Route::VipPortal {}, class: "ox-btn ox-btn-ghost", if is_fa { "پرتال مشتریان OEM" } else { "OEM Portal" } }
                    }
                }

                WebGlCadViewer {
                    devices: devices
                        .iter()
                        .map(|d| ViewerDevice {
                            code: d.code,
                            title_fa: d.title_fa,
                            short_fa: d.short_fa,
                            badge: d.badge,
                            img: d.img,
                        })
                        .collect(),
                    active_idx: device_idx,
                    is_fa,
                }
            }

            div { class: "ox-kpi-strip",
                div { class: "ox-kpi", div { class: "ox-kpi-val", dir: "ltr", style: "color:var(--accent-bright);display:inline-block;", "23+" } div { class: "ox-kpi-lbl", if is_fa { "سال طراحی برد و EMI/EMC صنعتی" } else { "Years PCB & EMI/EMC Design" } } }
                div { class: "ox-kpi", div { class: "ox-kpi-val", dir: "ltr", style: "color:var(--success);display:inline-block;", "0 B" } div { class: "ox-kpi-lbl", if is_fa { "مصرف هیپ در فریمورک no_std" } else { "Heap Allocation in no_std Firmware" } } }
                div { class: "ox-kpi", div { class: "ox-kpi-val", dir: "ltr", style: "display:inline-block;", "1500V" } div { class: "ox-kpi-lbl", if is_fa { "ایزولاسیون گالوانیک باس صنعتی" } else { "Industrial Bus Galvanic Isolation" } } }
                div { class: "ox-kpi", div { class: "ox-kpi-val", dir: "ltr", style: "color:var(--accent-bright);display:inline-block;", "100%" } div { class: "ox-kpi-lbl", if is_fa { "ذخیره‌سازی مستقل SurrealKV" } else { "Local-First SurrealKV Storage" } } }
            }

            section { id: "manifesto", class: "ox-section",
                div { class: "ox-grid-2",
                    div {
                        h2 { class: "ox-section-title", if is_fa { "اصول مهندسی اکساید تک" } else { "Oxide-Tech Engineering Manifesto" } }
                        p { class: "ox-section-sub",
                            if is_fa {
                                "بدون وابستگی ابری، بدون حافظه پویای کنترل‌نشده و با تضمین بازگشت به حالت امن (Safe-State Failover) در سخت‌ترین شرایط محیطی."
                            } else {
                                "Zero cloud dependency, bounded static memory, and guaranteed Safe-State Failover in harsh industrial environments."
                            }
                        }
                        div { class: "ox-grid-2",
                            div { class: "ox-card", div { style: "color:var(--accent-bright);font-weight:700;margin-bottom:4px;", "Determinism" } div { style: "font-size:0.86rem;color:var(--text-muted);", if is_fa { "پاسخ قطعی لحظه‌ای با RTIC v2 و تایمرهای سخت‌افزاری." } else { "Deterministic real-time response with RTIC v2 and hardware timers." } } }
                            div { class: "ox-card", div { style: "color:var(--success);font-weight:700;margin-bottom:4px;", "Offline-First" } div { style: "font-size:0.86rem;color:var(--text-muted);", if is_fa { "فونت، تصویر، دیتابیس و احراز هویت ۱۰۰٪ محلی." } else { "100% local fonts, media, database, and authentication." } } }
                        }
                    }
                    img { src: IMG_SILICON, alt: "Industrial Silicon Architecture", class: "ox-card-img" }
                }
            }

            section { id: "techstack", class: "ox-section",
                h2 { class: "ox-section-title", if is_fa { "معماری فنی تمام‌راست" } else { "All-Rust Technical Architecture" } }
                p { class: "ox-section-sub", if is_fa { "یک باینری مستقل شامل رابط کاربری، منطق کسب‌وکار و موتور ذخیره‌سازی داخلی." } else { "A single self-contained binary bundling UI, business logic, and embedded storage." } }
                div { class: "ox-grid-3",
                    div { class: "ox-card", span { class: "ox-badge ox-badge-accent", "Firmware" } h3 { style: "margin:10px 0 6px;", "STM32 / ESP32 no_std" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", if is_fa { "RTIC v2، Embassy، Watchdog و پروتکل‌های RS485 / CAN-FD / MQTT." } else { "RTIC v2, Embassy, hardware watchdog, and RS485 / CAN-FD / MQTT." } } }
                    div { class: "ox-card", span { class: "ox-badge ox-badge-ok", "Backend" } h3 { style: "margin:10px 0 6px;", "Monolith + SurrealDB" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", if is_fa { "فراخوانی مستقیم درون‌پروسه‌ای با Scrypt، RBAC و لاگ ممیزی." } else { "Direct in-process calls with Scrypt auth, RBAC, and audit logging." } } }
                    div { class: "ox-card", span { class: "ox-badge", "Frontend" } h3 { style: "margin:10px 0 6px;", "Dioxus 0.7 Fullstack" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", if is_fa { "رندر سریع SSR/WASM با تایپوگرافی بومی Vazirmatn RTL." } else { "Fast SSR/WASM rendering with bundled local variable fonts." } } }
                }
            }

            section { id: "inventory", class: "ox-section",
                h2 { class: "ox-section-title", if is_fa { "ماژول‌های سخت‌افزاری" } else { "Hardware Modules" } }
                p { class: "ox-section-sub", if is_fa { "کاتالوگ زنده بردها و کنترلرهای صنعتی آماده سفارش OEM." } else { "Live catalog of industrial boards and controllers ready for OEM orders." } }
                match &*kits.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-grid-4",
                            for k in rows {
                                div { class: "ox-card",
                                    div { class: "ox-mono", style: "font-size:0.78rem;color:var(--accent-bright);", "{k.code}" }
                                    h3 { style: "font-size:1rem;margin:8px 0 6px;", if is_fa { "{k.name_fa}" } else { "{k.name_en}" } }
                                    p { style: "font-size:0.82rem;color:var(--text-subtle);margin:0 0 12px;", "{k.spec_summary}" }
                                    div { class: "ox-mono", style: "font-size:0.9rem;color:var(--success);font-weight:600;",
                                        "{format_money(k.sale_price_irr, CurrencyDisplay::Toman)}"
                                    }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", if is_fa { "خطا در دریافت کاتالوگ: {e}" } else { "Failed to load catalog: {e}" } } },
                    None => rsx! { div { class: "ox-card", if is_fa { "در حال بارگذاری کاتالوگ..." } else { "Loading catalog..." } } },
                }
            }

            section { id: "architects", class: "ox-section",
                h2 { class: "ox-section-title", if is_fa { "تیم رهبری و مهندسی" } else { "Leadership & Engineering" } }
                div { class: "ox-grid-2",
                    div { class: "ox-card", h3 { style: "margin:0 0 6px;", if is_fa { "معماری سیستم و فریمورک صنعتی" } else { "Systems & Industrial Firmware" } } p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "بیش از ۲۳ سال طراحی سخت‌افزارهای دقیق آزمایشگاهی، کنترل حرارتی و خطوط تولید." } else { "23+ years designing precision laboratory hardware, thermal control, and production lines." } } }
                    div { class: "ox-card", id: "opensource", h3 { style: "margin:0 0 6px;", if is_fa { "تعهد به اکوسیستم متن‌باز" } else { "Open-Source Commitment" } } p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "انتشار درایورهای Rust نهفته و ابزارهای کلاینت MQTT بدون هیپ برای جامعه مهندسی." } else { "Publishing embedded Rust drivers and heapless MQTT client crates for the community." } } }
                }
            }

            MarketingSections { is_fa }
            footer { class: "ox-footer",
                div { if is_fa { "© 1405 اکساید تک — سیستم‌های نهفته و کنترل صنعتی" } else { "© 2026 Oxide-Tech — Embedded & Industrial Control Systems" } }
                div { class: "ox-mono", "oxide-tech.com" }
            }
        }
    }
}

#[component]
fn Login() -> Element {
    let mut state = use_context::<AppState>();
    let nav = use_navigator();
    let is_fa = *state.lang_fa.read();

    let mut bootstrap = use_server_future(get_bootstrap_status)?;
    let mut ident = use_signal(String::new);
    let mut phone = use_signal(String::new);
    let mut pass = use_signal(String::new);
    let mut confirm_pass = use_signal(String::new);
    let mut busy = use_signal(|| false);
    let mut status = use_signal(|| Option::<(bool, String)>::None);

    let claim_required = bootstrap
        .read()
        .as_ref()
        .and_then(|r| r.as_ref().ok())
        .map(|b| b.admin_claim_required)
        .unwrap_or(false);

    let on_claim = move |ev: FormEvent| {
        ev.prevent_default();
        let u = ident.read().clone();
        let ph = phone.read().clone();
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
            let opt_ph = if ph.trim().is_empty() { None } else { Some(ph.trim().to_string()) };
            match claim_admin_action(opt_u, opt_ph, p).await {
                Ok(()) => {
                    status.set(Some((true, "حساب مدیر کل فعال شد. اکنون وارد شوید.".into())));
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
                    state.session.set(Some(s));
                    nav.push(Route::Executive {});
                }
                Err(e) => status.set(Some((false, e.to_string()))),
            }
            busy.set(false);
        });
    };

    rsx! {
        div { class: "ox-auth-split", dir: if is_fa { "rtl" } else { "ltr" }, lang: if is_fa { "fa" } else { "en" },
            div { class: "ox-auth-form-pane",
                div { style: "display:flex;align-items:center;justify-content:space-between;",
                    button { class: "ox-lang-btn", r#type: "button", onclick: move |_| state.lang_fa.set(!is_fa), if is_fa { "EN" } else { "FA" } }
                    span { style: "font-size:0.78rem;color:var(--text-subtle);display:inline-flex;align-items:center;gap:6px;",
                        span { dir: "ltr", class: "ox-mono", "/login" }
                        span { "·" }
                        span { if is_fa { "ورود مستقیم فعال" } else { "Direct Login" } }
                    }
                }

                div { style: "max-width:460px;width:100%;margin:40px auto;",
                    h1 { style: "font-size:1.75rem;margin:0 0 8px;",
                        if claim_required {
                            if is_fa { "راه‌اندازی اولیه مدیر کل" } else { "Initial Super Admin Setup" }
                        } else if is_fa {
                            "ورود به سامانه"
                        } else {
                            "Sign in to Oxide-OS"
                        }
                    }
                    p { style: "color:var(--text-muted);font-size:0.9rem;margin:0 0 24px;",
                        if claim_required {
                            if is_fa { "نام کاربری و رمز عبور مدیر کل را تنظیم کنید. پس از ثبت این بخش قفل می‌شود." } else { "Configure the initial Super Admin username and password. This screen locks once claimed." }
                        } else if is_fa {
                            "ورود مستقیم با نام کاربری و رمز عبور — بدون نیاز به پیامک."
                        } else {
                            "Direct username and password login — no paid SMS OTP required."
                        }
                    }

                    if claim_required {
                        form { onsubmit: on_claim, style: "display:flex;flex-direction:column;gap:16px;",
                            div { class: "ox-form-grid-2",
                                div { class: "ox-field",
                                    label { r#for: "claim-user", class: "ox-label", "نام کاربری مدیر کل" }
                                    input { id: "claim-user", class: "ox-input", r#type: "text", placeholder: "fateh", value: "{ident}", oninput: move |e| ident.set(e.value()) }
                                }
                                div { class: "ox-field",
                                    label { r#for: "claim-phone", class: "ox-label", "شماره موبایل (اختیاری)" }
                                    input { id: "claim-phone", class: "ox-input", r#type: "tel", dir: "ltr", placeholder: "09123456789", value: "{phone}", oninput: move |e| phone.set(e.value()) }
                                }
                                div { class: "ox-field",
                                    label { r#for: "claim-pass", class: "ox-label", "رمز عبور (حداقل ۸ کاراکتر)" }
                                    input { id: "claim-pass", class: "ox-input", r#type: "password", value: "{pass}", oninput: move |e| pass.set(e.value()) }
                                }
                                div { class: "ox-field",
                                    label { r#for: "claim-confirm", class: "ox-label", "تکرار رمز عبور" }
                                    input { id: "claim-confirm", class: "ox-input", r#type: "password", value: "{confirm_pass}", oninput: move |e| confirm_pass.set(e.value()) }
                                }
                            }
                            button { r#type: "submit", class: "ox-btn", style: "width:100%;padding:12px;", disabled: *busy.read(),
                                if *busy.read() { "در حال ثبت..." } else { "فعال‌سازی حساب مدیر کل و ورود" }
                            }
                        }
                    } else {
                        form { onsubmit: on_login, style: "display:flex;flex-direction:column;gap:16px;",
                            div { class: "ox-field",
                                label { r#for: "login-ident", class: "ox-label", "نام کاربری یا ایمیل" }
                                input { id: "login-ident", class: "ox-input", r#type: "text", value: "{ident}", oninput: move |e| ident.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "login-pass", class: "ox-label", "رمز عبور" }
                                input { id: "login-pass", class: "ox-input", r#type: "password", value: "{pass}", oninput: move |e| pass.set(e.value()) }
                            }
                            button { r#type: "submit", class: "ox-btn", style: "width:100%;padding:12px;", disabled: *busy.read(),
                                if *busy.read() { "در حال ورود..." } else { "ورود به سامانه" }
                            }
                        }
                    }

                    if let Some((ok, msg)) = status.read().as_ref() {
                        p { style: if *ok { "margin-top:14px;color:var(--success);font-size:0.88rem;" } else { "margin-top:14px;color:var(--danger);font-size:0.88rem;" }, "{msg}" }
                    }
                    div { class: "ox-auth-mobile-brand", style: "margin-top:18px;margin-bottom:0;border-bottom:none;padding-bottom:0;",
                        div { style: "display:inline-flex;align-items:center;gap:8px;font-weight:700;",
                            img { src: IMG_LOGO, alt: "Oxide-Tech Logo", style: "width:24px;height:24px;" }
                            span { "اکساید تک" }
                        }
                        Link { to: Route::Home {}, class: "ox-nav-link", if is_fa { "→ صفحه اصلی" } else { "← Home" } }
                    }
                }

                div { style: "display:flex;justify-content:space-between;font-size:0.78rem;color:var(--text-subtle);",
                    span { "حساب‌های کاربری صرفاً توسط مدیر کل ایجاد می‌شوند." }
                    span { class: "ox-mono", "Oxide-OS" }
                }
            }

            div { class: "ox-auth-visual",
                img { src: IMG_AUTH_HERO, alt: "Oxide-Tech Industrial PCB", class: "ox-auth-bg" }
                div { style: "display:flex;align-items:center;justify-content:space-between;",
                    div { style: "display:inline-flex;align-items:center;gap:8px;font-weight:700;",
                        img { src: IMG_LOGO, alt: "Logo", style: "width:26px;height:26px;" }
                        span { "اکساید تک" }
                    }
                    Link { to: Route::Home {}, class: "ox-nav-link", style: "color:var(--text);", if is_fa { "→ بازگشت به صفحه معرفی" } else { "← Back to home" } }
                }
                div {
                    div { style: "color:var(--accent-bright);font-size:0.84rem;font-weight:600;margin-bottom:8px;", "سامانه یکپارچه تولید و مهندسی · تهران / کرج" }
                    h2 { style: "font-size:clamp(1.6rem,2.6vw,2.4rem);line-height:1.3;margin:0 0 12px;max-width:18ch;",
                        "کنترل دقیق خط تولید، انبار و مالی در یک هسته واحد"
                    }
                    p { style: "color:var(--text-muted);font-size:0.9rem;margin:0 0 24px;max-width:46ch;",
                        "دسترسی اختصاصی تیم مهندسی، سرپرستان کارگاه و شرکای OEM با ایزوله‌سازی کامل نقشی."
                    }
                    div { class: "ox-auth-meta",
                        div { div { style: "color:var(--text-subtle);", "هسته داده" } div { style: "font-weight:600;", "SurrealKV بومی" } }
                        div { div { style: "color:var(--text-subtle);", "احراز هویت" } div { style: "font-weight:600;", "Scrypt + RBAC" } }
                        div { div { style: "color:var(--text-subtle);", "کنترل دسترسی" } div { style: "font-weight:600;", "تفکیک نقشی کامل" } }
                    }
                }
            }
        }
    }
}

#[component]
fn WorkspaceChrome(active: Route, children: Element) -> Element {
    let mut state = use_context::<AppState>();
    let nav = use_navigator();
    let sess = state.session.read().clone();
    let is_fa = *state.lang_fa.read();
    let mut drawer_open = use_signal(|| false);

    let on_logout = move |_| {
        spawn(async move {
            let _ = logout_action().await;
            state.session.set(None);
            nav.push(Route::Login {});
        });
    };

    rsx! {
        div { class: "ox-ws", dir: if is_fa { "rtl" } else { "ltr" }, lang: if is_fa { "fa" } else { "en" },
            div { class: "ox-ws-mobile-bar",
                Link { to: Route::Home {}, class: "ox-brand",
                    img { src: IMG_LOGO, alt: "Logo" }
                    span { "oxide-" span { class: "ox-brand-accent", "tech" } }
                }
                div { style: "display:flex;align-items:center;gap:8px;",
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        onclick: move |_| state.lang_fa.set(!is_fa),
                        if is_fa { "EN" } else { "FA" }
                    }
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        aria_label: if is_fa { "منو" } else { "Menu" },
                        onclick: move |_| {
                            let cur = *drawer_open.read();
                            drawer_open.set(!cur);
                        },
                        "☰"
                    }
                }
            }
            if *drawer_open.read() {
                div { class: "ox-ws-drawer",
                    Link { to: Route::Executive {}, class: if active == (Route::Executive {}) { "ox-ws-link active" } else { "ox-ws-link" }, onclick: move |_| drawer_open.set(false), if is_fa { "داشبورد مدیریت کل" } else { "Executive" } }
                    Link { to: Route::Ops {}, class: if active == (Route::Ops {}) { "ox-ws-link active" } else { "ox-ws-link" }, onclick: move |_| drawer_open.set(false), if is_fa { "عملیات و انبار" } else { "Ops & Inventory" } }
                    Link { to: Route::Accounting {}, class: if active == (Route::Accounting {}) { "ox-ws-link active" } else { "ox-ws-link" }, onclick: move |_| drawer_open.set(false), if is_fa { "حسابداری و چک صیادی" } else { "Accounting" } }
                    Link { to: Route::Pricing {}, class: if active == (Route::Pricing {}) { "ox-ws-link active" } else { "ox-ws-link" }, onclick: move |_| drawer_open.set(false), if is_fa { "قیمت‌گذاری پویا" } else { "Pricing" } }
                    Link { to: Route::CrmVip {}, class: if active == (Route::CrmVip {}) { "ox-ws-link active" } else { "ox-ws-link" }, onclick: move |_| drawer_open.set(false), if is_fa { "CRM و مشتریان OEM" } else { "CRM & OEM" } }
                    Link { to: Route::Admin {}, class: if active == (Route::Admin {}) { "ox-ws-link active" } else { "ox-ws-link" }, onclick: move |_| drawer_open.set(false), if is_fa { "مرکز کنترل و CMS" } else { "Admin & CMS" } }
                    Link { to: Route::Workbench {}, class: if active == (Route::Workbench {}) { "ox-ws-link active" } else { "ox-ws-link" }, onclick: move |_| drawer_open.set(false), if is_fa { "میز کارگاه SMT" } else { "SMT Workbench" } }
                    Link { to: Route::VipPortal {}, class: if active == (Route::VipPortal {}) { "ox-ws-link active" } else { "ox-ws-link" }, onclick: move |_| drawer_open.set(false), if is_fa { "پرتال مشتریان OEM" } else { "OEM Portal" } }
                    if sess.is_some() {
                        button { class: "ox-btn ox-btn-ghost ox-btn-sm", r#type: "button", onclick: on_logout, if is_fa { "خروج از حساب" } else { "Sign Out" } }
                    }
                }
            }
            aside { class: "ox-ws-side",
                div { style: "display:flex;align-items:center;justify-content:space-between;gap:8px;",
                    Link { to: Route::Home {}, class: "ox-brand",
                        img { src: IMG_LOGO, alt: "Logo" }
                        span { "oxide-" span { class: "ox-brand-accent", "tech" } }
                    }
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        onclick: move |_| state.lang_fa.set(!is_fa),
                        if is_fa { "EN" } else { "FA" }
                    }
                }
                nav { class: "ox-ws-nav",
                    Link { to: Route::Executive {}, class: if active == (Route::Executive {}) { "ox-ws-link active" } else { "ox-ws-link" }, if is_fa { "داشبورد مدیریت کل" } else { "Executive" } }
                    Link { to: Route::Ops {}, class: if active == (Route::Ops {}) { "ox-ws-link active" } else { "ox-ws-link" }, if is_fa { "عملیات و انبار" } else { "Ops & Inventory" } }
                    Link { to: Route::Accounting {}, class: if active == (Route::Accounting {}) { "ox-ws-link active" } else { "ox-ws-link" }, if is_fa { "حسابداری و چک صیادی" } else { "Accounting" } }
                    Link { to: Route::Pricing {}, class: if active == (Route::Pricing {}) { "ox-ws-link active" } else { "ox-ws-link" }, if is_fa { "قیمت‌گذاری پویا" } else { "Pricing" } }
                    Link { to: Route::CrmVip {}, class: if active == (Route::CrmVip {}) { "ox-ws-link active" } else { "ox-ws-link" }, if is_fa { "CRM و مشتریان OEM" } else { "CRM & OEM" } }
                    Link { to: Route::Admin {}, class: if active == (Route::Admin {}) { "ox-ws-link active" } else { "ox-ws-link" }, if is_fa { "مرکز کنترل و CMS" } else { "Admin & CMS" } }
                    Link { to: Route::Workbench {}, class: if active == (Route::Workbench {}) { "ox-ws-link active" } else { "ox-ws-link" }, if is_fa { "میز کارگاه SMT" } else { "SMT Workbench" } }
                    Link { to: Route::VipPortal {}, class: if active == (Route::VipPortal {}) { "ox-ws-link active" } else { "ox-ws-link" }, if is_fa { "پرتال مشتریان OEM" } else { "OEM Portal" } }
                }
                div { style: "margin-top:auto;display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--border-subtle);padding-top:14px;",
                    if let Some(s) = sess {
                        div { style: "font-size:0.84rem;",
                            div { style: "font-weight:600;", if is_fa { "{s.full_name_fa}" } else { "{s.full_name_en}" } }
                            span { class: "ox-badge ox-badge-accent", "{s.role}" }
                        }
                        button { class: "ox-btn ox-btn-ghost ox-btn-sm", r#type: "button", onclick: on_logout, if is_fa { "خروج از حساب" } else { "Sign Out" } }
                    } else if active == (Route::VipPortal {}) {
                        Link { to: Route::Login {}, class: "ox-btn ox-btn-sm", if is_fa { "ورود به سامانه" } else { "Sign In" } }
                    }
                }
            }
            main { class: "ox-ws-main", {children} }
        }
    }
}

#[component]
fn AuthRequiredCard(title: &'static str) -> Element {
    let state = use_context::<AppState>();
    let is_fa = *state.lang_fa.read();
    rsx! {
        div { class: "ox-card", style: "max-width:560px;",
            span { class: "ox-badge ox-badge-accent", "RBAC Guard" }
            h1 { style: "font-size:1.5rem;margin:12px 0 8px;", "{title}" }
            p { style: "color:var(--text-muted);margin:0 0 20px;",
                if is_fa {
                    "این بخش نیازمند احراز هویت معتبر است. لطفاً ابتدا با حساب مجاز وارد سامانه شوید."
                } else {
                    "This section requires an authenticated session. Please sign in with an authorized account."
                }
            }
            Link { to: Route::Login {}, class: "ox-btn", if is_fa { "ورود به سامانه" } else { "Sign In" } }
        }
    }
}

#[component]
fn Executive() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();

    let content = match has_session {
        false => {
            let guard_title = if is_fa { "داشبورد مدیریت کل" } else { "Executive Dashboard" };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let summary = use_server_future(get_executive_summary_action)?;
            let bi_res = use_server_future(get_executive_bi_action)?;
            let logs = use_server_future(list_audit_logs_action)?;
            rsx! {
                div { class: "ox-banner",
                    img { src: IMG_EXEC_BANNER, alt: "Executive Command" }
                    div {
                        h1 { style: "margin:0 0 4px;font-size:1.75rem;", if is_fa { "داشبورد مدیریت کل" } else { "Executive Dashboard" } }
                        p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "نمای زنده هسته SurrealDB و شاخص‌های کلیدی" } else { "Live SurrealDB core status and key metrics" } }
                    }
                }
                match &*summary.read() {
                    Some(Ok(s)) => rsx! {
                        div { class: "ox-grid-4",
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", if is_fa { "کاربران" } else { "Users" } } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--accent-bright);", "{s.users_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", if is_fa { "کیت‌ها و بردها" } else { "Kits & Boards" } } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--success);", "{s.kits_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", if is_fa { "قطعات انبار" } else { "Warehouse Parts" } } div { class: "ox-mono", style: "font-size:1.9rem;", "{s.parts_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", if is_fa { "سفارش‌های تولید" } else { "Production Orders" } } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--warning);", "{s.orders_count}" } }
                        }
                        div { class: "ox-grid-2", style: "gap:14px;margin-top:16px;",
                            BarChart {
                                title: (if is_fa { "نمای کلان موجودیت‌های هسته" } else { "Core Entity Footprint" }).to_string(),
                                data: vec![
                                    ChartDatum { label: if is_fa { "کاربران" } else { "Users" }.into(), value: s.users_count as f64, color: "#c97a3a" },
                                    ChartDatum { label: if is_fa { "کیت‌ها و بردها" } else { "Kits" }.into(), value: s.kits_count as f64, color: "#22c55e" },
                                    ChartDatum { label: if is_fa { "قطعات انبار" } else { "Parts" }.into(), value: s.parts_count as f64, color: "#38bdf8" },
                                    ChartDatum { label: if is_fa { "سفارش‌ها" } else { "Orders" }.into(), value: s.orders_count as f64, color: "#eab308" },
                                ],
                            }
                            ColumnChart {
                                title: (if is_fa { "مقایسه ستونی موجودیت‌ها" } else { "Entity Distribution (Columns)" }).to_string(),
                                data: vec![
                                    ChartDatum { label: "Users".into(), value: s.users_count as f64, color: "#c97a3a" },
                                    ChartDatum { label: "Kits".into(), value: s.kits_count as f64, color: "#22c55e" },
                                    ChartDatum { label: "Parts".into(), value: s.parts_count as f64, color: "#38bdf8" },
                                    ChartDatum { label: "Orders".into(), value: s.orders_count as f64, color: "#eab308" },
                                ],
                            }
                        }
                        div { class: "ox-grid-2", style: "gap:14px;margin-top:14px;",
                            LineAreaChart {
                                title: (if is_fa { "روند هزینه تاریخی و شاخص کلان (۱۴۰۰-۱۴۰۵)" } else { "Historical Cost & Index Trend (1400-1405)" }).to_string(),
                                labels: vec!["1400".into(), "1401".into(), "1402".into(), "1403".into(), "1404".into(), "1405".into()],
                                series: vec![
                                    LineSeries { name: "BOM Index".into(), color: "#c97a3a", points: vec![100.0, 128.0, 165.0, 210.0, 265.0, 310.0] },
                                    LineSeries { name: "CRC +15%".into(), color: "#38bdf8", points: vec![115.0, 147.0, 190.0, 241.0, 305.0, 356.0] },
                                ],
                            }
                            FunnelChart {
                                title: (if is_fa { "قیف فروش و تبدیل OEM (زنده)" } else { "OEM Sales & Lead Funnel (Live)" }).to_string(),
                                stages: match &*bi_res.read() {
                                    Some(Ok(b)) => vec![
                                        ChartDatum { label: if is_fa { "سرنخ جدید" } else { "New Leads" }.into(), value: b.crm_leads_new as f64, color: "#eab308" },
                                        ChartDatum { label: if is_fa { "ارتقایافته VIP" } else { "Graduated" }.into(), value: b.crm_leads_graduated as f64, color: "#22c55e" },
                                        ChartDatum { label: if is_fa { "تعمیرات RMA" } else { "RMA Repairs" }.into(), value: b.rma_repairs_count as f64, color: "#38bdf8" },
                                        ChartDatum { label: if is_fa { "ضایعات" } else { "Scrap Events" }.into(), value: b.scrap_events as f64, color: "#ef4444" },
                                    ],
                                    _ => vec![
                                        ChartDatum { label: "New Leads".into(), value: 0.0, color: "#eab308" },
                                    ],
                                },
                            }
                        }
                        div { class: "ox-grid-3", style: "gap:14px;margin-top:14px;",
                            RadialGauge {
                                title: (if is_fa { "سلامت تراز آزمایشی" } else { "Trial Balance Health" }).to_string(),
                                value_pct: match &*bi_res.read() {
                                    Some(Ok(b)) if b.trial_balance_ok => 100.0,
                                    Some(Ok(_)) => 0.0,
                                    _ => 100.0,
                                },
                                color: "#22c55e",
                            }
                            RadialGauge {
                                title: (if is_fa { "نسبت سلامت کیفیت" } else { "Quality Health Ratio" }).to_string(),
                                value_pct: match &*bi_res.read() {
                                    Some(Ok(b)) => (100.0 - (b.strike_proposals_count as f64) * 10.0).clamp(0.0, 100.0),
                                    _ => 100.0,
                                },
                                color: "#c97a3a",
                            }
                            div { class: "ox-card",
                                h3 { style: "margin:0 0 8px;font-size:0.95rem;", if is_fa { "روند هفتگی تولید" } else { "Weekly Output Trend" } }
                                Sparkline { points: vec![12.0, 18.0, 16.0, 24.0, 29.0, 27.0, 34.0], color: "#22c55e" }
                                div { style: "font-size:0.78rem;color:var(--text-subtle);margin-top:6px;", if is_fa { "روندی نمونه برای پایش سریع" } else { "Sample sparkline preview" } }
                            }
                        }
                        div { class: "ox-grid-2", style: "gap:14px;margin-top:14px;",
                            ScatterPlot {
                                title: (if is_fa { "زمان تأمین در برابر مصرف" } else { "Lead Time vs Burn Scatter" }).to_string(),
                                points: vec![
                                    ScatterPoint { x: 7.0, y: 24.0, label: "STM32".into(), color: "#c97a3a" },
                                    ScatterPoint { x: 14.0, y: 40.0, label: "IGBT".into(), color: "#ef4444" },
                                    ScatterPoint { x: 4.0, y: 12.0, label: "CAP".into(), color: "#22c55e" },
                                    ScatterPoint { x: 10.0, y: 18.0, label: "ISO".into(), color: "#38bdf8" },
                                ],
                            }
                            HeatmapGrid {
                                title: (if is_fa { "ماتریس بار ایستگاه × روز" } else { "Station × Day Load Heatmap" }).to_string(),
                                rows: vec!["Fatemeh".into(), "Marjan".into(), "Karen".into()],
                                cols: vec!["Sat".into(), "Sun".into(), "Mon".into(), "Tue".into()],
                                values: vec![
                                    vec![72.0, 88.0, 64.0, 91.0],
                                    vec![60.0, 74.0, 82.0, 78.0],
                                    vec![85.0, 92.0, 95.0, 70.0],
                                ],
                            }
                        }
                        div { class: "ox-card", style: "margin-top:20px;",
                            div { style: "font-size:0.82rem;color:var(--text-subtle);margin-bottom:6px;", if is_fa { "وضعیت هسته (فقط مدیر)" } else { "Core Diagnostics (Admin Only)" } }
                            div { class: "ox-mono", style: "color:var(--success);font-size:0.86rem;", "db_ok={s.db_ok} · {s.architecture}" }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", if is_fa { "خطا: {e}" } else { "Error: {e}" } } },
                    None => rsx! { div { class: "ox-card", if is_fa { "در حال بارگذاری..." } else { "Loading..." } } },
                }
                div { class: "ox-card", style: "margin-top:20px;",
                    h2 { style: "font-size:1.1rem;margin:0 0 12px;", if is_fa { "گزارش ممیزی اخیر" } else { "Recent Audit Log" } }
                    match &*logs.read() {
                        Some(Ok(rows)) if rows.is_empty() => rsx! { p { style: "color:var(--text-subtle);margin:0;font-size:0.86rem;", if is_fa { "هنوز رویدادی ثبت نشده است." } else { "No audit events recorded yet." } } },
                        Some(Ok(rows)) => rsx! {
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { if is_fa { "عامل" } else { "Actor" } } th { if is_fa { "نقش" } else { "Role" } } th { if is_fa { "رویداد" } else { "Event" } } th { if is_fa { "هدف" } else { "Target" } } } }
                                    tbody {
                                        for a in rows {
                                            tr {
                                                td { "{a.actor_name}" }
                                                td { class: "ox-mono", style: "font-size:0.8rem;", "{a.actor_role}" }
                                                td { if is_fa { "{a.action_fa}" } else { "{a.action_en}" } }
                                                td { class: "ox-mono", style: "font-size:0.8rem;", "{a.target}" }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { p { style: "color:var(--danger);margin:0;font-size:0.86rem;", if is_fa { "خطا: {e}" } else { "Error: {e}" } } },
                        None => rsx! { p { style: "color:var(--text-subtle);margin:0;font-size:0.86rem;", if is_fa { "در حال بارگذاری..." } else { "Loading..." } } },
                    }
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Executive {}, {content} } }
}

#[component]
fn Ops() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();

    let mut active_tab = use_signal(|| "stores".to_string());
    let mut query = use_signal(String::new);
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);

    // Transfer state (7 warehouses)
    let mut trf_from = use_signal(|| "Stores".to_string());
    let mut trf_to = use_signal(|| "Sub-Assembly".to_string());
    let mut trf_code = use_signal(String::new);
    let mut trf_qty = use_signal(|| "10".to_string());

    // Altium BOM state
    let mut bom_kit = use_signal(|| "OX-LAM-PRO".to_string());
    let mut bom_rev = use_signal(|| "Rev 2.0".to_string());
    let mut bom_fw = use_signal(String::new);
    let mut bom_csv = use_signal(|| {
        "Designator,Part Code,Description,Quantity,Note\nR1,R-10K-0603,10k resistor,4,pullup\n"
            .to_string()
    });

    // Pack PO draft state
    let mut po_part = use_signal(String::new);
    let mut po_supplier = use_signal(|| "Tehran Lalehzar".to_string());
    let mut po_burn = use_signal(|| "10".to_string());
    let mut po_pack = use_signal(|| "100".to_string());
    let mut po_price = use_signal(|| "1000000".to_string());
    let mut po_freight = use_signal(|| "250000".to_string());

    // Paid RMA state
    let mut rma_customer = use_signal(String::new);
    let mut rma_device = use_signal(String::new);
    let mut rma_fault = use_signal(String::new);
    let mut rma_part = use_signal(String::new);
    let mut rma_part_qty = use_signal(|| "1".to_string());
    let mut rma_part_price = use_signal(|| "0".to_string());
    let mut rma_hours = use_signal(|| "2".to_string());
    let mut rma_rate = use_signal(|| "400000".to_string());

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "عملیات، انبار و تولید"
            } else {
                "Operations & Inventory"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let mut parts = use_server_future(list_parts_action)?;
            let mut wh_balances = use_server_future(|| list_warehouse_balances_action(None))?;
            let mut bom_revs = use_server_future(|| list_bom_revisions_action(None))?;
            let mut po_drafts = use_server_future(list_purchase_drafts_action)?;
            let mut rma_list = use_server_future(list_rma_repairs_action)?;
            let q = query.read().trim().to_ascii_lowercase();
            let tab = active_tab.read().clone();
            rsx! {
                h1 { style: "margin:0 0 6px;font-size:1.65rem;", if is_fa { "عملیات، انبار، آلتیوم و RMA" } else { "Operations, WMS, Altium & RMA" } }
                p { style: "margin:0 0 16px;color:var(--text-muted);", if is_fa { "مدیریت ۷ انبار، ورود BOM آلتیوم، سفارش خرید بسته‌ای و تعمیرات پولی RMA." } else { "7-warehouse WMS, Altium CSV BOM importer, 100-500 pack purchasing, and paid RMA repairs." } }
                div { style: "display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px;",
                    for (id, label_fa, label_en) in [
                        ("stores", "انبار مرکزی", "Stores"),
                        ("wms", "۷ انبار و انتقال", "7 Warehouses"),
                        ("altium", "BOM آلتیوم", "Altium BOM"),
                        ("po", "خرید بسته‌ای", "Pack PO"),
                        ("rma", "تعمیر پولی RMA", "Paid RMA"),
                    ] {
                        {
                            let tid = id.to_string();
                            let active = tab == id;
                            rsx! {
                                button {
                                    class: if active { "ox-btn ox-btn-primary" } else { "ox-btn" },
                                    r#type: "button",
                                    onclick: move |_| { feedback.set(None); active_tab.set(tid.clone()); },
                                    if is_fa { "{label_fa}" } else { "{label_en}" }
                                }
                            }
                        }
                    }
                }
                if let Some((ok, msg)) = feedback.read().as_ref() {
                    div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
                }
                if tab == "stores" {
                    div { class: "ox-field", style: "max-width:380px;margin-bottom:16px;",
                        label { r#for: "ops-search", class: "ox-label", if is_fa { "جستجوی کد قطعه، نام یا تأمین‌کننده" } else { "Search part code, name or supplier" } }
                        input {
                            id: "ops-search", class: "ox-input", r#type: "search",
                            placeholder: if is_fa { "مثلاً STM32 یا CAP" } else { "e.g. STM32 or CAP" },
                            value: "{query}",
                            oninput: move |e| query.set(e.value()),
                        }
                    }
                    match &*parts.read() {
                        Some(Ok(rows)) => {
                            let filtered: Vec<_> = rows.iter().filter(|p| {
                                q.is_empty()
                                    || p.part_code.to_ascii_lowercase().contains(&q)
                                    || p.name_fa.to_ascii_lowercase().contains(&q)
                                    || p.supplier.to_ascii_lowercase().contains(&q)
                            }).collect();
                            rsx! {
                                div { class: "ox-table-wrap",
                                    table { class: "ox-table",
                                        thead { tr { th { if is_fa { "کد قطعه" } else { "Code" } } th { if is_fa { "نام" } else { "Name" } } th { if is_fa { "موجودی" } else { "Stock" } } th { if is_fa { "رزرو" } else { "Reserved" } } th { if is_fa { "قفسه" } else { "Bin" } } th { if is_fa { "تأمین‌کننده" } else { "Supplier" } } th { if is_fa { "تعدیل" } else { "Adjust" } } } }
                                        tbody {
                                            for p in filtered {
                                                {
                                                    let code_plus = p.part_code.clone();
                                                    let code_minus = p.part_code.clone();
                                                    rsx! {
                                                        tr {
                                                            td { class: "ox-mono", style: "color:var(--accent-bright);", "{p.part_code}" }
                                                            td { "{p.name_fa}" }
                                                            td { class: "ox-mono", "{p.stock_qty}" }
                                                            td { class: "ox-mono", "{p.reserved_qty}" }
                                                            td { class: "ox-mono", "{p.bin_location}" }
                                                            td { "{p.supplier}" }
                                                            td {
                                                                div { style: "display:inline-flex;gap:6px;",
                                                                    button {
                                                                        class: "ox-lang-btn", r#type: "button", dir: "ltr",
                                                                        onclick: move |_| {
                                                                            let c = code_plus.clone();
                                                                            spawn(async move {
                                                                                match adjust_part_stock_action(c.clone(), 10).await {
                                                                                    Ok(qty) => { feedback.set(Some((true, format!("{c}: {qty}")))); parts.restart(); }
                                                                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                                }
                                                                            });
                                                                        },
                                                                        "+10"
                                                                    }
                                                                    button {
                                                                        class: "ox-lang-btn", r#type: "button", dir: "ltr",
                                                                        onclick: move |_| {
                                                                            let c = code_minus.clone();
                                                                            spawn(async move {
                                                                                match adjust_part_stock_action(c.clone(), -1).await {
                                                                                    Ok(qty) => { feedback.set(Some((true, format!("{c}: {qty}")))); parts.restart(); }
                                                                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                                }
                                                                            });
                                                                        },
                                                                        "-1"
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "خطا: {e}" } },
                        None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
                    }
                } else if tab == "wms" {
                    div { class: "ox-card", style: "margin-bottom:16px;",
                        h3 { style: "margin:0 0 12px;", if is_fa { "انتقال بین ۷ انبار (با قفل موجودی منفی)" } else { "Transfer Between 7 Warehouses (Negative-Stock Locked)" } }
                        div { class: "ox-grid-auto", style: "gap:12px;",
                            div { class: "ox-field",
                                label { r#for: "trf-from", class: "ox-label", if is_fa { "مبدأ" } else { "From" } }
                                select { id: "trf-from", class: "ox-input", value: "{trf_from}", onchange: move |e| trf_from.set(e.value()),
                                    for w in ["Stores", "Sub-Assembly", "WIP", "Finished Goods", "R&D", "Scrapped Items", "RMA Repairs"] {
                                        option { value: "{w}", "{w}" }
                                    }
                                }
                            }
                            div { class: "ox-field",
                                label { r#for: "trf-to", class: "ox-label", if is_fa { "مقصد" } else { "To" } }
                                select { id: "trf-to", class: "ox-input", value: "{trf_to}", onchange: move |e| trf_to.set(e.value()),
                                    for w in ["Stores", "Sub-Assembly", "WIP", "Finished Goods", "R&D", "Scrapped Items", "RMA Repairs"] {
                                        option { value: "{w}", "{w}" }
                                    }
                                }
                            }
                            div { class: "ox-field",
                                label { r#for: "trf-code", class: "ox-label", if is_fa { "کد قطعه/برد" } else { "Item Code" } }
                                input { id: "trf-code", class: "ox-input", value: "{trf_code}", oninput: move |e| trf_code.set(e.value()), placeholder: "STM32F407" }
                            }
                            div { class: "ox-field",
                                label { r#for: "trf-qty", class: "ox-label", if is_fa { "تعداد" } else { "Qty" } }
                                input { id: "trf-qty", class: "ox-input", r#type: "number", value: "{trf_qty}", oninput: move |e| trf_qty.set(e.value()) }
                            }
                        }
                        button {
                            class: "ox-btn ox-btn-primary", style: "margin-top:12px;", r#type: "button",
                            onclick: move |_| {
                                let from = trf_from.read().clone();
                                let to = trf_to.read().clone();
                                let code = trf_code.read().clone();
                                let qty = trf_qty.read().trim().parse::<i64>().unwrap_or(0);
                                spawn(async move {
                                    match transfer_stock_action(from, to, code, qty).await {
                                        Ok(msg) => { feedback.set(Some((true, msg))); wh_balances.restart(); }
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "اجرای انتقال" } else { "Execute Transfer" }
                        }
                    }
                    match &*wh_balances.read() {
                        Some(Ok(rows)) => rsx! {
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { if is_fa { "انبار" } else { "Warehouse" } } th { if is_fa { "کد" } else { "Item" } } th { if is_fa { "موجودی" } else { "Qty" } } th { if is_fa { "رزرو" } else { "Reserved" } } } }
                                    tbody {
                                        for r in rows {
                                            tr {
                                                td { "{r.warehouse}" }
                                                td { class: "ox-mono", "{r.item_code}" }
                                                td { class: "ox-mono", "{r.qty}" }
                                                td { class: "ox-mono", "{r.reserved_qty}" }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                        None => rsx! { div { class: "ox-card", "..." } },
                    }
                } else if tab == "altium" {
                    div { class: "ox-card", style: "margin-bottom:16px;",
                        h3 { style: "margin:0 0 12px;", if is_fa { "ورود فایل CSV آلتیوم و بایگانی ECO" } else { "Altium CSV BOM Import & ECO Archive" } }
                        div { class: "ox-grid-auto", style: "gap:12px;",
                            div { class: "ox-field",
                                label { r#for: "bom-kit", class: "ox-label", if is_fa { "کد کیت" } else { "Kit Code" } }
                                input { id: "bom-kit", class: "ox-input", value: "{bom_kit}", oninput: move |e| bom_kit.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "bom-rev", class: "ox-label", if is_fa { "نسخه" } else { "Revision" } }
                                input { id: "bom-rev", class: "ox-input", value: "{bom_rev}", oninput: move |e| bom_rev.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "bom-fw", class: "ox-label", if is_fa { "یادداشت فریم‌ور" } else { "Firmware Notes" } }
                                input { id: "bom-fw", class: "ox-input", value: "{bom_fw}", oninput: move |e| bom_fw.set(e.value()), placeholder: "FW v2.1.0 notes" }
                            }
                        }
                        div { class: "ox-field", style: "margin-top:10px;",
                            label { r#for: "bom-csv", class: "ox-label", "Altium CSV" }
                            textarea { id: "bom-csv", class: "ox-input", rows: "4", value: "{bom_csv}", oninput: move |e| bom_csv.set(e.value()) }
                        }
                        button {
                            class: "ox-btn ox-btn-primary", style: "margin-top:12px;", r#type: "button",
                            onclick: move |_| {
                                let k = bom_kit.read().clone();
                                let r = bom_rev.read().clone();
                                let fw = bom_fw.read().clone();
                                let csv = bom_csv.read().clone();
                                spawn(async move {
                                    match import_altium_bom_action(k, r, fw, csv).await {
                                        Ok(msg) => { feedback.set(Some((true, msg))); bom_revs.restart(); }
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "واردسازی BOM و بایگانی قبلی" } else { "Import BOM & Archive Prior" }
                        }
                    }
                    match &*bom_revs.read() {
                        Some(Ok(rows)) => rsx! {
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { "ECO ID" } th { "Kit" } th { "Rev" } th { "Status" } th { "Matched" } th { "Unmatched" } th { "Firmware Notes" } } }
                                    tbody {
                                        for r in rows {
                                            tr {
                                                td { class: "ox-mono", "{r.bom_id}" }
                                                td { class: "ox-mono", "{r.kit_code}" }
                                                td { "{r.revision}" }
                                                td { "{r.status}" }
                                                td { class: "ox-mono", "{r.matched_count}" }
                                                td { class: "ox-mono", "{r.unmatched_count}" }
                                                td { "{r.firmware_notes}" }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                        None => rsx! { div { class: "ox-card", "..." } },
                    }
                } else if tab == "po" {
                    div { class: "ox-card", style: "margin-bottom:16px;",
                        h3 { style: "margin:0 0 12px;", if is_fa { "پیش‌نویس سفارش خرید ۱۰۰ تا ۵۰۰ تایی و کرایه حمل" } else { "100-500 Pack PO Draft & Freight Landed Cost" } }
                        div { class: "ox-grid-auto", style: "gap:12px;",
                            div { class: "ox-field",
                                label { r#for: "po-part", class: "ox-label", if is_fa { "کد قطعه" } else { "Part Code" } }
                                input { id: "po-part", class: "ox-input", value: "{po_part}", oninput: move |e| po_part.set(e.value()), placeholder: "STM32F407" }
                            }
                            div { class: "ox-field",
                                label { r#for: "po-sup", class: "ox-label", if is_fa { "تأمین‌کننده" } else { "Supplier" } }
                                input { id: "po-sup", class: "ox-input", value: "{po_supplier}", oninput: move |e| po_supplier.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "po-burn", class: "ox-label", if is_fa { "مصرف روزانه" } else { "Daily Burn" } }
                                input { id: "po-burn", class: "ox-input", r#type: "number", value: "{po_burn}", oninput: move |e| po_burn.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "po-pack", class: "ox-label", if is_fa { "سایز بسته (100-500)" } else { "Pack Size (100-500)" } }
                                input { id: "po-pack", class: "ox-input", r#type: "number", value: "{po_pack}", oninput: move |e| po_pack.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "po-price", class: "ox-label", if is_fa { "قیمت واحد (ریال)" } else { "Unit Price (IRR)" } }
                                input { id: "po-price", class: "ox-input", r#type: "number", value: "{po_price}", oninput: move |e| po_price.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "po-freight", class: "ox-label", if is_fa { "کرایه حمل (ریال)" } else { "Freight (IRR)" } }
                                input { id: "po-freight", class: "ox-input", r#type: "number", value: "{po_freight}", oninput: move |e| po_freight.set(e.value()) }
                            }
                        }
                        button {
                            class: "ox-btn ox-btn-primary", style: "margin-top:12px;", r#type: "button",
                            onclick: move |_| {
                                let part = po_part.read().clone();
                                let sup = po_supplier.read().clone();
                                let burn = po_burn.read().trim().parse::<f64>().unwrap_or(10.0);
                                let pack = po_pack.read().trim().parse::<u64>().unwrap_or(100);
                                let price = po_price.read().trim().parse::<i64>().unwrap_or(0);
                                let freight = po_freight.read().trim().parse::<i64>().unwrap_or(0);
                                spawn(async move {
                                    match draft_pack_po_action(DraftPackPoRequest {
                                        part_code: part,
                                        supplier: sup,
                                        daily_burn: burn,
                                        target_coverage_days: 30.0,
                                        net_stock: 0.0,
                                        pack_size: pack,
                                        unit_price_irr: price,
                                        freight_irr: freight,
                                    }).await {
                                        Ok(msg) => { feedback.set(Some((true, msg))); po_drafts.restart(); }
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "ایجاد پیش‌نویس خرید" } else { "Draft Pack PO" }
                        }
                    }
                    match &*po_drafts.read() {
                        Some(Ok(rows)) => rsx! {
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { "PO ID" } th { "Part" } th { "Qty" } th { "Pack" } th { "Landed/Unit (IRR)" } th { "Total Landed" } th { "Status" } } }
                                    tbody {
                                        for r in rows {
                                            tr {
                                                td { class: "ox-mono", "{r.rfq_id}" }
                                                td { class: "ox-mono", "{r.part_code}" }
                                                td { class: "ox-mono", "{r.order_qty}" }
                                                td { class: "ox-mono", "{r.pack_size}" }
                                                td { class: "ox-mono", "{r.landed_unit_cost_irr}" }
                                                td { class: "ox-mono", "{r.total_landed_cost_irr}" }
                                                td { "{r.status}" }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                        None => rsx! { div { class: "ox-card", "..." } },
                    }
                } else {
                    div { class: "ox-card", style: "margin-bottom:16px;",
                        h3 { style: "margin:0 0 12px;", if is_fa { "تعمیر پولی مشتری (RMA) — فاکتور بدون ارزش‌افزوده و سند حسابداری" } else { "Paid Customer Field Repair (RMA) — Non-VAT Invoice & GL" } }
                        div { class: "ox-grid-auto", style: "gap:12px;",
                            div { class: "ox-field",
                                label { r#for: "rma-cust", class: "ox-label", if is_fa { "مشتری" } else { "Customer" } }
                                input { id: "rma-cust", class: "ox-input", value: "{rma_customer}", oninput: move |e| rma_customer.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "rma-dev", class: "ox-label", if is_fa { "مدل دستگاه" } else { "Device Model" } }
                                input { id: "rma-dev", class: "ox-input", value: "{rma_device}", oninput: move |e| rma_device.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "rma-fault", class: "ox-label", if is_fa { "شرح ایراد" } else { "Fault Summary" } }
                                input { id: "rma-fault", class: "ox-input", value: "{rma_fault}", oninput: move |e| rma_fault.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "rma-part", class: "ox-label", if is_fa { "کد قطعه تعویضی" } else { "Replacement Part" } }
                                input { id: "rma-part", class: "ox-input", value: "{rma_part}", oninput: move |e| rma_part.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "rma-pqty", class: "ox-label", if is_fa { "تعداد قطعه" } else { "Part Qty" } }
                                input { id: "rma-pqty", class: "ox-input", r#type: "number", value: "{rma_part_qty}", oninput: move |e| rma_part_qty.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "rma-pprice", class: "ox-label", if is_fa { "قیمت قطعه (ریال)" } else { "Part Price (IRR)" } }
                                input { id: "rma-pprice", class: "ox-input", r#type: "number", value: "{rma_part_price}", oninput: move |e| rma_part_price.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "rma-hrs", class: "ox-label", if is_fa { "ساعت کار" } else { "Labor Hours" } }
                                input { id: "rma-hrs", class: "ox-input", r#type: "number", value: "{rma_hours}", oninput: move |e| rma_hours.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "rma-rate", class: "ox-label", if is_fa { "نرخ ساعتی (ریال)" } else { "Hourly Rate (IRR)" } }
                                input { id: "rma-rate", class: "ox-input", r#type: "number", value: "{rma_rate}", oninput: move |e| rma_rate.set(e.value()) }
                            }
                        }
                        button {
                            class: "ox-btn ox-btn-primary", style: "margin-top:12px;", r#type: "button",
                            onclick: move |_| {
                                let cust = rma_customer.read().clone();
                                let dev = rma_device.read().clone();
                                let fault = rma_fault.read().clone();
                                let p = rma_part.read().clone();
                                let pq = rma_part_qty.read().trim().parse::<i64>().unwrap_or(0);
                                let pp = rma_part_price.read().trim().parse::<i64>().unwrap_or(0);
                                let hrs = rma_hours.read().trim().parse::<i64>().unwrap_or(0);
                                let rate = rma_rate.read().trim().parse::<i64>().unwrap_or(0);
                                spawn(async move {
                                    match create_paid_rma_action(CreatePaidRmaRequest {
                                        customer_name: cust,
                                        device_model: dev,
                                        fault_summary: fault,
                                        part_code: p,
                                        part_qty: pq,
                                        part_unit_price_irr: pp,
                                        labor_hours: hrs,
                                        hourly_rate_irr: rate,
                                    }).await {
                                        Ok(msg) => { feedback.set(Some((true, msg))); rma_list.restart(); parts.restart(); }
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "ثبت RMA و صدور فاکتور" } else { "Submit RMA & Issue Invoice" }
                        }
                    }
                    match &*rma_list.read() {
                        Some(Ok(rows)) => rsx! {
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { "RMA" } th { "Invoice" } th { "GL Entry" } th { "Customer" } th { "Total (IRR)" } th { "VAT" } th { "Status" } } }
                                    tbody {
                                        for r in rows {
                                            tr {
                                                td { class: "ox-mono", "{r.rma_id}" }
                                                td { class: "ox-mono", "{r.invoice_id}" }
                                                td { class: "ox-mono", "{r.journal_entry_id}" }
                                                td { "{r.customer_name}" }
                                                td { class: "ox-mono", "{r.total_irr}" }
                                                td { class: "ox-mono", "{r.vat_irr}" }
                                                td { "{r.status}" }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                        None => rsx! { div { class: "ox-card", "..." } },
                    }
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Ops {}, {content} } }
}

#[component]
fn Workbench() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);
    let mut todo_input = use_signal(String::new);
    let mut sw_task = use_signal(|| "Solder Pot".to_string());
    let mut sw_secs = use_signal(|| "300".to_string());
    let ticker_secs = use_signal(|| 0i64);
    let ticker_running = use_signal(|| false);
    let mut trg_wo = use_signal(|| "WO-1".to_string());
    let mut trg_outcome = use_signal(|| "good".to_string());
    let mut trg_qty = use_signal(|| "1".to_string());
    let mut trg_spare = use_signal(String::new);
    let mut str_worker = use_signal(|| "USR-KAREN".to_string());
    let mut str_reason = use_signal(String::new);
    let mut str_photo = use_signal(String::new);

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "میز کارگاه SMT"
            } else {
                "SMT Workbench"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let mut wos = use_server_future(list_workorders_action)?;
            let mut todos = use_server_future(list_todos_action)?;
            rsx! {
                h1 { style: "margin:0 0 6px;font-size:1.65rem;", if is_fa { "میز کارگاه SMT" } else { "SMT Workbench" } }
                p { style: "margin:0 0 16px;color:var(--text-muted);", if is_fa { "دستور کارها، زمان‌سنج آفلاین و لیست کارهای هوشمند." } else { "Active workorders, offline stopwatch queue, and Smart To-Do Hub." } }
                if let Some((ok, msg)) = feedback.read().as_ref() {
                    div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
                }
                div { class: "ox-card", style: "margin-bottom:16px;",
                    h3 { style: "margin:0 0 10px;", if is_fa { "زمان‌سنج آفلاین (Clockify-Style)" } else { "Offline Stopwatch Queue" } }
                    LiveStopwatchTicker { is_fa, elapsed_secs: ticker_secs, running: ticker_running }
                    div { class: "ox-grid-auto", style: "gap:10px;",
                        div { class: "ox-field",
                            label { r#for: "sw-task", class: "ox-label", if is_fa { "فعالیت" } else { "Task" } }
                            input { id: "sw-task", class: "ox-input", value: "{sw_task}", oninput: move |e| sw_task.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "sw-secs", class: "ox-label", if is_fa { "مدت (ثانیه)" } else { "Duration (s)" } }
                            input { id: "sw-secs", class: "ox-input", r#type: "number", value: "{sw_secs}", oninput: move |e| sw_secs.set(e.value()) }
                        }
                    }
                    div { style: "display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;",
                        button {
                            class: "ox-btn ox-btn-sm", r#type: "button",
                            onclick: move |_| {
                                let label = sw_task.read().clone();
                                let secs = sw_secs.read().trim().parse::<i64>().unwrap_or(0).max(0);
                                let cid = format!("SW-{label}-{secs}");
                                crate::browser_bridge::enqueue_stopwatch_event(&crate::browser_bridge::QueuedStopwatchEvent {
                                    client_event_id: cid.clone(),
                                    task_label: label,
                                    started_at: "2026-12-26T00:00:00Z".into(),
                                    stopped_at: Some("2026-12-26T00:05:00Z".into()),
                                    duration_secs: secs,
                                });
                                feedback.set(Some((true, format!("Queued offline: {cid}"))));
                            },
                            if is_fa { "ذخیره آفلاین" } else { "Queue Offline" }
                        }
                        button {
                            class: "ox-btn ox-btn-primary ox-btn-sm", r#type: "button",
                            onclick: move |_| {
                                let queued = crate::browser_bridge::load_stopwatch_queue();
                                spawn(async move {
                                    match sync_stopwatch_batch_action(queued).await {
                                        Ok(n) => {
                                            crate::browser_bridge::clear_stopwatch_queue();
                                            feedback.set(Some((true, format!("Synced {n} stopwatch events"))));
                                        }
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "همگام‌سازی صف" } else { "Sync Queue" }
                        }
                    }
                }
                match &*wos.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-grid-auto",
                            for w in rows {
                                {
                                    let wid_inc = w.id.clone();
                                    let wid_done = w.id.clone();
                                    let next_qty = (w.qty_done + 1).min(w.qty_target);
                                    let next_st = if next_qty >= w.qty_target { "DONE" } else { "IN_PROGRESS" }.to_string();
                                    let target_qty = w.qty_target;
                                    rsx! {
                                        div { class: "ox-card",
                                            div { style: "display:flex;justify-content:space-between;align-items:center;",
                                                span { class: "ox-mono", style: "color:var(--success);font-size:0.82rem;", "{w.kit_code}" }
                                                span { class: "ox-badge ox-badge-ok", "{w.status}" }
                                            }
                                            h3 { style: "margin:10px 0 6px;", "مرحله: {w.stage}" }
                                            div { style: "color:var(--text-muted);font-size:0.88rem;margin-bottom:12px;", "اپراتور: {w.worker_name} · پیشرفت: {w.qty_done}/{w.qty_target}" }
                                            div { style: "display:flex;gap:8px;",
                                                button {
                                                    class: "ox-btn ox-btn-sm", r#type: "button", dir: "ltr",
                                                    onclick: move |_| {
                                                        let id = wid_inc.clone();
                                                        let st = next_st.clone();
                                                        spawn(async move {
                                                            match update_workorder_progress_action(id, next_qty, st).await {
                                                                Ok(()) => { feedback.set(Some((true, format!("پیشرفت به {next_qty}/{target_qty} بروزرسانی شد.")))); wos.restart(); }
                                                                Err(e) => feedback.set(Some((false, e.to_string()))),
                                                            }
                                                        });
                                                    },
                                                    "+1"
                                                }
                                                button {
                                                    class: "ox-btn ox-btn-ghost ox-btn-sm", r#type: "button",
                                                    onclick: move |_| {
                                                        let id = wid_done.clone();
                                                        spawn(async move {
                                                            match update_workorder_progress_action(id, target_qty, "DONE".into()).await {
                                                                Ok(()) => { feedback.set(Some((true, "دستور کار تکمیل شد.".into()))); wos.restart(); }
                                                                Err(e) => feedback.set(Some((false, e.to_string()))),
                                                            }
                                                        });
                                                    },
                                                    if is_fa { "تکمیل" } else { "Complete" }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "خطا: {e}" } },
                    None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
                }
                div { class: "ox-grid-2", style: "gap:14px;margin-top:18px;",
                    div { class: "ox-card",
                        h3 { style: "margin:0 0 10px;", if is_fa { "تریاژ پس از تست (Good / Fixable / Dead)" } else { "Post-Test Triage" } }
                        div { class: "ox-grid-auto", style: "gap:8px;",
                            div { class: "ox-field",
                                label { r#for: "trg-wo", class: "ox-label", "WO" }
                                input { id: "trg-wo", class: "ox-input", value: "{trg_wo}", oninput: move |e| trg_wo.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "trg-out", class: "ox-label", if is_fa { "نتیجه" } else { "Outcome" } }
                                select { id: "trg-out", class: "ox-input", value: "{trg_outcome}", onchange: move |e| trg_outcome.set(e.value()),
                                    option { value: "good", "Good" }
                                    option { value: "fixable", "Fixable" }
                                    option { value: "dead", "Dead (Scrap)" }
                                }
                            }
                            div { class: "ox-field",
                                label { r#for: "trg-qty", class: "ox-label", if is_fa { "تعداد" } else { "Qty" } }
                                input { id: "trg-qty", class: "ox-input", r#type: "number", value: "{trg_qty}", oninput: move |e| trg_qty.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "trg-spare", class: "ox-label", if is_fa { "قطعه یدکی (اختیاری)" } else { "Spare Part (opt)" } }
                                input { id: "trg-spare", class: "ox-input", value: "{trg_spare}", oninput: move |e| trg_spare.set(e.value()) }
                            }
                        }
                        button {
                            class: "ox-btn ox-btn-primary ox-btn-sm", style: "margin-top:10px;", r#type: "button",
                            onclick: move |_| {
                                let wo = trg_wo.read().clone();
                                let out = trg_outcome.read().clone();
                                let qty = trg_qty.read().trim().parse::<i64>().unwrap_or(1);
                                let sp = trg_spare.read().trim().to_string();
                                let sp_opt = if sp.is_empty() { None } else { Some(sp) };
                                let sp_qty = sp_opt.as_ref().map(|_| 1);
                                spawn(async move {
                                    match record_triage_action(wo, out, qty, sp_opt, sp_qty, None).await {
                                        Ok(m) => feedback.set(Some((true, m))),
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "ثبت تریاژ" } else { "Record Triage" }
                        }
                    }
                    div { class: "ox-card",
                        h3 { style: "margin:0 0 10px;", if is_fa { "ثبت اخطار کیفی (۳-اخطار + عکس)" } else { "3-Strike Quality Log" } }
                        div { class: "ox-grid-auto", style: "gap:8px;",
                            div { class: "ox-field",
                                label { r#for: "str-wrk", class: "ox-label", if is_fa { "اپراتور" } else { "Worker ID" } }
                                input { id: "str-wrk", class: "ox-input", value: "{str_worker}", oninput: move |e| str_worker.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "str-rsn", class: "ox-label", if is_fa { "شرح خطا" } else { "Fault Reason" } }
                                input { id: "str-rsn", class: "ox-input", value: "{str_reason}", oninput: move |e| str_reason.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "str-pho", class: "ox-label", if is_fa { "لینک عکس خطا (>3)" } else { "Fault Photo URL (>3)" } }
                                input { id: "str-pho", class: "ox-input", value: "{str_photo}", oninput: move |e| str_photo.set(e.value()) }
                            }
                        }
                        button {
                            class: "ox-btn ox-btn-sm", style: "margin-top:10px;", r#type: "button",
                            onclick: move |_| {
                                let w = str_worker.read().clone();
                                let r = str_reason.read().clone();
                                let p = str_photo.read().trim().to_string();
                                let p_opt = if p.is_empty() { None } else { Some(p) };
                                spawn(async move {
                                    match record_strike_action(w, r, p_opt).await {
                                        Ok(m) => feedback.set(Some((true, m))),
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "ثبت اخطار" } else { "Log Strike" }
                        }
                    }
                }
                div { class: "ox-card", style: "margin-top:18px;",
                    h3 { style: "margin:0 0 10px;", if is_fa { "لیست کارهای هوشمند (To-Do)" } else { "Smart To-Do Hub" } }
                    div { style: "display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;",
                        input {
                            class: "ox-input", style: "flex:1;min-width:200px;",
                            aria_label: if is_fa { "عنوان کار" } else { "To-Do title" },
                            placeholder: if is_fa { "کار جدید..." } else { "New task..." },
                            value: "{todo_input}",
                            oninput: move |e| todo_input.set(e.value()),
                        }
                        button {
                            class: "ox-btn ox-btn-primary ox-btn-sm", r#type: "button",
                            onclick: move |_| {
                                let title = todo_input.read().clone();
                                spawn(async move {
                                    match create_todo_action(title, "normal".into()).await {
                                        Ok(_) => { todo_input.set(String::new()); todos.restart(); }
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "افزودن" } else { "Add" }
                        }
                    }
                    match &*todos.read() {
                        Some(Ok(items)) => rsx! {
                            div { style: "display:flex;flex-direction:column;gap:8px;",
                                for t in items {
                                    {
                                        let tid = t.id.clone();
                                        let next_done = !t.done;
                                        rsx! {
                                            div { style: "display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--border-subtle);border-radius:8px;",
                                                span { style: if t.done { "text-decoration:line-through;color:var(--text-muted);" } else { "" }, "{t.title}" }
                                                button {
                                                    class: "ox-lang-btn", r#type: "button",
                                                    onclick: move |_| {
                                                        let id = tid.clone();
                                                        spawn(async move {
                                                            let _ = toggle_todo_action(id, next_done).await;
                                                            todos.restart();
                                                        });
                                                    },
                                                    if t.done {
                                                        if is_fa { "بازگشایی" } else { "Reopen" }
                                                    } else if is_fa {
                                                        "انجام شد"
                                                    } else {
                                                        "Done"
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { div { style: "color:var(--danger);", "{e}" } },
                        None => rsx! { div { "..." } },
                    }
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Workbench {}, {content} } }
}

#[component]
fn VipPortal() -> Element {
    let state = use_context::<AppState>();
    let is_fa = *state.lang_fa.read();
    let kits = use_server_future(list_kits_action)?;
    rsx! {
        WorkspaceChrome { active: Route::VipPortal {},
            div { class: "ox-banner",
                img { src: IMG_VIP_BANNER, alt: "OEM VIP Portal" }
                div {
                    h1 { style: "margin:0 0 4px;font-size:1.75rem;", if is_fa { "پرتال مشتریان OEM" } else { "OEM Partner Portal" } }
                    p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "کاتالوگ رسمی بردها و کنترلرهای صنعتی" } else { "Official catalog of industrial boards and controllers" } }
                }
            }
            match &*kits.read() {
                Some(Ok(rows)) => rsx! {
                    div { class: "ox-grid-2",
                        for k in rows {
                            div { class: "ox-card",
                                div { style: "display:flex;justify-content:space-between;align-items:center;",
                                    span { class: "ox-mono", style: "color:var(--accent-bright);font-size:0.82rem;", "{k.code}" }
                                    span { class: "ox-badge", "{k.category}" }
                                }
                                h3 { style: "margin:10px 0 6px;", if is_fa { "{k.name_fa}" } else { "{k.name_en}" } }
                                p { style: "margin:0 0 12px;color:var(--text-muted);font-size:0.85rem;", "{k.spec_summary}" }
                                div { style: "display:flex;justify-content:space-between;align-items:center;",
                                    span { style: "font-size:0.84rem;color:var(--text-subtle);", if is_fa { "موجودی آماده: {k.stock_qty}" } else { "In Stock: {k.stock_qty}" } }
                                    if state.session.read().is_some() && k.sale_price_irr > 0 {
                                        span { class: "ox-mono", style: "color:var(--success);font-weight:700;", "{format_money(k.sale_price_irr, CurrencyDisplay::Toman)}" }
                                    } else {
                                        Link { to: Route::Login {}, class: "ox-badge ox-badge-accent", if is_fa { "تماس برای قیمت / ورود VIP" } else { "Request Quote / VIP Login" } }
                                    }
                                }
                            }
                        }
                    }
                },
                Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", if is_fa { "خطا: {e}" } else { "Error: {e}" } } },
                None => rsx! { div { class: "ox-card", if is_fa { "در حال بارگذاری..." } else { "Loading..." } } },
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
