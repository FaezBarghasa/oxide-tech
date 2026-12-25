use crate::api::{api_get_json, api_post_json};
use crate::models::{format_irr, Lang};
use crate::pages::tabs::{jarr, jf64, ji64, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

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
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                    td { {jstr(r, if lang.is_rtl() { "nameFa" } else { "nameEn" })} }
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

