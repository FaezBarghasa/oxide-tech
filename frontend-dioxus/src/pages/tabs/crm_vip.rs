use crate::api::{api_delete_json, api_get_json, api_patch_json, api_post_json};
use crate::models::{format_irr, Lang};
use crate::pages::tabs::{jarr, ji64, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

#[component]
pub fn CrmV2Tab(token: String, lang: Lang) -> Element {
    let mut data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);
    let mut msg = use_signal(|| Option::<String>::None);

    let mut acc_fa = use_signal(String::new);
    let mut acc_en = use_signal(String::new);
    let mut lead_co = use_signal(String::new);
    let mut lead_ct = use_signal(String::new);

    let mut qt_acc = use_signal(|| "acc-pars".to_string());
    let mut qt_kit = use_signal(|| "OX-PLC-400-IND".to_string());
    let mut qt_qty = use_signal(|| "20".to_string());
    let mut qt_price = use_signal(|| "145000000".to_string());

    let mut smp_acc = use_signal(|| "acc-pars".to_string());
    let mut smp_kit = use_signal(|| "OX-HMI-7-TOUCH".to_string());
    let mut smp_qty = use_signal(|| "2".to_string());

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/crm/v2/overview", Some(&t), lang).await {
                data.set(v);
            }
        });
    });

    let tok_acc = token.clone();
    let on_add_acc = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_acc.clone();
        let fa = acc_fa.read().trim().to_string();
        let en = acc_en.read().trim().to_string();
        if fa.is_empty() && en.is_empty() {
            return;
        }
        spawn(async move {
            let _ = api_post_json(
                "/api/crm/v2/accounts",
                Some(&t),
                &json!({ "nameFa": if fa.is_empty() { en.clone() } else { fa }, "nameEn": if en.is_empty() { "New OEM".into() } else { en } }),
                lang,
            )
            .await;
            acc_fa.set(String::new());
            acc_en.set(String::new());
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_lead = token.clone();
    let on_add_lead = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_lead.clone();
        let co = lead_co.read().trim().to_string();
        let ct = lead_ct.read().trim().to_string();
        if co.is_empty() {
            return;
        }
        spawn(async move {
            let _ = api_post_json("/api/crm/leads", Some(&t), &json!({ "companyName": co, "contactName": ct }), lang).await;
            lead_co.set(String::new());
            lead_ct.set(String::new());
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_qt = token.clone();
    let on_add_quote = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_qt.clone();
        let acc = qt_acc.read().clone();
        let kit = qt_kit.read().clone();
        let qty = qt_qty.read().parse::<i64>().unwrap_or(10);
        let unit = qt_price.read().parse::<i64>().unwrap_or(145_000_000);
        spawn(async move {
            let _ = api_post_json(
                "/api/crm/v2/quotes",
                Some(&t),
                &json!({ "accountId": acc, "kitCode": kit, "qty": qty, "unitPriceIrr": unit }),
                lang,
            )
            .await;
            msg.set(Some(lang.pick("پیش‌فاکتور جدید OEM صادر شد.", "New OEM quote created.").into()));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_smp = token.clone();
    let on_add_sample = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_smp.clone();
        let acc = smp_acc.read().clone();
        let kit = smp_kit.read().clone();
        let qty = smp_qty.read().parse::<i64>().unwrap_or(2);
        spawn(async move {
            let _ = api_post_json(
                "/api/crm/v2/samples",
                Some(&t),
                &json!({ "accountId": acc, "kitCode": kit, "qty": qty }),
                lang,
            )
            .await;
            msg.set(Some(lang.pick("ارسال نمونه مهندسی ثبت شد.", "Engineering sample logged.").into()));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let root = data.read();
    let accounts = jarr(&root, "accounts");
    let quotes = jarr(&root, "quotes");
    let samples = jarr(&root, "samples");
    let leads = jarr(&root, "leads");

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("مدیریت مشتریان صنعتی ۳۶۰ درجه (CRM v2)، نمونه‌ها، پیش‌فاکتورها و سرنخ‌ها", "CRM v2 360° OEM Accounts, Samples, Quotes & Leads Pipeline")} }
                if let Some(m) = msg.read().as_ref() {
                    span { class: "state-ok", style: "font-size: 0.85rem;", "{m}" }
                }
            }

            // Add Factory Account + Add Lead
            div { class: "auto-grid",
                form { onsubmit: on_add_acc, class: "panel", style: "padding: 16px; display: flex; gap: 8px; flex-wrap: wrap;",
                    input { class: "input", style: "flex: 1;", placeholder: lang.pick("نام کارخانه (فارسی)", "Factory Name (FA)"), value: "{acc_fa}", oninput: move |e| acc_fa.set(e.value()) }
                    input { class: "input dir-ltr", style: "flex: 1;", placeholder: "Factory Name (EN)", value: "{acc_en}", oninput: move |e| acc_en.set(e.value()) }
                    button { class: "btn-primary", r#type: "submit", {lang.pick("ثبت کارخانه OEM", "Add OEM Account")} }
                }
                form { onsubmit: on_add_lead, class: "panel", style: "padding: 16px; display: flex; gap: 8px; flex-wrap: wrap;",
                    input { class: "input", style: "flex: 1;", placeholder: lang.pick("شرکت سرنخ جدید", "Lead Company"), value: "{lead_co}", oninput: move |e| lead_co.set(e.value()) }
                    input { class: "input", style: "flex: 1;", placeholder: lang.pick("نام رابط", "Contact Person"), value: "{lead_ct}", oninput: move |e| lead_ct.set(e.value()) }
                    button { class: "btn-ghost", r#type: "submit", {lang.pick("ثبت سرنخ", "Add Lead")} }
                }
            }

            // 360° OEM Accounts Table
            div { class: "panel", style: "padding: 16px;",
                h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("حساب‌های کارخانجات OEM (رادار سفارش مجدد)", "360° Factory Accounts & Reorder Radar")} }
                div { class: "table-wrap",
                    table { class: "data-table",
                        thead { tr { th { "ID" } th { {lang.pick("کارخانه", "Factory")} } th { {lang.pick("سلامت", "Health")} } th { {lang.pick("پتانسیل سالانه", "Annual IRR")} } th { {lang.pick("سیکل سفارش", "Reorder Cycle")} } th { "" } } }
                        tbody {
                            for a in accounts.iter() {
                                {
                                    let aid = jstr(a, "id").to_string();
                                    let tok_o = token.clone();
                                    let cyc = ji64(a, "reorder_cycle_days");
                                    let ago = ji64(a, "last_order_days_ago");
                                    rsx! {
                                        tr { key: "{aid}",
                                            td { class: "mono dir-ltr", "{aid}" }
                                            td { {jstr(a, if lang.is_rtl() { "name_fa" } else { "name_en" })} }
                                            td { class: "mono state-ok", {format!("{}/100", ji64(a, "health_score"))} }
                                            td { class: "mono dir-ltr", {format_irr(ji64(a, "annual_potential_irr"))} }
                                            td { class: "mono", "{ago}d / {cyc}d" }
                                            td {
                                                button {
                                                    class: "btn-ghost",
                                                    style: "padding: 3px 8px; font-size: 0.72rem;",
                                                    onclick: move |_| {
                                                        let t = tok_o.clone();
                                                        let id = aid.clone();
                                                        spawn(async move {
                                                            let _ = api_post_json(&format!("/api/crm/v2/accounts/{}/outreach-todo", id), Some(&t), &json!({}), lang).await;
                                                            msg.set(Some(lang.pick("یادآور پیگیری در لیست کارها ثبت شد.", "Outreach follow-up added to To-Dos.").into()));
                                                        });
                                                    },
                                                    {lang.pick("ثبت پیگیری", "Schedule Outreach")}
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

            // Tiered Quotes + Leads Pipeline + Samples
            div { class: "auto-grid",
                div { class: "panel", style: "padding: 16px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("پیش‌فاکتورها (تبدیل ۱-کلیک به سفارش)", "Tiered Quotes (1-Click Convert to Order)")} }
                    form { onsubmit: on_add_quote, class: "form-grid-4", style: "margin-bottom: 12px;",
                        input { class: "input dir-ltr", placeholder: "Account ID", value: "{qt_acc}", oninput: move |e| qt_acc.set(e.value()) }
                        input { class: "input dir-ltr", placeholder: "Kit Code", value: "{qt_kit}", oninput: move |e| qt_kit.set(e.value()) }
                        input { class: "input dir-ltr", r#type: "number", value: "{qt_qty}", oninput: move |e| qt_qty.set(e.value()) }
                        div { style: "display: flex; gap: 6px;",
                            input { class: "input dir-ltr", r#type: "number", value: "{qt_price}", oninput: move |e| qt_price.set(e.value()) }
                            button { class: "btn-primary", r#type: "submit", "+" }
                        }
                    }
                    for q in quotes.iter() {
                        {
                            let qid = jstr(q, "id").to_string();
                            let st = jstr(q, "status");
                            let tok_cv = token.clone();
                            rsx! {
                                div { key: "{qid}", style: "padding: 8px 0; border-bottom: 1px solid var(--hairline); display: flex; justify-content: space-between; align-items: center; gap: 8px;",
                                    div {
                                        div { class: "mono", style: "font-size: 0.8rem;", {format!("{} · {} x{}", qid, jstr(q, "kit_code"), ji64(q, "qty"))} }
                                        div { class: "mono dir-ltr state-copper", style: "font-size: 0.82rem;", {format!("{} IRR · {}", format_irr(ji64(q, "total_irr")), st)} }
                                    }
                                    if st != "CONVERTED" {
                                        button {
                                            class: "btn-primary",
                                            style: "padding: 4px 8px; font-size: 0.72rem;",
                                            onclick: move |_| {
                                                let t = tok_cv.clone();
                                                let id = qid.clone();
                                                spawn(async move {
                                                    let _ = api_post_json(&format!("/api/crm/v2/quotes/{}/convert-order", id), Some(&t), &json!({}), lang).await;
                                                    msg.set(Some(lang.pick("پیش‌فاکتور به سفارش تولید تبدیل شد.", "Quote converted to Production Order.").into()));
                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                });
                                            },
                                            {lang.pick("تبدیل به سفارش", "Convert")}
                                        }
                                    }
                                }
                            }
                        }
                    }
                    h3 { style: "font-size: 0.95rem; margin: 14px 0 8px;", {lang.pick("نمونه‌های ارسالی (Samples)", "Engineering Samples")} }
                    form { onsubmit: on_add_sample, class: "form-grid-4", style: "margin-bottom: 10px;",
                        input { class: "input dir-ltr", placeholder: "Account ID", value: "{smp_acc}", oninput: move |e| smp_acc.set(e.value()) }
                        input { class: "input dir-ltr", placeholder: "Kit Code", value: "{smp_kit}", oninput: move |e| smp_kit.set(e.value()) }
                        input { class: "input dir-ltr", r#type: "number", value: "{smp_qty}", oninput: move |e| smp_qty.set(e.value()) }
                        button { class: "btn-ghost", r#type: "submit", {lang.pick("ثبت نمونه", "Log Sample")} }
                    }
                    for s in samples.iter() {
                        {
                            let sid = jstr(s, "id").to_string();
                            let tok_s = token.clone();
                            rsx! {
                                div { key: "{sid}", style: "display: flex; justify-content: space-between; padding: 6px 0; font-size: 0.82rem;",
                                    span { class: "mono", {format!("{} x{} · {}", jstr(s, "kit_code"), ji64(s, "qty"), jstr(s, "status"))} }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 2px 6px; font-size: 0.7rem;",
                                        onclick: move |_| {
                                            let t = tok_s.clone();
                                            let id = sid.clone();
                                            spawn(async move {
                                                let _ = api_patch_json(&format!("/api/crm/v2/samples/{}", id), Some(&t), &json!({ "status": "APPROVED" }), lang).await;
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

                div { class: "panel", style: "padding: 16px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("قیف سرنخ‌ها و تبدیل به مشتری VIP", "Leads Pipeline & Graduate to VIP")} }
                    for l in leads.iter() {
                        {
                            let lid = jstr(l, "id").to_string();
                            let st = jstr(l, "stage");
                            let tok_g = token.clone();
                            rsx! {
                                div { key: "{lid}", style: "padding: 8px 0; border-bottom: 1px solid var(--hairline); display: flex; justify-content: space-between; align-items: center; gap: 8px;",
                                    div {
                                        div { style: "font-weight: 600; font-size: 0.88rem;", {jstr(l, "company_name")} }
                                        div { class: "mono", style: "font-size: 0.76rem; color: var(--ink-muted);", {format!("{} · {}", jstr(l, "contact_name"), st)} }
                                    }
                                    if st != "WON" {
                                        button {
                                            class: "btn-primary",
                                            style: "padding: 4px 8px; font-size: 0.72rem;",
                                            onclick: move |_| {
                                                let t = tok_g.clone();
                                                let id = lid.clone();
                                                spawn(async move {
                                                    let _ = api_post_json(&format!("/api/crm/leads/{}/graduate", id), Some(&t), &json!({}), lang).await;
                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                });
                                            },
                                            {lang.pick("ارتقا به VIP", "Graduate")}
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
pub fn VipPortalTab(token: String, lang: Lang) -> Element {
    let mut data = use_signal(|| Value::Null);
    let mut orders_data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);
    let mut msg = use_signal(|| Option::<String>::None);

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/vip/portal", Some(&t), lang).await {
                data.set(v);
            }
            if let Ok(v) = api_get_json("/api/vip/orders", Some(&t), lang).await {
                orders_data.set(v);
            }
        });
    });

    let root = data.read();
    let kits = jarr(&root, "kits");
    let cart = jarr(&root, "cart");
    let orders_dedicated = jarr(&orders_data.read(), "orders");
    let orders = if orders_dedicated.is_empty() {
        jarr(&root, "orders")
    } else {
        orders_dedicated
    };
    let tok_chk = token.clone();

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("پورتال مشتریان ویژه (VIP OEM) و سبد خرید B2B", "VIP OEM Self-Service Catalog & B2B Cart")} }
                if let Some(m) = msg.read().as_ref() {
                    span { class: "state-ok", style: "font-size: 0.85rem;", "{m}" }
                }
            }

            // Hardware Kit Catalog Grid
            div { class: "hairline-grid", style: "grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));",
                for k in kits.iter() {
                    {
                        let kid = jstr(k, "id").to_string();
                        let kcode = jstr(k, "code").to_string();
                        let price = ji64(k, "sale_price_irr");
                        let tok_add = token.clone();
                        rsx! {
                            div { key: "{kid}", class: "hairline-cell", style: "display: flex; flex-direction: column; justify-content: space-between; gap: 10px;",
                                div {
                                    div { class: "mono dir-ltr", style: "font-size: 0.78rem; color: var(--ink-muted);", "{kcode}" }
                                    h3 { style: "margin-top: 6px; font-size: 0.98rem;", {jstr(k, if lang.is_rtl() { "name_fa" } else { "name_en" })} }
                                    div { class: "mono dir-ltr state-copper", style: "margin-top: 8px; font-weight: 600;", "{format_irr(price)} IRR" }
                                }
                                button {
                                    class: "btn-primary",
                                    style: "padding: 6px 10px; font-size: 0.8rem;",
                                    onclick: move |_| {
                                        let t = tok_add.clone();
                                        let id = kid.clone();
                                        let c = kcode.clone();
                                        spawn(async move {
                                            let _ = api_post_json("/api/vip/cart", Some(&t), &json!({ "kitId": id, "kitCode": c, "qty": 5, "unitPriceIrr": price }), lang).await;
                                            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                        });
                                    },
                                    {lang.pick("افزودن ۵ عدد به سبد", "Add 5x to B2B Cart")}
                                }
                            }
                        }
                    }
                }
            }

            // Cart & Past Orders
            div { class: "auto-grid",
                div { class: "panel", style: "padding: 16px;",
                    div { style: "display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;",
                        h3 { style: "font-size: 1rem;", {lang.pick("سبد خرید فعلی", "Active B2B Cart")} }
                        if !cart.is_empty() {
                            button {
                                class: "btn-primary",
                                style: "padding: 5px 12px; font-size: 0.78rem;",
                                onclick: move |_| {
                                    let t = tok_chk.clone();
                                    spawn(async move {
                                        let _ = api_post_json("/api/vip/cart/checkout", Some(&t), &json!({}), lang).await;
                                        msg.set(Some(lang.pick("سفارش‌های سبد خرید با موفقیت نهایی شد.", "B2B cart checked out into production orders.").into()));
                                        { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                    });
                                },
                                {lang.pick("ثبت نهایی سفارش", "Checkout Cart")}
                            }
                        }
                    }
                    if cart.is_empty() {
                        p { style: "color: var(--ink-muted); font-size: 0.85rem;", {lang.pick("سبد خرید خالی است.", "Your B2B cart is empty.")} }
                    }
                    for c in cart.iter() {
                        {
                            let cid = jstr(c, "id").to_string();
                            let tok_rm = token.clone();
                            rsx! {
                                div { key: "{cid}", style: "display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--hairline);",
                                    span { class: "mono", {format!("{} x{}", jstr(c, "kit_code"), ji64(c, "qty"))} }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 2px 6px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_rm.clone();
                                            let id = cid.clone();
                                            spawn(async move {
                                                let _ = api_delete_json(&format!("/api/vip/cart/{}", id), Some(&t), lang).await;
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

                div { class: "panel", style: "padding: 16px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("سفارش‌های قبلی (سفارش مجدد ۱-کلیک)", "Order History (1-Click Reorder)")} }
                    for o in orders.iter() {
                        {
                            let oid = jstr(o, "id").to_string();
                            let tok_ro = token.clone();
                            rsx! {
                                div { key: "{oid}", style: "display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--hairline);",
                                    div {
                                        div { class: "mono", style: "font-size: 0.8rem;", {format!("{} · {} x{}", oid, jstr(o, "kit_name"), ji64(o, "qty"))} }
                                        div { class: "mono", style: "font-size: 0.76rem; color: var(--ink-muted);", {jstr(o, "status")} }
                                    }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 4px 8px; font-size: 0.74rem;",
                                        onclick: move |_| {
                                            let t = tok_ro.clone();
                                            let id = oid.clone();
                                            spawn(async move {
                                                let _ = api_post_json(&format!("/api/vip/orders/{}/reorder", id), Some(&t), &json!({}), lang).await;
                                                msg.set(Some(lang.pick("سفارش مجدد ثبت شد.", "1-Click reorder submitted.").into()));
                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                            });
                                        },
                                        {lang.pick("سفارش مجدد", "Reorder")}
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
