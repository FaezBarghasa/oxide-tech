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
mod theme;

use dioxus::prelude::*;
use oxide_core::money::{format_money, CurrencyDisplay};
use server_fns::{
    claim_admin_action, get_bootstrap_status, get_executive_summary_action, get_session_action,
    list_audit_logs_action, list_kits_action, list_parts_action, list_workorders_action,
    login_action, logout_action, SessionInfo,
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

#[cfg(target_arch = "wasm32")]
const SESSION_STORAGE_KEY: &str = "oxide_os_session_token_v1";

fn save_session_token(token: &str) {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(storage) = web_sys::window().and_then(|w| w.local_storage().ok().flatten()) {
            let _ = storage.set_item(SESSION_STORAGE_KEY, token);
        }
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        let _ = token;
    }
}

fn load_session_token() -> Option<String> {
    #[cfg(target_arch = "wasm32")]
    {
        web_sys::window()
            .and_then(|w| w.local_storage().ok().flatten())
            .and_then(|s| s.get_item(SESSION_STORAGE_KEY).ok().flatten())
            .filter(|t| !t.trim().is_empty())
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        None
    }
}

fn clear_session_token() {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(storage) = web_sys::window().and_then(|w| w.local_storage().ok().flatten()) {
            let _ = storage.remove_item(SESSION_STORAGE_KEY);
        }
    }
}

