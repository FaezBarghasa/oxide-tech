use crate::api::{api_delete_json, api_get_json, api_patch_json, api_post_json};
use crate::models::{format_irr, Lang};
use crate::pages::tabs::{jarr, jbool, jf64, ji64, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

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
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                        div { style: "font-size: 0.86rem;", {jstr(p, if lang.is_rtl() { "title_fa" } else { "title_en" })} }
                                    }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_g.clone();
                                            let id = pid.clone();
                                            spawn(async move {
                                                let _ = api_post_json(&format!("/api/projects/{}/graduate", id), Some(&t), &json!({}), lang).await;
                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                                        { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                        div { style: "font-size: 0.85rem;", {jstr(c, if lang.is_rtl() { "name_fa" } else { "name_en" })} }
                                    }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_c.clone();
                                            let id = cid.clone();
                                            spawn(async move {
                                                let _ = api_post_json(&format!("/api/equipment/calibrations/{}/certify", id), Some(&t), &json!({}), lang).await;
                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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

