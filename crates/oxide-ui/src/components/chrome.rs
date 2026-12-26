use dioxus::prelude::*;
use crate::{AppState, Route};
use crate::server_fns::logout_action;
use crate::theme::IMG_LOGO;

#[component]
pub fn Navbar() -> Element {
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

#[component]
pub fn WorkspaceChrome(active: Route, children: Element) -> Element {
    let mut state = use_context::<AppState>();
    let nav = use_navigator();
    let sess = state.session.read().clone();
    let is_fa = *state.lang_fa.read();
    let mut drawer_open = use_signal(|| false);
    let pending_offline = crate::browser_bridge::pending_stopwatch_count();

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
                    if pending_offline > 0 {
                        span { class: "ox-badge ox-badge-accent",
                            if is_fa { "صف آفلاین ({pending_offline})" } else { "Offline Queue ({pending_offline})" }
                        }
                    }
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
                    if pending_offline > 0 {
                        span { class: "ox-badge ox-badge-accent",
                            if is_fa { "صف آفلاین ({pending_offline})" } else { "Offline Queue Pending ({pending_offline})" }
                        }
                    }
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
pub fn AuthRequiredCard(title: &'static str) -> Element {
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
