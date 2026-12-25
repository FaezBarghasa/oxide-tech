use crate::api::{api_delete_json, api_get_json, api_patch_json, api_post_json};
use crate::models::{format_irr, Lang};
use crate::pages::tabs::{jarr, jbool, jf64, ji64, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

#[component]
pub fn LogisticsRfqTab(token: String, lang: Lang) -> Element {
    let mut ship_data = use_signal(|| Value::Null);
    let mut rfq_data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);

    let mut shp_ord = use_signal(|| "ORD-1405-001".to_string());
    let mut shp_car = use_signal(|| "Tipax Freight".to_string());
    let mut shp_trk = use_signal(|| "TPX-990122".to_string());
    let mut shp_dst = use_signal(|| "Isfahan Industrial Zone".to_string());

    let mut rfq_part = use_signal(|| "PWR-IKW40N120H3".to_string());
    let mut rfq_qty = use_signal(|| "250".to_string());
    let mut rfq_sup = use_signal(|| "Tehran Silicon Hub".to_string());
    let mut rfq_target = use_signal(|| "4500000".to_string());

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/logistics/shipments", Some(&t), lang).await {
                ship_data.set(v);
            }
            if let Ok(v) = api_get_json("/api/vendor/rfqs", Some(&t), lang).await {
                rfq_data.set(v);
            }
        });
    });

    let tok_s = token.clone();
    let on_add_ship = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_s.clone();
        let o = shp_ord.read().clone();
        let c = shp_car.read().clone();
        let tr = shp_trk.read().clone();
        let d = shp_dst.read().clone();
        spawn(async move {
            let _ = api_post_json("/api/logistics/shipments", Some(&t), &json!({ "orderId": o, "carrier": c, "trackingCode": tr, "destination": d }), lang).await;
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_r = token.clone();
    let on_add_rfq = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_r.clone();
        let p = rfq_part.read().clone();
        let q = rfq_qty.read().parse::<i64>().unwrap_or(100);
        let s = rfq_sup.read().clone();
        let tgt = rfq_target.read().parse::<i64>().unwrap_or(4_500_000);
        spawn(async move {
            let _ = api_post_json("/api/vendor/rfqs", Some(&t), &json!({ "partCode": p, "qty": q, "supplierName": s, "targetUnitIrr": tgt }), lang).await;
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let shipments = jarr(&ship_data.read(), "shipments");
    let rfqs = jarr(&rfq_data.read(), "rfqs");

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            h2 { style: "font-size: 1.25rem;", {lang.pick("لجستیک ارسال مرسولات و استعلام قیمت تامین‌کنندگان (RFQ Magic-Link)", "Logistics Shipments & Supplier RFQ Magic-Links")} }

            div { class: "auto-grid",
                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("رهگیری ارسال سفارش‌ها", "Outbound Freight & Shipments")} }
                    form { onsubmit: on_add_ship, class: "form-grid-2",
                        input { class: "input dir-ltr", value: "{shp_ord}", oninput: move |e| shp_ord.set(e.value()) }
                        input { class: "input", value: "{shp_car}", oninput: move |e| shp_car.set(e.value()) }
                        input { class: "input dir-ltr", value: "{shp_trk}", oninput: move |e| shp_trk.set(e.value()) }
                        div { style: "display: flex; gap: 6px;",
                            input { class: "input", value: "{shp_dst}", oninput: move |e| shp_dst.set(e.value()) }
                            button { class: "btn-primary", r#type: "submit", "+" }
                        }
                    }
                    for sh in shipments.iter() {
                        {
                            let sid = jstr(sh, "id").to_string();
                            let tok_d = token.clone();
                            rsx! {
                                div { key: "{sid}", style: "padding: 8px 0; border-bottom: 1px solid var(--hairline); display: flex; justify-content: space-between; align-items: center;",
                                    div {
                                        div { class: "mono", style: "font-size: 0.8rem;", "{jstr(sh, \"order_id\")} · {jstr(sh, \"tracking_code\")}" }
                                        div { style: "font-size: 0.78rem; color: var(--ink-muted);", "{jstr(sh, \"carrier\")} -> {jstr(sh, \"destination\")} ({jstr(sh, \"status\")})" }
                                    }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_d.clone();
                                            let id = sid.clone();
                                            spawn(async move {
                                                let _ = api_patch_json(&format!("/api/logistics/shipments/{}", id), Some(&t), &json!({ "status": "DELIVERED" }), lang).await;
                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                            });
                                        },
                                        "Delivered"
                                    }
                                }
                            }
                        }
                    }
                }

                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("لینک‌های جادویی استعلام تامین‌کننده (RFQ)", "Supplier Magic-Link RFQs")} }
                    form { onsubmit: on_add_rfq, class: "form-grid-2",
                        input { class: "input dir-ltr", value: "{rfq_part}", oninput: move |e| rfq_part.set(e.value()) }
                        input { class: "input dir-ltr", r#type: "number", value: "{rfq_qty}", oninput: move |e| rfq_qty.set(e.value()) }
                        input { class: "input", value: "{rfq_sup}", oninput: move |e| rfq_sup.set(e.value()) }
                        div { style: "display: flex; gap: 6px;",
                            input { class: "input dir-ltr", r#type: "number", value: "{rfq_target}", oninput: move |e| rfq_target.set(e.value()) }
                            button { class: "btn-primary", r#type: "submit", "RFQ" }
                        }
                    }
                    for r in rfqs.iter() {
                        {
                            let rid = jstr(r, "id").to_string();
                            let tok_a = token.clone();
                            rsx! {
                                div { key: "{rid}", style: "padding: 8px 0; border-bottom: 1px solid var(--hairline); display: flex; justify-content: space-between; align-items: center; gap: 8px;",
                                    div {
                                        div { class: "mono", style: "font-size: 0.8rem;", "{jstr(r, \"part_code\")} x{ji64(r, \"qty\")} · {jstr(r, \"status\")}" }
                                        div { class: "mono dir-ltr", style: "font-size: 0.72rem; color: var(--ink-muted);", "/api/vendor/magic/{jstr(r, \"magic_token\")} · Target {format_irr(ji64(r, \"target_unit_irr\"))}" }
                                    }
                                    if jstr(r, "status") != "ACCEPTED" {
                                        button {
                                            class: "btn-ghost",
                                            style: "padding: 3px 8px; font-size: 0.72rem;",
                                            onclick: move |_| {
                                                let t = tok_a.clone();
                                                let id = rid.clone();
                                                spawn(async move {
                                                    let _ = api_post_json(&format!("/api/vendor/rfqs/{}/accept", id), Some(&t), &json!({}), lang).await;
                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                });
                                            },
                                            "Accept"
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

