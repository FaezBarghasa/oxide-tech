use crate::api::{api_delete_json, api_get_json, api_patch_json, api_post_json};
use crate::models::{format_irr, Lang};
use crate::pages::tabs::{jarr, jbool, jf64, ji64, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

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
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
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
                                        div { style: "font-size: 0.85rem;", {jstr(e, if lang.is_rtl() { "title_fa" } else { "title_en" })} }
                                    }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 2px 6px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_dl.clone();
                                            let id = eid.clone();
                                            spawn(async move {
                                                let _ = api_delete_json(&format!("/api/cms/entries/{}", id), Some(&t), lang).await;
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

