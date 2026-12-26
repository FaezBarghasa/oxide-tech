mod catalog_cart;
mod orders_credit;

use crate::components::chrome::WorkspaceChrome;
use crate::server_fns::list_kits_action;
use crate::theme::IMG_VIP_BANNER;
use crate::{AppState, Route};
use catalog_cart::{VipCartTab, VipCatalogTab};
use dioxus::prelude::*;
use orders_credit::VipAuthenticatedOrders;
use oxide_core::money::CurrencyDisplay;

#[derive(Clone, PartialEq)]
pub(super) struct CartLine {
    pub kit_code: String,
    pub variant: String,
    pub qty: i64,
    pub unit_price_irr: i64,
}

#[component]
pub fn VipPortal() -> Element {
    let state = use_context::<AppState>();
    let is_fa = *state.lang_fa.read();
    let is_auth = state.session.read().is_some();

    let mut currency = use_signal(|| CurrencyDisplay::Toman);
    let mut active_tab = use_signal(|| "catalog".to_string());
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);
    let cart = use_signal(Vec::<CartLine>::new);

    let kits = use_server_future(list_kits_action)?;
    let cur = *currency.read();
    let tab = active_tab.read().clone();

    rsx! {
        WorkspaceChrome { active: Route::VipPortal {},
            div { class: "ox-banner",
                img { src: IMG_VIP_BANNER, alt: "OEM VIP Portal" }
                div {
                    h1 { style: "margin:0 0 4px;font-size:1.75rem;", if is_fa { "پرتال مشتریان OEM" } else { "OEM Partner Portal" } }
                    p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "کاتالوگ رسمی، پیکربندی Option-B، ثبت سفارش، اعتبار خرید و فیش بانکی." } else { "Official catalog, Option-B configurator, checkout, store credit, and bank-slip SLA pause." } }
                }
            }
            div { style: "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:16px;",
                div { style: "display:flex;flex-wrap:wrap;gap:8px;",
                    for (id, fa, en) in [
                        ("catalog", "کاتالوگ و پیکربندی", "Catalog & Config"),
                        ("cart", "سبد سفارش", "Order Cart"),
                        ("orders", "سفارش‌ها، اعتبار و PDF", "Orders, Credit & PDF"),
                    ] {
                        {
                            let tid = id.to_string();
                            let active = tab == id;
                            rsx! {
                                button {
                                    class: if active { "ox-btn ox-btn-primary" } else { "ox-btn" },
                                    r#type: "button",
                                    onclick: move |_| { feedback.set(None); active_tab.set(tid.clone()); },
                                    if is_fa { "{fa}" } else { "{en}" }
                                    if id == "cart" && !cart.read().is_empty() {
                                        " ({cart.read().len()})"
                                    }
                                }
                            }
                        }
                    }
                }
                if is_auth {
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        onclick: move |_| {
                            let next = if cur == CurrencyDisplay::Toman { CurrencyDisplay::Irr } else { CurrencyDisplay::Toman };
                            currency.set(next);
                        },
                        if cur == CurrencyDisplay::Toman { "تومان / Toman" } else { "ریال / IRR" }
                    }
                }
            }
            if let Some((ok, msg)) = feedback.read().as_ref() {
                div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
            }
            if tab == "catalog" {
                VipCatalogTab { is_fa, is_auth, cur, kits, cart, feedback }
            } else if tab == "cart" {
                VipCartTab { is_fa, cur, cart, active_tab, feedback }
            } else if !is_auth {
                div { class: "ox-card", Link { to: Route::Login {}, class: "ox-btn ox-btn-primary", if is_fa { "ورود برای مشاهده سفارش‌ها" } else { "Sign in to view orders" } } }
            } else {
                VipAuthenticatedOrders { is_fa, cur, cart, active_tab, feedback }
            }
        }
    }
}