#[component]
pub fn App() -> Element {
    let mut session = use_signal(|| Option::<SessionInfo>::None);
    let lang_fa = use_signal(|| true);
    use_context_provider(|| AppState { session, lang_fa });

    // Rehydrate persisted session token from localStorage on client boot
    use_effect(move || {
        if let Some(tok) = load_session_token() {
            spawn(async move {
                match get_session_action(tok).await {
                    Ok(s) => session.set(Some(s)),
                    Err(_) => clear_session_token(),
                }
            });
        }
    });

    let css = use_memo(build_stylesheet);

    rsx! {
        document::Title { "اکساید تک | نسل جدید سیستم‌های نهفته و صنعتی با Rust" }
        document::Style { "{css}" }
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

    let mut device_idx = use_signal(|| 0usize);
    let mut exploded = use_signal(|| 0i32);
    let mut angle = use_signal(|| "front");

    let devices = [
        ShowcaseDevice { code: "01", title_fa: "محفظه صنعتی لبه (Edge Enclosure)", badge: "IP65 · Anodized Aluminum", short_fa: "01 محفظه لبه", img: IMG_ENCLOSURE },
        ShowcaseDevice { code: "02", title_fa: "تست اسیلوسکوپ و کالیبراسیون", badge: "500MHz · Lab QA", short_fa: "02 اسیلوسکوپ", img: IMG_OSCILLOSCOPE },
        ShowcaseDevice { code: "03", title_fa: "معماری سیلیکون و برد ۴ لایه", badge: "STM32H743 · ENIG", short_fa: "03 معماری برد", img: IMG_SILICON },
        ShowcaseDevice { code: "04", title_fa: "مرکز فرماندهی و تله‌متری", badge: "Real-Time Telemetry", short_fa: "04 تله‌متری", img: IMG_EXEC_BANNER },
        ShowcaseDevice { code: "05", title_fa: "بنر تولید انبوه OEM", badge: "Series Production", short_fa: "05 تولید OEM", img: IMG_VIP_BANNER },
    ];
    let active = &devices[*device_idx.read() % devices.len()];
    let zoom = 1.0 + (*exploded.read() as f32) * 0.004;
    let rot_y = match *angle.read() {
        "top" => -12,
        "cad" => 14,
        _ => 0,
    };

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
                        span { "{active.code} / 05" }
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

                div { class: "ox-showcase",
                    div { class: "ox-showcase-head",
                        div { style: "font-weight:600;",
                            span { class: "ox-mono", style: "color:var(--accent-bright);margin-inline-end:6px;", "{active.code}" }
                            "{active.title_fa}"
                        }
                        div { style: "display:flex;gap:6px;",
                            button {
                                class: "ox-lang-btn", r#type: "button", aria_label: "قبلی",
                                onclick: move |_| {
                                    let cur = *device_idx.read();
                                    device_idx.set(if cur == 0 { 4 } else { cur - 1 });
                                },
                                "‹"
                            }
                            button {
                                class: "ox-lang-btn", r#type: "button", aria_label: "بعدی",
                                onclick: move |_| {
                                    let cur = *device_idx.read();
                                    device_idx.set((cur + 1) % 5);
                                },
                                "›"
                            }
                        }
                    }
                    div { class: "ox-showcase-stage",
                        img {
                            src: active.img,
                            alt: active.title_fa,
                            style: "transform: scale({zoom}) perspective(900px) rotateY({rot_y}deg);",
                        }
                        span { class: "ox-stage-badge", "{active.badge}" }
                    }
                    div { class: "ox-showcase-controls",
                        div { style: "display:flex;align-items:center;gap:8px;",
                            label { r#for: "zoom-range", if is_fa { "بزرگ‌نمایی" } else { "Zoom" } }
                            input {
                                id: "zoom-range", r#type: "range", min: "0", max: "40",
                                value: "{exploded}",
                                oninput: move |e| {
                                    if let Ok(v) = e.value().parse::<i32>() { exploded.set(v); }
                                },
                            }
                        }
                        div { style: "display:flex;gap:6px;",
                            button { class: "ox-lang-btn", r#type: "button", onclick: move |_| angle.set("front"), if is_fa { "مرکز" } else { "Center" } }
                            button { class: "ox-lang-btn", r#type: "button", onclick: move |_| angle.set("top"), if is_fa { "چپ" } else { "Left" } }
                            button { class: "ox-lang-btn", r#type: "button", onclick: move |_| angle.set("cad"), if is_fa { "راست" } else { "Right" } }
                        }
                    }
                    div { class: "ox-showcase-tabs",
                        for (i, d) in devices.iter().enumerate() {
                            button {
                                r#type: "button",
                                class: if *device_idx.read() == i { "ox-showcase-tab active" } else { "ox-showcase-tab" },
                                onclick: move |_| device_idx.set(i),
                                "{d.short_fa}"
                            }
                        }
                    }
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
                        h2 { class: "ox-section-title", "اصول مهندسی اکساید تک" }
                        p { class: "ox-section-sub", "بدون وابستگی ابری، بدون حافظه پویای کنترل‌نشده و با تضمین بازگشت به حالت امن (Safe-State Failover) در سخت‌ترین شرایط محیطی." }
                        div { class: "ox-grid-2",
                            div { class: "ox-card", div { style: "color:var(--accent-bright);font-weight:700;margin-bottom:4px;", "Determinism" } div { style: "font-size:0.86rem;color:var(--text-muted);", "پاسخ قطعی لحظه‌ای با RTIC v2 و تایمرهای سخت‌افزاری." } }
                            div { class: "ox-card", div { style: "color:var(--success);font-weight:700;margin-bottom:4px;", "Offline-First" } div { style: "font-size:0.86rem;color:var(--text-muted);", "فونت، تصویر، دیتابیس و احراز هویت ۱۰۰٪ محلی." } }
                        }
                    }
                    img { src: IMG_SILICON, alt: "Industrial Silicon Architecture", class: "ox-card-img" }
                }
            }

            section { id: "techstack", class: "ox-section",
                h2 { class: "ox-section-title", "معماری فنی تمام‌راست" }
                p { class: "ox-section-sub", "یک باینری مستقل شامل رابط کاربری، منطق کسب‌وکار و موتور ذخیره‌سازی داخلی." }
                div { class: "ox-grid-3",
                    div { class: "ox-card", span { class: "ox-badge ox-badge-accent", "Firmware" } h3 { style: "margin:10px 0 6px;", "STM32 / ESP32 no_std" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", "RTIC v2، Embassy، Watchdog و پروتکل‌های RS485 / CAN-FD / MQTT." } }
                    div { class: "ox-card", span { class: "ox-badge ox-badge-ok", "Backend" } h3 { style: "margin:10px 0 6px;", "Monolith + SurrealDB" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", "فراخوانی مستقیم درون‌پروسه‌ای با Scrypt، RBAC و لاگ ممیزی." } }
                    div { class: "ox-card", span { class: "ox-badge", "Frontend" } h3 { style: "margin:10px 0 6px;", "Dioxus 0.7 Fullstack" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", "رندر سریع SSR/WASM با تایپوگرافی بومی Vazirmatn RTL." } }
                }
            }

            section { id: "inventory", class: "ox-section",
                h2 { class: "ox-section-title", "ماژول‌های سخت‌افزاری" }
                p { class: "ox-section-sub", "کاتالوگ زنده بردها و کنترلرهای صنعتی آماده سفارش OEM." }
                match &*kits.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-grid-4",
                            for k in rows {
                                div { class: "ox-card",
                                    div { class: "ox-mono", style: "font-size:0.78rem;color:var(--accent-bright);", "{k.code}" }
                                    h3 { style: "font-size:1rem;margin:8px 0 6px;", "{k.name_fa}" }
                                    p { style: "font-size:0.82rem;color:var(--text-subtle);margin:0 0 12px;", "{k.spec_summary}" }
                                    div { class: "ox-mono", style: "font-size:0.9rem;color:var(--success);font-weight:600;",
                                        "{format_money(k.sale_price_irr, CurrencyDisplay::Toman)}"
                                    }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "خطا در دریافت کاتالوگ: {e}" } },
                    None => rsx! { div { class: "ox-card", "در حال بارگذاری کاتالوگ..." } },
                }
            }

            section { id: "architects", class: "ox-section",
                h2 { class: "ox-section-title", "تیم رهبری و مهندسی" }
                div { class: "ox-grid-2",
                    div { class: "ox-card", h3 { style: "margin:0 0 6px;", "معماری سیستم و فریمورک صنعتی" } p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", "بیش از ۲۳ سال طراحی سخت‌افزارهای دقیق آزمایشگاهی، کنترل حرارتی و خطوط تولید." } }
                    div { class: "ox-card", id: "opensource", h3 { style: "margin:0 0 6px;", "تعهد به اکوسیستم متن‌باز" } p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", "انتشار درایورهای Rust نهفته و ابزارهای کلاینت MQTT بدون هیپ برای جامعه مهندسی." } }
                }
            }

            footer { class: "ox-footer",
                div { "© 1405 اکساید تک — سیستم‌های نهفته و کنترل صنعتی" }
                div { class: "ox-mono", "oxide-tech.com" }
            }

            Link { to: Route::Login {}, class: "ox-fab", title: "ورود به پرتال", "→" }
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
                    save_session_token(&s.token);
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
                    span { class: "ox-mono", style: "font-size:0.78rem;color:var(--text-subtle);", "/login · ورود مستقیم فعال" }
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
                                    input { id: "claim-phone", class: "ox-input", r#type: "tel", placeholder: "09123456789", value: "{phone}", oninput: move |e| phone.set(e.value()) }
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
                    div { style: "margin-top:16px;",
                        Link { to: Route::Home {}, class: "ox-nav-link", "→ بازگشت به صفحه معرفی" }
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
                        span { "اکسایدتک" }
                    }
                    Link { to: Route::Home {}, class: "ox-nav-link", style: "color:var(--text);", "← بازگشت به صفحه معرفی" }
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

    let on_logout = move |_| {
        let tok = state.session.read().as_ref().map(|s| s.token.clone()).unwrap_or_default();
        spawn(async move {
            let _ = logout_action(tok).await;
            clear_session_token();
            state.session.set(None);
            nav.push(Route::Login {});
        });
    };

    rsx! {
        div { class: "ox-ws", dir: "rtl", lang: "fa",
            aside { class: "ox-ws-side",
                Link { to: Route::Home {}, class: "ox-brand",
                    img { src: IMG_LOGO, alt: "Logo" }
                    span { "oxide-" span { class: "ox-brand-accent", "tech" } }
                }
                nav { class: "ox-ws-nav",
                    Link { to: Route::Executive {}, class: if active == (Route::Executive {}) { "ox-ws-link active" } else { "ox-ws-link" }, "داشبورد مدیریت کل" }
                    Link { to: Route::Ops {}, class: if active == (Route::Ops {}) { "ox-ws-link active" } else { "ox-ws-link" }, "عملیات و انبار" }
                    Link { to: Route::Workbench {}, class: if active == (Route::Workbench {}) { "ox-ws-link active" } else { "ox-ws-link" }, "میز کارگاه SMT" }
                    Link { to: Route::VipPortal {}, class: if active == (Route::VipPortal {}) { "ox-ws-link active" } else { "ox-ws-link" }, "پرتال مشتریان OEM" }
                }
                div { style: "margin-top:auto;display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--border-subtle);padding-top:14px;",
                    if let Some(s) = sess {
                        div { style: "font-size:0.84rem;",
                            div { style: "font-weight:600;", "{s.full_name_fa}" }
                            span { class: "ox-badge ox-badge-accent", "{s.role}" }
                        }
                        button { class: "ox-btn ox-btn-ghost ox-btn-sm", r#type: "button", onclick: on_logout, "خروج از حساب" }
                    } else {
                        Link { to: Route::Login {}, class: "ox-btn ox-btn-sm", "ورود به سامانه" }
                    }
                }
            }
            main { class: "ox-ws-main", {children} }
        }
    }
}

#[component]
fn AuthRequiredCard(title: &'static str) -> Element {
    rsx! {
        div { class: "ox-card", style: "max-width:560px;",
            span { class: "ox-badge ox-badge-accent", "RBAC Guard" }
            h1 { style: "font-size:1.5rem;margin:12px 0 8px;", "{title}" }
            p { style: "color:var(--text-muted);margin:0 0 20px;", "این بخش نیازمند احراز هویت معتبر است. لطفاً ابتدا با حساب مجاز وارد سامانه شوید." }
            Link { to: Route::Login {}, class: "ox-btn", "ورود به سامانه" }
        }
    }
}

#[component]
fn Executive() -> Element {
    let state = use_context::<AppState>();
    let token = state.session.read().as_ref().map(|s| s.token.clone());

    let content = match token {
        None => rsx! { AuthRequiredCard { title: "داشبورد مدیریت کل" } },
        Some(tok) => {
            let tok_aud = tok.clone();
            let summary = use_server_future(move || {
                let t = tok.clone();
                async move { get_executive_summary_action(t).await }
            })?;
            let logs = use_server_future(move || {
                let t = tok_aud.clone();
                async move { list_audit_logs_action(t).await }
            })?;
            rsx! {
                div { class: "ox-banner",
                    img { src: IMG_EXEC_BANNER, alt: "Executive Command" }
                    div {
                        h1 { style: "margin:0 0 4px;font-size:1.75rem;", "داشبورد مدیریت کل" }
                        p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", "نمای زنده هسته SurrealDB و شاخص‌های کلیدی" }
                    }
                }
                match &*summary.read() {
                    Some(Ok(s)) => rsx! {
                        div { class: "ox-grid-4",
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", "کاربران" } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--accent-bright);", "{s.users_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", "کیت‌ها و بردها" } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--success);", "{s.kits_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", "قطعات انبار" } div { class: "ox-mono", style: "font-size:1.9rem;", "{s.parts_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", "سفارش‌های تولید" } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--warning);", "{s.orders_count}" } }
                        }
                        div { class: "ox-card", style: "margin-top:20px;",
                            div { style: "font-size:0.82rem;color:var(--text-subtle);margin-bottom:6px;", "وضعیت هسته (Admin Only)" }
                            div { class: "ox-mono", style: "color:var(--success);font-size:0.86rem;", "db_ok={s.db_ok} · {s.architecture}" }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "خطا: {e}" } },
                    None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
                }
                div { class: "ox-card", style: "margin-top:20px;",
                    h2 { style: "font-size:1.1rem;margin:0 0 12px;", "گزارش ممیزی اخیر (Audit Log)" }
                    match &*logs.read() {
                        Some(Ok(rows)) if rows.is_empty() => rsx! { p { style: "color:var(--text-subtle);margin:0;font-size:0.86rem;", "هنوز رویدادی ثبت نشده است." } },
                        Some(Ok(rows)) => rsx! {
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { "عامل" } th { "نقش" } th { "رویداد" } th { "هدف" } } }
                                    tbody {
                                        for a in rows {
                                            tr {
                                                td { "{a.actor_name}" }
                                                td { class: "ox-mono", style: "font-size:0.8rem;", "{a.actor_role}" }
                                                td { "{a.action_fa}" }
                                                td { class: "ox-mono", style: "font-size:0.8rem;", "{a.target}" }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { p { style: "color:var(--danger);margin:0;font-size:0.86rem;", "خطا: {e}" } },
                        None => rsx! { p { style: "color:var(--text-subtle);margin:0;font-size:0.86rem;", "در حال بارگذاری..." } },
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
    let token = state.session.read().as_ref().map(|s| s.token.clone());

    let mut query = use_signal(String::new);
    let content = match token {
        None => rsx! { AuthRequiredCard { title: "عملیات، انبار و تولید" } },
        Some(tok) => {
            let parts = use_server_future(move || {
                let t = tok.clone();
                async move { list_parts_action(t).await }
            })?;
            let q = query.read().trim().to_ascii_lowercase();
            rsx! {
                h1 { style: "margin:0 0 6px;font-size:1.65rem;", "عملیات، انبار و تولید" }
                p { style: "margin:0 0 16px;color:var(--text-muted);", "موجودی زنده قطعات انبار مرکزی." }
                div { class: "ox-field", style: "max-width:340px;margin-bottom:16px;",
                    label { r#for: "ops-search", class: "ox-label", "جستجوی کد قطعه، نام یا تأمین‌کننده" }
                    input {
                        id: "ops-search", class: "ox-input", r#type: "search",
                        placeholder: "STM32, CAP, ...",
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
                                    thead { tr { th { "کد قطعه" } th { "نام" } th { "موجودی" } th { "رزرو" } th { "قفسه" } th { "تأمین‌کننده" } } }
                                    tbody {
                                        for p in filtered {
                                            tr {
                                                td { class: "ox-mono", style: "color:var(--accent-bright);", "{p.part_code}" }
                                                td { "{p.name_fa}" }
                                                td { class: "ox-mono", "{p.stock_qty}" }
                                                td { class: "ox-mono", "{p.reserved_qty}" }
                                                td { class: "ox-mono", "{p.bin_location}" }
                                                td { "{p.supplier}" }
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
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Ops {}, {content} } }
}

#[component]
fn Workbench() -> Element {
    let state = use_context::<AppState>();
    let token = state.session.read().as_ref().map(|s| s.token.clone());

    let content = match token {
        None => rsx! { AuthRequiredCard { title: "میز کارگاه SMT" } },
        Some(tok) => {
            let wos = use_server_future(move || {
                let t = tok.clone();
                async move { list_workorders_action(t).await }
            })?;
            rsx! {
                h1 { style: "margin:0 0 6px;font-size:1.65rem;", "میز کارگاه SMT" }
                p { style: "margin:0 0 20px;color:var(--text-muted);", "دستور کارهای فعال خط مونتاژ و تست." }
                match &*wos.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-grid-2",
                            for w in rows {
                                div { class: "ox-card",
                                    div { style: "display:flex;justify-content:space-between;align-items:center;",
                                        span { class: "ox-mono", style: "color:var(--success);font-size:0.82rem;", "{w.kit_code}" }
                                        span { class: "ox-badge ox-badge-ok", "{w.status}" }
                                    }
                                    h3 { style: "margin:10px 0 6px;", "مرحله: {w.stage}" }
                                    div { style: "color:var(--text-muted);font-size:0.88rem;", "اپراتور: {w.worker_name} · پیشرفت: {w.qty_done}/{w.qty_target}" }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "خطا: {e}" } },
                    None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Workbench {}, {content} } }
}

#[component]
fn VipPortal() -> Element {
    let kits = use_server_future(list_kits_action)?;
    rsx! {
        WorkspaceChrome { active: Route::VipPortal {},
            div { class: "ox-banner",
                img { src: IMG_VIP_BANNER, alt: "OEM VIP Portal" }
                div {
                    h1 { style: "margin:0 0 4px;font-size:1.75rem;", "پرتال مشتریان OEM" }
                    p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", "کاتالوگ رسمی بردها و کنترلرهای صنعتی" }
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
                                h3 { style: "margin:10px 0 6px;", "{k.name_fa}" }
                                p { style: "margin:0 0 12px;color:var(--text-muted);font-size:0.85rem;", "{k.spec_summary}" }
                                div { style: "display:flex;justify-content:space-between;align-items:center;",
                                    span { style: "font-size:0.84rem;color:var(--text-subtle);", "موجودی آماده: {k.stock_qty}" }
                                    span { class: "ox-mono", style: "color:var(--success);font-weight:700;", "{format_money(k.sale_price_irr, CurrencyDisplay::Toman)}" }
                                }
                            }
                        }
                    }
                },
                Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "خطا: {e}" } },
                None => rsx! { div { class: "ox-card", "در حال بارگذاری..." } },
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
