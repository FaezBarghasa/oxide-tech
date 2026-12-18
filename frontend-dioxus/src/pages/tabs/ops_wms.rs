use crate::api::{api_get_json, api_patch_json, api_post_json};
use crate::models::{format_irr, Lang};
use crate::pages::tabs::{jarr, jbool, jf64, ji64, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

#[component]
pub fn OpsSalesTab(token: String, lang: Lang) -> Element {
    let mut ops_data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);
    let mut msg = use_signal(|| Option::<String>::None);

    // Order form
    let mut ord_kit = use_signal(|| "kit-plc-400".to_string());
    let mut ord_qty = use_signal(|| "20".to_string());
    let mut ord_price = use_signal(|| "78000000".to_string());
    let mut ord_client = use_signal(|| "پارس ماشین‌سازی صنعتی".to_string());

    // Altium BOM CSV import
    let mut bom_rev = use_signal(|| "Rev 4.3".to_string());
    let mut bom_csv = use_signal(|| "Designator,PartCode,Qty,ScrapPct\nU1,IC-STM32H743VIT6,1,1.5\nU2,ISO-SI8642BB,2,2.0\nPCB1,PCB-PLC400-REV4,1,1.0".to_string());

    // RMA form
    let mut rma_sn = use_signal(String::new);
    let mut rma_fault = use_signal(String::new);

    // Quick Component Purchase form
    let mut pur_part = use_signal(|| "IC-STM32H743VIT6".to_string());
    let mut pur_qty = use_signal(|| "100".to_string());
    let mut pur_price = use_signal(|| "8200000".to_string());

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/ops/overview", Some(&t), lang).await {
                ops_data.set(v);
            }
        });
    });

    let tok_ord = token.clone();
    let on_create_order = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_ord.clone();
        let kid = ord_kit.read().clone();
        let q = ord_qty.read().parse::<i64>().unwrap_or(10);
        let p = ord_price.read().parse::<i64>().unwrap_or(78_000_000);
        let cl = ord_client.read().clone();
        spawn(async move {
            match api_post_json(
                "/api/orders",
                Some(&t),
                &json!({ "kitId": kid, "qty": q, "unitPriceIrr": p, "clientName": cl }),
                lang,
            )
            .await
            {
                Ok(_) => {
                    msg.set(Some(lang.pick("سفارش با SLA پیش‌پرداخت ۵۰٪ ثبت شد.", "Order created with 50% prepayment SLA.").into()));
                    reload_tick.set(*reload_tick.read() + 1);
                }
                Err(e) => msg.set(Some(e)),
            }
        });
    };

    let tok_bom = token.clone();
    let on_import_bom = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_bom.clone();
        let rev = bom_rev.read().clone();
        let csv = bom_csv.read().clone();
        spawn(async move {
            match api_post_json(
                "/api/ops/bom/import",
                Some(&t),
                &json!({ "kitId": "kit-plc-400", "revision": rev, "csvText": csv }),
                lang,
            )
            .await
            {
                Ok(v) => {
                    msg.set(Some(format!(
                        "BOM imported: {} lines ({} matched in stores)",
                        ji64(&v, "lineCount"),
                        ji64(&v, "matchedCount")
                    )));
                    reload_tick.set(*reload_tick.read() + 1);
                }
                Err(e) => msg.set(Some(e)),
            }
        });
    };

    let tok_rma = token.clone();
    let on_create_rma = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_rma.clone();
        let sn = rma_sn.read().trim().to_string();
        let flt = rma_fault.read().trim().to_string();
        if sn.is_empty() || flt.is_empty() {
            return;
        }
        spawn(async move {
            let _ = api_post_json(
                "/api/sales/rma",
                Some(&t),
                &json!({ "serialNo": sn, "kitCode": "OX-PLC-400-IND", "faultDesc": flt }),
                lang,
            )
            .await;
            rma_sn.set(String::new());
            rma_fault.set(String::new());
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let tok_pur = token.clone();
    let on_record_purchase = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_pur.clone();
        let pc = pur_part.read().clone();
        let q = pur_qty.read().parse::<i64>().unwrap_or(50);
        let up = pur_price.read().parse::<i64>().unwrap_or(8_200_000);
        spawn(async move {
            let _ = api_post_json(
                "/api/ops/purchases/record",
                Some(&t),
                &json!({ "partCode": pc, "qty": q, "unitPriceIrr": up }),
                lang,
            )
            .await;
            msg.set(Some(lang.pick("خرید قطعه در انبار و حسابداری ثبت شد.", "Component purchase recorded.").into()));
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let tok_sla = token.clone();
    let tok_sched = token.clone();
    let root = ops_data.read();
    let orders = jarr(&root, "orders");
    let bom_revs = jarr(&root, "bomRevisions");
    let rmas = jarr(&root, "rmaRepairs");

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("عملیات تولید، سفارش‌های SLA، BOM آلتیوم و RMA", "Operations, 2-Step Sales SLA, Altium BOM & RMA")} }
                div { style: "display: flex; gap: 8px; align-items: center;",
                    if let Some(m) = msg.read().as_ref() {
                        span { class: "state-ok", style: "font-size: 0.84rem;", "{m}" }
                    }
                    button {
                        class: "btn-ghost",
                        onclick: move |_| {
                            let t = tok_sched.clone();
                            spawn(async move {
                                let _ = api_post_json("/api/ops/orders/schedule", Some(&t), &json!({ "kitId": "kit-plc-400", "qty": 10 }), lang).await;
                                msg.set(Some(lang.pick("زمان‌بندی خط تولید به‌روزرسانی شد.", "Production schedule updated.").into()));
                                reload_tick.set(*reload_tick.read() + 1);
                            });
                        },
                        {lang.pick("زمان‌بندی تولید", "Schedule Order")}
                    }
                    button {
                        class: "btn-ghost",
                        onclick: move |_| {
                            let t = tok_sla.clone();
                            spawn(async move {
                                let _ = api_post_json("/api/sales/sla-run", Some(&t), &json!({}), lang).await;
                                msg.set(Some(lang.pick("پایش خودکار مهلت‌های SLA انجام شد.", "Sales SLA sweeper completed.").into()));
                            });
                        },
                        {lang.pick("اجرای پایش SLA", "Run SLA Sweep")}
                    }
                }
            }

            // Record Component Purchase
            form { onsubmit: on_record_purchase, class: "panel form-grid-4", style: "padding: 14px;",
                input { class: "input dir-ltr", value: "{pur_part}", oninput: move |e| pur_part.set(e.value()) }
                input { class: "input dir-ltr", r#type: "number", value: "{pur_qty}", oninput: move |e| pur_qty.set(e.value()) }
                input { class: "input dir-ltr", r#type: "number", value: "{pur_price}", oninput: move |e| pur_price.set(e.value()) }
                button { class: "btn-ghost", r#type: "submit", {lang.pick("ثبت خرید قطعه", "Record Purchase")} }
            }

            // Create Production / OEM Order
            form { onsubmit: on_create_order, class: "panel", style: "padding: 16px; display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; align-items: end;",
                div {
                    label { class: "field-label", {lang.pick("کد کیت", "Kit ID")} }
                    input { class: "input dir-ltr", value: "{ord_kit}", oninput: move |e| ord_kit.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("تعداد", "Qty")} }
                    input { class: "input dir-ltr", r#type: "number", value: "{ord_qty}", oninput: move |e| ord_qty.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("فی واحد (ریال)", "Unit Price (IRR)")} }
                    input { class: "input dir-ltr", r#type: "number", value: "{ord_price}", oninput: move |e| ord_price.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("نام مشتری", "Client Name")} }
                    input { class: "input", value: "{ord_client}", oninput: move |e| ord_client.set(e.value()) }
                }
                button { class: "btn-primary", r#type: "submit", {lang.pick("ثبت سفارش تولید", "Create Order")} }
            }

            // Orders Table with 2-Step Deposit / Balance Verification
            div { class: "panel", style: "padding: 16px; overflow-x: auto;",
                table { class: "data-table",
                    thead {
                        tr {
                            th { "ID" }
                            th { {lang.pick("مشتری", "Client")} }
                            th { {lang.pick("کیت", "Kit")} }
                            th { {lang.pick("تعداد", "Qty")} }
                            th { {lang.pick("مبلغ کل", "Total IRR")} }
                            th { {lang.pick("وضعیت", "Status")} }
                            th { {lang.pick("تایید ۲ مرحله‌ای مالی", "2-Step SLA Verify")} }
                        }
                    }
                    tbody {
                        for o in orders.iter() {
                            {
                                let oid = jstr(o, "id").to_string();
                                let oid_d = oid.clone();
                                let oid_b = oid.clone();
                                let tok_d = token.clone();
                                let tok_b = token.clone();
                                let dep_ok = jbool(o, "deposit_verified");
                                let bal_ok = jbool(o, "balance_verified");
                                rsx! {
                                    tr { key: "{oid}",
                                        td { class: "mono dir-ltr", "{oid}" }
                                        td { "{jstr(o, \"client_name\")}" }
                                        td { class: "mono dir-ltr", "{jstr(o, \"kit_name\")}" }
                                        td { class: "mono", "{ji64(o, \"qty\")}" }
                                        td { class: "mono dir-ltr", "{format_irr(ji64(o, \"total_irr\"))}" }
                                        td { class: "mono", "{jstr(o, \"status\")}" }
                                        td { style: "display: flex; gap: 6px;",
                                            if !dep_ok {
                                                button {
                                                    class: "btn-primary",
                                                    style: "padding: 4px 8px; font-size: 0.74rem;",
                                                    onclick: move |_| {
                                                        let t = tok_d.clone();
                                                        let id = oid_d.clone();
                                                        spawn(async move {
                                                            let _ = api_patch_json(&format!("/api/sales/orders/{}/verify-deposit", id), Some(&t), &json!({}), lang).await;
                                                            reload_tick.set(*reload_tick.read() + 1);
                                                        });
                                                    },
                                                    {lang.pick("تایید ۵۰٪ پیش‌پرداخت", "Verify 50% Deposit")}
                                                }
                                            }
                                            if dep_ok && !bal_ok {
                                                button {
                                                    class: "btn-ghost",
                                                    style: "padding: 4px 8px; font-size: 0.74rem;",
                                                    onclick: move |_| {
                                                        let t = tok_b.clone();
                                                        let id = oid_b.clone();
                                                        spawn(async move {
                                                            let _ = api_patch_json(&format!("/api/sales/orders/{}/verify-balance", id), Some(&t), &json!({}), lang).await;
                                                            reload_tick.set(*reload_tick.read() + 1);
                                                        });
                                                    },
                                                    {lang.pick("تایید تسویه نهایی", "Verify Balance")}
                                                }
                                            }
                                            if dep_ok && bal_ok {
                                                span { class: "state-ok mono", "CLEARED" }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Altium CSV BOM Importer + RMA Repairs
            div { style: "display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;",
                form { onsubmit: on_import_bom, class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("ورود مستقیم BOM آلتیوم (CSV)", "Altium Designer BOM CSV Importer")} }
                    input { class: "input dir-ltr", value: "{bom_rev}", oninput: move |e| bom_rev.set(e.value()) }
                    textarea { class: "input dir-ltr mono", rows: "4", value: "{bom_csv}", oninput: move |e| bom_csv.set(e.value()) }
                    button { class: "btn-primary", r#type: "submit", {lang.pick("تطبیق و ثبت نسخه BOM", "Import & Match BOM")} }
                    div { class: "meta-line", "Active BOM Revisions: {bom_revs.len()}" }
                }

                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("تعمیرات و گارانتی بردها (RMA)", "Board RMA Repairs & Warranty")} }
                    form { onsubmit: on_create_rma, style: "display: flex; gap: 8px; flex-wrap: wrap;",
                        input { class: "input dir-ltr", style: "flex: 1;", placeholder: "Serial No (SN-...)", value: "{rma_sn}", oninput: move |e| rma_sn.set(e.value()) }
                        input { class: "input", style: "flex: 2;", placeholder: lang.pick("شرح ایراد برد", "Fault description"), value: "{rma_fault}", oninput: move |e| rma_fault.set(e.value()) }
                        button { class: "btn-primary", r#type: "submit", {lang.pick("ثبت RMA", "Log RMA")} }
                    }
                    table { class: "data-table",
                        thead { tr { th { "Serial" } th { {lang.pick("ایراد", "Fault")} } th { {lang.pick("وضعیت", "Status")} } th { "" } } }
                        tbody {
                            for r in rmas.iter() {
                                {
                                    let rid = jstr(r, "id").to_string();
                                    let tok_r = token.clone();
                                    rsx! {
                                        tr { key: "{rid}",
                                            td { class: "mono dir-ltr", "{jstr(r, \"serial_no\")}" }
                                            td { style: "font-size: 0.8rem;", "{jstr(r, \"fault_desc\")}" }
                                            td { class: "mono", "{jstr(r, \"status\")}" }
                                            td {
                                                button {
                                                    class: "btn-ghost",
                                                    style: "padding: 3px 8px; font-size: 0.72rem;",
                                                    onclick: move |_| {
                                                        let t = tok_r.clone();
                                                        let id = rid.clone();
                                                        spawn(async move {
                                                            let _ = api_patch_json(&format!("/api/ops/rma/{}/status", id), Some(&t), &json!({ "status": "REPAIRED" }), lang).await;
                                                            reload_tick.set(*reload_tick.read() + 1);
                                                        });
                                                    },
                                                    {lang.pick("تکمیل تعمیر", "Mark Repaired")}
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
    }
}

#[component]
pub fn WmsMrpTab(token: String, lang: Lang) -> Element {
    let mut wms_data = use_signal(|| Value::Null);
    let mut mrp_plan = use_signal(|| Value::Null);
    let mut mrp_sim = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);
    let mut status_msg = use_signal(|| Option::<String>::None);

    let mut trf_part = use_signal(|| "IC-STM32H743VIT6".to_string());
    let mut trf_to = use_signal(|| "SMT_FEEDER".to_string());
    let mut trf_qty = use_signal(|| "50".to_string());
    let mut sim_qty = use_signal(|| "100".to_string());
    let mut cc_part = use_signal(|| "IC-STM32H743VIT6".to_string());
    let mut cc_actual = use_signal(|| "480".to_string());

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/wms/overview", Some(&t), lang).await {
                wms_data.set(v);
            }
            if let Ok(v) = api_get_json("/api/mrp/plan", Some(&t), lang).await {
                mrp_plan.set(v);
            }
        });
    });

    let tok_trf = token.clone();
    let on_transfer = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_trf.clone();
        let pc = trf_part.read().clone();
        let dst = trf_to.read().clone();
        let q = trf_qty.read().parse::<i64>().unwrap_or(10);
        spawn(async move {
            let _ = api_post_json(
                "/api/wms/transfer",
                Some(&t),
                &json!({ "partCode": pc, "fromWarehouse": "MAIN_STORES", "toWarehouse": dst, "qty": q }),
                lang,
            )
            .await;
            status_msg.set(Some(lang.pick("حواله انتقال انبار ثبت شد.", "Warehouse transfer logged.").into()));
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let tok_sim = token.clone();
    let on_mrp_sim = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_sim.clone();
        let q = sim_qty.read().parse::<u64>().unwrap_or(100);
        spawn(async move {
            if let Ok(v) = api_post_json(
                "/api/mrp/simulate",
                Some(&t),
                &json!({ "kitId": "kit-plc-400", "targetQty": q, "extraScrapPct": 1.0 }),
                lang,
            )
            .await
            {
                mrp_sim.set(v);
            }
        });
    };

    let tok_cc = token.clone();
    let on_cycle_count = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_cc.clone();
        let pc = cc_part.read().clone();
        let act = cc_actual.read().parse::<i64>().unwrap_or(0);
        spawn(async move {
            let _ = api_post_json(
                "/api/wms/cycle-count",
                Some(&t),
                &json!({ "partCode": pc, "actualQty": act, "warehouse": "MAIN_STORES" }),
                lang,
            )
            .await;
            status_msg.set(Some(lang.pick("انبارگردانی دوره‌ای (Cycle Count) ثبت شد.", "WMS cycle count logged.").into()));
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let root = wms_data.read();
    let forecast = jarr(&root, "forecast");
    let plan_lines = jarr(&mrp_plan.read(), "requirements");
    let sim_lines = jarr(&mrp_sim.read(), "lines");

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("انبار هوشمند (WMS)، انبارگردانی، برنامه MRP و شبیه‌ساز کسری", "WMS Runway, Cycle Count, Master MRP Plan & Simulator")} }
                if let Some(m) = status_msg.read().as_ref() {
                    span { class: "state-ok", style: "font-size: 0.85rem;", "{m}" }
                }
            }

            // WMS Runway Table
            div { class: "panel", style: "padding: 16px;",
                div { class: "table-wrap",
                    table { class: "data-table",
                        thead {
                            tr {
                                th { {lang.pick("کد قطعه", "Part Code")} }
                                th { {lang.pick("شرح", "Component")} }
                                th { {lang.pick("موجودی", "Stock")} }
                                th { {lang.pick("مصرف روزانه", "Daily Burn")} }
                                th { {lang.pick("روز باقی‌مانده", "Runway")} }
                                th { {lang.pick("وضعیت", "Alert")} }
                                th { {lang.pick("سفارش پیشنهادی", "Pack Order Qty")} }
                            }
                        }
                        tbody {
                            for r in forecast.iter() {
                                tr { key: "{jstr(r, \"partCode\")}",
                                    td { class: "mono dir-ltr", "{jstr(r, \"partCode\")}" }
                                    td { "{jstr(r, if lang.is_rtl() { \"nameFa\" } else { \"nameEn\" })}" }
                                    td { class: "mono", "{ji64(r, \"stockQty\")}" }
                                    td { class: "mono", "{jf64(r, \"dailyBurn\"):.1}/d" }
                                    td { class: "mono", "{ji64(r, \"runwayDays\")}d" }
                                    td { class: if jstr(r, "status") == "RED" { "mono state-err" } else { "mono state-ok" }, "{jstr(r, \"status\")}" }
                                    td { class: "mono dir-ltr", "{ji64(r, \"recommendedOrderQty\")} ({format_irr(ji64(r, \"estimatedOrderIrr\"))} IRR)" }
                                }
                            }
                        }
                    }
                }
            }

            div { class: "auto-grid",
                form { onsubmit: on_transfer, class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("انتقال انبار به خط SMT", "Warehouse -> SMT Feeder Transfer")} }
                    input { class: "input dir-ltr", value: "{trf_part}", oninput: move |e| trf_part.set(e.value()) }
                    input { class: "input dir-ltr", value: "{trf_to}", oninput: move |e| trf_to.set(e.value()) }
                    input { class: "input dir-ltr", r#type: "number", value: "{trf_qty}", oninput: move |e| trf_qty.set(e.value()) }
                    button { class: "btn-primary", r#type: "submit", {lang.pick("ثبت انتقال", "Execute Transfer")} }
                }

                form { onsubmit: on_cycle_count, class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("انبارگردانی دوره‌ای (WMS Cycle Count)", "WMS Cycle Count Audit")} }
                    input { class: "input dir-ltr", value: "{cc_part}", oninput: move |e| cc_part.set(e.value()) }
                    input { class: "input dir-ltr", r#type: "number", value: "{cc_actual}", oninput: move |e| cc_actual.set(e.value()) }
                    button { class: "btn-ghost", r#type: "submit", {lang.pick("ثبت شمارش واقعی", "Log Cycle Count")} }
                    div { class: "meta-line", "MRP Master Plan Lines: {plan_lines.len()}" }
                }

                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("شبیه‌ساز کسری قطعات MRP", "MRP What-If Shortage Simulator")} }
                    form { onsubmit: on_mrp_sim, style: "display: flex; gap: 8px;",
                        input { class: "input dir-ltr", r#type: "number", value: "{sim_qty}", oninput: move |e| sim_qty.set(e.value()) }
                        button { class: "btn-primary", r#type: "submit", {lang.pick("محاسبه کسری", "Simulate MRP")} }
                    }
                    if !sim_lines.is_empty() {
                        div { class: "meta-line state-copper", "Estimated Procurement Cost: {format_irr(ji64(&mrp_sim.read(), \"totalProcurementIrr\"))} IRR" }
                        div { class: "table-wrap",
                            table { class: "data-table",
                                thead { tr { th { "Part" } th { "Gross" } th { "Shortage" } } }
                                tbody {
                                    for l in sim_lines.iter() {
                                        tr {
                                            td { class: "mono dir-ltr", "{jstr(l, \"partCode\")}" }
                                            td { class: "mono", "{ji64(l, \"grossRequired\")}" }
                                            td { class: if ji64(l, "netShortage") > 0 { "mono state-err" } else { "mono state-ok" }, "{ji64(l, \"netShortage\")}" }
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
