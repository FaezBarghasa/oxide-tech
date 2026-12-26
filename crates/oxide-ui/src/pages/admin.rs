use crate::server_fns::{
    admin_verify_phone_action, create_user_action, list_audit_logs_action, list_cms_entries_action,
    list_system_settings_action, list_users_action, revoke_user_sessions_action,
    run_sla_sweep_now_action, set_user_status_action, update_system_setting_action, CreateUserDto,
};
use crate::{AppState, AuthRequiredCard, Route, WorkspaceChrome};
use dioxus::prelude::*;

#[component]
pub fn Admin() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);
    let mut edit_key = use_signal(String::new);
    let mut edit_val = use_signal(String::new);
    let mut new_user = use_signal(String::new);
    let mut new_fa = use_signal(String::new);
    let mut new_en = use_signal(String::new);
    let mut new_role = use_signal(|| "worker".to_string());
    let mut new_dept = use_signal(String::new);
    let mut new_code = use_signal(String::new);
    let mut new_phone = use_signal(String::new);
    let mut new_pass = use_signal(String::new);

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "مرکز کنترل سیستم و CMS"
            } else {
                "System Control Center & CMS"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let mut settings = use_server_future(list_system_settings_action)?;
            let mut users_list = use_server_future(list_users_action)?;
            let cms = use_server_future(list_cms_entries_action)?;
            let audits = use_server_future(list_audit_logs_action)?;
            rsx! {
                div { style: "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;",
                    div {
                        h1 { style: "margin:0 0 6px;font-size:1.65rem;", if is_fa { "مرکز کنترل سیستم، تنظیمات و CMS" } else { "System Control Center, Settings & CMS" } }
                        p { style: "margin:0;color:var(--text-muted);", if is_fa { "تنظیمات پویا (SMS، SLA، ۳-اخطار)، لاگ ممیزی، پایش SLA و CMS دوزبانه." } else { "Dynamic settings (SMS, SLA, 3-strike), audit log, SLA sweep, and bilingual CMS." } }
                    }
                    button {
                        class: "ox-btn ox-btn-primary", r#type: "button",
                        onclick: move |_| {
                            spawn(async move {
                                match run_sla_sweep_now_action().await {
                                    Ok(m) => feedback.set(Some((true, m))),
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "اجرای پایش SLA" } else { "Run SLA Sweep Now" }
                    }
                }
                if let Some((ok, msg)) = feedback.read().as_ref() {
                    div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
                }
                div { class: "ox-card", style: "margin-bottom:16px;",
                    h3 { style: "margin:0 0 12px;", if is_fa { "ویرایش تنظیمات پویای سیستم" } else { "Update Dynamic System Setting" } }
                    div { class: "ox-grid-auto", style: "gap:12px;",
                        div { class: "ox-field",
                            label { r#for: "set-key", class: "ox-label", if is_fa { "کلید" } else { "Setting Key" } }
                            input { id: "set-key", class: "ox-input", value: "{edit_key}", oninput: move |e| edit_key.set(e.value()), placeholder: "require_sms_verification" }
                        }
                        div { class: "ox-field",
                            label { r#for: "set-val", class: "ox-label", if is_fa { "مقدار جدید" } else { "New Value" } }
                            input { id: "set-val", class: "ox-input", value: "{edit_val}", oninput: move |e| edit_val.set(e.value()), placeholder: "false" }
                        }
                    }
                    button {
                        class: "ox-btn ox-btn-primary", style: "margin-top:12px;", r#type: "button",
                        onclick: move |_| {
                            let k = edit_key.read().clone();
                            let v = edit_val.read().clone();
                            spawn(async move {
                                match update_system_setting_action(k, v).await {
                                    Ok(m) => { feedback.set(Some((true, m))); settings.restart(); }
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "ذخیره تنظیمات" } else { "Save Setting" }
                    }
                }
                h2 { style: "font-size:1.15rem;margin:14px 0 8px;", if is_fa { "تنظیمات فعال سامانه" } else { "Active System Settings" } }
                match &*settings.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-table-wrap", style: "margin-bottom:18px;",
                            table { class: "ox-table",
                                thead { tr { th { "Key" } th { "Category" } th { if is_fa { "عنوان" } else { "Label" } } th { "Value" } th { "Type" } } }
                                tbody {
                                    for s in rows {
                                        tr {
                                            td { class: "ox-mono", "{s.key}" }
                                            td { "{s.category}" }
                                            td { if is_fa { "{s.label_fa}" } else { "{s.label_en}" } }
                                            td { class: "ox-mono", "{s.value}" }
                                            td { "{s.value_type}" }
                                        }
                                    }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                    None => rsx! { div { class: "ox-card", "..." } },
                }
                h2 { style: "font-size:1.15rem;margin:14px 0 8px;", if is_fa { "محتوای CMS دوزبانه" } else { "Bilingual CMS Entries" } }
                match &*cms.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-table-wrap", style: "margin-bottom:18px;",
                            table { class: "ox-table",
                                thead { tr { th { "Slug" } th { "FA Title" } th { "EN Title" } th { "Datasheet" } } }
                                tbody {
                                    for c in rows {
                                        tr {
                                            td { class: "ox-mono", "{c.slug}" }
                                            td { "{c.title_fa}" }
                                            td { "{c.title_en}" }
                                            td { class: "ox-mono", "{c.datasheet_url}" }
                                        }
                                    }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                    None => rsx! { div { class: "ox-card", "..." } },
                }
                h2 { style: "font-size:1.15rem;margin:14px 0 8px;", if is_fa { "گزارش ممیزی (Audit Log)" } else { "Immutable Audit Log" } }
                match &*audits.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-table-wrap",
                            table { class: "ox-table",
                                thead { tr { th { "Actor" } th { "Role" } th { if is_fa { "عملیات" } else { "Action" } } th { "Target" } th { "Severity" } } }
                                tbody {
                                    for a in rows.iter().take(25) {
                                        tr {
                                            td { "{a.actor_name}" }
                                            td { "{a.actor_role}" }
                                            td { if is_fa { "{a.action_fa}" } else { "{a.action_en}" } }
                                            td { class: "ox-mono", "{a.target}" }
                                            td { "{a.severity}" }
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
    };

    rsx! { WorkspaceChrome { active: Route::Admin {}, {content} } }
}
