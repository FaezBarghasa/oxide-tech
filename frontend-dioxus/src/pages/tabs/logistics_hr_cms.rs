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
            reload_tick.set(*reload_tick.read() + 1);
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
            reload_tick.set(*reload_tick.read() + 1);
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
                                                reload_tick.set(*reload_tick.read() + 1);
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
                                                    reload_tick.set(*reload_tick.read() + 1);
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

#[component]
pub fn ProjectsHrCalTab(token: String, lang: Lang) -> Element {
    let mut proj_data = use_signal(|| Value::Null);
    let mut att_data = use_signal(|| Value::Null);
    let mut cal_data = use_signal(|| Value::Null);
    let mut todo_data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);

    let mut todo_title = use_signal(String::new);
    let mut prj_code = use_signal(|| "RD-MODBUS-GW".to_string());
    let mut prj_title = use_signal(String::new);
    let mut lv_type = use_signal(|| "ANNUAL".to_string());
    let mut lv_start = use_signal(|| "1405-02-10".to_string());
    let mut lv_end = use_signal(|| "1405-02-11".to_string());
    let mut lv_reason = use_signal(String::new);

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/projects", Some(&t), lang).await { proj_data.set(v); }
            if let Ok(v) = api_get_json("/api/attendance/overview", Some(&t), lang).await { att_data.set(v); }
            if let Ok(v) = api_get_json("/api/equipment/calibrations", Some(&t), lang).await { cal_data.set(v); }
            if let Ok(v) = api_get_json("/api/todos", Some(&t), lang).await { todo_data.set(v); }
        });
    });

    let tok_t = token.clone();
    let on_add_todo = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_t.clone();
        let title = todo_title.read().trim().to_string();
        if title.is_empty() { return; }
        spawn(async move {
            let _ = api_post_json("/api/todos", Some(&t), &json!({ "title": title, "priority": "HIGH" }), lang).await;
            todo_title.set(String::new());
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let tok_p = token.clone();
    let on_add_proj = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_p.clone();
        let c = prj_code.read().clone();
        let title = prj_title.read().trim().to_string();
        if title.is_empty() { return; }
        spawn(async move {
            let _ = api_post_json("/api/projects", Some(&t), &json!({ "code": c, "titleFa": title, "titleEn": title }), lang).await;
            prj_title.set(String::new());
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let tok_lv = token.clone();
    let on_add_leave = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_lv.clone();
        let lt = lv_type.read().clone();
        let sd = lv_start.read().clone();
        let ed = lv_end.read().clone();
        let rs = lv_reason.read().trim().to_string();
        spawn(async move {
            let _ = api_post_json(
                "/api/attendance/leave",
                Some(&t),
                &json!({ "type": lt, "startDate": sd, "endDate": ed, "reason": rs }),
                lang,
            )
            .await;
            lv_reason.set(String::new());
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let projects = jarr(&proj_data.read(), "projects");
    let project_tasks = jarr(&proj_data.read(), "tasks");
    let att_logs = jarr(&att_data.read(), "logs");
    let leave_reqs = jarr(&att_data.read(), "leaveRequests");
    let cals = jarr(&cal_data.read(), "calibrations");
    let todos = jarr(&todo_data.read(), "todos");
    let tok_ci = token.clone();
    let tok_co = token.clone();

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            h2 { style: "font-size: 1.25rem;", {lang.pick("پروژه‌های R&D، حضور و غیاب، مرخصی، کالیبراسیون آزمایشگاه و لیست کارها", "R&D Projects, HR Attendance, Leave, Equipment Calibrations & To-Dos")} }

            div { class: "auto-grid",
                // R&D Projects + Tasks
                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("پروژه‌های تحقیق و توسعه (R&D)", "R&D Engineering Projects")} }
                    form { onsubmit: on_add_proj, style: "display: flex; gap: 6px;",
                        input { class: "input dir-ltr", style: "width: 120px;", value: "{prj_code}", oninput: move |e| prj_code.set(e.value()) }
                        input { class: "input", style: "flex: 1;", placeholder: lang.pick("عنوان پروژه", "Project title"), value: "{prj_title}", oninput: move |e| prj_title.set(e.value()) }
                        button { class: "btn-primary", r#type: "submit", "+" }
                    }
                    for p in projects.iter() {
                        {
                            let pid = jstr(p, "id").to_string();
                            let tok_g = token.clone();
                            rsx! {
                                div { key: "{pid}", style: "padding: 8px 0; border-bottom: 1px solid var(--hairline); display: flex; justify-content: space-between; align-items: center;",
                                    div {
                                        div { class: "mono", style: "font-size: 0.78rem;", "{jstr(p, \"code\")} · {jstr(p, \"stage\")} ({ji64(p, \"progress_pct\")}%)" }
                                        div { style: "font-size: 0.86rem;", "{jstr(p, if lang.is_rtl() { \"title_fa\" } else { \"title_en\" })}" }
                                    }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_g.clone();
                                            let id = pid.clone();
                                            spawn(async move {
                                                let _ = api_post_json(&format!("/api/projects/{}/graduate", id), Some(&t), &json!({}), lang).await;
                                                reload_tick.set(*reload_tick.read() + 1);
                                            });
                                        },
                                        "Release"
                                    }
                                }
                            }
                        }
                    }
                    if !project_tasks.is_empty() {
                        div { class: "meta-line", style: "margin-top: 8px;", {lang.pick("وظایف مهندسی پروژه", "Project Engineering Tasks")} }
                        for tk in project_tasks.iter().take(6) {
                            {
                                let tkid = jstr(tk, "id").to_string();
                                let tk_st = jstr(tk, "status");
                                let tok_tk = token.clone();
                                rsx! {
                                    div { key: "{tkid}", style: "display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--hairline); font-size: 0.8rem;",
                                        span { "{jstr(tk, \"title\")} · {tk_st}" }
                                        if tk_st != "DONE" {
                                            button {
                                                class: "btn-ghost",
                                                style: "padding: 2px 6px; font-size: 0.7rem;",
                                                onclick: move |_| {
                                                    let t = tok_tk.clone();
                                                    let id = tkid.clone();
                                                    spawn(async move {
                                                        let _ = api_patch_json(&format!("/api/projects/tasks/{}", id), Some(&t), &json!({ "status": "DONE" }), lang).await;
                                                        reload_tick.set(*reload_tick.read() + 1);
                                                    });
                                                },
                                                "Complete"
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // HR Attendance + Leave Requests
                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("ثبت تردد و مرخصی پرسنل (HR)", "HR Attendance & Leave Requests")} }
                    div { style: "display: flex; gap: 8px;",
                        button {
                            class: "btn-primary",
                            onclick: move |_| {
                                let t = tok_ci.clone();
                                spawn(async move {
                                    let _ = api_post_json("/api/attendance/check-in", Some(&t), &json!({}), lang).await;
                                    reload_tick.set(*reload_tick.read() + 1);
                                });
                            },
                            {lang.pick("ثبت ورود (Check-In)", "Check In")}
                        }
                        button {
                            class: "btn-ghost",
                            onclick: move |_| {
                                let t = tok_co.clone();
                                spawn(async move {
                                    let _ = api_post_json("/api/attendance/check-out", Some(&t), &json!({}), lang).await;
                                    reload_tick.set(*reload_tick.read() + 1);
                                });
                            },
                            {lang.pick("ثبت خروج (Check-Out)", "Check Out")}
                        }
                    }
                    for a in att_logs.iter().take(4) {
                        div { class: "mono", style: "font-size: 0.78rem; padding: 4px 0; border-bottom: 1px solid var(--hairline);",
                            "{jstr(a, \"user_name\")} · {jstr(a, \"event\")} · {jstr(a, \"timestamp\")}"
                        }
                    }
                    div { class: "meta-line", style: "margin-top: 6px;", {lang.pick("درخواست مرخصی جدید", "Submit Leave Request")} }
                    form { onsubmit: on_add_leave, class: "form-grid-2",
                        select { class: "select", value: "{lv_type}", onchange: move |e| lv_type.set(e.value()),
                            option { value: "ANNUAL", "ANNUAL" }
                            option { value: "SICK", "SICK" }
                            option { value: "HOURLY", "HOURLY" }
                        }
                        input { class: "input", placeholder: lang.pick("علت مرخصی", "Reason"), value: "{lv_reason}", oninput: move |e| lv_reason.set(e.value()) }
                        input { class: "input dir-ltr", value: "{lv_start}", oninput: move |e| lv_start.set(e.value()) }
                        div { style: "display: flex; gap: 6px;",
                            input { class: "input dir-ltr", value: "{lv_end}", oninput: move |e| lv_end.set(e.value()) }
                            button { class: "btn-ghost", r#type: "submit", {lang.pick("ثبت", "Submit")} }
                        }
                    }
                    for lr in leave_reqs.iter().take(5) {
                        {
                            let lrid = jstr(lr, "id").to_string();
                            let lrst = jstr(lr, "status");
                            let tok_ap = token.clone();
                            rsx! {
                                div { key: "{lrid}", style: "display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--hairline); font-size: 0.78rem;",
                                    span { class: "mono", "{jstr(lr, \"user_name\")} · {jstr(lr, \"type\")} ({lrst})" }
                                    if lrst == "PENDING" {
                                        button {
                                            class: "btn-ghost",
                                            style: "padding: 2px 6px; font-size: 0.7rem;",
                                            onclick: move |_| {
                                                let t = tok_ap.clone();
                                                let id = lrid.clone();
                                                spawn(async move {
                                                    let _ = api_patch_json(&format!("/api/attendance/leave/{}", id), Some(&t), &json!({ "status": "APPROVED" }), lang).await;
                                                    reload_tick.set(*reload_tick.read() + 1);
                                                });
                                            },
                                            "Approve"
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Equipment Calibrations
                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("کالیبراسیون تجهیزات آزمایشگاهی", "Lab Equipment Calibrations")} }
                    for c in cals.iter() {
                        {
                            let cid = jstr(c, "id").to_string();
                            let tok_c = token.clone();
                            rsx! {
                                div { key: "{cid}", style: "padding: 8px 0; border-bottom: 1px solid var(--hairline); display: flex; justify-content: space-between; align-items: center;",
                                    div {
                                        div { class: "mono", style: "font-size: 0.78rem;", "{jstr(c, \"asset_code\")} · {jstr(c, \"status\")}" }
                                        div { style: "font-size: 0.85rem;", "{jstr(c, if lang.is_rtl() { \"name_fa\" } else { \"name_en\" })}" }
                                    }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_c.clone();
                                            let id = cid.clone();
                                            spawn(async move {
                                                let _ = api_post_json(&format!("/api/equipment/calibrations/{}/certify", id), Some(&t), &json!({}), lang).await;
                                                reload_tick.set(*reload_tick.read() + 1);
                                            });
                                        },
                                        "Certify"
                                    }
                                }
                            }
                        }
                    }
                }

                // To-Do Board
                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("کارتابل پیگیری‌ها (To-Do)", "Action Board & To-Dos")} }
                    form { onsubmit: on_add_todo, style: "display: flex; gap: 6px;",
                        input { class: "input", style: "flex: 1;", placeholder: lang.pick("عنوان وظیفه جدید...", "New action item..."), value: "{todo_title}", oninput: move |e| todo_title.set(e.value()) }
                        button { class: "btn-primary", r#type: "submit", "+" }
                    }
                    for td in todos.iter() {
                        {
                            let tid = jstr(td, "id").to_string();
                            let tid_d = tid.clone();
                            let done = jbool(td, "done");
                            let tok_tg = token.clone();
                            let tok_dl = token.clone();
                            rsx! {
                                div { key: "{tid}", style: "display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--hairline);",
                                    span { style: if done { "text-decoration: line-through; color: var(--ink-muted);" } else { "" }, "{jstr(td, \"title\")}" }
                                    div { style: "display: flex; gap: 4px;",
                                        button {
                                            class: "btn-ghost",
                                            style: "padding: 2px 6px; font-size: 0.72rem;",
                                            onclick: move |_| {
                                                let t = tok_tg.clone();
                                                let id = tid.clone();
                                                spawn(async move {
                                                    let _ = api_patch_json(&format!("/api/todos/{}", id), Some(&t), &json!({ "done": !done }), lang).await;
                                                    reload_tick.set(*reload_tick.read() + 1);
                                                });
                                            },
                                            if done { "Undo" } else { "Done" }
                                        }
                                        button {
                                            class: "btn-ghost",
                                            style: "padding: 2px 6px; font-size: 0.72rem;",
                                            onclick: move |_| {
                                                let t = tok_dl.clone();
                                                let id = tid_d.clone();
                                                spawn(async move {
                                                    let _ = api_delete_json(&format!("/api/todos/{}", id), Some(&t), lang).await;
                                                    reload_tick.set(*reload_tick.read() + 1);
                                                });
                                            },
                                            "×"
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
pub fn TelemetryCommsCmsTab(token: String, lang: Lang) -> Element {
    let mut tel_data = use_signal(|| Value::Null);
    let mut comms_data = use_signal(|| Value::Null);
    let mut threads_data = use_signal(|| Value::Null);
    let mut cms_data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);

    let mut ch = use_signal(|| "SMS".to_string());
    let mut rcpt = use_signal(|| "+989123069848".to_string());
    let mut msg_txt = use_signal(String::new);

    let mut cms_slug = use_signal(String::new);
    let mut cms_title = use_signal(String::new);
    let mut cms_sum = use_signal(String::new);

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/telemetry/live", Some(&t), lang).await { tel_data.set(v); }
            if let Ok(v) = api_get_json("/api/comms/notifications", Some(&t), lang).await { comms_data.set(v); }
            if let Ok(v) = api_get_json("/api/comms/threads", Some(&t), lang).await { threads_data.set(v); }
            if let Ok(v) = api_get_json("/api/cms/entries", Some(&t), lang).await { cms_data.set(v); }
        });
    });

    let tok_ls = token.clone();
    let tok_send = token.clone();
    let on_send_comms = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_send.clone();
        let c = ch.read().clone();
        let r = rcpt.read().clone();
        let m = msg_txt.read().trim().to_string();
        if m.is_empty() { return; }
        spawn(async move {
            let _ = api_post_json("/api/comms/notify", Some(&t), &json!({ "channel": c, "recipient": r, "messageFa": m, "messageEn": m }), lang).await;
            msg_txt.set(String::new());
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let tok_cms = token.clone();
    let on_add_cms = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_cms.clone();
        let sl = cms_slug.read().trim().to_string();
        let ti = cms_title.read().trim().to_string();
        let sm = cms_sum.read().trim().to_string();
        if sl.is_empty() || ti.is_empty() { return; }
        spawn(async move {
            let _ = api_post_json("/api/cms/entries", Some(&t), &json!({ "slug": sl, "titleFa": ti, "titleEn": ti, "summaryFa": sm, "summaryEn": sm, "status": "PUBLISHED" }), lang).await;
            cms_slug.set(String::new());
            cms_title.set(String::new());
            cms_sum.set(String::new());
            reload_tick.set(*reload_tick.read() + 1);
        });
    };

    let frames = jarr(&tel_data.read(), "frames");
    let notifs = jarr(&comms_data.read(), "notifications");
    let threads = jarr(&threads_data.read(), "threads");
    let entries = jarr(&cms_data.read(), "entries");

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            h2 { style: "font-size: 1.25rem;", {lang.pick("تله‌متری توان سخت‌افزار، ارتباطات چندکاناله و مدیریت محتوا (CMS)", "Hardware Power Telemetry, Omnichannel Comms & Bilingual CMS")} }

            // Telemetry + Load Step
            div { class: "panel", style: "padding: 16px;",
                div { style: "display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("تله‌متری لحظه‌ای برد و تست پله بار (Load-Step)", "Live Burn-In Telemetry & Load-Step Injection")} }
                    button {
                        class: "btn-primary",
                        onclick: move |_| {
                            let t = tok_ls.clone();
                            spawn(async move {
                                let _ = api_post_json("/api/executive/telemetry/load-step", Some(&t), &json!({ "targetCurrentA": 18.5 }), lang).await;
                                reload_tick.set(*reload_tick.read() + 1);
                            });
                        },
                        {lang.pick("تزریق بار ۱۸.۵ آمپر", "Inject 18.5A Load Step")}
                    }
                }
                div { class: "table-wrap",
                    table { class: "data-table",
                        thead { tr { th { "Device" } th { "V" } th { "A" } th { "Power (W)" } th { "Temp (°C)" } th { "Status" } } }
                        tbody {
                            for f in frames.iter().take(8) {
                                tr {
                                    td { class: "mono dir-ltr", "{jstr(f, \"device_id\")}" }
                                    td { class: "mono", "{jf64(f, \"voltage_v\"):.2}" }
                                    td { class: "mono", "{jf64(f, \"current_a\"):.2}" }
                                    td { class: "mono state-copper", "{jf64(f, \"power_w\"):.1}W" }
                                    td { class: "mono", "{jf64(f, \"temp_c\"):.1}°C" }
                                    td { class: "mono", "{jstr(f, \"status\")}" }
                                }
                            }
                        }
                    }
                }
            }

            // Comms & CMS
            div { class: "auto-grid",
                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("ارسال پیامک، بله، تلگرام، واتساپ و رشته‌های گفتگو", "Omnichannel Dispatch & Customer Threads")} }
                    form { onsubmit: on_send_comms, style: "display: flex; flex-direction: column; gap: 8px;",
                        div { style: "display: flex; gap: 8px;",
                            select { class: "input", value: "{ch}", onchange: move |e| ch.set(e.value()),
                                option { value: "SMS", "SMS" }
                                option { value: "BALE", "Bale" }
                                option { value: "TELEGRAM", "Telegram" }
                                option { value: "WHATSAPP", "WhatsApp" }
                            }
                            input { class: "input dir-ltr", value: "{rcpt}", oninput: move |e| rcpt.set(e.value()) }
                        }
                        div { style: "display: flex; gap: 8px;",
                            input { class: "input", style: "flex: 1;", placeholder: lang.pick("متن پیام...", "Message body..."), value: "{msg_txt}", oninput: move |e| msg_txt.set(e.value()) }
                            button { class: "btn-primary", r#type: "submit", {lang.pick("ارسال", "Send")} }
                        }
                    }
                    for n in notifs.iter().take(5) {
                        div { style: "padding: 6px 0; border-bottom: 1px solid var(--hairline); font-size: 0.8rem;",
                            span { class: "mono state-copper", "[{jstr(n, \"channel\")}] " }
                            span { "{jstr(n, \"recipient\")} — {jstr(n, \"provider_message\")}" }
                        }
                    }
                    if !threads.is_empty() {
                        div { class: "meta-line", style: "margin-top: 6px;", {lang.pick("رشته‌های گفتگوی اخیر مشتریان", "Recent Omnichannel Threads")} }
                        for th in threads.iter().take(5) {
                            div { style: "padding: 5px 0; border-bottom: 1px solid var(--hairline); font-size: 0.78rem;",
                                span { class: "mono state-ok", "{jstr(th, \"channel\")} · " }
                                span { "{jstr(th, \"customer_name\")} — {jstr(th, \"last_message\")}" }
                            }
                        }
                    }
                }

                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    div { style: "display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;",
                        h3 { style: "font-size: 1rem;", {lang.pick("مدیریت مقالات و محتوای دوزبانه (CMS)", "Bilingual CMS & Public Sitemap")} }
                        a { class: "btn-ghost", style: "padding: 3px 8px; font-size: 0.72rem; text-decoration: none;", href: "/api/cms/sitemap.xml", target: "_blank", "sitemap.xml" }
                    }
                    form { onsubmit: on_add_cms, style: "display: flex; flex-direction: column; gap: 8px;",
                        div { style: "display: flex; gap: 8px;",
                            input { class: "input dir-ltr", placeholder: "slug-url", value: "{cms_slug}", oninput: move |e| cms_slug.set(e.value()) }
                            input { class: "input", placeholder: lang.pick("عنوان مقاله", "Article title"), value: "{cms_title}", oninput: move |e| cms_title.set(e.value()) }
                        }
                        div { style: "display: flex; gap: 8px;",
                            input { class: "input", style: "flex: 1;", placeholder: lang.pick("خلاصه فنی", "Technical summary"), value: "{cms_sum}", oninput: move |e| cms_sum.set(e.value()) }
                            button { class: "btn-primary", r#type: "submit", {lang.pick("انتشار", "Publish")} }
                        }
                    }
                    for e in entries.iter() {
                        {
                            let eid = jstr(e, "id").to_string();
                            let tok_dl = token.clone();
                            rsx! {
                                div { key: "{eid}", style: "display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--hairline);",
                                    div {
                                        div { class: "mono dir-ltr", style: "font-size: 0.76rem; color: var(--ink-muted);", "/articles/{jstr(e, \"slug\")} · {jstr(e, \"status\")}" }
                                        div { style: "font-size: 0.85rem;", "{jstr(e, if lang.is_rtl() { \"title_fa\" } else { \"title_en\" })}" }
                                    }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 2px 6px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_dl.clone();
                                            let id = eid.clone();
                                            spawn(async move {
                                                let _ = api_delete_json(&format!("/api/cms/entries/{}", id), Some(&t), lang).await;
                                                reload_tick.set(*reload_tick.read() + 1);
                                            });
                                        },
                                        "×"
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
