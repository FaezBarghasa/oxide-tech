use crate::api::{
    claim_bootstrap_admin, fetch_bootstrap_status, login_user, login_visitor_demo, register_user,
    send_sms_otp, verify_sms_otp,
};
use crate::models::{BootstrapStatus, Lang};
use crate::state::AppStore;
use crate::Route;
use dioxus::prelude::*;
use serde_json::Value;

#[component]
pub fn LoginPage() -> Element {
    let mut store = AppStore::use_store();
    let nav = use_navigator();
    let lang = *store.lang.read();

    let mut mode = use_signal(|| "login"); // "login" | "register" | "sms"
    let mut identifier = use_signal(String::new);
    let mut password = use_signal(String::new);
    let mut reg_username = use_signal(String::new);
    let mut reg_email = use_signal(String::new);
    let mut reg_fullname = use_signal(String::new);
    let mut reg_password = use_signal(String::new);
    let mut sms_phone = use_signal(String::new);
    let mut sms_code = use_signal(String::new);
    let mut claim_username = use_signal(|| "fateh".to_string());
    let mut claim_password = use_signal(String::new);
    let mut bootstrap = use_signal(|| Option::<BootstrapStatus>::None);
    let mut loading = use_signal(|| false);
    let mut error_msg = use_signal(|| Option::<String>::None);
    let mut info_msg = use_signal(|| Option::<String>::None);

    use_effect(move || {
        let current_lang = *store.lang.read();
        spawn(async move {
            if let Ok(status) = fetch_bootstrap_status(current_lang).await {
                bootstrap.set(Some(status));
            }
        });
    });

    let claim_required = bootstrap
        .read()
        .as_ref()
        .map(|b| b.admin_claim_required)
        .unwrap_or(false);

    let on_login = move |ev: FormEvent| {
        ev.prevent_default();
        let ident = identifier.read().trim().to_string();
        let pass = password.read().clone();
        let current_lang = *store.lang.read();
        if ident.is_empty() || pass.is_empty() {
            error_msg.set(Some(
                current_lang
                    .pick("نام کاربری و رمز عبور الزامی است.", "Username and password are required.")
                    .to_string(),
            ));
            return;
        }
        loading.set(true);
        error_msg.set(None);
        spawn(async move {
            match login_user(&ident, &pass, current_lang).await {
                Ok(sess) => {
                    store.session.set(Some(sess));
                    loading.set(false);
                    nav.push(Route::Workspace {});
                }
                Err(err) => {
                    error_msg.set(Some(err));
                    loading.set(false);
                }
            }
        });
    };

    let on_register = move |ev: FormEvent| {
        ev.prevent_default();
        let u = reg_username.read().trim().to_string();
        let em = reg_email.read().trim().to_string();
        let fnm = reg_fullname.read().trim().to_string();
        let pw = reg_password.read().clone();
        let current_lang = *store.lang.read();
        loading.set(true);
        error_msg.set(None);
        spawn(async move {
            match register_user(&u, &em, &pw, &fnm, current_lang).await {
                Ok(sess) => {
                    store.session.set(Some(sess));
                    loading.set(false);
                    nav.push(Route::Workspace {});
                }
                Err(err) => {
                    error_msg.set(Some(err));
                    loading.set(false);
                }
            }
        });
    };

    let on_visitor_demo = move |_| {
        let current_lang = *store.lang.read();
        loading.set(true);
        error_msg.set(None);
        spawn(async move {
            match login_visitor_demo(current_lang).await {
                Ok(sess) => {
                    store.session.set(Some(sess));
                    loading.set(false);
                    nav.push(Route::Workspace {});
                }
                Err(err) => {
                    error_msg.set(Some(err));
                    loading.set(false);
                }
            }
        });
    };

    let on_passkey_login = move |_| {
        let current_lang = *store.lang.read();
        if !crate::browser_bridge::is_webauthn_available() {
            error_msg.set(Some(
                current_lang
                    .pick(
                        "مرورگر یا دستگاه شما از ورود بیومتریک (WebAuthn) پشتیبانی نمی‌کند.",
                        "WebAuthn biometric passkeys are not supported in this browser.",
                    )
                    .to_string(),
            ));
            return;
        }
        loading.set(true);
        error_msg.set(None);
        spawn(async move {
            match crate::api::fetch_webauthn_auth_options(current_lang).await {
                Ok(opts) => {
                    let chal = opts.get("challenge").and_then(Value::as_str).unwrap_or("");
                    let rp_id = opts.get("rpId").and_then(Value::as_str).unwrap_or("");
                    if chal.is_empty() || rp_id.is_empty() {
                        error_msg.set(Some(
                            current_lang
                                .pick("چالش امنیتی WebAuthn نامعتبر است.", "Invalid WebAuthn challenge from server.")
                                .to_string(),
                        ));
                        loading.set(false);
                        return;
                    }
                    match crate::browser_bridge::request_webauthn_assertion(chal, rp_id).await {
                        Ok(assertion) => {
                            match crate::api::verify_webauthn_assertion(
                                &assertion.credential_id,
                                &assertion.client_data_json,
                                &assertion.authenticator_data,
                                &assertion.signature,
                                current_lang,
                            )
                            .await
                            {
                                Ok(sess) => {
                                    store.session.set(Some(sess));
                                    loading.set(false);
                                    nav.push(Route::Workspace {});
                                }
                                Err(e) => {
                                    error_msg.set(Some(e));
                                    loading.set(false);
                                }
                            }
                        }
                        Err(e) => {
                            error_msg.set(Some(e));
                            loading.set(false);
                        }
                    }
                }
                Err(e) => {
                    error_msg.set(Some(e));
                    loading.set(false);
                }
            }
        });
    };

    let on_sms_send = move |_| {
        let phone = sms_phone.read().trim().to_string();
        let l = *store.lang.read();
        loading.set(true);
        error_msg.set(None);
        spawn(async move {
            match send_sms_otp(&phone, l).await {
                Ok(val) => {
                    let dev_code = val.get("devCode").and_then(Value::as_str).unwrap_or("");
                    let msg = if !dev_code.is_empty() {
                        format!("Sandbox OTP: {}", dev_code)
                    } else {
                        l.pick("کد تایید پیامکی ارسال شد.", "SMS verification code sent.").to_string()
                    };
                    info_msg.set(Some(msg));
                    loading.set(false);
                }
                Err(e) => {
                    error_msg.set(Some(e));
                    loading.set(false);
                }
            }
        });
    };

    let on_sms_verify = move |ev: FormEvent| {
        ev.prevent_default();
        let phone = sms_phone.read().trim().to_string();
        let code = sms_code.read().trim().to_string();
        let l = *store.lang.read();
        loading.set(true);
        error_msg.set(None);
        spawn(async move {
            match verify_sms_otp(&phone, &code, l).await {
                Ok(val) => {
                    if let Ok(sess) = serde_json::from_value(val) {
                        crate::api::save_stored_session(&sess);
                        store.session.set(Some(sess));
                        loading.set(false);
                        nav.push(Route::Workspace {});
                    } else {
                        info_msg.set(Some(l.pick("شماره موبایل تایید شد.", "Phone verified.").to_string()));
                        loading.set(false);
                    }
                }
                Err(e) => {
                    error_msg.set(Some(e));
                    loading.set(false);
                }
            }
        });
    };

    let on_claim_admin = move |ev: FormEvent| {
        ev.prevent_default();
        let uname = claim_username.read().trim().to_string();
        let pass = claim_password.read().clone();
        let current_lang = *store.lang.read();
        if pass.len() < 8 {
            error_msg.set(Some(
                current_lang
                    .pick("رمز عبور مدیر کل باید حداقل ۸ کاراکتر باشد.", "Super Admin password must be at least 8 characters.")
                    .to_string(),
            ));
            return;
        }
        loading.set(true);
        error_msg.set(None);
        spawn(async move {
            match claim_bootstrap_admin(&uname, &pass, current_lang).await {
                Ok(_) => {
                    info_msg.set(Some(
                        current_lang
                            .pick("رمز عبور مدیر کل ثبت شد. اکنون وارد شوید.", "Super Admin password initialized. Sign in now.")
                            .to_string(),
                    ));
                    identifier.set(uname);
                    password.set(String::new());
                    if let Ok(status) = fetch_bootstrap_status(current_lang).await {
                        bootstrap.set(Some(status));
                    }
                    loading.set(false);
                }
                Err(err) => {
                    error_msg.set(Some(err));
                    loading.set(false);
                }
            }
        });
    };

    rsx! {
        div { style: "min-height: 100vh; display: flex; flex-direction: column;",
            header { class: "topbar",
                div { class: "container topbar-inner",
                    Link { to: Route::Index {}, class: "brand-wordmark", "Oxide Tech" }
                    div { style: "display: flex; align-items: center; gap: 12px;",
                        button {
                            class: "btn-ghost",
                            onclick: move |_| {
                                let next = if *store.lang.read() == Lang::Fa { Lang::En } else { Lang::Fa };
                                store.lang.set(next);
                            },
                            {lang.pick("English", "فارسی")}
                        }
                        Link { to: Route::Index {}, class: "btn-ghost",
                            {lang.pick("بازگشت به صفحه اصلی", "Back to Home")}
                        }
                    }
                }
            }

            main { style: "flex: 1; display: flex; align-items: center; justify-content: center; padding: 40px 24px;",
                div { class: "panel", style: "width: 100%; max-width: 460px; padding: 32px;",
                    div { class: "meta-line",
                        span { "Oxide-OS" }
                        span { class: "meta-sep", "·" }
                        span { {lang.pick("احراز هویت امن", "Secure Authentication")} }
                    }
                    h1 { style: "margin-top: 10px; font-size: 1.45rem;",
                        if claim_required {
                            {lang.pick("راه‌اندازی اولیه حساب مدیر کل", "Initial Super Admin Setup")}
                        } else {
                            {lang.pick("ورود به سامانه یکپارچه", "Sign in to Oxide-OS")}
                        }
                    }

                    if !claim_required {
                        div { style: "margin-top: 16px; display: flex; gap: 6px; border-bottom: 1px solid var(--hairline); padding-bottom: 10px;",
                            button {
                                class: if *mode.read() == "login" { "btn-primary" } else { "btn-ghost" },
                                style: "flex: 1; padding: 6px 8px; font-size: 0.78rem;",
                                onclick: move |_| mode.set("login"),
                                {lang.pick("رمز عبور", "Password")}
                            }
                            button {
                                class: if *mode.read() == "sms" { "btn-primary" } else { "btn-ghost" },
                                style: "flex: 1; padding: 6px 8px; font-size: 0.78rem;",
                                onclick: move |_| mode.set("sms"),
                                {lang.pick("کد پیامکی", "SMS OTP")}
                            }
                            button {
                                class: if *mode.read() == "register" { "btn-primary" } else { "btn-ghost" },
                                style: "flex: 1; padding: 6px 8px; font-size: 0.78rem;",
                                onclick: move |_| mode.set("register"),
                                {lang.pick("ثبت‌نام", "Register")}
                            }
                        }
                    }

                    if let Some(msg) = info_msg.read().as_ref() {
                        div { style: "margin-top: 14px; padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(16,185,129,0.35); background: rgba(16,185,129,0.08); font-size: 0.84rem;", class: "state-ok", "{msg}" }
                    }
                    if let Some(err) = error_msg.read().as_ref() {
                        div { style: "margin-top: 14px; padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(239,68,68,0.35); background: rgba(239,68,68,0.08); font-size: 0.84rem;", class: "state-err", "{err}" }
                    }

                    if claim_required {
                        form { onsubmit: on_claim_admin, style: "margin-top: 20px; display: flex; flex-direction: column; gap: 14px;",
                            div {
                                label { class: "field-label", {lang.pick("نام کاربری مدیر کل", "Super Admin Username")} }
                                input { class: "input dir-ltr", r#type: "text", value: "{claim_username}", oninput: move |ev| claim_username.set(ev.value()) }
                            }
                            div {
                                label { class: "field-label", {lang.pick("رمز عبور اولیه (حداقل ۸ کاراکتر)", "Initial Password (min 8 chars)")} }
                                input { class: "input dir-ltr", r#type: "password", value: "{claim_password}", oninput: move |ev| claim_password.set(ev.value()) }
                            }
                            button { class: "btn-primary", r#type: "submit", disabled: *loading.read(),
                                {lang.pick("ثبت رمز مدیر کل", "Initialize Admin Account")}
                            }
                        }
                    } else if *mode.read() == "register" {
                        form { onsubmit: on_register, style: "margin-top: 18px; display: flex; flex-direction: column; gap: 12px;",
                            div {
                                label { class: "field-label", {lang.pick("نام کامل", "Full Name")} }
                                input { class: "input", value: "{reg_fullname}", oninput: move |e| reg_fullname.set(e.value()) }
                            }
                            div {
                                label { class: "field-label", {lang.pick("نام کاربری", "Username")} }
                                input { class: "input dir-ltr", value: "{reg_username}", oninput: move |e| reg_username.set(e.value()) }
                            }
                            div {
                                label { class: "field-label", {lang.pick("ایمیل", "Email")} }
                                input { class: "input dir-ltr", r#type: "email", value: "{reg_email}", oninput: move |e| reg_email.set(e.value()) }
                            }
                            div {
                                label { class: "field-label", {lang.pick("رمز عبور (حداقل ۸ حرف)", "Password (min 8 chars)")} }
                                input { class: "input dir-ltr", r#type: "password", value: "{reg_password}", oninput: move |e| reg_password.set(e.value()) }
                            }
                            button { class: "btn-primary", r#type: "submit", disabled: *loading.read(),
                                {lang.pick("ایجاد حساب و ورود", "Create Account & Sign In")}
                            }
                        }
                    } else if *mode.read() == "sms" {
                        form { onsubmit: on_sms_verify, style: "margin-top: 18px; display: flex; flex-direction: column; gap: 12px;",
                            div {
                                label { class: "field-label", {lang.pick("شماره موبایل", "Mobile Number")} }
                                div { style: "display: flex; gap: 8px;",
                                    input { class: "input dir-ltr", placeholder: "+98912...", value: "{sms_phone}", oninput: move |e| sms_phone.set(e.value()) }
                                    button { r#type: "button", class: "btn-ghost", onclick: on_sms_send, disabled: *loading.read(),
                                        {lang.pick("ارسال کد", "Send OTP")}
                                    }
                                }
                            }
                            div {
                                label { class: "field-label", {lang.pick("کد ۶ رقمی", "6-Digit Code")} }
                                input { class: "input dir-ltr", value: "{sms_code}", oninput: move |e| sms_code.set(e.value()) }
                            }
                            button { class: "btn-primary", r#type: "submit", disabled: *loading.read(),
                                {lang.pick("تایید و ورود", "Verify & Sign In")}
                            }
                        }
                    } else {
                        form { onsubmit: on_login, style: "margin-top: 18px; display: flex; flex-direction: column; gap: 14px;",
                            div {
                                label { class: "field-label", {lang.pick("نام کاربری یا ایمیل", "Username or Email")} }
                                input { class: "input dir-ltr", r#type: "text", placeholder: "fateh", value: "{identifier}", oninput: move |ev| identifier.set(ev.value()) }
                            }
                            div {
                                label { class: "field-label", {lang.pick("رمز عبور", "Password")} }
                                input { class: "input dir-ltr", r#type: "password", value: "{password}", oninput: move |ev| password.set(ev.value()) }
                            }
                            button { class: "btn-primary", r#type: "submit", disabled: *loading.read(),
                                {lang.pick("ورود به پنل", "Sign In")}
                            }
                        }
                        div { style: "margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--hairline); display: flex; flex-direction: column; gap: 8px;",
                            button {
                                r#type: "button",
                                class: "btn-ghost",
                                style: "width: 100%;",
                                onclick: on_passkey_login,
                                disabled: *loading.read(),
                                {lang.pick("ورود سریع با اثر انگشت / Passkey", "Sign in with Biometric Passkey")}
                            }
                            button {
                                r#type: "button",
                                class: "btn-ghost",
                                style: "width: 100%;",
                                onclick: on_visitor_demo,
                                disabled: *loading.read(),
                                {lang.pick("ورود فوری مهمان (پیش‌نمایش کاتالوگ VIP)", "Instant Visitor Demo (Catalog Preview)")}
                            }
                        }
                    }
                }
            }
        }
    }
}
