use super::CartLine;
use crate::server_fns::{
    generate_my_invoice_pdf_action, get_my_vip_portal_action, list_order_shipments_action,
    upload_my_bank_slip_action,
};
use dioxus::prelude::*;
use oxide_core::money::{CurrencyDisplay, format_money};

#[component]
pub(super) fn VipAuthenticatedOrders(
    is_fa: bool,
    cur: CurrencyDisplay,
    mut cart: Signal<Vec<CartLine>>,
    mut active_tab: Signal<String>,
    mut feedback: Signal<Option<(bool, String)>>,
) -> Element {
    let mut slip_ref = use_signal(String::new);
    let mut portal = use_server_future(get_my_vip_portal_action)?;

    match &*portal.read() {
        Some(Ok(data)) => rsx! {
            div { class: "ox-card", style: "margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;",
                span { if is_fa { "اعتبار خرید VIP (Store Credit)" } else { "Available VIP Store Credit" } }
                span { class: "ox-mono", style: "color:var(--success);font-weight:700;", "{format_money(data.store_credit_irr, cur)}" }
            }
            div { class: "ox-field", style: "max-width:360px;margin-bottom:12px;",
                label { r#for: "vip-slip-ref", class: "ox-label", if is_fa { "کد پیگیری فیش بانکی" } else { "Bank Slip Reference" } }
                input { id: "vip-slip-ref", class: "ox-input", placeholder: "SLIP-1405-001", value: "{slip_ref}", oninput: move |e| slip_ref.set(e.value()) }
            }
            div { class: "ox-table-wrap",
                table { class: "ox-table",
                    thead { tr { th { "Order" } th { "Kit" } th { "Qty" } th { "Total" } th { "Status" } th { "Actions" } } }
                    tbody {
                        for o in &data.orders {
                            {
                                let oid = o.order_id.clone();
                                let oid_pdf = o.order_id.clone();
                                let oid_ship = o.order_id.clone();
                                let kcode = o.kit_code.clone();
                                let oqty = o.qty;
                                let paused = o.slip_pending_review;
                                let can_slip = o.status == "AWAITING_PREPAYMENT" && !paused;
                                let unit = if oqty > 0 { o.total_irr / oqty } else { 0 };
                                rsx! {
                                    tr {
                                        td { class: "ox-mono", "{o.order_id}" }
                                        td { class: "ox-mono", "{o.kit_code}" }
                                        td { class: "ox-mono", "{o.qty}" }
                                        td { class: "ox-mono", "{format_money(o.total_irr, cur)}" }
                                        td {
                                            if paused {
                                                span { class: "ox-badge ox-badge-accent", if is_fa { "SLA متوقف (فیش)" } else { "SLA PAUSED (SLIP)" } }
                                            } else {
                                                "{o.status}"
                                            }
                                        }
                                        td {
                                            div { style: "display:inline-flex;gap:6px;flex-wrap:wrap;",
                                                button {
                                                    class: "ox-lang-btn", r#type: "button",
                                                    onclick: move |_| {
                                                        cart.write().push(CartLine {
                                                            kit_code: kcode.clone(),
                                                            variant: "Reorder".to_string(),
                                                            qty: oqty,
                                                            unit_price_irr: unit,
                                                        });
                                                        active_tab.set("cart".to_string());
                                                    },
                                                    if is_fa { "سفارش مجدد" } else { "Reorder" }
                                                }
                                                button {
                                                    class: "ox-lang-btn", r#type: "button",
                                                    onclick: move |_| {
                                                        let id = oid_pdf.clone();
                                                        spawn(async move {
                                                            match generate_my_invoice_pdf_action(id.clone()).await {
                                                                Ok(bytes) => feedback.set(Some((true, format!("Non-VAT PDF ready for {id} ({} bytes)", bytes.len())))),
                                                                Err(e) => feedback.set(Some((false, e.to_string()))),
                                                            }
                                                        });
                                                    },
                                                    "PDF"
                                                }
                                                button {
                                                    class: "ox-lang-btn", r#type: "button",
                                                    onclick: move |_| {
                                                        let id = oid_ship.clone();
                                                        spawn(async move {
                                                            match list_order_shipments_action(id.clone()).await {
                                                                Ok(rows) if rows.is_empty() => feedback.set(Some((true, format!("No shipments dispatched yet for {id}.")))),
                                                                Ok(rows) => {
                                                                    let summary = rows.iter().map(|s| format!("{} #{} ({})", s.carrier, s.waybill_number, s.status)).collect::<Vec<_>>().join(" | ");
                                                                    feedback.set(Some((true, summary)));
                                                                }
                                                                Err(e) => feedback.set(Some((false, e.to_string()))),
                                                            }
                                                        });
                                                    },
                                                    if is_fa { "کد رهگیری" } else { "Track" }
                                                }
                                                if can_slip {
                                                    button {
                                                        class: "ox-lang-btn", r#type: "button",
                                                        onclick: move |_| {
                                                            let id = oid.clone();
                                                            let r = slip_ref.read().trim().to_string();
                                                            let ref_code = if r.is_empty() { format!("SLIP-{id}") } else { r };
                                                            spawn(async move {
                                                                match upload_my_bank_slip_action(id.clone(), ref_code).await {
                                                                    Ok(()) => { feedback.set(Some((true, format!("{id}: SLA paused for review")))); portal.restart(); }
                                                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                }
                                                            });
                                                        },
                                                        if is_fa { "ارسال فیش" } else { "Upload Slip" }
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
        Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
        None => rsx! { div { class: "ox-card", "..." } },
    }
}
