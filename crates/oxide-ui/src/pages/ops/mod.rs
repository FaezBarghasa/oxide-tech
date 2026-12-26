mod altium_po_rma;
mod stores_wms;

use crate::components::chrome::{AuthRequiredCard, WorkspaceChrome};
use crate::server_fns::{
    list_bom_revisions_action, list_parts_action, list_purchase_drafts_action,
    list_rma_repairs_action, list_warehouse_balances_action,
};
use crate::{AppState, Route};
use dioxus::prelude::*;

#[component]
pub fn Ops() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();

    let mut active_tab = use_signal(|| "stores".to_string());
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);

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
            let parts = use_server_future(list_parts_action)?;
            let wh_balances = use_server_future(|| list_warehouse_balances_action(None))?;
            let bom_revs = use_server_future(|| list_bom_revisions_action(None))?;
            let po_drafts = use_server_future(list_purchase_drafts_action)?;
            let rma_list = use_server_future(list_rma_repairs_action)?;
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
                    stores_wms::StoresTab { is_fa, parts, feedback }
                } else if tab == "wms" {
                    stores_wms::WmsTransferTab { is_fa, wh_balances, feedback }
                } else if tab == "altium" {
                    altium_po_rma::AltiumBomTab { is_fa, bom_revs, feedback }
                } else if tab == "po" {
                    altium_po_rma::PackPoTab { is_fa, po_drafts, feedback }
                } else {
                    altium_po_rma::PaidRmaTab { is_fa, rma_list, parts, feedback }
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Ops {}, {content} } }
}
