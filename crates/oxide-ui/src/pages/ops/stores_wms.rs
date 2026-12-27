use crate::server_fns::{
    PartSummary, WarehouseBalanceDto, adjust_part_stock_action, dispatch_order_shipment_action,
    export_stores_inventory_csv_action, list_comms_thread_action, post_comms_note_action,
    transfer_stock_action,
};
use dioxus::prelude::*;

#[component]
pub fn StoresTab(
    is_fa: bool,
    mut parts: Resource<Result<Vec<PartSummary>, ServerFnError>>,
    mut feedback: Signal<Option<(bool, String)>>,
) -> Element {
    let mut query = use_signal(String::new);
    let q = query.read().trim().to_ascii_lowercase();
    rsx! {
        div { style: "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;margin-bottom:16px;",
            div { class: "ox-field", style: "max-width:380px;flex:1;margin:0;",
                label { r#for: "ops-search", class: "ox-label", if is_fa { "جستجوی کد قطعه، نام یا تأمین‌کننده" } else { "Search part code, name or supplier" } }
                input {
                    id: "ops-search", class: "ox-input", r#type: "search",
                    placeholder: if is_fa { "مثلاً STM32 یا CAP" } else { "e.g. STM32 or CAP" },
                    value: "{query}",
                    oninput: move |e| query.set(e.value()),
                }
            }
            button {
                class: "ox-btn ox-btn-sm", r#type: "button",
                onclick: move |_| {
                    spawn(async move {
                        match export_stores_inventory_csv_action().await {
                            Ok(c) => match crate::browser_bridge::trigger_csv_download(&c.filename, &c.content_utf8_bom) {
                                Ok(()) => feedback.set(Some((true, format!("Downloaded {} ({} rows)", c.filename, c.row_count)))),
                                Err(e) => feedback.set(Some((false, e))),
                            },
                            Err(e) => feedback.set(Some((false, e.to_string()))),
                        }
                    });
                },
                if is_fa { "خروجی CSV انبار" } else { "Export Inventory CSV" }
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
    }
}

#[component]
pub fn WmsTransferTab(
    is_fa: bool,
    mut wh_balances: Resource<Result<Vec<WarehouseBalanceDto>, ServerFnError>>,
    mut feedback: Signal<Option<(bool, String)>>,
) -> Element {
    let mut trf_from = use_signal(|| "Stores".to_string());
    let mut trf_to = use_signal(|| "Sub-Assembly".to_string());
    let mut trf_code = use_signal(String::new);
    let mut trf_qty = use_signal(|| "10".to_string());
    let mut shp_order = use_signal(String::new);
    let mut shp_client = use_signal(String::new);
    let mut shp_carrier = use_signal(|| "Tipax".to_string());
    let mut shp_waybill = use_signal(String::new);
    let mut shp_cost = use_signal(|| "0".to_string());
    let mut note_ref = use_signal(String::new);
    let mut note_body = use_signal(String::new);

    rsx! {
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
        div { class: "ox-grid-2", style: "gap:14px;margin-top:16px;",
            div { class: "ox-card",
                h3 { style: "margin:0 0 10px;", if is_fa { "ثبت مرسوله و بارنامه (Tipax / Chapar / Barbari / Peyk)" } else { "Dispatch Waybill & Logistics" } }
                div { class: "ox-grid-auto", style: "gap:8px;",
                    input { class: "ox-input", "aria-label": "Order ID", placeholder: "ORD-...", value: "{shp_order}", oninput: move |e| shp_order.set(e.value()) }
                    input { class: "ox-input", "aria-label": "Client", placeholder: if is_fa { "مشتری" } else { "Client" }, value: "{shp_client}", oninput: move |e| shp_client.set(e.value()) }
                    select { class: "ox-input", "aria-label": "Carrier", value: "{shp_carrier}", onchange: move |e| shp_carrier.set(e.value()),
                        for c in ["Tipax", "Chapar", "Barbari", "Tehran Peyk"] { option { value: "{c}", "{c}" } }
                    }
                    input { class: "ox-input", "aria-label": "Waybill", placeholder: if is_fa { "شماره بارنامه" } else { "Waybill #" }, value: "{shp_waybill}", oninput: move |e| shp_waybill.set(e.value()) }
                    input { class: "ox-input", "aria-label": "Shipping Cost IRR", r#type: "number", placeholder: "IRR", value: "{shp_cost}", oninput: move |e| shp_cost.set(e.value()) }
                }
                button {
                    class: "ox-btn ox-btn-primary ox-btn-sm", style: "margin-top:10px;", r#type: "button",
                    onclick: move |_| {
                        let oid = shp_order.read().clone();
                        let cl = shp_client.read().clone();
                        let cr = shp_carrier.read().clone();
                        let wb = shp_waybill.read().clone();
                        let cost = shp_cost.read().trim().parse::<i64>().unwrap_or(0);
                        spawn(async move {
                            match dispatch_order_shipment_action(oid, cl, cr, wb, cost).await {
                                Ok(s) => feedback.set(Some((true, format!("Dispatched {} ({} #{})", s.shipment_id, s.carrier, s.waybill_number)))),
                                Err(e) => feedback.set(Some((false, e.to_string()))),
                            }
                        });
                    },
                    if is_fa { "ثبت ارسال" } else { "Dispatch Shipment" }
                }
            }
            div { class: "ox-card",
                h3 { style: "margin:0 0 10px;", if is_fa { "یادداشت داخلی سفارش / RMA (@mention)" } else { "Internal Order/RMA Note (@mention)" } }
                div { class: "ox-grid-auto", style: "gap:8px;",
                    input { class: "ox-input", "aria-label": "Target Ref", placeholder: "ORD-... / RMA-...", value: "{note_ref}", oninput: move |e| note_ref.set(e.value()) }
                    input { class: "ox-input", "aria-label": "Note Body", placeholder: if is_fa { "@faez متن یادداشت..." } else { "@faez note..." }, value: "{note_body}", oninput: move |e| note_body.set(e.value()) }
                }
                div { style: "display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;",
                    button {
                        class: "ox-btn ox-btn-primary ox-btn-sm", r#type: "button",
                        onclick: move |_| {
                            let tref = note_ref.read().clone();
                            let body = note_body.read().clone();
                            spawn(async move {
                                match post_comms_note_action(tref, "team".into(), body).await {
                                    Ok(m) => { note_body.set(String::new()); feedback.set(Some((true, format!("Note posted: {}", m.msg_id)))); }
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "ارسال یادداشت" } else { "Post Note" }
                    }
                    button {
                        class: "ox-btn ox-btn-sm", r#type: "button",
                        onclick: move |_| {
                            let tref = note_ref.read().clone();
                            spawn(async move {
                                match list_comms_thread_action(tref).await {
                                    Ok(rows) => feedback.set(Some((true, format!("{} notes in thread.", rows.len())))),
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "مشاهده تعداد" } else { "Check Thread" }
                    }
                }
            }
        }
    }
}
