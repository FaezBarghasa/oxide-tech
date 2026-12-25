use crate::api::{api_get_json, api_patch_json, api_post_json, flush_offline_timer_queue};
use crate::browser_bridge::{enqueue_timer_event, QueuedTimerEvent};
use crate::models::Lang;
use crate::pages::tabs::{jarr, jbool, jf64, ji64, jstr};
use crate::state::AppStore;
use dioxus::prelude::*;
use serde_json::{json, Value};

#[component]
pub fn MesWorkbenchTab(token: String, lang: Lang) -> Element {
    let mut store = AppStore::use_store();
    let mut mes_data = use_signal(|| Value::Null);
    let mut wb_data = use_signal(|| Value::Null);
    let mut tt_data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);
    let mut msg = use_signal(|| Option::<String>::None);

    let mut lot_kit = use_signal(|| "kit-plc-400".to_string());
    let mut lot_qty = use_signal(|| "25".to_string());
    let mut andon_station = use_signal(|| "SMT Pick & Place #1".to_string());
    let mut andon_msg = use_signal(String::new);
    let mut jig_serial = use_signal(|| "SN-PLC400-9001".to_string());
    let mut jig_v = use_signal(|| "24.0".to_string());
    let mut jig_a = use_signal(|| "14.5".to_string());
    let mut sop_code = use_signal(|| "SOP-QA-009".to_string());
    let mut sop_title = use_signal(String::new);
    let mut sop_steps = use_signal(String::new);

    // Time Tracker & RMA Triage state
    let mut tt_op = use_signal(|| "OP-PP-SMD".to_string());
    let mut tt_label = use_signal(|| "SMD Placement Run".to_string());
    let mut tt_qty = use_signal(|| "10".to_string());
    let mut rma_serial = use_signal(|| "SN-PLC400-7741".to_string());
    let mut rma_fault = use_signal(|| "MOSFET_SHORT".to_string());
    let mut rma_notes = use_signal(String::new);

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/mes/overview", Some(&t), lang).await {
                mes_data.set(v);
            }
            if let Ok(v) = api_get_json("/api/workbench/data", Some(&t), lang).await {
                wb_data.set(v);
            }
            if let Ok(v) = api_get_json("/api/timetracker/overview", Some(&t), lang).await {
                tt_data.set(v);
            }
        });
    });

    let tok_lot = token.clone();
    let on_create_lot = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_lot.clone();
        let kid = lot_kit.read().clone();
        let q = lot_qty.read().parse::<i64>().unwrap_or(20);
        spawn(async move {
            let _ = api_post_json("/api/mes/lots", Some(&t), &json!({ "kitId": kid, "kitCode": kid, "qty": q }), lang).await;
            msg.set(Some(lang.pick("بچ ۵ مرحله‌ای MES ایجاد شد.", "5-stage MES lot created.").into()));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_andon = token.clone();
    let on_raise_andon = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_andon.clone();
        let st = andon_station.read().clone();
        let m = andon_msg.read().trim().to_string();
        if m.is_empty() {
            return;
        }
        spawn(async move {
            let _ = api_post_json("/api/mes/andon", Some(&t), &json!({ "station": st, "messageFa": m, "messageEn": m }), lang).await;
            andon_msg.set(String::new());
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_jig = token.clone();
    let on_run_jig = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_jig.clone();
        let sn = jig_serial.read().clone();
        let v = jig_v.read().parse::<f64>().unwrap_or(24.0);
        let a = jig_a.read().parse::<f64>().unwrap_or(14.0);
        spawn(async move {
            let _ = api_post_json("/api/workbench/test-jig", Some(&t), &json!({ "serialNo": sn, "kitCode": "OX-PLC-400-IND", "voltageV": v, "currentA": a, "passed": true }), lang).await;
            msg.set(Some(lang.pick("نتیجه تست جیگ سخت‌افزاری ثبت شد.", "Hardware test-jig run logged.").into()));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_sop = token.clone();
    let on_create_sop = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_sop.clone();
        let c = sop_code.read().clone();
        let title = sop_title.read().trim().to_string();
        let steps = sop_steps.read().trim().to_string();
        if title.is_empty() {
            return;
        }
        spawn(async move {
            let _ = api_post_json("/api/sops", Some(&t), &json!({ "code": c, "titleFa": title, "titleEn": title, "category": "PRODUCTION", "steps": steps }), lang).await;
            sop_title.set(String::new());
            sop_steps.set(String::new());
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_tt_start = token.clone();
    let on_tt_start = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_tt_start.clone();
        let op = tt_op.read().clone();
        let lb = tt_label.read().clone();
        let now_ms = js_sys::Date::now();
        let evt_id = format!("tt-start-{:.0}", now_ms);
        spawn(async move {
            match api_post_json(
                "/api/timetracker/start",
                Some(&t),
                &json!({ "clientEventId": evt_id, "category": "PRODUCTION", "operationCode": op, "label": lb }),
                lang,
            )
            .await
            {
                Ok(_) => {
                    store.is_offline.set(false);
                    msg.set(Some(lang.pick("زمان‌سنج کارگاه آغاز شد.", "Workshop timer started.").into()));
                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                }
                Err(_) => {
                    let count = enqueue_timer_event(QueuedTimerEvent {
                        client_event_id: evt_id,
                        work_order_id: op,
                        action: "START".to_string(),
                        duration_sec: 0,
                        units_completed: 0,
                        notes: Some(lb),
                        queued_at: format!("{:.0}", now_ms),
                    });
                    store.is_offline.set(true);
                    store.pending_offline_count.set(count);
                    msg.set(Some(lang.pick("حالت آفلاین: رویداد زمان‌سنج با شناسه یکتا در صف ذخیره شد.", "Offline mode: timer start queued with idempotent ID.").into()));
                }
            }
        });
    };

    let tok_tt_sync = token.clone();
    let on_tt_sync = move |_| {
        let t = tok_tt_sync.clone();
        spawn(async move {
            let (synced, remaining) = flush_offline_timer_queue(&t, lang).await;
            store.pending_offline_count.set(remaining);
            if remaining == 0 {
                store.is_offline.set(false);
            }
            msg.set(Some(format!(
                "{} ({} synced, {} pending)",
                lang.pick("همگام‌سازی صف آفلاین زمان‌سنج کارگاه", "Offline timer queue sync"),
                synced,
                remaining
            )));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_rma = token.clone();
    let on_rma_triage = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_rma.clone();
        let sn = rma_serial.read().clone();
        let fc = rma_fault.read().clone();
        let nt = rma_notes.read().clone();
        spawn(async move {
            let _ = api_post_json(
                "/api/workbench/triage",
                Some(&t),
                &json!({ "serialNo": sn, "faultCategory": fc, "severity": "HIGH", "notes": nt }),
                lang,
            )
            .await;
            rma_notes.set(String::new());
            msg.set(Some(lang.pick("گزارش تریاژ خرابی برد (RMA) ثبت شد.", "RMA defect triage logged.").into()));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let lots = jarr(&mes_data.read(), "lots");
    let steps = jarr(&mes_data.read(), "routingSteps");
    let andons = jarr(&mes_data.read(), "andonAlerts");
    let jig_runs = jarr(&wb_data.read(), "testJigRuns");
    let sops = jarr(&wb_data.read(), "sops");
    let work_orders = jarr(&wb_data.read(), "workOrders");
    let tt_entries = jarr(&tt_data.read(), "entries");
    let active_tt_id = tt_data
        .read()
        .get("activeEntry")
        .and_then(|v| v.get("id"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("MES کارخانه، خط ۵ مرحله‌ای، آندون، جیگ تست، زمان‌سنج و SOP", "Factory MES, 5-Stage Routing, Andon, Test Jig, Timers & SOPs")} }
                if let Some(m) = msg.read().as_ref() {
                    span { class: "state-ok", style: "font-size: 0.84rem;", "{m}" }
                }
            }

            // Workshop Time Tracker + Offline Batch Sync
            div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 12px;",
                div { style: "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("زمان‌سنج زنده خط تولید و همگام‌سازی آفلاین کارگاه", "Live Workshop Time Tracker & Offline Batch Sync")} }
                    button { class: "btn-ghost", style: "padding: 4px 10px; font-size: 0.78rem;", onclick: on_tt_sync, {lang.pick("همگام‌سازی آفلاین (Sync)", "Sync Offline Timers")} }
                }
                form { onsubmit: on_tt_start, class: "form-grid-4",
                    input { class: "input dir-ltr", value: "{tt_op}", oninput: move |e| tt_op.set(e.value()) }
                    input { class: "input", value: "{tt_label}", oninput: move |e| tt_label.set(e.value()) }
                    input { class: "input dir-ltr", r#type: "number", value: "{tt_qty}", oninput: move |e| tt_qty.set(e.value()) }
                    div { style: "display: flex; gap: 6px;",
                        button { class: "btn-primary", r#type: "submit", {lang.pick("شروع تایمر", "Start Timer")} }
                        if !active_tt_id.is_empty() {
                            {
                                let tok_stop = token.clone();
                                let stop_id = active_tt_id.clone();
                                rsx! {
                                    button {
                                        class: "btn-ghost",
                                        r#type: "button",
                                        onclick: move |_| {
                                            let t = tok_stop.clone();
                                            let eid = stop_id.clone();
                                            let q = tt_qty.read().parse::<i64>().unwrap_or(10).max(0) as u64;
                                            let now_ms = js_sys::Date::now();
                                            let evt_id = format!("tt-stop-{:.0}", now_ms);
                                            spawn(async move {
                                                match api_post_json("/api/timetracker/stop", Some(&t), &json!({ "clientEventId": evt_id, "entryId": eid, "completedQty": q }), lang).await {
                                                    Ok(_) => {
                                                        store.is_offline.set(false);
                                                        msg.set(Some(lang.pick("زمان‌سنج متوقف و در گزارش کارکرد ثبت شد.", "Timer stopped and logged.").into()));
                                                        { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                    }
                                                    Err(_) => {
                                                        let count = enqueue_timer_event(QueuedTimerEvent {
                                                            client_event_id: evt_id,
                                                            work_order_id: eid,
                                                            action: "STOP".to_string(),
                                                            duration_sec: 600,
                                                            units_completed: q,
                                                            notes: None,
                                                            queued_at: format!("{:.0}", now_ms),
                                                        });
                                                        store.is_offline.set(true);
                                                        store.pending_offline_count.set(count);
                                                        msg.set(Some(lang.pick("توقف زمان‌سنج در صف آفلاین ذخیره شد.", "Timer stop queued offline.").into()));
                                                    }
                                                }
                                            });
                                        },
                                        {lang.pick("توقف", "Stop")}
                                    }
                                }
                            }
                        }
                    }
                }
                if !tt_entries.is_empty() {
                    div { style: "display: flex; flex-wrap: wrap; gap: 8px;",
                        for te in tt_entries.iter().take(4) {
                            div { class: "mono", style: "font-size: 0.76rem; padding: 4px 8px; border: 1px solid var(--hairline); border-radius: 6px;",
                                {format!("{} · {} ({}s)", jstr(te, "operation_code"), jstr(te, "label"), ji64(te, "duration_sec"))}
                            }
                        }
                    }
                }
            }

            // Create MES Lot
            form { onsubmit: on_create_lot, class: "panel", style: "padding: 16px; display: flex; gap: 10px; flex-wrap: wrap; align-items: end;",
                div {
                    label { class: "field-label", {lang.pick("کیت تولید", "Kit Code")} }
                    input { class: "input dir-ltr", value: "{lot_kit}", oninput: move |e| lot_kit.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("تعداد بچ", "Batch Qty")} }
                    input { class: "input dir-ltr", r#type: "number", value: "{lot_qty}", oninput: move |e| lot_qty.set(e.value()) }
                }
                button { class: "btn-primary", r#type: "submit", {lang.pick("ایجاد بچ جدید MES", "Launch MES Lot")} }
            }

            // Active Work Orders Queue (Advance Stage)
            if !work_orders.is_empty() {
                div { class: "panel", style: "padding: 16px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("صف دستورکارهای فعال کارگاه (Work Orders)", "Active Shopfloor Work Orders")} }
                    div { class: "table-wrap",
                        table { class: "data-table",
                            thead { tr { th { "WO ID" } th { "Kit" } th { "Qty" } th { "Stage" } th { "" } } }
                            tbody {
                                for wo in work_orders.iter() {
                                    {
                                        let woid = jstr(wo, "id").to_string();
                                        let tok_wo = token.clone();
                                        rsx! {
                                            tr { key: "{woid}",
                                                td { class: "mono dir-ltr", "{woid}" }
                                                td { class: "mono dir-ltr", {jstr(wo, "kit_code")} }
                                                td { class: "mono", {format!("{}", ji64(wo, "qty"))} }
                                                td { class: "mono state-copper", {jstr(wo, "stage")} }
                                                td {
                                                    button {
                                                        class: "btn-ghost",
                                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                                        onclick: move |_| {
                                                            let t = tok_wo.clone();
                                                            let id = woid.clone();
                                                            spawn(async move {
                                                                let _ = api_patch_json(&format!("/api/workorders/{}/advance", id), Some(&t), &json!({}), lang).await;
                                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                            });
                                                        },
                                                        {lang.pick("پیشبرد مرحله", "Advance WO")}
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

            // Lots + Routing Steps
            div { class: "panel", style: "padding: 16px;",
                h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("بچ‌های فعال و مراحل ۵گانه تولید", "Active MES Lots & 5-Stage Routing")} }
                div { class: "table-wrap",
                    table { class: "data-table",
                    thead { tr { th { "Lot ID" } th { "Kit" } th { "Qty" } th { "Stage" } th { "BOM" } th { "" } } }
                    tbody {
                        for l in lots.iter() {
                            {
                                let lid = jstr(l, "id").to_string();
                                let tok_b = token.clone();
                                let bom_ok = jbool(l, "bom_verified");
                                rsx! {
                                    tr { key: "{lid}",
                                        td { class: "mono dir-ltr", "{lid}" }
                                        td { class: "mono dir-ltr", {jstr(l, "kit_code")} }
                                        td { class: "mono", {format!("{}", ji64(l, "qty"))} }
                                        td { class: "mono state-copper", {jstr(l, "current_stage")} }
                                        td { class: if bom_ok { "mono state-ok" } else { "mono state-err" }, if bom_ok { "VERIFIED" } else { "UNCHECKED" } }
                                        td {
                                            if !bom_ok {
                                                button {
                                                    class: "btn-ghost",
                                                    style: "padding: 3px 8px; font-size: 0.72rem;",
                                                    onclick: move |_| {
                                                        let t = tok_b.clone();
                                                        let id = lid.clone();
                                                        spawn(async move {
                                                            let _ = api_post_json(&format!("/api/mes/lots/{}/bom-check", id), Some(&t), &json!({}), lang).await;
                                                            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                        });
                                                    },
                                                    {lang.pick("تایید BOM", "Verify BOM")}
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
                div { class: "table-wrap", style: "margin-top: 14px;",
                    table { class: "data-table",
                    thead { tr { th { "Step" } th { "Lot" } th { "Stage" } th { "Status" } th { "" } } }
                    tbody {
                        for st in steps.iter() {
                            {
                                let sid = jstr(st, "id").to_string();
                                let status = jstr(st, "status");
                                let tok_s = token.clone();
                                rsx! {
                                    tr { key: "{sid}",
                                        td { class: "mono dir-ltr", "{sid}" }
                                        td { class: "mono dir-ltr", {jstr(st, "lot_id")} }
                                        td { class: "mono", {jstr(st, "stage")} }
                                        td { class: if status == "DONE" { "mono state-ok" } else { "mono" }, "{status}" }
                                        td {
                                            if status == "IN_PROGRESS" {
                                                button {
                                                    class: "btn-primary",
                                                    style: "padding: 3px 8px; font-size: 0.72rem;",
                                                    onclick: move |_| {
                                                        let t = tok_s.clone();
                                                        let id = sid.clone();
                                                        spawn(async move {
                                                            let _ = api_patch_json(&format!("/api/mes/routing/{}/advance", id), Some(&t), &json!({}), lang).await;
                                                            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                        });
                                                    },
                                                    {lang.pick("تکمیل و مرحله بعد", "Advance Stage")}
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

            // Andon Alerts + Test Jig + RMA Triage + SOP Library
            div { class: "auto-grid",
                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("هشدارهای توقف خط (Andon)", "Shopfloor Andon Alerts")} }
                    form { onsubmit: on_raise_andon, style: "display: flex; gap: 8px; flex-wrap: wrap;",
                        input { class: "input", style: "flex: 1;", value: "{andon_station}", oninput: move |e| andon_station.set(e.value()) }
                        input { class: "input", style: "flex: 2;", placeholder: lang.pick("شرح توقف یا خطا", "Issue / blockage"), value: "{andon_msg}", oninput: move |e| andon_msg.set(e.value()) }
                        button { class: "btn-primary", r#type: "submit", {lang.pick("اعلام آندون", "Raise Andon")} }
                    }
                    for a in andons.iter() {
                        {
                            let aid = jstr(a, "id").to_string();
                            let st = jstr(a, "status");
                            let tok_r = token.clone();
                            rsx! {
                                div { key: "{aid}", style: "padding: 10px; border: 1px solid var(--hairline); border-radius: 6px; display: flex; justify-content: space-between; align-items: center; gap: 8px;",
                                    div {
                                        div { class: "mono", style: "font-size: 0.78rem;", {format!("{} · {}", jstr(a, "station"), st)} }
                                        div { style: "font-size: 0.85rem;", {jstr(a, if lang.is_rtl() { "message_fa" } else { "message_en" })} }
                                    }
                                    if st == "OPEN" {
                                        button {
                                            class: "btn-ghost",
                                            style: "padding: 4px 8px; font-size: 0.74rem;",
                                            onclick: move |_| {
                                                let t = tok_r.clone();
                                                let id = aid.clone();
                                                spawn(async move {
                                                    let _ = api_patch_json(&format!("/api/mes/andon/{}/resolve", id), Some(&t), &json!({}), lang).await;
                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                });
                                            },
                                            {lang.pick("رفع شد", "Resolve")}
                                        }
                                    }
                                }
                            }
                        }
                    }

                    h3 { style: "font-size: 1rem; margin-top: 10px;", {lang.pick("تریاژ خرابی برد و برگشت از مشتری (RMA Triage)", "Board Defect & RMA Triage")} }
                    form { onsubmit: on_rma_triage, class: "form-grid-2",
                        input { class: "input dir-ltr", value: "{rma_serial}", oninput: move |e| rma_serial.set(e.value()) }
                        input { class: "input dir-ltr", value: "{rma_fault}", oninput: move |e| rma_fault.set(e.value()) }
                        input { class: "input", placeholder: lang.pick("توضیحات فنی خرابی...", "Failure diagnostics..."), value: "{rma_notes}", oninput: move |e| rma_notes.set(e.value()) }
                        button { class: "btn-ghost", r#type: "submit", {lang.pick("ثبت تریاژ RMA", "Log RMA Triage")} }
                    }
                }

                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("تست خودکار جیگ سخت‌افزاری (ICT/Burn-In)", "Hardware Test Jig Logger")} }
                    form { onsubmit: on_run_jig, class: "form-grid-4",
                        input { class: "input dir-ltr", value: "{jig_serial}", oninput: move |e| jig_serial.set(e.value()) }
                        input { class: "input dir-ltr", value: "{jig_v}", oninput: move |e| jig_v.set(e.value()) }
                        input { class: "input dir-ltr", value: "{jig_a}", oninput: move |e| jig_a.set(e.value()) }
                        button { class: "btn-primary", r#type: "submit", "Log Pass" }
                    }
                    for j in jig_runs.iter().take(6) {
                        div { class: "mono dir-ltr", style: "font-size: 0.78rem; padding: 6px 0; border-bottom: 1px solid var(--hairline);",
                            {format!("{} · {:.1}V / {:.1}A · PASS", jstr(j, "serial_no"), jf64(j, "voltage_v"), jf64(j, "current_a"))}
                        }
                    }

                    h3 { style: "font-size: 1rem; margin-top: 10px;", {lang.pick("کتابخانه دستورالعمل‌های SOP", "Engineering SOP Library")} }
                    form { onsubmit: on_create_sop, style: "display: flex; gap: 6px; flex-wrap: wrap;",
                        input { class: "input dir-ltr", style: "width: 110px;", value: "{sop_code}", oninput: move |e| sop_code.set(e.value()) }
                        input { class: "input", style: "flex: 1;", placeholder: lang.pick("عنوان SOP", "SOP Title"), value: "{sop_title}", oninput: move |e| sop_title.set(e.value()) }
                        input { class: "input", style: "flex: 2;", placeholder: lang.pick("مراحل اجرا", "Procedure steps"), value: "{sop_steps}", oninput: move |e| sop_steps.set(e.value()) }
                        button { class: "btn-ghost", r#type: "submit", {lang.pick("افزودن SOP", "Add SOP")} }
                    }
                    for s in sops.iter() {
                        div { style: "padding: 8px; border: 1px solid var(--hairline); border-radius: 6px;",
                            div { class: "mono", style: "font-size: 0.78rem;", {format!("{} · {}", jstr(s, "code"), jstr(s, "revision"))} }
                            div { style: "font-size: 0.86rem; font-weight: 600;", {jstr(s, if lang.is_rtl() { "title_fa" } else { "title_en" })} }
                            div { style: "font-size: 0.78rem; color: var(--ink-secondary);", {jstr(s, "steps")} }
                        }
                    }
                }
            }
        }
    }
}
