use crate::api::{
    api_delete_json, api_get_json, api_patch_json, api_post_json, fetch_crc_margin_analysis,
    mark_sayadi_check_bounced,
};
use crate::models::{format_irr, Lang};
use crate::pages::tabs::{jarr, jf64, ji64, jstr};
use dioxus::prelude::*;
use serde_json::{json, Value};

#[component]
pub fn PricingTab(token: String, lang: Lang) -> Element {
    let mut data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);
    let mut eval_part = use_signal(|| "IC-STM32H743VIT6".to_string());
    let mut eval_qty = use_signal(|| "50".to_string());
    let mut eval_buy = use_signal(|| "7800000".to_string());
    let mut eval_res = use_signal(|| Option::<String>::None);

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/pricing/overview", Some(&t), lang).await {
                data.set(v);
            }
        });
    });

    let tok_eval = token.clone();
    let on_eval = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_eval.clone();
        let pc = eval_part.read().clone();
        let q = eval_qty.read().parse::<i64>().unwrap_or(50);
        let b = eval_buy.read().parse::<i64>().unwrap_or(7_800_000);
        spawn(async move {
            match api_post_json(
                "/api/pricing/purchase-evaluate",
                Some(&t),
                &json!({ "partCode": pc, "qty": q, "buyUnitIrr": b, "applyCascadeLive": true }),
                lang,
            )
            .await
            {
                Ok(v) => {
                    let ev_obj = v.get("evaluation").cloned().unwrap_or(Value::Null);
                    eval_res.set(Some(format!(
                        "Rule: {} | Margin GL 4300: {} IRR | New Ref: {} IRR",
                        jstr(&ev_obj, "rule"),
                        format_irr(ji64(&ev_obj, "procurementMarginIrr")),
                        format_irr(ji64(&ev_obj, "newReferencePriceIrr")),
                    )));
                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                }
                Err(e) => eval_res.set(Some(e)),
            }
        });
    };

    let root = data.read();
    let indices = jarr(&root, "indices");
    let suggested = jarr(&root, "suggestedKits");

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            h2 { style: "font-size: 1.25rem;", {lang.pick("موتور قیمت‌گذاری نامتقارن (قوانین #۱ و #۳) و شاخص‌های کلان", "Asymmetric Pricing Engine (Rules #1 & #3) & Macro Indices")} }

            // Macro Indices Strip
            div { class: "hairline-grid", style: "grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));",
                for idx in indices.iter() {
                    {
                        let code = jstr(idx, "code").to_string();
                        let curr = jf64(idx, "current_value");
                        let tok_u = token.clone();
                        rsx! {
                            div { key: "{code}", class: "hairline-cell",
                                div { class: "meta-line", {jstr(idx, if lang.is_rtl() { "name_fa" } else { "name_en" })} }
                                div { class: "mono", style: "margin-top: 6px; font-size: 1.05rem; font-weight: 600;", {format!("{:.0} {}", curr, jstr(idx, "unit"))} }
                                button {
                                    class: "btn-ghost",
                                    style: "margin-top: 8px; padding: 3px 8px; font-size: 0.72rem;",
                                    onclick: move |_| {
                                        let t = tok_u.clone();
                                        let c = code.clone();
                                        let bumped = (curr * 1.02).round();
                                        spawn(async move {
                                            let _ = api_patch_json(&format!("/api/pricing/indices/{}", c), Some(&t), &json!({ "currentValue": bumped }), lang).await;
                                            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                        });
                                    },
                                    "+2% Re-Index"
                                }
                            }
                        }
                    }
                }
            }

            // Asymmetric Purchase Evaluator
            form { onsubmit: on_eval, class: "panel", style: "padding: 16px; display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; align-items: end;",
                div {
                    label { class: "field-label", {lang.pick("کد قطعه", "Part Code")} }
                    input { class: "input dir-ltr", value: "{eval_part}", oninput: move |e| eval_part.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("تعداد خرید", "Buy Qty")} }
                    input { class: "input dir-ltr", r#type: "number", value: "{eval_qty}", oninput: move |e| eval_qty.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("قیمت خرید واحد (ریال)", "Buy Unit (IRR)")} }
                    input { class: "input dir-ltr", r#type: "number", value: "{eval_buy}", oninput: move |e| eval_buy.set(e.value()) }
                }
                button { class: "btn-primary", r#type: "submit", {lang.pick("ارزیابی و ثبت خودکار GL 4300", "Evaluate Rules #1 / #3")} }
                if let Some(r) = eval_res.read().as_ref() {
                    div { style: "grid-column: 1 / -1; font-size: 0.86rem;", class: "mono state-copper", "{r}" }
                }
            }

            // Dynamic Suggested Kit Pricing
            div { class: "panel", style: "padding: 16px;",
                h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("قیمت پیشنهادی پویا با حاشیه تورم +۱۵٪", "Dynamic CRC +15% Suggested Kit Prices")} }
                div { class: "table-wrap",
                    table { class: "data-table",
                    thead { tr { th { "Code" } th { {lang.pick("نام کیت", "Kit")} } th { {lang.pick("بهای پایه", "Base IRR")} } th { {lang.pick("فروش فعلی", "Current Sale")} } th { {lang.pick("پیشنهادی پویا", "Dynamic Suggested")} } } }
                    tbody {
                        for k in suggested.iter() {
                            {
                                let dyn_p = k.get("dynamicSuggested").cloned().unwrap_or(Value::Null);
                                rsx! {
                                    tr {
                                        td { class: "mono dir-ltr", {jstr(k, "code")} }
                                        td { {jstr(k, if lang.is_rtl() { "nameFa" } else { "nameEn" })} }
                                        td { class: "mono dir-ltr", {format_irr(ji64(k, "baseCostIrr"))} }
                                        td { class: "mono dir-ltr", {format_irr(ji64(k, "currentSalePriceIrr"))} }
                                        td { class: "mono dir-ltr state-copper", {format_irr(ji64(&dyn_p, "suggestedPriceIrr"))} }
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
pub fn AccountingV2Tab(token: String, lang: Lang) -> Element {
    let mut data = use_signal(|| Value::Null);
    let mut v1_data = use_signal(|| Value::Null);
    let mut crc_data = use_signal(|| Value::Null);
    let mut reload_tick = use_signal(|| 0u32);
    let mut msg = use_signal(|| Option::<String>::None);

    // Journal form
    let mut je_memo = use_signal(|| "Vendor PCB Settlement".to_string());
    let mut je_dr = use_signal(|| "5010".to_string());
    let mut je_cr = use_signal(|| "1010".to_string());
    let mut je_amt = use_signal(|| "25000000".to_string());

    // Sayadi check form
    let mut chk_sayadi = use_signal(|| "5192837465019283".to_string());
    let mut chk_party = use_signal(|| "پارس ماشین‌سازی صنعتی".to_string());
    let mut chk_amt = use_signal(|| "500000000".to_string());
    let mut chk_due = use_signal(|| "1405-03-15".to_string());

    // Fiscal lock form
    let mut lock_period = use_signal(|| "1404-12".to_string());

    // Employee Salary Advance form
    let mut adv_emp = use_signal(|| "رضا رضایی".to_string());
    let mut adv_amt = use_signal(|| "30000000".to_string());
    let mut adv_note = use_signal(|| "مساعده ماهانه کارگاه".to_string());

    // Custom GL Account form
    let mut coa_code = use_signal(|| "5250".to_string());
    let mut coa_name = use_signal(String::new);
    let mut coa_type = use_signal(|| "EXPENSE".to_string());

    let tok_load = token.clone();
    use_effect(move || {
        let _ = *reload_tick.read();
        let t = tok_load.clone();
        spawn(async move {
            if let Ok(v) = api_get_json("/api/accounting/v2/overview", Some(&t), lang).await {
                data.set(v);
            }
            if let Ok(v) = api_get_json("/api/accounting/overview", Some(&t), lang).await {
                v1_data.set(v);
            }
            if let Ok(v) = fetch_crc_margin_analysis(&t, lang).await {
                crc_data.set(v);
            }
        });
    });

    let tok_je = token.clone();
    let on_post_je = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_je.clone();
        let memo = je_memo.read().clone();
        let dr = je_dr.read().clone();
        let cr = je_cr.read().clone();
        let amt = je_amt.read().parse::<i64>().unwrap_or(0);
        spawn(async move {
            match api_post_json(
                "/api/accounting/journals",
                Some(&t),
                &json!({
                    "voucherType": "GENERAL",
                    "memo": memo,
                    "lines": [
                        { "accountCode": dr, "debitIrr": amt, "creditIrr": 0 },
                        { "accountCode": cr, "debitIrr": 0, "creditIrr": amt }
                    ]
                }),
                lang,
            )
            .await
            {
                Ok(_) => {
                    msg.set(Some(lang.pick("سند تراز دوطرفه ثبت شد.", "Balanced double-entry journal posted.").into()));
                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                }
                Err(e) => msg.set(Some(e)),
            }
        });
    };

    let tok_chk = token.clone();
    let on_add_check = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_chk.clone();
        let sid = chk_sayadi.read().clone();
        let pn = chk_party.read().clone();
        let amt = chk_amt.read().parse::<i64>().unwrap_or(0);
        let due = chk_due.read().clone();
        spawn(async move {
            let _ = api_post_json(
                "/api/accounting/v2/checks",
                Some(&t),
                &json!({ "sayadiId": sid, "direction": "RECEIVABLE", "partyName": pn, "bankName": "بانک ملت", "amountIrr": amt, "dueDate": due }),
                lang,
            )
            .await;
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_lock = token.clone();
    let on_lock = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_lock.clone();
        let pk = lock_period.read().clone();
        spawn(async move {
            let _ = api_post_json("/api/accounting/v2/periods/lock", Some(&t), &json!({ "periodKey": pk }), lang).await;
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_adv = token.clone();
    let on_add_advance = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_adv.clone();
        let emp = adv_emp.read().clone();
        let amt = adv_amt.read().parse::<i64>().unwrap_or(0);
        let nt = adv_note.read().clone();
        if emp.trim().is_empty() || amt <= 0 {
            return;
        }
        spawn(async move {
            let _ = api_post_json(
                "/api/accounting/advance",
                Some(&t),
                &json!({ "employeeName": emp, "amountIrr": amt, "note": nt }),
                lang,
            )
            .await;
            msg.set(Some(lang.pick("مساعده حقوق ثبت شد.", "Salary advance recorded.").into()));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let tok_coa = token.clone();
    let on_add_coa = move |ev: FormEvent| {
        ev.prevent_default();
        let t = tok_coa.clone();
        let code = coa_code.read().trim().to_string();
        let name = coa_name.read().trim().to_string();
        let acct_type = coa_type.read().clone();
        if code.is_empty() || name.is_empty() {
            return;
        }
        spawn(async move {
            let _ = api_post_json(
                "/api/accounting/v2/accounts",
                Some(&t),
                &json!({ "code": code, "nameFa": name, "nameEn": name, "accountType": acct_type }),
                lang,
            )
            .await;
            coa_name.set(String::new());
            msg.set(Some(lang.pick("کد حساب جدید به کدینگ اضافه شد.", "Custom GL account added to CoA.").into()));
            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
        });
    };

    let root = data.read();
    let summary = root.get("summary").cloned().unwrap_or(Value::Null);
    let wallets = jarr(&root, "wallets");
    let checks = jarr(&root, "checks");
    let locks = jarr(&root, "fiscalLocks");
    let accounts = jarr(&root, "accounts");
    let v1_root = v1_data.read();
    let invoices = jarr(&v1_root, "invoices");

    rsx! {
        div { style: "display: flex; flex-direction: column; gap: 20px;",
            div { style: "display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;",
                h2 { style: "font-size: 1.25rem;", {lang.pick("حسابداری دوطرفه v2، فاکتورها، مساعده، چک صیادی و قفل دوره مالی", "Double-Entry Accounting v2, Invoices, Advances, Sayadi Checks & Fiscal Locks")} }
                if let Some(m) = msg.read().as_ref() {
                    span { class: "state-ok", style: "font-size: 0.85rem;", "{m}" }
                }
            }

            // Summary KPIs
            div { class: "hairline-grid", style: "grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));",
                div { class: "hairline-cell",
                    div { class: "meta-line", {lang.pick("موجودی نقد و بانک", "Liquid Bank & Petty Cash")} }
                    div { class: "mono state-ok", style: "margin-top: 6px; font-size: 1.1rem; font-weight: 600;", {format!("{} IRR", format_irr(ji64(&summary, "totalCashIrr")))} }
                }
                div { class: "hairline-cell",
                    div { class: "meta-line", {lang.pick("چک‌های صیادی دریافتنی", "Receivable Sayadi Checks")} }
                    div { class: "mono state-copper", style: "margin-top: 6px; font-size: 1.1rem; font-weight: 600;", {format!("{} IRR", format_irr(ji64(&summary, "receivableChecksIrr")))} }
                }
                div { class: "hairline-cell",
                    div { class: "meta-line", {lang.pick("دوره‌های مالی قفل‌شده", "Locked Fiscal Periods")} }
                    div { class: "mono", style: "margin-top: 6px; font-size: 1.1rem; font-weight: 600;", {format!("{}", ji64(&summary, "lockedPeriodsCount"))} }
                }
                div { class: "hairline-cell",
                    div { class: "meta-line", {lang.pick("حاشیه سود واقعی جایگزینی (CRC)", "CRC Real Replacement Margin")} }
                    div { class: "mono state-copper", style: "margin-top: 6px; font-size: 1.1rem; font-weight: 600;", {format!("{} IRR", format_irr(ji64(&crc_data.read(), "crcRealProfitIrr")))} }
                    div { class: "meta-line", style: "margin-top: 4px; font-size: 0.74rem;",
                        {format!("Book: {} · Erosion: {}", format_irr(ji64(&crc_data.read(), "historicalProfitIrr")), format_irr(ji64(&crc_data.read(), "inflationErosionIrr")))}
                    }
                }
            }

            // Balanced Journal Entry Poster
            form { onsubmit: on_post_je, class: "panel form-grid-5", style: "padding: 16px;",
                div {
                    label { class: "field-label", {lang.pick("شرح سند", "Journal Memo")} }
                    input { class: "input", value: "{je_memo}", oninput: move |e| je_memo.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("کد بدهکار", "Debit GL")} }
                    input { class: "input dir-ltr", value: "{je_dr}", oninput: move |e| je_dr.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("کد بستانکار", "Credit GL")} }
                    input { class: "input dir-ltr", value: "{je_cr}", oninput: move |e| je_cr.set(e.value()) }
                }
                div {
                    label { class: "field-label", {lang.pick("مبلغ (ریال)", "Amount IRR")} }
                    input { class: "input dir-ltr", r#type: "number", value: "{je_amt}", oninput: move |e| je_amt.set(e.value()) }
                }
                button { class: "btn-primary", r#type: "submit", {lang.pick("ثبت سند", "Post Journal")} }
            }

            // Invoices Settlement + Employee Salary Advance
            div { class: "auto-grid",
                div { class: "panel", style: "padding: 16px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("فاکتورهای فروش و تسویه (Invoices)", "Sales Invoices & Settlement")} }
                    div { class: "table-wrap",
                        table { class: "data-table",
                            thead { tr { th { "Invoice" } th { {lang.pick("مشتری", "Client")} } th { {lang.pick("مبلغ", "IRR")} } th { "Status" } th { "" } } }
                            tbody {
                                for inv in invoices.iter().take(8) {
                                    {
                                        let iid = jstr(inv, "id").to_string();
                                        let st = jstr(inv, "status");
                                        let tok_pay = token.clone();
                                        rsx! {
                                            tr { key: "{iid}",
                                                td { class: "mono dir-ltr", "{iid}" }
                                                td { {jstr(inv, "customer_name")} }
                                                td { class: "mono dir-ltr", {format_irr(ji64(inv, "amount_irr"))} }
                                                td { class: if st == "PAID" { "mono state-ok" } else { "mono state-copper" }, "{st}" }
                                                td {
                                                    if st != "PAID" {
                                                        button {
                                                            class: "btn-ghost",
                                                            style: "padding: 2px 8px; font-size: 0.72rem;",
                                                            onclick: move |_| {
                                                                let t = tok_pay.clone();
                                                                let id = iid.clone();
                                                                spawn(async move {
                                                                    let _ = api_patch_json(&format!("/api/invoices/{}/pay", id), Some(&t), &json!({}), lang).await;
                                                                    msg.set(Some(lang.pick("فاکتور با موفقیت تسویه شد.", "Invoice marked as PAID.").into()));
                                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                                });
                                                            },
                                                            {lang.pick("تسویه", "Mark Paid")}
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

                div { class: "panel", style: "padding: 16px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("پرداخت مساعده پرسنل", "Employee Salary Advance")} }
                    form { onsubmit: on_add_advance, class: "form-grid-2",
                        input { class: "input", placeholder: lang.pick("نام پرسنل", "Employee Name"), value: "{adv_emp}", oninput: move |e| adv_emp.set(e.value()) }
                        input { class: "input dir-ltr", r#type: "number", placeholder: "Amount IRR", value: "{adv_amt}", oninput: move |e| adv_amt.set(e.value()) }
                        input { class: "input", placeholder: lang.pick("توضیحات", "Note"), value: "{adv_note}", oninput: move |e| adv_note.set(e.value()) }
                        button { class: "btn-primary", r#type: "submit", {lang.pick("ثبت مساعده", "Record Advance")} }
                    }
                }
            }

            // Wallets & Sayadi Checks
            div { class: "auto-grid",
                div { class: "panel", style: "padding: 16px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("حساب‌های بانکی و تنخواه", "Bank & Petty Cash Wallets")} }
                    for w in wallets.iter() {
                        div { style: "padding: 10px 0; border-bottom: 1px solid var(--hairline); display: flex; justify-content: space-between; align-items: center;",
                            div {
                                div { style: "font-weight: 600;", {jstr(w, if lang.is_rtl() { "name_fa" } else { "name_en" })} }
                                div { class: "mono dir-ltr", style: "font-size: 0.76rem; color: var(--ink-muted);", {format!("{} · GL {}", jstr(w, "wallet_type"), jstr(w, "account_code"))} }
                            }
                            div { class: "mono dir-ltr state-ok", {format!("{} IRR", format_irr(ji64(w, "balance_irr")))} }
                        }
                    }

                    h3 { style: "font-size: 1rem; margin: 16px 0 8px;", {lang.pick("قفل دوره مالی", "Fiscal Period Locks")} }
                    form { onsubmit: on_lock, style: "display: flex; gap: 8px;",
                        input { class: "input dir-ltr", value: "{lock_period}", oninput: move |e| lock_period.set(e.value()) }
                        button { class: "btn-ghost", r#type: "submit", {lang.pick("قفل دوره", "Lock Period")} }
                    }
                    for lk in locks.iter() {
                        {
                            let pk = jstr(lk, "period_key").to_string();
                            let tok_ul = token.clone();
                            rsx! {
                                div { style: "margin-top: 8px; display: flex; justify-content: space-between; align-items: center;",
                                    span { class: "mono", "LOCKED: {pk}" }
                                    button {
                                        class: "btn-ghost",
                                        style: "padding: 2px 8px; font-size: 0.72rem;",
                                        onclick: move |_| {
                                            let t = tok_ul.clone();
                                            let key = pk.clone();
                                            spawn(async move {
                                                let _ = api_delete_json(&format!("/api/accounting/v2/periods/{}", key), Some(&t), lang).await;
                                                { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                            });
                                        },
                                        {lang.pick("بازکردن", "Unlock")}
                                    }
                                }
                            }
                        }
                    }
                }

                div { class: "panel", style: "padding: 16px;",
                    h3 { style: "font-size: 1rem; margin-bottom: 10px;", {lang.pick("مدیریت چک‌های صیادی", "Sayadi Checks Registry")} }
                    form { onsubmit: on_add_check, class: "form-grid-2", style: "margin-bottom: 12px;",
                        input { class: "input dir-ltr", placeholder: "16-Digit Sayadi ID", value: "{chk_sayadi}", oninput: move |e| chk_sayadi.set(e.value()) }
                        input { class: "input", placeholder: lang.pick("طرف حساب", "Party"), value: "{chk_party}", oninput: move |e| chk_party.set(e.value()) }
                        input { class: "input dir-ltr", r#type: "number", value: "{chk_amt}", oninput: move |e| chk_amt.set(e.value()) }
                        div { style: "display: flex; gap: 6px;",
                            input { class: "input dir-ltr", value: "{chk_due}", oninput: move |e| chk_due.set(e.value()) }
                            button { class: "btn-primary", r#type: "submit", {lang.pick("ثبت چک", "Add")} }
                        }
                    }
                    div { class: "table-wrap",
                        table { class: "data-table",
                        thead { tr { th { "Sayadi ID" } th { {lang.pick("طرف حساب", "Party")} } th { {lang.pick("مبلغ", "IRR")} } th { "Status" } th { "" } } }
                        tbody {
                            for c in checks.iter() {
                                {
                                    let cid = jstr(c, "id").to_string();
                                    let tok_c = token.clone();
                                    rsx! {
                                        tr { key: "{cid}",
                                            td { class: "mono dir-ltr", {jstr(c, "sayadi_id")} }
                                            td { {jstr(c, "party_name")} }
                                            td { class: "mono dir-ltr", {format_irr(ji64(c, "amount_irr"))} }
                                            td { class: "mono", {jstr(c, "status")} }
                                            td { style: "display: flex; gap: 6px;",
                                                {
                                                    let cid_b = cid.clone();
                                                    let tok_b = token.clone();
                                                    rsx! {
                                                        button {
                                                            class: "btn-ghost",
                                                            style: "padding: 2px 6px; font-size: 0.72rem;",
                                                            onclick: move |_| {
                                                                let t = tok_c.clone();
                                                                let id = cid.clone();
                                                                spawn(async move {
                                                                    let _ = api_patch_json(&format!("/api/accounting/v2/checks/{}/status", id), Some(&t), &json!({ "status": "CLEARED" }), lang).await;
                                                                    { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                                });
                                                            },
                                                            {lang.pick("پاس شد", "Clear")}
                                                        }
                                                        button {
                                                            class: "btn-ghost",
                                                            style: "padding: 2px 6px; font-size: 0.72rem; color: var(--crimson);",
                                                            onclick: move |_| {
                                                                let t = tok_b.clone();
                                                                let id = cid_b.clone();
                                                                spawn(async move {
                                                                    match mark_sayadi_check_bounced(&t, &id, "Insufficient funds / برگشتی بانکی", lang).await {
                                                                        Ok(_) => {
                                                                            msg.set(Some(lang.pick("چک برگشت خورد و سند معکوس حسابداری (DR 1100 / CR 1110) ثبت شد.", "Sayadi check bounced with atomic GL reversal.").into()));
                                                                            { let next = *reload_tick.read() + 1; reload_tick.set(next); }
                                                                        }
                                                                        Err(e) => msg.set(Some(e)),
                                                                    }
                                                                });
                                                            },
                                                            {lang.pick("برگشتی (GL)", "Bounce")}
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

            // Chart of Accounts Reference + Custom GL Creator
            div { class: "panel", style: "padding: 16px; display: flex; flex-direction: column; gap: 12px;",
                h3 { style: "font-size: 0.98rem;", {lang.pick("کدینگ حساب‌ها (Chart of Accounts)", "Chart of Accounts (CoA)")} }
                form { onsubmit: on_add_coa, class: "form-grid-4",
                    input { class: "input dir-ltr", placeholder: "GL Code", value: "{coa_code}", oninput: move |e| coa_code.set(e.value()) }
                    input { class: "input", placeholder: lang.pick("نام حساب جدید", "New GL Account Name"), value: "{coa_name}", oninput: move |e| coa_name.set(e.value()) }
                    select { class: "select", value: "{coa_type}", onchange: move |e| coa_type.set(e.value()),
                        option { value: "ASSET", "ASSET" }
                        option { value: "LIABILITY", "LIABILITY" }
                        option { value: "EQUITY", "EQUITY" }
                        option { value: "REVENUE", "REVENUE" }
                        option { value: "EXPENSE", "EXPENSE" }
                    }
                    button { class: "btn-ghost", r#type: "submit", {lang.pick("افزودن کد حساب", "Add GL Account")} }
                }
                div { style: "display: flex; flex-wrap: wrap; gap: 10px;",
                    for a in accounts.iter() {
                        div { style: "padding: 6px 10px; border: 1px solid var(--hairline); border-radius: 6px; font-size: 0.8rem;",
                            span { class: "mono state-copper", {format!("{} ", jstr(a, "code"))} }
                            span { {format!("{} ({})", jstr(a, if lang.is_rtl() { "name_fa" } else { "name_en" }), jstr(a, "account_type"))} }
                        }
                    }
                }
            }
        }
    }
}
