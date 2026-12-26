use dioxus::prelude::*;
use oxide_core::money::{format_money, CurrencyDisplay};
use crate::components::charts::{BarChart, ChartDatum, ColumnChart, FunnelChart, HeatmapGrid, RadialGauge, ScatterPlot, ScatterPoint};
use crate::components::chrome::{AuthRequiredCard, WorkspaceChrome};
use crate::server_fns::{
    adjust_part_stock_action, create_paid_rma_action, draft_pack_po_action,
    import_altium_bom_action, list_bom_revisions_action, list_parts_action,
    list_purchase_drafts_action, list_rma_repairs_action, list_warehouse_balances_action,
    transfer_stock_action, CreatePaidRmaRequest, DraftPackPoRequest,
};
use crate::{AppState, Route};

#[component]
pub fn Ops() -> Element {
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
