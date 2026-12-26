use dioxus::prelude::*;
use oxide_core::money::{format_money, CurrencyDisplay};
use crate::components::chrome::WorkspaceChrome;
use crate::server_fns::list_kits_action;
use crate::theme::IMG_VIP_BANNER;
use crate::{AppState, Route};

#[component]
pub fn VipPortal() -> Element {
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
