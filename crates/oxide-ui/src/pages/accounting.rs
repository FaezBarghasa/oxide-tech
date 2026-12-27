use crate::components::charts::{BarChart, ChartDatum, DonutChart};
use crate::components::drawer::SlideDrawer;
use crate::components::live_tickers::{InsightModal, analyze_margin_health};
use crate::server_fns::{
    export_accounts_csv_action, export_sayadi_checks_csv_action, get_accounting_overview_action,
    post_simple_voucher_action, transition_sayadi_check_action,
};
use crate::{AppState, AuthRequiredCard, Route, WorkspaceChrome};
use dioxus::prelude::*;
use oxide_core::money::{CurrencyDisplay, format_money};

#[component]
pub fn Accounting() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();
    let mut use_toman = use_signal(|| false);
    let mut insight_open = use_signal(|| false);
    let mut print_drawer_open = use_signal(|| false);
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);
    let mut v_desc = use_signal(String::new);
    let mut v_period = use_signal(|| "1405-02".to_string());
    let mut v_dr = use_signal(|| "1010".to_string());
    let mut v_cr = use_signal(|| "4000".to_string());
    let mut v_amt = use_signal(|| "1000000".to_string());
    let mut v_party = use_signal(String::new);

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "حسابداری دوبل و چک صیادی"
            } else {
                "Accounting v2 & Sayadi Checks"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let mut overview = use_server_future(get_accounting_overview_action)?;
            let disp = if *use_toman.read() {
                CurrencyDisplay::Toman
            } else {
                CurrencyDisplay::Irr
            };
            rsx! {
                div { style: "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;",
                    div {
                        h1 { style: "margin:0 0 6px;font-size:1.65rem;", if is_fa { "حسابداری دوبل و چک صیادی" } else { "Accounting v2 & Sayadi Checks" } }
                        p { style: "margin:0;color:var(--text-muted);", if is_fa { "تراز آزمایشی صحیح، سود تاریخی در برابر حاشیه واقعی CRC و مدیریت چک صیادی." } else { "Integer double-entry GL, Historical Profit vs CRC Real Margin, and Sayadi checks." } }
                    }
                    div { style: "display:flex;gap:8px;flex-wrap:wrap;",
                        button {
                            class: "ox-btn", r#type: "button",
                            onclick: move |_| print_drawer_open.set(true),
                            if is_fa { "چاپ صورت‌حساب" } else { "Print Statement" }
                        }
                        button {
                            class: "ox-btn", r#type: "button",
                            onclick: move |_| {
                                spawn(async move {
                                    match export_accounts_csv_action().await {
                                        Ok(c) => match crate::browser_bridge::trigger_csv_download(&c.filename, &c.content_utf8_bom) {
                                            Ok(()) => feedback.set(Some((true, format!("Downloaded {} ({} rows)", c.filename, c.row_count)))),
                                            Err(e) => feedback.set(Some((false, e))),
                                        },
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "خروجی CSV حساب‌ها" } else { "Export COA CSV" }
                        }
                        button {
                            class: "ox-btn", r#type: "button",
                            onclick: move |_| {
                                spawn(async move {
                                    match export_sayadi_checks_csv_action().await {
                                        Ok(c) => match crate::browser_bridge::trigger_csv_download(&c.filename, &c.content_utf8_bom) {
                                            Ok(()) => feedback.set(Some((true, format!("Downloaded {} ({} rows)", c.filename, c.row_count)))),
                                            Err(e) => feedback.set(Some((false, e))),
                                        },
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "خروجی CSV صیادی" } else { "Export Sayadi CSV" }
                        }
                        button {
                            class: "ox-btn ox-btn-primary", r#type: "button",
                            onclick: move |_| insight_open.set(true),
                            if is_fa { "تحلیل هوشمند سودآوری" } else { "Margin Insight" }
                        }
                        button {
                            class: "ox-btn", r#type: "button",
                            onclick: move |_| {
                                let cur = *use_toman.read();
                                use_toman.set(!cur);
                            },
                            if *use_toman.read() {
                                if is_fa { "نمایش: تومان" } else { "Display: Toman" }
                            } else if is_fa {
                                "نمایش: ریال"
                            } else {
                                "Display: IRR"
                            }
                        }
                    }
                }
                if let Some((ok, msg)) = feedback.read().as_ref() {
                    div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
                }
                div { class: "ox-card", style: "margin-bottom:16px;",
                    h3 { style: "margin:0 0 12px;", if is_fa { "ثبت سند دوبل دستی (ریال صحیح)" } else { "Post Balanced Manual Voucher (Integer IRR)" } }
                    div { class: "ox-grid-auto", style: "gap:10px;",
                        div { class: "ox-field",
                            label { r#for: "v-desc", class: "ox-label", if is_fa { "شرح سند" } else { "Description" } }
                            input { id: "v-desc", class: "ox-input", value: "{v_desc}", oninput: move |e| v_desc.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "v-dr", class: "ox-label", if is_fa { "کد بدهکار" } else { "Debit GL" } }
                            input { id: "v-dr", class: "ox-input", value: "{v_dr}", oninput: move |e| v_dr.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "v-cr", class: "ox-label", if is_fa { "کد بستانکار" } else { "Credit GL" } }
                            input { id: "v-cr", class: "ox-input", value: "{v_cr}", oninput: move |e| v_cr.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "v-amt", class: "ox-label", if is_fa { "مبلغ (ریال)" } else { "Amount (IRR)" } }
                            input { id: "v-amt", class: "ox-input", r#type: "number", value: "{v_amt}", oninput: move |e| v_amt.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "v-party", class: "ox-label", if is_fa { "طرف حساب" } else { "Party" } }
                            input { id: "v-party", class: "ox-input", value: "{v_party}", oninput: move |e| v_party.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "v-per", class: "ox-label", if is_fa { "دوره مالی" } else { "Period" } }
                            input { id: "v-per", class: "ox-input", value: "{v_period}", oninput: move |e| v_period.set(e.value()) }
                        }
                    }
                    button {
                        class: "ox-btn ox-btn-primary ox-btn-sm", style: "margin-top:12px;", r#type: "button",
                        onclick: move |_| {
                            let desc = v_desc.read().clone();
                            let per = v_period.read().clone();
                            let dr = v_dr.read().clone();
                            let cr = v_cr.read().clone();
                            let amt = v_amt.read().trim().parse::<i64>().unwrap_or(0);
                            let party = v_party.read().clone();
                            spawn(async move {
                                match post_simple_voucher_action(desc, per, dr, cr, amt, party).await {
                                    Ok(m) => { feedback.set(Some((true, m))); overview.restart(); }
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "ثبت سند متوازن" } else { "Post Balanced Voucher" }
                    }
                }
                match &*overview.read() {
                    Some(Ok(data)) => {
                        let rev = format_money(data.revenue_irr, disp);
                        let pm = format_money(data.procurement_margin_irr, disp);
                        let hist = format_money(data.historical_profit_irr, disp);
                        let crc = format_money(data.crc_real_margin_irr, disp);
                        let (health_color, health_msg) = analyze_margin_health(data.revenue_irr, data.crc_real_margin_irr, is_fa);
                        rsx! {
                            InsightModal {
                                title: (if is_fa { "تحلیل هوشمند حاشیه سود واقعی CRC" } else { "CRC Real Margin Diagnosis" }).to_string(),
                                open: insight_open,
                                div { style: "display:flex;flex-direction:column;gap:12px;",
                                    div { style: "padding:12px;border-radius:10px;border:1px solid {health_color};color:{health_color};font-weight:600;", "{health_msg}" }
                                    div { class: "ox-mono", style: "font-size:0.86rem;color:var(--text-muted);", "Revenue: {rev} · Historical: {hist} · CRC Real: {crc} · Proc Margin: {pm}" }
                                }
                            }
                            SlideDrawer {
                                title: (if is_fa { "صورت‌حساب قابل چاپ (گردش حساب)" } else { "Printable Statement (Non-VAT)" }).to_string(),
                                open: print_drawer_open,
                                div { style: "display:flex;flex-direction:column;gap:14px;",
                                    p { style: "margin:0;color:var(--text-muted);font-size:0.86rem;", if is_fa { "خلاصه تراز و نقدینگی برای چاپ مستقیم A4." } else { "Summary balance & liquidity sheet formatted for A4 print." } }
                                    div { class: "ox-mono", style: "font-size:0.88rem;", "Revenue: {rev}" }
                                    div { class: "ox-mono", style: "font-size:0.88rem;", "Historical Profit: {hist}" }
                                    div { class: "ox-mono", style: "font-size:0.88rem;", "CRC Real Margin: {crc}" }
                                    div { class: "ox-mono", style: "font-size:0.88rem;", "Procurement Margin (4300): {pm}" }
                                    button {
                                        class: "ox-btn ox-btn-primary", r#type: "button",
                                        onclick: move |_| {
                                            let _ = document::eval("window.print()");
                                        },
                                        if is_fa { "چاپ / ذخیره PDF" } else { "Print / Save PDF" }
                                    }
                                }
                            }
                            div { class: "ox-grid-auto", style: "gap:12px;margin-bottom:18px;",
                                div { class: "ox-card",
                                    div { class: "ox-label", if is_fa { "وضعیت تراز" } else { "Trial Balance" } }
                                    div { style: if data.balanced { "font-size:1.2rem;font-weight:700;color:var(--success);" } else { "font-size:1.2rem;font-weight:700;color:var(--danger);" },
                                        if data.balanced {
                                            if is_fa { "متوازن" } else { "BALANCED" }
                                        } else if is_fa {
                                            "نامتوازن"
                                        } else {
                                            "IMBALANCED"
                                        }
                                    }
                                }
                                div { class: "ox-card",
                                    div { class: "ox-label", if is_fa { "درآمد" } else { "Revenue" } }
                                    div { class: "ox-mono", style: "font-size:1.1rem;font-weight:700;", "{rev}" }
                                }
                                div { class: "ox-card",
                                    div { class: "ox-label", if is_fa { "حاشیه سود خرید (4300)" } else { "Procurement Margin (4300)" } }
                                    div { class: "ox-mono", style: "font-size:1.1rem;font-weight:700;color:var(--accent-bright);", "{pm}" }
                                }
                                div { class: "ox-card",
                                    div { class: "ox-label", if is_fa { "سود تاریخی / واقعی CRC" } else { "Historical / CRC Real Margin" } }
                                    div { class: "ox-mono", style: "font-size:1rem;font-weight:700;", "{hist} / {crc}" }
                                }
                            }
                            div { class: "ox-grid-2", style: "gap:14px;margin-bottom:18px;",
                                BarChart {
                                    title: (if is_fa { "مقایسه سود و حاشیه (ریال)" } else { "Profit & Margin Comparison (IRR)" }).to_string(),
                                    data: vec![
                                        ChartDatum { label: if is_fa { "درآمد" } else { "Revenue" }.into(), value: data.revenue_irr as f64, color: "#22c55e" },
                                        ChartDatum { label: if is_fa { "حاشیه خرید 4300" } else { "Proc. Margin" }.into(), value: data.procurement_margin_irr as f64, color: "#c97a3a" },
                                        ChartDatum { label: if is_fa { "هزینه‌ها" } else { "Expenses" }.into(), value: data.expenses_irr as f64, color: "#ef4444" },
                                        ChartDatum { label: if is_fa { "سود تاریخی" } else { "Hist. Profit" }.into(), value: data.historical_profit_irr as f64, color: "#38bdf8" },
                                        ChartDatum { label: if is_fa { "حاشیه CRC" } else { "CRC Margin" }.into(), value: data.crc_real_margin_irr as f64, color: "#eab308" },
                                    ],
                                }
                                DonutChart {
                                    title: (if is_fa { "توزیع نقدینگی بانک و تنخواه" } else { "Bank vs Petty Cash Allocation" }).to_string(),
                                    data: data.wallets.iter().enumerate().map(|(i, w)| ChartDatum {
                                        label: if is_fa { w.name_fa.clone() } else { w.name_en.clone() },
                                        value: w.balance_irr.max(0) as f64,
                                        color: match i % 4 { 0 => "#c97a3a", 1 => "#22c55e", 2 => "#38bdf8", _ => "#eab308" },
                                    }).collect(),
                                }
                            }
                            h2 { style: "font-size:1.15rem;margin:14px 0 8px;", if is_fa { "بانک‌ها و تنخواه گردان" } else { "Bank & Petty Cash Wallets" } }
                            div { class: "ox-table-wrap", style: "margin-bottom:18px;",
                                table { class: "ox-table",
                                    thead { tr { th { if is_fa { "نام حساب" } else { "Wallet" } } th { if is_fa { "نوع" } else { "Type" } } th { if is_fa { "کد معین" } else { "GL" } } th { if is_fa { "موجودی" } else { "Balance" } } } }
                                    tbody {
                                        for w in &data.wallets {
                                            {
                                                let bal = format_money(w.balance_irr, disp);
                                                rsx! {
                                                    tr {
                                                        td { if is_fa { "{w.name_fa}" } else { "{w.name_en}" } }
                                                        td { "{w.wallet_type}" }
                                                        td { class: "ox-mono", "{w.account_code}" }
                                                        td { class: "ox-mono", "{bal}" }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            h2 { style: "font-size:1.15rem;margin:14px 0 8px;", if is_fa { "چک‌های صیادی" } else { "Sayadi Checks" } }
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { if is_fa { "شناسه صیادی" } else { "Sayadi ID" } } th { if is_fa { "طرف حساب" } else { "Party" } } th { if is_fa { "مبلغ" } else { "Amount" } } th { if is_fa { "سررسید" } else { "Due" } } th { if is_fa { "وضعیت" } else { "Status" } } th { if is_fa { "عملیات" } else { "Action" } } } }
                                    tbody {
                                        for c in &data.checks {
                                            {
                                                let amt = format_money(c.amount_irr, disp);
                                                let cid_clear = c.id.clone();
                                                let cid_bounce = c.id.clone();
                                                let finalized = c.status == "CLEARED" || c.status == "BOUNCED";
                                                rsx! {
                                                    tr {
                                                        td { class: "ox-mono", "{c.sayadi_id}" }
                                                        td { "{c.party_name}" }
                                                        td { class: "ox-mono", "{amt}" }
                                                        td { class: "ox-mono", "{c.due_date}" }
                                                        td { "{c.status}" }
                                                        td {
                                                            if !finalized {
                                                                div { style: "display:inline-flex;gap:6px;",
                                                                    button {
                                                                        class: "ox-lang-btn", r#type: "button",
                                                                        onclick: move |_| {
                                                                            let id = cid_clear.clone();
                                                                            spawn(async move {
                                                                                match transition_sayadi_check_action(id, "CLEARED".into(), "1405-02".into()).await {
                                                                                    Ok(m) => { feedback.set(Some((true, m))); overview.restart(); }
                                                                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                                }
                                                                            });
                                                                        },
                                                                        if is_fa { "وصول" } else { "Clear" }
                                                                    }
                                                                    button {
                                                                        class: "ox-lang-btn", r#type: "button",
                                                                        onclick: move |_| {
                                                                            let id = cid_bounce.clone();
                                                                            spawn(async move {
                                                                                match transition_sayadi_check_action(id, "BOUNCED".into(), "1405-02".into()).await {
                                                                                    Ok(m) => { feedback.set(Some((true, m))); overview.restart(); }
                                                                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                                }
                                                                            });
                                                                        },
                                                                        if is_fa { "برگشت" } else { "Bounce" }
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
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                    None => rsx! { div { class: "ox-card", "..." } },
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Accounting {}, {content} } }
}
