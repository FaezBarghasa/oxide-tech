use crate::api::{
    api_get_json, api_patch_json, api_post_json, ask_readonly_copilot, fetch_crc_margin_analysis,
    fetch_hardware_telemetry,
};
use crate::models::{format_irr, Lang};
use crate::pages::tabs::{jarr, jf64, ji64, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

#[component]
pub fn ExecutiveBiTab(token: String, lang: Lang) -> Element {
    let mut data = use_signal(|| Value::Null);
    let mut bi_data = use_signal(|| Value::Null);
    let mut pred_data = use_signal(|| Value::Null);
    let mut snap_data = use_signal(|| Value::Null);
    let mut iot_data = use_signal(|| Value::Null);
    let mut crc_data = use_signal(|| Value::Null);
    let mut copilot_q = use_signal(String::new);
    let mut copilot_ans = use_signal(|| Option::<String>::None);
    let mut status_msg = use_signal(|| Option::<String>::None);
    let mut reload_tick = use_signal(|| 0u32);

    let mut kit_id_edit = use_signal(|| "kit-plc-400".to_string());
    let mut kit_new_price = use_signal(|| "82000000".to_string());

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/executive/analytics", Some(&t), lang).await {
                data.set(v);
            }
            if let Ok(v) = api_get_json("/api/executive/bi", Some(&t), lang).await {
                bi_data.set(v);
            }
            if let Ok(v) = api_get_json("/api/predictions/overview", Some(&t), lang).await {
                pred_data.set(v);
            }
            if let Ok(v) = api_get_json("/api/copilot/snapshot", Some(&t), lang).await {
                snap_data.set(v);
            }
            if let Ok(v) = fetch_hardware_telemetry(&t, lang).await {
                iot_data.set(v);
            }
            if let Ok(v) = fetch_crc_margin_analysis(&t, lang).await {
                crc_data.set(v);
            }
        });
    });

    let tok_ask = token.clone();
    let on_copilot_ask = move |ev: FormEvent| {
        ev.prevent_default();
        let q = copilot_q.read().trim().to_string();
        if q.is_empty() {
            return;
        }
        let t = tok_ask.clone();
        spawn(async move {
            match ask_readonly_copilot(&t, &q, lang).await {
                Ok(v) => {
                    let ans = if lang.is_rtl() {
                        let fa = jstr(&v, "answerFa");
                        if fa.is_empty() { jstr(&v, "answer").to_string() } else { fa.to_string() }
                    } else {
                        let en = jstr(&v, "answerEn");
                        if en.is_empty() { jstr(&v, "answer").to_string() } else { en.to_string() }
                    };
                    copilot_ans.set(Some(ans));
                }
                Err(e) => copilot_ans.set(Some(e)),
            }
        });
    };

    let tok_price = token.clone();
    let on_update_kit_price = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_price.clone();
        let kid = kit_id_edit.read().trim().to_string();
        let pr = kit_new_price.read().parse::<i64>().unwrap_or(82_000_000);
        if kid.is_empty() {
            return;
        }
        spawn(async move {
            let _ = api_patch_json(
                &format!("/api/executive/kits/{}/pricing", kid),
                Some(&t),
                &json!({ "salePriceIrr": pr }),
                lang,
            )
            .await;
            status_msg.set(Some(lang.pick("قیمت فروش کیت به‌روزرسانی شد.", "Kit sale price updated.").to_string()));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let root = data.read();
    let kpis = root.get("kpis").cloned().unwrap_or(Value::Null);
    let proposals = jarr(&root, "proposals");
    let hist = jarr(&root, "historicalCosts");
    let scrap = jarr(&root, "scrapMetrics");
    let workers = jarr(&root, "workerMetrics");
    let pred_items = jarr(&pred_data.read(), "stockoutForecasts");
    let iot_nodes = {
        let s = jarr(&iot_data.read(), "samples");
        if s.is_empty() { jarr(&iot_data.read(), "telemetry") } else { s }
    };
    let bi_margin = jf64(&bi_data.read(), "grossMarginPct");
    let snap_summary = jstr(&snap_data.read(), "status").to_string();
    let crc_root = crc_data.read();
    let hist_profit = ji64(&crc_root, "historicalProfitIrr").max(0);
    let crc_profit = ji64(&crc_root, "crcRealProfitIrr").max(0);
    let erosion_irr = ji64(&crc_root, "inflationErosionIrr").max(0);
    let svg_max = hist_profit.max(crc_profit).max(erosion_irr).max(1);
    let bar_hist_w = ((hist_profit as i128 * 240) / svg_max as i128).clamp(8, 240);
    let bar_crc_w = ((crc_profit as i128 * 240) / svg_max as i128).clamp(8, 240);
    let bar_erosion_w = ((erosion_irr as i128 * 240) / svg_max as i128).clamp(8, 240);

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("هوش تجاری اجرایی، پیش‌بینی انبار و مدیریت حاشیه سود (BI)", "Executive BI, Predictions, IoT & Margin Governance")} }
                if let Some(m) = status_msg.read().as_ref() {
                    span { class: "state-ok", style: "font-size: 0.85rem;", "{m}" }
                }
            }

            // KPI Strip
            div { class: "hairline-grid", style: "grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));",
                div { class: "hairline-cell",
                    div { class: "meta-line", {lang.pick("ارزش کل سفارش‌ها", "Total Order Book")} }
                    div { class: "mono", style: "margin-top: 6px; font-size: 1.15rem; font-weight: 600;", {format!("{} IRR", format_irr(ji64(&kpis, "totalOrderBookIrr")))} }
                }
                div { class: "hairline-cell",
                    div { class: "meta-line", {lang.pick("سفارش‌های فعال", "Active Orders")} }
                    div { class: "mono", style: "margin-top: 6px; font-size: 1.15rem; font-weight: 600;", "{ji64(&kpis, \"activeOrders\")}" }
                }
                div { class: "hairline-cell",
                    div { class: "meta-line", {lang.pick("پیشنهاد قیمت در انتظار", "Pending CRC Proposals")} }
                    div { class: "mono state-copper", style: "margin-top: 6px; font-size: 1.15rem; font-weight: 600;", {format!("{}", ji64(&kpis, "pendingProposals"))} }
                }
                div { class: "hairline-cell",
                    div { class: "meta-line", {lang.pick("حاشیه سود ناخالص BI", "BI Gross Margin")} }
                    div { class: "mono state-ok", style: "margin-top: 6px; font-size: 1.15rem; font-weight: 600;", "{bi_margin:.1}% · {snap_summary}" }
                }
            }

            // Deterministic Executive Query Console + Direct Kit Price Override
            div { class: "auto-grid",
                form { onsubmit: on_copilot_ask, class: "panel", style: "padding: 18px; display: flex; flex-direction: column; gap: 10px;",
                    div { class: "meta-line", {lang.pick("پرس‌وجوی سریع اجرایی (موتور دیتابیس)", "Instant Executive Query Console (Deterministic)")} }
                    div { style: "display: flex; gap: 10px; flex-wrap: wrap;",
                        input {
                            class: "input",
                            style: "flex: 1; min-width: 200px;",
                            placeholder: lang.pick("مثلاً: موجودی نقد بانک یا کمبود انبار؟", "e.g. cash balance, stock shortage, or live summary"),
                            value: "{copilot_q}",
                            oninput: move |e| copilot_q.set(e.value()),
                        }
                        button { class: "btn-primary", r#type: "submit", {lang.pick("اجرای گزارش", "Run Query")} }
                    }
                    if let Some(ans) = copilot_ans.read().as_ref() {
                        div { style: "padding: 10px 12px; border: 1px solid var(--hairline); border-radius: 6px; font-size: 0.88rem;", "{ans}" }
                    }
                }

                form { onsubmit: on_update_kit_price, class: "panel", style: "padding: 18px; display: flex; flex-direction: column; gap: 10px;",
                    div { class: "meta-line", {lang.pick("تنظیم مستقیم قیمت فروش کیت", "Direct Kit Sale Price Override")} }
                    div { class: "form-grid-2",
                        input { class: "input dir-ltr", value: "{kit_id_edit}", oninput: move |e| kit_id_edit.set(e.value()) }
                        input { class: "input dir-ltr", r#type: "number", value: "{kit_new_price}", oninput: move |e| kit_new_price.set(e.value()) }
                    }
                    div { style: "display: flex; gap: 8px; flex-wrap: wrap;",
                        button { class: "btn-primary", r#type: "submit", {lang.pick("ذخیره قیمت کیت", "Update Kit Price")} }
                        a { href: "/api/realtime/stream", target: "_blank", class: "btn-ghost", style: "font-size: 0.78rem;", {lang.pick("جریان زنده SSE", "Live Realtime SSE")} }
                    }
                }
            }

            // Pure-Rust Inline SVG Chart: Historical Book Profit vs. CRC Real Margin
            div { class: "panel", style: "padding: 18px; display: flex; flex-direction: column; gap: 10px;",
                h3 { style: "font-size: 1rem;", {lang.pick("نمودار مقایسه سود دفتری و سود واقعی جایگزینی (CRC — نمودار SVG راست)", "Historical Book Profit vs. CRC Real Replacement Margin (Pure-Rust SVG)")} }
                svg {
                    view_box: "0 0 420 112",
                    style: "width: 100%; max-width: 560px; height: auto;",
                    rect { x: "0", y: "0", width: "420", height: "112", rx: "8", fill: "rgba(255,255,255,0.02)", stroke: "rgba(148,163,184,0.2)" }
                    text { x: "14", y: "28", fill: "#cbd5e1", font_size: "11", "Book Profit" }
                    rect { x: "110", y: "16", width: "{bar_hist_w}", height: "16", rx: "3", fill: "#10b981" }
                    text { x: "14", y: "60", fill: "#cbd5e1", font_size: "11", "CRC Real" }
                    rect { x: "110", y: "48", width: "{bar_crc_w}", height: "16", rx: "3", fill: "#d97706" }
                    text { x: "14", y: "92", fill: "#cbd5e1", font_size: "11", "Erosion" }
                    rect { x: "110", y: "80", width: "{bar_erosion_w}", height: "16", rx: "3", fill: "#ef4444" }
                }
                div { class: "meta-line mono dir-ltr",
                    {format!("Book: {} IRR | CRC Real: {} IRR | Inflation Erosion: {} IRR", format_irr(hist_profit), format_irr(crc_profit), format_irr(erosion_irr))}
                }
            }

            // Warehouse Predictions & IoT Telemetry
            div { class: "auto-grid",
                div { class: "panel", style: "padding: 18px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("پیش‌بینی کسری انبار و تورم (Predictions)", "Warehouse Stockout & Inflation Forecasts")} }
                    div { class: "table-wrap",
                        table { class: "data-table",
                            thead { tr { th { "Part" } th { "Stock" } th { "Days Left" } th { "Risk" } } }
                            tbody {
                                for pr in pred_items.iter().take(6) {
                                    tr {
                                        td { class: "mono dir-ltr", {jstr(pr, "partCode")} }
                                        td { class: "mono", {format!("{}", ji64(pr, "stockQty"))} }
                                        td { class: "mono", {format!("{}d", ji64(pr, "daysRemaining"))} }
                                        td { class: "mono state-copper", {jstr(pr, "risk")} }
                                    }
                                }
                            }
                        }
                    }
                }

                div { class: "panel", style: "padding: 18px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("نودهای تله‌متری IoT کارخانه", "Factory IoT Sensor Telemetry")} }
                    div { class: "table-wrap",
                        table { class: "data-table",
                            thead { tr { th { "Node" } th { "Temp °C" } th { "Power W" } th { "State" } } }
                            tbody {
                                for n in iot_nodes.iter().take(6) {
                                    tr {
                                        td { class: "mono dir-ltr", {jstr(n, "deviceId")} }
                                        td { class: "mono", {format!("{:.1}°C", jf64(n, "tempC"))} }
                                        td { class: "mono state-copper", {format!("{:.1}W", jf64(n, "powerW"))} }
                                        td { class: "mono state-ok", {jstr(n, "status")} }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Pending CRC +15% Price Proposals
            div { class: "panel", style: "padding: 18px;",
                h3 { style: "font-size: 1rem; margin-bottom: 12px;", {lang.pick("پیشنهادهای اصلاح قیمت آبشاری (CRC +15%)", "CRC +15% Price Cascade Proposals")} }
                div { class: "table-wrap",
                    table { class: "data-table",
                        thead {
                            tr {
                                th { "ID" }
                                th { {lang.pick("کیت", "Kit")} }
                                th { {lang.pick("دلیل", "Trigger")} }
                                th { {lang.pick("قیمت فعلی", "Current IRR")} }
                                th { {lang.pick("قیمت پیشنهادی", "Proposed IRR")} }
                                th { {lang.pick("وضعیت", "Status")} }
                                th { {lang.pick("عملیات", "Actions")} }
                            }
                        }
                        tbody {
                            for p in proposals.iter() {
                                {
                                    let pid = jstr(p, "id").to_string();
                                    let pid_ap = pid.clone();
                                    let pid_rj = pid.clone();
                                    let tok_ap = token.clone();
                                    let tok_rj = token.clone();
                                    let st = jstr(p, "status");
                                    rsx! {
                                        tr { key: "{pid}",
                                            td { class: "mono dir-ltr", "{pid}" }
                                            td { class: "mono dir-ltr", {jstr(p, "kit_name")} }
                                            td { style: "font-size: 0.82rem;", {jstr(p, "trigger_reason")} }
                                            td { class: "mono dir-ltr", {format_irr(ji64(p, "old_price_irr"))} }
                                            td { class: "mono dir-ltr state-copper", {format_irr(ji64(p, "proposed_price_irr"))} }
                                            td { class: "mono", "{st}" }
                                            td { style: "display: flex; gap: 6px;",
                                                if st == "PENDING" {
                                                    button {
                                                        class: "btn-primary",
                                                        style: "padding: 4px 10px; font-size: 0.75rem;",
                                                        onclick: move |_| {
                                                            let t = tok_ap.clone();
                                                            let id = pid_ap.clone();
                                                            spawn(async move {
                                                                let _ = api_post_json(&format!("/api/executive/proposals/{}/approve", id), Some(&t), &json!({}), lang).await;
                                                                status_msg.set(Some(lang.pick("پیشنهاد قیمت تایید و اعمال شد.", "Proposal approved & applied.").to_string()));
                                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                            });
                                                        },
                                                        {lang.pick("تایید", "Approve")}
                                                    }
                                                    button {
                                                        class: "btn-ghost",
                                                        style: "padding: 4px 10px; font-size: 0.75rem;",
                                                        onclick: move |_| {
                                                            let t = tok_rj.clone();
                                                            let id = pid_rj.clone();
                                                            spawn(async move {
                                                                let _ = api_post_json(&format!("/api/executive/proposals/{}/reject", id), Some(&t), &json!({}), lang).await;
                                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                            });
                                                        },
                                                        {lang.pick("رد", "Reject")}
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

            // Historical 1400-1405 Cost Curve + Monthly Scrap + Worker 3-Strike Ledger
            div { class: "auto-grid",
                div { class: "panel", style: "padding: 18px;",
                    h3 { style: "font-size: 0.98rem; margin-bottom: 10px;", {lang.pick("منحنی بهای تمام‌شده برد (۱۴۰۰–۱۴۰۵)", "Historical Board Cost Curve (1400-1405)")} }
                    div { class: "table-wrap",
                        table { class: "data-table",
                            thead { tr { th { {lang.pick("سال", "Year")} } th { {lang.pick("بهای تمام‌شده", "Cost IRR")} } th { {lang.pick("فروش", "Sale IRR")} } th { {lang.pick("حاشیه", "Margin %")} } } }
                            tbody {
                                for h in hist.iter() {
                                    tr {
                                        td { class: "mono", {jstr(h, "year_jalali")} }
                                        td { class: "mono dir-ltr", {format_irr(ji64(h, "avg_board_cost_irr"))} }
                                        td { class: "mono dir-ltr", {format_irr(ji64(h, "avg_sale_price_irr"))} }
                                        td { class: "mono state-ok", {format!("{:.1}%", jf64(h, "margin_pct"))} }
                                    }
                                }
                            }
                        }
                    }
                }

                div { class: "panel", style: "padding: 18px;",
                    h3 { style: "font-size: 0.98rem; margin-bottom: 10px;", {lang.pick("ضایعات ماهانه و قانون ۳ اخطار کارگاه", "Monthly Scrap & 3-Strike Worker Ledger")} }
                    div { class: "table-wrap",
                        table { class: "data-table",
                            thead { tr { th { {lang.pick("ماه", "Month")} } th { {lang.pick("تولید", "Built")} } th { {lang.pick("ضایعات", "Scrap")} } th { "%" } } }
                            tbody {
                                for s in scrap.iter() {
                                    tr {
                                        td { class: "mono", {jstr(s, "month")} }
                                        td { class: "mono", {format!("{}", ji64(s, "boards_built"))} }
                                        td { class: "mono", {format!("{}", ji64(s, "scrap_count"))} }
                                        td { class: "mono", {format!("{:.2}%", jf64(s, "scrap_pct"))} }
                                    }
                                }
                            }
                        }
                    }
                    div { class: "table-wrap", style: "margin-top: 14px;",
                        table { class: "data-table",
                            thead { tr { th { {lang.pick("تکنسین", "Technician")} } th { {lang.pick("بردها", "Boards")} } th { {lang.pick("اخطارها", "Strikes")} } th { {lang.pick("کارمزد", "Earned IRR")} } } }
                            tbody {
                                for w in workers.iter() {
                                    tr {
                                        td { {jstr(w, if lang.is_rtl() { "worker_name_fa" } else { "worker_name_en" })} }
                                        td { class: "mono", {format!("{}", ji64(w, "boards_completed"))} }
                                        td { class: "mono state-copper", {format!("{} / 3", ji64(w, "strikes"))} }
                                        td { class: "mono dir-ltr", {format_irr(ji64(w, "earned_piecework_irr"))} }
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

