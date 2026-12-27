use crate::server_fns::{
    CreateUserDto, admin_verify_phone_action, create_user_action, list_audit_logs_action,
    list_cms_entries_action, list_system_settings_action, list_users_action,
    revoke_user_sessions_action, run_sla_sweep_now_action, set_user_status_action,
    update_system_setting_action, verify_audit_chain_action, webauthn_begin_register_action,
    webauthn_finish_register_action,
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
                    div { style: "display:flex;gap:8px;flex-wrap:wrap;",
                        button {
                            class: "ox-btn ox-btn-outline", r#type: "button",
                            onclick: move |_| {
                                let sess = state.session.read().clone();
                                let Some(s) = sess else { return; };
                                if !crate::browser_bridge::webauthn_supported() {
                                    feedback.set(Some((false, "WebAuthn requires HTTPS and a supported browser.".into())));
                                    return;
                                }
                                spawn(async move {
                                    let (rp_id, origin) = current_rp_origin();
                                    let ch = match webauthn_begin_register_action(rp_id.clone(), origin.clone()).await {
                                        Ok(c) => c,
                                        Err(e) => { feedback.set(Some((false, e.to_string()))); return; }
                                    };
                                    match crate::browser_bridge::webauthn_create_credential(&ch.challenge, &ch.rp_id, &s.user_id, &s.username).await {
                                        Ok(reg) => match webauthn_finish_register_action(ch.challenge, rp_id, origin, reg.client_data_json_b64, reg.attestation_object_b64).await {
                                            Ok(cid) => feedback.set(Some((true, format!("Passkey registered: {cid}")))),
                                            Err(e) => feedback.set(Some((false, e.to_string()))),
                                        },
                                        Err(e) => feedback.set(Some((false, e))),
                                    }
                                });
                            },
                            if is_fa { "ثبت اثر انگشت / Passkey" } else { "Register Passkey" }
                        }
                        button {
                            class: "ox-btn ox-btn-outline", r#type: "button",
                            onclick: move |_| {
                                spawn(async move {
                                    match verify_audit_chain_action().await {
                                        Ok(r) if r.ok => feedback.set(Some((true, format!("Audit chain verified: {}/{} rows chained OK (0 unhashed)", r.chained_rows, r.total_rows)))),
                                        Ok(r) => feedback.set(Some((false, format!("Audit chain FAILED: {}/{} chained, {} unhashed, broken={:?}", r.chained_rows, r.total_rows, r.unhashed_rows, r.broken_at_id)))),
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "راستی‌آزمایی زنجیره ممیزی" } else { "Verify Audit Chain" }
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
                div { class: "ox-card", style: "margin-bottom:16px;",
                    h3 { style: "margin:0 0 12px;", if is_fa { "ایجاد کاربر جدید (کارگاه / عملیات / مشتری VIP — بدون نیاز به پیامک)" } else { "Create User (Staff / Operations / VIP OEM — No SMS Required)" } }
                    div { class: "ox-grid-auto", style: "gap:10px;",
                        input { class: "ox-input", "aria-label": "Username", placeholder: "username", value: "{new_user}", oninput: move |e| new_user.set(e.value()) }
                        input { class: "ox-input", "aria-label": if is_fa { "نام فارسی" } else { "Name (FA)" }, placeholder: if is_fa { "نام فارسی" } else { "Name (FA)" }, value: "{new_fa}", oninput: move |e| new_fa.set(e.value()) }
                        input { class: "ox-input", "aria-label": "Name (EN)", placeholder: "Name (EN)", value: "{new_en}", oninput: move |e| new_en.set(e.value()) }
                        select { class: "ox-input", "aria-label": if is_fa { "نقش کاربر" } else { "User Role" }, value: "{new_role}", oninput: move |e| new_role.set(e.value()),
                            option { value: "worker", "worker" }
                            option { value: "operations", "operations" }
                            option { value: "accountant", "accountant" }
                            option { value: "vip_client", "vip_client" }
                        }
                        input { class: "ox-input", "aria-label": if is_fa { "ایستگاه / بخش" } else { "Workstation / Dept" }, placeholder: if is_fa { "ایستگاه / بخش" } else { "Workstation / Dept" }, value: "{new_dept}", oninput: move |e| new_dept.set(e.value()) }
                        input { class: "ox-input", "aria-label": if is_fa { "کد پرسنلی" } else { "Employee Code" }, placeholder: "EMP-01", value: "{new_code}", oninput: move |e| new_code.set(e.value()) }
                        input { class: "ox-input", "aria-label": if is_fa { "شماره موبایل" } else { "Phone" }, dir: "ltr", placeholder: "09xxxxxxxxx", value: "{new_phone}", oninput: move |e| new_phone.set(e.value()) }
                        input { class: "ox-input", "aria-label": if is_fa { "رمز عبور" } else { "Password" }, r#type: "password", placeholder: if is_fa { "رمز عبور (≥۸)" } else { "Password (>=8)" }, value: "{new_pass}", oninput: move |e| new_pass.set(e.value()) }
                    }
                    button {
                        class: "ox-btn ox-btn-primary", style: "margin-top:12px;", r#type: "button",
                        onclick: move |_| {
                            let dto = CreateUserDto {
                                username: new_user.read().clone(),
                                full_name_fa: new_fa.read().clone(),
                                full_name_en: new_en.read().clone(),
                                email: format!("{}@oxide-tech.local", new_user.read().trim()),
                                role: new_role.read().clone(),
                                phone: {
                                    let p = new_phone.read().trim().to_string();
                                    if p.is_empty() { None } else { Some(p) }
                                },
                                department_fa: new_dept.read().clone(),
                                department_en: new_dept.read().clone(),
                                employee_code: new_code.read().clone(),
                                password: new_pass.read().clone(),
                            };
                            spawn(async move {
                                match create_user_action(dto).await {
                                    Ok(u) => {
                                        feedback.set(Some((true, format!("Created user '{}'", u.username))));
                                        new_user.set(String::new());
                                        new_pass.set(String::new());
                                        users_list.restart();
                                    }
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "ایجاد حساب کاربری" } else { "Create User" }
                    }
                }
                h2 { style: "font-size:1.15rem;margin:14px 0 8px;", if is_fa { "مدیریت کاربران و نشست‌ها" } else { "Users & Session Security" } }
                match &*users_list.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-table-wrap", style: "margin-bottom:18px;",
                            table { class: "ox-table",
                                thead { tr { th { "User" } th { "Role" } th { "Dept" } th { "Phone" } th { "Status" } th { "Actions" } } }
                                tbody {
                                    for u in rows {
                                        {
                                            let uid = u.id.clone();
                                            let uid2 = u.id.clone();
                                            let uid3 = u.id.clone();
                                            let is_active = u.status == "active";
                                            let verified = u.phone_verified;
                                            rsx! {
                                                tr {
                                                    td { class: "ox-mono", "{u.username}" }
                                                    td { "{u.role}" }
                                                    td { "{u.department_fa}" }
                                                    td { class: "ox-mono", if let Some(p) = &u.phone { "{p}" } else { "-" } }
                                                    td { "{u.status}" }
                                                    td { style: "display:flex;gap:6px;flex-wrap:wrap;",
                                                        button {
                                                            class: "ox-btn ox-btn-outline", r#type: "button",
                                                            onclick: move |_| {
                                                                let id = uid.clone();
                                                                spawn(async move {
                                                                    match admin_verify_phone_action(id, !verified).await {
                                                                        Ok(()) => { feedback.set(Some((true, "Phone verification updated.".into()))); users_list.restart(); }
                                                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                    }
                                                                });
                                                            },
                                                            if verified { "Unverify" } else { "Verify Phone" }
                                                        }
                                                        button {
                                                            class: "ox-btn ox-btn-outline", r#type: "button",
                                                            onclick: move |_| {
                                                                let id = uid2.clone();
                                                                spawn(async move {
                                                                    match set_user_status_action(id, !is_active).await {
                                                                        Ok(()) => { feedback.set(Some((true, "User status updated.".into()))); users_list.restart(); }
                                                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                    }
                                                                });
                                                            },
                                                            if is_active { "Suspend" } else { "Activate" }
                                                        }
                                                        button {
                                                            class: "ox-btn ox-btn-outline", r#type: "button",
                                                            onclick: move |_| {
                                                                let id = uid3.clone();
                                                                spawn(async move {
                                                                    match revoke_user_sessions_action(id).await {
                                                                        Ok(()) => feedback.set(Some((true, "All sessions revoked.".into()))),
                                                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                    }
                                                                });
                                                            },
                                                            "Revoke Sessions"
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
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                    None => rsx! { div { class: "ox-card", "..." } },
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

fn current_rp_origin() -> (String, String) {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(loc) = web_sys::window().map(|w| w.location()) {
            let host = loc.hostname().unwrap_or_else(|_| "localhost".into());
            let origin = loc.origin().unwrap_or_else(|_| format!("https://{host}"));
            return (host, origin);
        }
    }
    (
        "erp.oxide-tech.com".into(),
        "https://erp.oxide-tech.com".into(),
    )
}
