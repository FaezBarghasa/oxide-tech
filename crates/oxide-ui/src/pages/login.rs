use dioxus::prelude::*;
use crate::server_fns::{
    claim_admin_action, get_bootstrap_status, login_action, webauthn_begin_login_action,
    webauthn_finish_login_action,
};
use crate::theme::{IMG_AUTH_HERO, IMG_LOGO};
use crate::{AppState, Route};

#[component]
pub fn Login() -> Element {
    let mut state = use_context::<AppState>();
    let nav = use_navigator();
    let is_fa = *state.lang_fa.read();

    let mut bootstrap = use_server_future(get_bootstrap_status)?;
    let mut ident = use_signal(String::new);
    let mut phone = use_signal(String::new);
    let mut pass = use_signal(String::new);
    let mut confirm_pass = use_signal(String::new);
    let mut busy = use_signal(|| false);
    let mut status = use_signal(|| Option::<(bool, String)>::None);

    let claim_required = bootstrap
        .read()
        .as_ref()
        .and_then(|r| r.as_ref().ok())
        .map(|b| b.admin_claim_required)
        .unwrap_or(false);

    let on_claim = move |ev: FormEvent| {
        ev.prevent_default();
        let u = ident.read().clone();
        let ph = phone.read().clone();
        let p = pass.read().clone();
        let c = confirm_pass.read().clone();
        if p.len() < 8 {
            status.set(Some((false, "رمز عبور باید حداقل ۸ کاراکتر باشد.".into())));
            return;
        }
        if p != c {
            status.set(Some((false, "رمز عبور و تکرار آن مطابقت ندارند.".into())));
            return;
        }
        busy.set(true);
        status.set(None);
        spawn(async move {
            let opt_u = if u.trim().is_empty() { None } else { Some(u.trim().to_string()) };
            let opt_ph = if ph.trim().is_empty() { None } else { Some(ph.trim().to_string()) };
            match claim_admin_action(opt_u, opt_ph, p).await {
                Ok(()) => {
                    status.set(Some((true, "حساب مدیر کل فعال شد. اکنون وارد شوید.".into())));
                    pass.set(String::new());
                    confirm_pass.set(String::new());
                    bootstrap.restart();
                }
                Err(e) => status.set(Some((false, e.to_string()))),
            }
            busy.set(false);
        });
    };

    let on_login = move |ev: FormEvent| {
        ev.prevent_default();
        let u = ident.read().clone();
        let p = pass.read().clone();
        busy.set(true);
        status.set(None);
        spawn(async move {
            match login_action(u, p).await {
                Ok(s) => {
                    state.session.set(Some(s));
                    nav.push(Route::Executive {});
                }
                Err(e) => status.set(Some((false, e.to_string()))),
            }
            busy.set(false);
        });
    };

    let on_passkey_login = move |_| {
        if !crate::browser_bridge::webauthn_supported() {
            status.set(Some((
                false,
                if is_fa {
                    "این مرورگر یا اتصال غیر-HTTPS از WebAuthn پشتیبانی نمی‌کند.".into()
                } else {
                    "WebAuthn requires a supported browser over HTTPS.".into()
                },
            )));
            return;
        }
        busy.set(true);
        status.set(None);
        spawn(async move {
            let (rp_id, origin) = current_rp_origin();
            let ch = match webauthn_begin_login_action(rp_id.clone(), origin.clone()).await {
                Ok(c) => c,
                Err(e) => {
                    status.set(Some((false, e.to_string())));
                    busy.set(false);
                    return;
                }
            };
            let opts = serde_json::json!({
                "publicKey": {
                    "challenge": ch.challenge,
                    "rpId": ch.rp_id,
                    "userVerification": "required",
                    "timeout": 60000
                }
            })
            .to_string();
            match crate::browser_bridge::webauthn_get_credential(&opts).await {
                Ok(raw_json) => {
                    let parsed: serde_json::Value = match serde_json::from_str(&raw_json) {
                        Ok(v) => v,
                        Err(_) => {
                            status.set(Some((false, "Invalid WebAuthn assertion JSON.".into())));
                            busy.set(false);
                            return;
                        }
                    };
                    let cid = parsed.get("id").and_then(|v| v.as_str()).unwrap_or_default().to_string();
                    let resp = parsed.get("response");
                    let client_data = resp.and_then(|r| r.get("clientDataJSON")).and_then(|v| v.as_str()).unwrap_or_default().to_string();
                    let auth_data = resp.and_then(|r| r.get("authenticatorData")).and_then(|v| v.as_str()).unwrap_or_default().to_string();
                    let sig = resp.and_then(|r| r.get("signature")).and_then(|v| v.as_str()).unwrap_or_default().to_string();
                    match webauthn_finish_login_action(
                        ch.challenge,
                        rp_id,
                        origin,
                        cid,
                        client_data,
                        auth_data,
                        sig,
                    )
                    .await
                    {
                        Ok(s) => {
                            state.session.set(Some(s));
                            nav.push(Route::Executive {});
                        }
                        Err(e) => status.set(Some((false, e.to_string()))),
                    }
                }
                Err(e) => status.set(Some((false, e))),
            }
            busy.set(false);
        });
    };

    rsx! {
        div { class: "ox-auth-split", dir: if is_fa { "rtl" } else { "ltr" }, lang: if is_fa { "fa" } else { "en" },
            div { class: "ox-auth-form-pane",
                div { style: "display:flex;align-items:center;justify-content:space-between;",
                    button { class: "ox-lang-btn", r#type: "button", onclick: move |_| state.lang_fa.set(!is_fa), if is_fa { "EN" } else { "FA" } }
                    span { style: "font-size:0.78rem;color:var(--text-subtle);display:inline-flex;align-items:center;gap:6px;",
                        span { dir: "ltr", class: "ox-mono", "/login" }
                        span { "·" }
                        span { if is_fa { "ورود مستقیم فعال" } else { "Direct Login" } }
                    }
                }

                div { style: "max-width:460px;width:100%;margin:40px auto;",
                    h1 { style: "font-size:1.75rem;margin:0 0 8px;",
                        if claim_required {
                            if is_fa { "راه‌اندازی اولیه مدیر کل" } else { "Initial Super Admin Setup" }
                        } else if is_fa {
                            "ورود به سامانه"
                        } else {
                            "Sign in to Oxide-OS"
                        }
                    }
                    p { style: "color:var(--text-muted);font-size:0.9rem;margin:0 0 24px;",
                        if claim_required {
                            if is_fa { "نام کاربری و رمز عبور مدیر کل را تنظیم کنید. پس از ثبت این بخش قفل می‌شود." } else { "Configure the initial Super Admin username and password. This screen locks once claimed." }
                        } else if is_fa {
                            "ورود مستقیم با نام کاربری و رمز عبور — بدون نیاز به پیامک."
                        } else {
                            "Direct username and password login — no paid SMS OTP required."
                        }
                    }

                    if claim_required {
                        form { onsubmit: on_claim, style: "display:flex;flex-direction:column;gap:16px;",
                            div { class: "ox-form-grid-2",
                                div { class: "ox-field",
                                    label { r#for: "claim-user", class: "ox-label", "نام کاربری مدیر کل" }
                                    input { id: "claim-user", class: "ox-input", r#type: "text", placeholder: "fateh", value: "{ident}", oninput: move |e| ident.set(e.value()) }
                                }
                                div { class: "ox-field",
                                    label { r#for: "claim-phone", class: "ox-label", "شماره موبایل (اختیاری)" }
                                    input { id: "claim-phone", class: "ox-input", r#type: "tel", dir: "ltr", placeholder: "09xxxxxxxxx", value: "{phone}", oninput: move |e| phone.set(e.value()) }
                                }
                                div { class: "ox-field",
                                    label { r#for: "claim-pass", class: "ox-label", "رمز عبور (حداقل ۸ کاراکتر)" }
                                    input { id: "claim-pass", class: "ox-input", r#type: "password", value: "{pass}", oninput: move |e| pass.set(e.value()) }
                                }
                                div { class: "ox-field",
                                    label { r#for: "claim-confirm", class: "ox-label", "تکرار رمز عبور" }
                                    input { id: "claim-confirm", class: "ox-input", r#type: "password", value: "{confirm_pass}", oninput: move |e| confirm_pass.set(e.value()) }
                                }
                            }
                            button { r#type: "submit", class: "ox-btn", style: "width:100%;padding:12px;", disabled: *busy.read(),
                                if *busy.read() { "در حال ثبت..." } else { "فعال‌سازی حساب مدیر کل و ورود" }
                            }
                        }
                    } else {
                        form { onsubmit: on_login, style: "display:flex;flex-direction:column;gap:16px;",
                            div { class: "ox-field",
                                label { r#for: "login-ident", class: "ox-label", "نام کاربری یا ایمیل" }
                                input { id: "login-ident", class: "ox-input", r#type: "text", value: "{ident}", oninput: move |e| ident.set(e.value()) }
                            }
                            div { class: "ox-field",
                                label { r#for: "login-pass", class: "ox-label", "رمز عبور" }
                                input { id: "login-pass", class: "ox-input", r#type: "password", value: "{pass}", oninput: move |e| pass.set(e.value()) }
                            }
                            button { r#type: "submit", class: "ox-btn", style: "width:100%;padding:12px;", disabled: *busy.read(),
                                if *busy.read() { "در حال ورود..." } else { "ورود به سامانه" }
                            }
                            button {
                                r#type: "button",
                                class: "ox-btn ox-btn-outline",
                                style: "width:100%;padding:10px;",
                                disabled: *busy.read(),
                                onclick: on_passkey_login,
                                if is_fa { "ورود سریع با اثر انگشت / Passkey" } else { "Sign in with Fingerprint / Passkey" }
                            }
                        }
                    }

                    if let Some((ok, msg)) = status.read().as_ref() {
                        p { style: if *ok { "margin-top:14px;color:var(--success);font-size:0.88rem;" } else { "margin-top:14px;color:var(--danger);font-size:0.88rem;" }, "{msg}" }
                    }
                    div { class: "ox-auth-mobile-brand", style: "margin-top:18px;margin-bottom:0;border-bottom:none;padding-bottom:0;",
                        div { style: "display:inline-flex;align-items:center;gap:8px;font-weight:700;",
                            img { src: IMG_LOGO, alt: "Oxide-Tech Logo", style: "width:24px;height:24px;" }
                            span { "اکساید تک" }
                        }
                        Link { to: Route::Home {}, class: "ox-nav-link", if is_fa { "→ صفحه اصلی" } else { "← Home" } }
                    }
                }

                div { style: "display:flex;justify-content:space-between;font-size:0.78rem;color:var(--text-subtle);",
                    span { "حساب‌های کاربری صرفاً توسط مدیر کل ایجاد می‌شوند." }
                    span { class: "ox-mono", "Oxide-OS" }
                }
            }

            div { class: "ox-auth-visual",
                img { src: IMG_AUTH_HERO, alt: "Oxide-Tech Industrial PCB", class: "ox-auth-bg" }
                div { style: "display:flex;align-items:center;justify-content:space-between;",
                    div { style: "display:inline-flex;align-items:center;gap:8px;font-weight:700;",
                        img { src: IMG_LOGO, alt: "Logo", style: "width:26px;height:26px;" }
                        span { "اکساید تک" }
                    }
                    Link { to: Route::Home {}, class: "ox-nav-link", style: "color:var(--text);", if is_fa { "→ بازگشت به صفحه معرفی" } else { "← Back to home" } }
                }
                div {
                    div { style: "color:var(--accent-bright);font-size:0.84rem;font-weight:600;margin-bottom:8px;", "سامانه یکپارچه تولید و مهندسی · تهران / کرج" }
                    h2 { style: "font-size:clamp(1.6rem,2.6vw,2.4rem);line-height:1.3;margin:0 0 12px;max-width:18ch;",
                        "کنترل دقیق خط تولید، انبار و مالی در یک هسته واحد"
                    }
                    p { style: "color:var(--text-muted);font-size:0.9rem;margin:0 0 24px;max-width:46ch;",
                        "دسترسی اختصاصی تیم مهندسی، سرپرستان کارگاه و شرکای OEM با ایزوله‌سازی کامل نقشی."
                    }
                    div { class: "ox-auth-meta",
                        div { div { style: "color:var(--text-subtle);", "هسته داده" } div { style: "font-weight:600;", "SurrealKV بومی" } }
                        div { div { style: "color:var(--text-subtle);", "احراز هویت" } div { style: "font-weight:600;", "Scrypt + RBAC" } }
                        div { div { style: "color:var(--text-subtle);", "کنترل دسترسی" } div { style: "font-weight:600;", "تفکیک نقشی کامل" } }
                    }
                }
            }
        }
    }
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
    ("erp.oxide-tech.com".into(), "https://erp.oxide-tech.com".into())
}
