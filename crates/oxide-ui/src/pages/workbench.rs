use crate::components::chrome::{AuthRequiredCard, WorkspaceChrome};
use crate::components::live_tickers::LiveStopwatchTicker;
use crate::server_fns::{
    create_todo_action, list_overdue_calibrations_action, list_todos_action,
    list_workorders_action, record_strike_action, record_triage_action,
    sync_stopwatch_batch_action, toggle_todo_action, update_workorder_progress_action,
    worker_check_in_action, worker_check_out_action,
};
use crate::{AppState, Route};
use dioxus::prelude::*;

#[component]
pub fn Workbench() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);
    let mut todo_input = use_signal(String::new);
    let mut sw_task = use_signal(|| "Solder Pot".to_string());
    let mut sw_secs = use_signal(|| "300".to_string());
    let ticker_secs = use_signal(|| 0i64);
    let ticker_running = use_signal(|| false);
    let mut trg_wo = use_signal(|| "WO-1".to_string());
    let mut trg_outcome = use_signal(|| "good".to_string());
    let mut trg_qty = use_signal(|| "1".to_string());
    let mut trg_spare = use_signal(String::new);
    let mut str_worker = use_signal(|| "USR-KAREN".to_string());
    let mut str_reason = use_signal(String::new);
    let mut str_photo = use_signal(String::new);
    let mut active_shift_id = use_signal(|| Option::<String>::None);

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "میز کارگاه SMT"
            } else {
                "SMT Workbench"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let mut wos = use_server_future(list_workorders_action)?;
            let mut todos = use_server_future(list_todos_action)?;
            let overdue_cal = use_server_future(list_overdue_calibrations_action)?;
            rsx! {
                h1 { style: "margin:0 0 6px;font-size:1.65rem;", if is_fa { "میز کارگاه SMT" } else { "SMT Workbench" } }
                p { style: "margin:0 0 16px;color:var(--text-muted);", if is_fa { "دستور کارها، زمان‌سنج آفلاین و لیست کارهای هوشمند." } else { "Active workorders, offline stopwatch queue, and Smart To-Do Hub." } }
                div { class: "ox-card", style: "margin-bottom:14px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;",
                    div { style: "display:flex;align-items:center;gap:8px;flex-wrap:wrap;",
                        if let Some(lid) = active_shift_id.read().clone() {
                            span { class: "ox-badge ox-badge-ok", if is_fa { "شیفت فعال: {lid}" } else { "Shift Active: {lid}" } }
                            button {
                                class: "ox-btn ox-btn-sm", r#type: "button",
                                onclick: move |_| {
                                    let id = lid.clone();
                                    spawn(async move {
                                        match worker_check_out_action(id).await {
                                            Ok(a) => {
                                                active_shift_id.set(None);
                                                feedback.set(Some((true, format!("Checked out ({} min logged).", a.worked_minutes))));
                                            }
                                            Err(e) => feedback.set(Some((false, e.to_string()))),
                                        }
                                    });
                                },
                                if is_fa { "پایان شیفت" } else { "Check Out" }
                            }
                        } else {
                            button {
                                class: "ox-btn ox-btn-primary ox-btn-sm", r#type: "button",
                                onclick: move |_| {
                                    spawn(async move {
                                        match worker_check_in_action("web".into()).await {
                                            Ok(a) => {
                                                active_shift_id.set(Some(a.log_id.clone()));
                                                feedback.set(Some((true, format!("Checked in: {}", a.log_id))));
                                            }
                                            Err(e) => feedback.set(Some((false, e.to_string()))),
                                        }
                                    });
                                },
                                if is_fa { "ثبت ورود به شیفت" } else { "Shift Check-In" }
                            }
                        }
                    }
                    match &*overdue_cal.read() {
                        Some(Ok(rows)) if !rows.is_empty() => rsx! {
                            span { class: "ox-badge ox-badge-accent", if is_fa { "کالیبراسیون عقب‌افتاده: {rows.len()}" } else { "Overdue Calibrations: {rows.len()}" } }
                        },
                        _ => rsx! {
                            span { style: "font-size:0.84rem;color:var(--text-subtle);", if is_fa { "کالیبراسیون ابزار: به‌روز" } else { "Tool Calibration: OK" } }
                        },
                    }
                }
                if let Some((ok, msg)) = feedback.read().as_ref() {
                    div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
                }
                div { class: "ox-card", style: "margin-bottom:16px;",
                    h3 { style: "margin:0 0 10px;", if is_fa { "زمان‌سنج آفلاین (Clockify-Style)" } else { "Offline Stopwatch Queue" } }
                    LiveStopwatchTicker { is_fa, elapsed_secs: ticker_secs, running: ticker_running }
                    div { class: "ox-grid-auto", style: "gap:10px;",
                        div { class: "ox-field",
                            label { r#for: "sw-task", class: "ox-label", if is_fa { "فعالیت" } else { "Task" } }
                            input { id: "sw-task", class: "ox-input", value: "{sw_task}", oninput: move |e| sw_task.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "sw-secs", class: "ox-label", if is_fa { "مدت (ثانیه)" } else { "Duration (s)" } }
                            input { id: "sw-secs", class: "ox-input", r#type: "number", value: "{sw_secs}", oninput: move |e| sw_secs.set(e.value()) }
                        }
                    }
                    div { style: "display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;",
                        button {
                            class: "ox-btn ox-btn-sm", r#type: "button",
                            onclick: move |_| {
                                let label = sw_task.read().clone();
                                let secs = sw_secs.read().trim().parse::<i64>().unwrap_or(0).max(0);
                                let cid = format!("SW-{label}-{secs}");
                                match crate::browser_bridge::enqueue_stopwatch_event(&crate::browser_bridge::QueuedStopwatchEvent {
                                    client_event_id: cid.clone(),
                                    task_label: label,
                                    started_at: "2026-12-26T00:00:00Z".into(),
                                    stopped_at: Some("2026-12-26T00:05:00Z".into()),
                                    duration_secs: secs,
                                }) {
                                    Ok(()) => feedback.set(Some((true, format!("Queued offline: {cid}")))),
                                    Err(e) => feedback.set(Some((false, e))),
                                }
                            },
                            if is_fa { "ذخیره آفلاین" } else { "Queue Offline" }
                        }
                        button {
                            class: "ox-btn ox-btn-primary ox-btn-sm", r#type: "button",
                            onclick: move |_| {
                                let queued = crate::browser_bridge::load_stopwatch_queue();
                                spawn(async move {
                                    match sync_stopwatch_batch_action(queued).await {
                                        Ok(n) => {
                                            crate::browser_bridge::clear_stopwatch_queue();
                                            feedback.set(Some((true, format!("Synced {n} stopwatch events"))));
                                        }
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "همگام‌سازی صف" } else { "Sync Queue" }
                        }
                    }
                }
                match &*wos.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-grid-auto",
                            for w in rows {
                                {
                                    let wid_inc = w.id.clone();
                                    let wid_done = w.id.clone();
                                    let next_qty = (w.qty_done + 1).min(w.qty_target);
                                    let next_st = if next_qty >= w.qty_target { "DONE" } else { "IN_PROGRESS" }.to_string();
                                    let target_qty = w.qty_target;
                                    rsx! {
                                        div { class: "ox-card",
                                            div { style: "display:flex;justify-content:space-between;align-items:center;",
                                                span { class: "ox-mono", style: "color:var(--success);font-size:0.82rem;", "{w.kit_code}" }
                                                span { class: "ox-badge ox-badge-ok", "{w.status}" }
                                            }
                                            h3 { style: "margin:10px 0 6px;", "مرحله: {w.stage}" }
                                            div { style: "color:var(--text-muted);font-size:0.88rem;margin-bottom:12px;", "اپراتور: {w.worker_name} · پیشرفت: {w.qty_done}/{w.qty_target}" }
                                            div { style: "display:flex;gap:8px;",
                                                button {
                                                    class: "ox-btn ox-btn-sm", r#type: "button", dir: "ltr",
                                                    onclick: move |_| {
                                                        let id = wid_inc.clone();
                                                        let st = next_st.clone();
                                                        spawn(async move {
                                                            match update_workorder_progress_action(id, next_qty, st).await {
                                                                Ok(()) => { feedback.set(Some((true, format!("پیشرفت به {next_qty}/{target_qty} بروزرسانی شد.")))); wos.restart(); }
                                                                Err(e) => feedback.set(Some((false, e.to_string()))),
                                                            }
                                                        });
                                                    },
                                                    "+1"
                                                }
                                                button {
                                                    class: "ox-btn ox-btn-ghost ox-btn-sm", r#type: "button",
                                                    onclick: move |_| {
                                                        let id = wid_done.clone();
                                                        spawn(async move {
                                                            match update_workorder_progress_action(id, target_qty, "DONE".into()).await {
                                                                Ok(()) => { feedback.set(Some((true, "دستور کار تکمیل شد.".into()))); wos.restart(); }
                                                                Err(e) => feedback.set(Some((false, e.to_string()))),
                                                            }
                                                        });
                                                    },
                                                    if is_fa { "تکمیل" } else { "Complete" }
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
                div { class: "ox-grid-2", style: "gap:14px;margin-top:18px;",
                    div { class: "ox-card",
                        h3 { style: "margin:0 0 10px;", if is_fa { "تریاژ پس از تست (Good / Fixable / Dead)" } else { "Post-Test Triage" } }
                        div { class: "ox-grid-auto", style: "gap:8px;",
                            div { class: "ox-field",
                                label { r#for: "trg-wo", class: "ox-label", "WO" }
                                input { id: "trg-wo", class: "ox-input", value: "{trg_wo}", oninput: move |e| trg_wo.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "trg-out", class: "ox-label", if is_fa { "نتیجه" } else { "Outcome" } }
                                select { id: "trg-out", class: "ox-input", value: "{trg_outcome}", onchange: move |e| trg_outcome.set(e.value()),
                                    option { value: "good", "Good" }
                                    option { value: "fixable", "Fixable" }
                                    option { value: "dead", "Dead (Scrap)" }
                                }
                            }
                            div { class: "ox-field",
                                label { r#for: "trg-qty", class: "ox-label", if is_fa { "تعداد" } else { "Qty" } }
                                input { id: "trg-qty", class: "ox-input", r#type: "number", value: "{trg_qty}", oninput: move |e| trg_qty.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "trg-spare", class: "ox-label", if is_fa { "قطعه یدکی (اختیاری)" } else { "Spare Part (opt)" } }
                                input { id: "trg-spare", class: "ox-input", value: "{trg_spare}", oninput: move |e| trg_spare.set(e.value()) }
                            }
                        }
                        button {
                            class: "ox-btn ox-btn-primary ox-btn-sm", style: "margin-top:10px;", r#type: "button",
                            onclick: move |_| {
                                let wo = trg_wo.read().clone();
                                let out = trg_outcome.read().clone();
                                let qty = trg_qty.read().trim().parse::<i64>().unwrap_or(1);
                                let sp = trg_spare.read().trim().to_string();
                                let sp_opt = if sp.is_empty() { None } else { Some(sp) };
                                let sp_qty = sp_opt.as_ref().map(|_| 1);
                                spawn(async move {
                                    match record_triage_action(wo, out, qty, sp_opt, sp_qty, None).await {
                                        Ok(m) => feedback.set(Some((true, m))),
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "ثبت تریاژ" } else { "Record Triage" }
                        }
                    }
                    div { class: "ox-card",
                        h3 { style: "margin:0 0 10px;", if is_fa { "ثبت اخطار کیفی (۳-اخطار + عکس)" } else { "3-Strike Quality Log" } }
                        div { class: "ox-grid-auto", style: "gap:8px;",
                            div { class: "ox-field",
                                label { r#for: "str-wrk", class: "ox-label", if is_fa { "اپراتور" } else { "Worker ID" } }
                                input { id: "str-wrk", class: "ox-input", value: "{str_worker}", oninput: move |e| str_worker.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "str-rsn", class: "ox-label", if is_fa { "شرح خطا" } else { "Fault Reason" } }
                                input { id: "str-rsn", class: "ox-input", value: "{str_reason}", oninput: move |e| str_reason.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "str-pho", class: "ox-label", if is_fa { "لینک عکس خطا (>3)" } else { "Fault Photo URL (>3)" } }
                                input { id: "str-pho", class: "ox-input", value: "{str_photo}", oninput: move |e| str_photo.set(e.value()) }
                            }
                        }
                        button {
                            class: "ox-btn ox-btn-sm", style: "margin-top:10px;", r#type: "button",
                            onclick: move |_| {
                                let w = str_worker.read().clone();
                                let r = str_reason.read().clone();
                                let p = str_photo.read().trim().to_string();
                                let p_opt = if p.is_empty() { None } else { Some(p) };
                                spawn(async move {
                                    match record_strike_action(w, r, p_opt).await {
                                        Ok(m) => feedback.set(Some((true, m))),
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "ثبت اخطار" } else { "Log Strike" }
                        }
                    }
                }
                div { class: "ox-card", style: "margin-top:18px;",
                    h3 { style: "margin:0 0 10px;", if is_fa { "لیست کارهای هوشمند (To-Do)" } else { "Smart To-Do Hub" } }
                    div { style: "display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;",
                        input {
                            class: "ox-input", style: "flex:1;min-width:200px;",
                            aria_label: if is_fa { "عنوان کار" } else { "To-Do title" },
                            placeholder: if is_fa { "کار جدید..." } else { "New task..." },
                            value: "{todo_input}",
                            oninput: move |e| todo_input.set(e.value()),
                        }
                        button {
                            class: "ox-btn ox-btn-primary ox-btn-sm", r#type: "button",
                            onclick: move |_| {
                                let title = todo_input.read().clone();
                                spawn(async move {
                                    match create_todo_action(title, "normal".into()).await {
                                        Ok(_) => { todo_input.set(String::new()); todos.restart(); }
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "افزودن" } else { "Add" }
                        }
                    }
                    match &*todos.read() {
                        Some(Ok(items)) => rsx! {
                            div { style: "display:flex;flex-direction:column;gap:8px;",
                                for t in items {
                                    {
                                        let tid = t.id.clone();
                                        let next_done = !t.done;
                                        rsx! {
                                            div { style: "display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--border-subtle);border-radius:8px;",
                                                span { style: if t.done { "text-decoration:line-through;color:var(--text-muted);" } else { "" }, "{t.title}" }
                                                button {
                                                    class: "ox-lang-btn", r#type: "button",
                                                    onclick: move |_| {
                                                        let id = tid.clone();
                                                        spawn(async move {
                                                            let _ = toggle_todo_action(id, next_done).await;
                                                            todos.restart();
                                                        });
                                                    },
                                                    if t.done {
                                                        if is_fa { "بازگشایی" } else { "Reopen" }
                                                    } else if is_fa {
                                                        "انجام شد"
                                                    } else {
                                                        "Done"
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { div { style: "color:var(--danger);", "{e}" } },
                        None => rsx! { div { "..." } },
                    }
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Workbench {}, {content} } }
}
