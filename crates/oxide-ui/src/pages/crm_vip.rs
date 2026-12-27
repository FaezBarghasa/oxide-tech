use crate::components::charts::{ChartDatum, DonutChart};
use crate::server_fns::{
    export_crm_accounts_csv_action, export_vip_orders_csv_action, graduate_lead_action,
    list_oem_leads_action, list_vip_orders_action, submit_public_oem_lead_action,
    upload_bank_slip_action,
};
use crate::{AppState, AuthRequiredCard, Route, WorkspaceChrome};
use dioxus::prelude::*;

#[component]
pub fn CrmVip() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);
    let mut lead_company = use_signal(String::new);
    let mut lead_contact = use_signal(String::new);
    let mut lead_phone = use_signal(String::new);
    let mut lead_email = use_signal(String::new);
    let mut lead_fleet = use_signal(String::new);

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "CRM v2 و مشتریان OEM"
            } else {
                "CRM v2 & OEM Accounts"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let mut leads = use_server_future(list_oem_leads_action)?;
            let mut orders = use_server_future(list_vip_orders_action)?;
            rsx! {
                div { style: "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;",
                    div {
                        h1 { style: "margin:0 0 6px;font-size:1.65rem;", if is_fa { "CRM v2 و سرنخ‌های OEM" } else { "CRM v2 & OEM Leads" } }
                        p { style: "margin:0;color:var(--text-muted);", if is_fa { "۷ پروفایل اصلی OEM، ثبت درخواست قیمت بدون نمایش قیمت عمومی و ارتقای یک‌کلیک به حساب VIP." } else { "7 flagship OEM profiles, zero-public-price OEM quote intake, and 1-click lead graduation to VIP." } }
                    }
                    div { style: "display:flex;gap:8px;flex-wrap:wrap;",
                        button {
                            class: "ox-btn ox-btn-sm", r#type: "button",
                            onclick: move |_| {
                                spawn(async move {
                                    match export_crm_accounts_csv_action().await {
                                        Ok(c) => match crate::browser_bridge::trigger_csv_download(&c.filename, &c.content_utf8_bom) {
                                            Ok(()) => feedback.set(Some((true, format!("Downloaded {} ({} rows)", c.filename, c.row_count)))),
                                            Err(e) => feedback.set(Some((false, e))),
                                        },
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "CSV مشتریان" } else { "Export CRM CSV" }
                        }
                        button {
                            class: "ox-btn ox-btn-sm", r#type: "button",
                            onclick: move |_| {
                                spawn(async move {
                                    match export_vip_orders_csv_action().await {
                                        Ok(c) => match crate::browser_bridge::trigger_csv_download(&c.filename, &c.content_utf8_bom) {
                                            Ok(()) => feedback.set(Some((true, format!("Downloaded {} ({} rows)", c.filename, c.row_count)))),
                                            Err(e) => feedback.set(Some((false, e))),
                                        },
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "CSV سفارش‌ها" } else { "Export Orders CSV" }
                        }
                    }
                }
                if let Some((ok, msg)) = feedback.read().as_ref() {
                    div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
                }
                div { class: "ox-card", style: "margin-bottom:16px;",
                    h3 { style: "margin:0 0 10px;", if is_fa { "پروفایل‌های اصلی OEM" } else { "Flagship OEM Profiles" } }
                    div { style: "display:flex;flex-wrap:wrap;gap:8px;",
                        for oem in ["Shakibaei", "Tashakor", "Monzavi", "Kermani", "Shimaz", "Hastaran", "Badraqnezhad"] {
                            span { class: "ox-badge ox-badge-accent", "{oem}" }
                        }
                    }
                }
                div { class: "ox-card", style: "margin-bottom:16px;",
                    h3 { style: "margin:0 0 12px;", if is_fa { "ثبت سرنخ جدید OEM" } else { "Register OEM Quote Lead" } }
                    div { class: "ox-grid-auto", style: "gap:12px;",
                        div { class: "ox-field",
                            label { r#for: "lead-comp", class: "ox-label", if is_fa { "نام کارخانه / شرکت" } else { "Company" } }
                            input { id: "lead-comp", class: "ox-input", value: "{lead_company}", oninput: move |e| lead_company.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "lead-cont", class: "ox-label", if is_fa { "نام رابط" } else { "Contact Name" } }
                            input { id: "lead-cont", class: "ox-input", value: "{lead_contact}", oninput: move |e| lead_contact.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "lead-phone", class: "ox-label", if is_fa { "تلفن" } else { "Phone" } }
                            input { id: "lead-phone", class: "ox-input", value: "{lead_phone}", oninput: move |e| lead_phone.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "lead-email", class: "ox-label", if is_fa { "ایمیل" } else { "Email" } }
                            input { id: "lead-email", class: "ox-input", value: "{lead_email}", oninput: move |e| lead_email.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "lead-fleet", class: "ox-label", if is_fa { "توضیح ناوگان دستگاه" } else { "Machine Fleet Note" } }
                            input { id: "lead-fleet", class: "ox-input", value: "{lead_fleet}", oninput: move |e| lead_fleet.set(e.value()) }
                        }
                    }
                    button {
                        class: "ox-btn ox-btn-primary", style: "margin-top:12px;", r#type: "button",
                        onclick: move |_| {
                            let c = lead_company.read().clone();
                            let p = lead_contact.read().clone();
                            let ph = lead_phone.read().clone();
                            let em = lead_email.read().clone();
                            let fl = lead_fleet.read().clone();
                            spawn(async move {
                                match submit_public_oem_lead_action(c, p, ph, em, fl).await {
                                    Ok(id) => { feedback.set(Some((true, id))); leads.restart(); }
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "ثبت درخواست" } else { "Submit Lead" }
                    }
                }
                match &*leads.read() {
                    Some(Ok(rows)) => {
                        let new_cnt = rows.iter().filter(|l| l.status == "NEW").count() as f64;
                        let grad_cnt = rows.iter().filter(|l| l.status == "GRADUATED").count() as f64;
                        rsx! {
                        div { style: "margin-bottom:16px;",
                            DonutChart {
                                title: (if is_fa { "قیف تبدیل سرنخ‌های OEM" } else { "OEM Lead Conversion Funnel" }).to_string(),
                                data: vec![
                                    ChartDatum { label: if is_fa { "جدید" } else { "NEW" }.into(), value: new_cnt, color: "#c97a3a" },
                                    ChartDatum { label: if is_fa { "ارتقایافته VIP" } else { "GRADUATED" }.into(), value: grad_cnt, color: "#22c55e" },
                                ],
                            }
                        }
                        div { class: "ox-table-wrap",
                            table { class: "ox-table",
                                thead { tr { th { "Lead ID" } th { if is_fa { "شرکت" } else { "Company" } } th { if is_fa { "تماس" } else { "Contact" } } th { if is_fa { "تلفن" } else { "Phone" } } th { "Status" } th { if is_fa { "عملیات" } else { "Action" } } } }
                                tbody {
                                    for l in rows {
                                        {
                                            let lid = l.lead_id.clone();
                                            let can_grad = l.status != "GRADUATED";
                                            rsx! {
                                                tr {
                                                    td { class: "ox-mono", "{l.lead_id}" }
                                                    td { "{l.company_name}" }
                                                    td { "{l.contact_name}" }
                                                    td { class: "ox-mono", "{l.phone}" }
                                                    td { "{l.status}" }
                                                    td {
                                                        if can_grad {
                                                            button {
                                                                class: "ox-lang-btn", r#type: "button",
                                                                onclick: move |_| {
                                                                    let id = lid.clone();
                                                                    spawn(async move {
                                                                        match graduate_lead_action(id).await {
                                                                            Ok(m) => { feedback.set(Some((true, m))); leads.restart(); }
                                                                            Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                        }
                                                                    });
                                                                },
                                                                if is_fa { "ارتقا به VIP" } else { "Graduate to VIP" }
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
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                    None => rsx! { div { class: "ox-card", "..." } },
                }
                h2 { style: "font-size:1.15rem;margin:18px 0 8px;", if is_fa { "سفارش‌های VIP و فیش بانکی (توقف SLA)" } else { "VIP Orders & Bank Slip (SLA Pause)" } }
                match &*orders.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-table-wrap",
                            table { class: "ox-table",
                                thead { tr { th { "Order" } th { "Client" } th { "Kit" } th { "Qty" } th { "Total (IRR)" } th { "Status" } th { "SLA" } } }
                                tbody {
                                    for o in rows {
                                        {
                                            let oid = o.order_id.clone();
                                            let paused = o.slip_pending_review;
                                            let can_pause = o.status == "AWAITING_PREPAYMENT" && !paused;
                                            rsx! {
                                                tr {
                                                    td { class: "ox-mono", "{o.order_id}" }
                                                    td { "{o.client_name}" }
                                                    td { class: "ox-mono", "{o.kit_code}" }
                                                    td { class: "ox-mono", "{o.qty}" }
                                                    td { class: "ox-mono", "{o.total_irr}" }
                                                    td { "{o.status}" }
                                                    td {
                                                        if paused {
                                                            span { class: "ox-badge ox-badge-accent", if is_fa { "متوقف برای بررسی فیش" } else { "PAUSED (SLIP)" } }
                                                        } else if can_pause {
                                                            button {
                                                                class: "ox-lang-btn", r#type: "button",
                                                                onclick: move |_| {
                                                                    let id = oid.clone();
                                                                    spawn(async move {
                                                                        match upload_bank_slip_action(id.clone(), format!("SLIP-{id}")).await {
                                                                            Ok(()) => { feedback.set(Some((true, format!("{id}: SLA paused")))); orders.restart(); }
                                                                            Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                        }
                                                                    });
                                                                },
                                                                if is_fa { "ثبت فیش بانکی" } else { "Mark Slip Uploaded" }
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
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
                    None => rsx! { div { class: "ox-card", "..." } },
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::CrmVip {}, {content} } }
}
