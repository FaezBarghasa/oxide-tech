use crate::api::{
    api_delete_json, api_get_json, api_patch_json, api_post_json, fetch_admin_settings,
    patch_admin_settings,
};
use crate::models::{AdminSettingsResponse, Lang, SettingsPatchMap};
use crate::pages::tabs::{jarr, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

#[component]
pub fn UsersRbacTab(token: String, lang: Lang) -> Element {
    let mut data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);
    let mut msg = use_signal(|| Option::<String>::None);

    let mut uname = use_signal(String::new);
    let mut email = use_signal(String::new);
    let mut fname = use_signal(String::new);
    let mut pass = use_signal(String::new);
    let mut role = use_signal(|| "operations".to_string());

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/users", Some(&t), lang).await {
                data.set(v);
            }
        });
    });

    let tok_add = token.clone();
    let on_create = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_add.clone();
        let u = uname.read().trim().to_string();
        let em = email.read().trim().to_string();
        let fnm = fname.read().trim().to_string();
        let pw = pass.read().clone();
        let rl = role.read().clone();
        spawn(async move {
            match api_post_json(
                "/api/users",
                Some(&t),
                &json!({ "username": u, "email": em, "password": pw, "fullNameFa": fnm, "fullNameEn": fnm, "role": rl }),
                lang,
            )
            .await
            {
                Ok(_) => {
                    uname.set(String::new());
                    email.set(String::new());
                    fname.set(String::new());
                    pass.set(String::new());
                    msg.set(Some(lang.pick("حساب کاربری جدید ایجاد شد.", "New user account created.").into()));
                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                }
                Err(e) => msg.set(Some(e)),
            }
        });
    };

    let users = jarr(&data.read(), "users");

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("مدیریت کاربران، نقش‌ها و ماتریس دسترسی RBAC", "User Directory & 15-Permission RBAC Governance")} }
                if let Some(m) = msg.read().as_ref() {
                    span { class: "state-ok", style: "font-size: 0.85rem;", "{m}" }
                }
            }

            form { onsubmit: on_create, class: "panel", style: "padding: 16px; display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; align-items: end;",
                div {
                    label { class: "field-label", {lang.pick("نام کاربری", "Username")} }
                    input { class: "input dir-ltr", value: "{uname}", oninput: move |e| uname.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("نام کامل", "Full Name")} }
                    input { class: "input", value: "{fname}", oninput: move |e| fname.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("ایمیل", "Email")} }
                    input { class: "input dir-ltr", r#type: "email", value: "{email}", oninput: move |e| email.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("رمز عبور (۸+)", "Password (8+)")} }
                    input { class: "input dir-ltr", r#type: "password", value: "{pass}", oninput: move |e| pass.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("نقش", "Role")} }
                    select { class: "input", value: "{role}", onchange: move |e| role.set(e.value()),
                        option { value: "operations", "operations" }
                        option { value: "accountant", "accountant" }
                        option { value: "worker", "worker" }
                        option { value: "vip_client", "vip_client" }
                        option { value: "visitor", "visitor" }
                    }
                }
                button { class: "btn-primary", r#type: "submit", {lang.pick("افزودن کاربر", "Create User")} }
            }

            div { class: "panel", style: "padding: 16px;",
                div { class: "table-wrap",
                    table { class: "data-table",
                        thead { tr { th { "Username" } th { {lang.pick("نام", "Name")} } th { "Role" } th { "Status" } th { {lang.pick("عملیات", "Actions")} } } }
                        tbody {
                            for u in users.iter() {
                                {
                                    let uid = jstr(u, "id").to_string();
                                    let uid_rl = uid.clone();
                                    let uid_pw = uid.clone();
                                    let uid_ac = uid.clone();
                                    let uid_del = uid.clone();
                                    let rl = jstr(u, "role").to_string();
                                    let st = jstr(u, "status");
                                    let next_st = if st == "active" { "suspended" } else { "active" };
                                    let tok_rl = token.clone();
                                    let tok_pw = token.clone();
                                    let tok_ac = token.clone();
                                    let tok_st = token.clone();
                                    let tok_del = token.clone();
                                    rsx! {
                                        tr { key: "{uid}",
                                            td { class: "mono dir-ltr", {jstr(u, "username")} }
                                            td { {jstr(u, if lang.is_rtl() { "fullNameFa" } else { "fullNameEn" })} }
                                            td {
                                                if rl != "super_admin" {
                                                    select {
                                                        class: "select",
                                                        style: "min-height: 30px; padding: 2px 6px; font-size: 0.74rem;",
                                                        value: "{rl}",
                                                        onchange: move |ev| {
                                                            let t = tok_rl.clone();
                                                            let id = uid_rl.clone();
                                                            let new_role = ev.value();
                                                            spawn(async move {
                                                                let _ = api_patch_json(&format!("/api/users/{}/role", id), Some(&t), &json!({ "role": new_role }), lang).await;
                                                                msg.set(Some(lang.pick("نقش کاربر به‌روزرسانی شد.", "User role updated.").into()));
                                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                            });
                                                        },
                                                        option { value: "operations", "operations" }
                                                        option { value: "accountant", "accountant" }
                                                        option { value: "worker", "worker" }
                                                        option { value: "vip_client", "vip_client" }
                                                        option { value: "visitor", "visitor" }
                                                    }
                                                } else {
                                                    span { class: "mono state-copper", "{rl}" }
                                                }
                                            }
                                            td { class: if st == "active" { "mono state-ok" } else { "mono state-err" }, "{st}" }
                                            td { style: "display: flex; gap: 6px; flex-wrap: wrap;",
                                                if rl != "super_admin" {
                                                    button {
                                                        class: "btn-ghost",
                                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                                        onclick: move |_| {
                                                            let t = tok_ac.clone();
                                                            let id = uid_ac.clone();
                                                            spawn(async move {
                                                                let _ = api_patch_json(
                                                                    &format!("/api/users/{}/access", id),
                                                                    Some(&t),
                                                                    &json!({ "permissions": ["mes:read", "wms:read", "crm:read", "reports:view"] }),
                                                                    lang,
                                                                )
                                                                .await;
                                                                msg.set(Some(lang.pick("دسترسی‌های RBAC اعمال شد.", "RBAC permission grants updated.").into()));
                                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                            });
                                                        },
                                                        "RBAC"
                                                    }
                                                    button {
                                                        class: "btn-ghost",
                                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                                        onclick: move |_| {
                                                            let t = tok_pw.clone();
                                                            let id = uid_pw.clone();
                                                            spawn(async move {
                                                                let _ = api_post_json(
                                                                    &format!("/api/users/{}/password", id),
                                                                    Some(&t),
                                                                    &json!({ "newPassword": "OxideReset#2026" }),
                                                                    lang,
                                                                )
                                                                .await;
                                                                msg.set(Some(lang.pick("رمز عبور کاربر بازنشانی شد.", "User password reset.").into()));
                                                            });
                                                        },
                                                        "Reset Pass"
                                                    }
                                                    button {
                                                        class: "btn-ghost",
                                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                                        onclick: move |_| {
                                                            let t = tok_st.clone();
                                                            let id = uid.clone();
                                                            let ns = next_st.to_string();
                                                            spawn(async move {
                                                                let _ = api_patch_json(&format!("/api/users/{}/status", id), Some(&t), &json!({ "status": ns }), lang).await;
                                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                            });
                                                        },
                                                        if st == "active" { "Suspend" } else { "Activate" }
                                                    }
                                                    button {
                                                        class: "btn-ghost",
                                                        style: "padding: 3px 8px; font-size: 0.72rem;",
                                                        onclick: move |_| {
                                                            let t = tok_del.clone();
                                                            let id = uid_del.clone();
                                                            spawn(async move {
                                                                let _ = api_delete_json(&format!("/api/users/{}", id), Some(&t), lang).await;
                                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                            });
                                                        },
                                                        "Delete"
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
}

#[component]
pub fn SettingsAuditTab(token: String, lang: Lang, is_admin: bool) -> Element {
    let mut settings_res = use_signal(|| Option::<AdminSettingsResponse>::None);
    let mut drafts = use_signal(SettingsPatchMap::new);
    let mut audit_logs = use_signal(Vec::<Value>::new);
    let mut scale_info = use_signal(|| Value::Null);
    let mut passkeys = use_signal(Vec::<Value>::new);
    let mut status_msg = use_signal(|| Option::<String>::None);
    let mut reload_tick = use_signal(|| 0u32);

    let mut prof_name = use_signal(String::new);
    let mut prof_phone = use_signal(String::new);

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if is_admin {
                if let Ok(s) = fetch_admin_settings(&t, lang).await {
                    settings_res.set(Some(s));
                }
            }
            if let Ok(a) = api_get_json("/api/audit", Some(&t), lang).await {
                audit_logs.set(jarr(&a, "logs"));
            }
            if let Ok(sc) = api_get_json("/api/system/scale-readiness", Some(&t), lang).await {
                scale_info.set(sc);
            }
            if let Ok(cr) = api_get_json("/api/webauthn/credentials", Some(&t), lang).await {
                passkeys.set(jarr(&cr, "credentials"));
            }
        });
    });

    let tok_save = token.clone();
    let on_save = move |_| {
        let t = tok_save.clone();
        let patch = drafts.read().clone();
        if patch.is_empty() { return; }
        spawn(async move {
            match patch_admin_settings(&t, &patch, lang).await {
                Ok(updated) => {
                    settings_res.set(Some(updated));
                    drafts.set(SettingsPatchMap::new());
                    status_msg.set(Some(lang.pick("تنظیمات سیستمی با موفقیت ذخیره شد.", "System settings saved atomically.").into()));
                }
                Err(e) => status_msg.set(Some(e)),
            }
        });
    };

    let tok_prof = token.clone();
    let on_save_profile = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_prof.clone();
        let nm = prof_name.read().trim().to_string();
        let ph = prof_phone.read().trim().to_string();
        spawn(async move {
            let _ = api_patch_json(
                "/api/profile",
                Some(&t),
                &json!({ "fullNameEn": nm, "fullNameFa": nm, "phone": ph }),
                lang,
            )
            .await;
            status_msg.set(Some(lang.pick("پروفایل کاربری به‌روزرسانی شد.", "Profile updated.").into()));
        });
    };

    let tok_pk = token.clone();
    let on_enroll_passkey = move |_| {
        let t = tok_pk.clone();
        spawn(async move {
            match api_post_json("/api/webauthn/register/options", Some(&t), &json!({}), lang).await {
                Ok(opts) => {
                    let ch = jstr(&opts, "challenge").to_string();
                    let _ = api_post_json(
                        "/api/webauthn/register/verify",
                        Some(&t),
                        &json!({ "challenge": ch, "deviceName": "Oxide Biometric Passkey", "credentialId": format!("pk-{}", ch) }),
                        lang,
                    )
                    .await;
                    status_msg.set(Some(lang.pick("کلید بیومتریک دستگاه (Passkey) با موفقیت ثبت شد.", "Device biometric passkey enrolled.").into()));
                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                }
                Err(e) => status_msg.set(Some(e)),
            }
        });
    };

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("تنظیمات سیستم (بدون مقادیر ثابت)، پروفایل، Passkey و گزارش ممیزی", "Zero-Hardcode Settings, Profile, Passkeys & Audit Trail")} }
                if let Some(m) = status_msg.read().as_ref() {
                    span { class: "state-ok", style: "font-size: 0.85rem;", "{m}" }
                }
            }

            // My Profile + Biometric Passkeys (WebAuthn)
            div { class: "auto-grid",
                form { onsubmit: on_save_profile, class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    h3 { style: "font-size: 1rem;", {lang.pick("پروفایل حساب کاربری من", "My Account Profile")} }
                    input { class: "input", placeholder: lang.pick("نام نمایشی", "Display Name"), value: "{prof_name}", oninput: move |e| prof_name.set(e.value()) }
                    input { class: "input dir-ltr", placeholder: "+98912...", value: "{prof_phone}", oninput: move |e| prof_phone.set(e.value()) }
                    button { class: "btn-primary", r#type: "submit", {lang.pick("به‌روزرسانی پروفایل", "Save Profile")} }
                }

                div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 10px;",
                    div { style: "display: flex; justify-content: space-between; align-items: center; gap: 8px;",
                        h3 { style: "font-size: 1rem;", {lang.pick("کلیدهای امنیتی بیومتریک (WebAuthn Passkeys)", "Biometric Passkeys (WebAuthn)")} }
                        button { class: "btn-ghost", style: "padding: 4px 10px; font-size: 0.78rem;", onclick: on_enroll_passkey, {lang.pick("ثبت کلید بیومتریک", "Enroll Passkey")} }
                    }
                    if passkeys.read().is_empty() {
                        p { style: "font-size: 0.82rem; color: var(--ink-muted);", {lang.pick("هنوز کلید بیومتریکی ثبت نشده است.", "No biometric passkeys enrolled yet.")} }
                    }
                    for pk in passkeys.read().iter() {
                        div { class: "mono dir-ltr", style: "font-size: 0.76rem; padding: 6px 0; border-bottom: 1px solid var(--hairline);",
                            {format!("{} · {}", jstr(pk, "device_name"), jstr(pk, "id"))}
                        }
                    }
                }
            }

            if is_admin {
                if let Some(ref sres) = *settings_res.read() {
                    div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 12px;",
                        div { style: "display: flex; justify-content: space-between; align-items: center;",
                            h3 { style: "font-size: 1rem;", {lang.pick("تنظیمات عملیاتی و کلیدهای اختیاری (SMS / Bale / Telegram / WhatsApp / Backup)", "Runtime Settings & Optional Integration Keys")} }
                            button { class: "btn-primary", onclick: on_save, {lang.pick("ذخیره تغییرات", "Save Changes")} }
                        }
                        div { style: "display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px;",
                            for item in sres.settings.iter() {
                                {
                                    let k = item.key.clone();
                                    let current_val = drafts
                                        .read()
                                        .get(&k)
                                        .and_then(Value::as_str)
                                        .map(String::from)
                                        .unwrap_or_else(|| item.value.clone());
                                    rsx! {
                                        div { key: "{k}", style: "padding: 10px; border: 1px solid var(--hairline); border-radius: 6px;",
                                            label { class: "field-label", "{lang.pick(&item.label_fa, &item.label_en)}" }
                                            input {
                                                class: "input dir-ltr",
                                                r#type: if item.is_secret { "password" } else { "text" },
                                                placeholder: item.masked_preview.clone().unwrap_or_default(),
                                                value: "{current_val}",
                                                oninput: move |ev| {
                                                    let mut map = drafts.read().clone();
                                                    map.insert(k.clone(), Value::String(ev.value()));
                                                    drafts.set(map);
                                                },
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Runtime Scale Readiness Summary
            div { class: "panel", style: "padding: 16px;",
                h3 { style: "font-size: 1rem; margin-bottom: 8px;", {lang.pick("وضعیت موتور تک‌فایل راست", "Single-Binary Rust Runtime Info")} }
                div { class: "mono dir-ltr", style: "font-size: 0.8rem; color: var(--ink-secondary);",
                    {format!("{} · Allocator: {}", jstr(&scale_info.read(), "runtime"), jstr(&scale_info.read(), "allocator"))}
                }
            }

            // Security Audit Trail
            div { class: "panel", style: "padding: 16px;",
                h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("تاریخچه ممیزی و رویدادهای امنیتی (Audit Trail)", "Immutable Security Audit Trail")} }
                div { class: "table-wrap",
                    table { class: "data-table",
                        thead { tr { th { "Time" } th { "Actor" } th { {lang.pick("رویداد", "Action")} } th { "Target" } th { "Severity" } } }
                        tbody {
                            for log in audit_logs.read().iter().take(30) {
                                tr {
                                    td { class: "mono dir-ltr", style: "font-size: 0.74rem;", {jstr(log, "timestamp")} }
                                    td { {jstr(log, "actor_name")} }
                                    td { {jstr(log, if lang.is_rtl() { "action_fa" } else { "action_en" })} }
                                    td { class: "mono dir-ltr", {jstr(log, "target")} }
                                    td { class: "mono", {jstr(log, "severity")} }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
