use crate::components::chrome::WorkspaceChrome;
use crate::server_fns::{
    list_kits_action, list_vip_orders_action, submit_public_oem_lead_action,
    upload_bank_slip_action,
};
use crate::theme::IMG_VIP_BANNER;
use crate::{AppState, Route};
use dioxus::prelude::*;
use oxide_core::money::{format_money, CurrencyDisplay};

#[derive(Clone, PartialEq)]
struct CartLine {
    kit_code: String,
    name: String,
    variant: String,
    qty: i64,
    unit_price_irr: i64,
}

#[component]
pub fn VipPortal() -> Element {
    let state = use_context::<AppState>();
    let is_fa = *state.lang_fa.read();
    let is_auth = state.session.read().is_some();

    let mut currency = use_signal(|| CurrencyDisplay::Toman);
    let mut active_tab = use_signal(|| "catalog".to_string());
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);

    // Option-B variant configurator + cart
    let mut sel_display = use_signal(|| "LED 7-Seg".to_string());
    let mut sel_sensor = use_signal(|| "NTC 75cm".to_string());
    let mut sel_power = use_signal(|| "Triac 16A".to_string());
    let mut sel_standoff = use_signal(|| "10mm Brass".to_string());
    let mut cart = use_signal(Vec::<CartLine>::new);

    // Public zero-price OEM account request
    let mut req_company = use_signal(String::new);
    let mut req_contact = use_signal(String::new);
    let mut req_phone = use_signal(String::new);
    let mut req_fleet = use_signal(String::new);

    // Bank-slip reference input
    let mut slip_ref = use_signal(String::new);

    let kits = use_server_future(list_kits_action)?;
    let mut orders = use_server_future(list_vip_orders_action)?;

    let cur = *currency.read();
    let tab = active_tab.read().clone();
    let cart_total_irr: i64 = cart
        .read()
        .iter()
        .fold(0_i64, |acc, l| acc.saturating_add(l.unit_price_irr.saturating_mul(l.qty)));

    rsx! {
        WorkspaceChrome { active: Route::VipPortal {},
            div { class: "ox-banner",
                img { src: IMG_VIP_BANNER, alt: "OEM VIP Portal" }
                div {
                    h1 { style: "margin:0 0 4px;font-size:1.75rem;", if is_fa { "پرتال مشتریان OEM" } else { "OEM Partner Portal" } }
                    p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "کاتالوگ رسمی بردها، پیکربندی Option-B، سفارش مجدد یک‌کلیک و آپلود فیش بانکی." } else { "Official controller catalog, Option-B configurator, 1-click reorder, and bank-slip SLA pause." } }
                }
            }
            div { style: "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:16px;",
                div { style: "display:flex;flex-wrap:wrap;gap:8px;",
                    for (id, fa, en) in [
                        ("catalog", "کاتالوگ و پیکربندی", "Catalog & Config"),
                        ("cart", "سبد سفارش", "Order Cart"),
                        ("orders", "سفارش‌ها و فیش", "Orders & Slip"),
                    ] {
                        {
                            let tid = id.to_string();
                            let active = tab == id;
                            rsx! {
                                button {
                                    class: if active { "ox-btn ox-btn-primary" } else { "ox-btn" },
                                    r#type: "button",
                                    onclick: move |_| { feedback.set(None); active_tab.set(tid.clone()); },
                                    if is_fa { "{fa}" } else { "{en}" }
                                    if id == "cart" && !cart.read().is_empty() {
                                        " ({cart.read().len()})"
                                    }
                                }
                            }
                        }
                    }
                }
                if is_auth {
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        onclick: move |_| {
                            let next = if cur == CurrencyDisplay::Toman { CurrencyDisplay::Rial } else { CurrencyDisplay::Toman };
                            currency.set(next);
                        },
                        if cur == CurrencyDisplay::Toman { "تومان / Toman" } else { "ریال / IRR" }
                    }
                }
            }
            if let Some((ok, msg)) = feedback.read().as_ref() {
                div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
            }
            if tab == "catalog" {
                if is_auth {
                    div { class: "ox-card", style: "margin-bottom:16px;",
                        h3 { style: "margin:0 0 10px;", if is_fa { "پیکربندی کیت (Option-B)" } else { "Option-B Variant Configurator" } }
                        div { class: "ox-grid-auto", style: "gap:10px;",
                            div { class: "ox-field",
                                label { class: "ox-label", if is_fa { "نمایشگر" } else { "Display" } }
                                select { class: "ox-input", value: "{sel_display}", onchange: move |e| sel_display.set(e.value()),
                                    for o in ["LED 7-Seg", "OLED 1.3\"", "LCD 2x16", "Round GC9A01"] { option { value: "{o}", "{o}" } }
                                }
                            }
                            div { class: "ox-field",
                                label { class: "ox-label", if is_fa { "سنسور" } else { "Sensor" } }
                                select { class: "ox-input", value: "{sel_sensor}", onchange: move |e| sel_sensor.set(e.value()),
                                    for o in ["NTC 75cm", "Waterproof 30cm", "Hall 40cm", "PT100 RTD"] { option { value: "{o}", "{o}" } }
                                }
                            }
                            div { class: "ox-field",
                                label { class: "ox-label", if is_fa { "طبقه قدرت" } else { "Power Stage" } }
                                select { class: "ox-input", value: "{sel_power}", onchange: move |e| sel_power.set(e.value()),
                                    for o in ["Triac 16A", "Relay 10A", "Relay 30A", "SSR Drive"] { option { value: "{o}", "{o}" } }
                                }
                            }
                            div { class: "ox-field",
                                label { class: "ox-label", if is_fa { "اسپیسر" } else { "Standoffs" } }
                                select { class: "ox-input", value: "{sel_standoff}", onchange: move |e| sel_standoff.set(e.value()),
                                    for o in ["10mm Brass", "10mm Nylon", "None"] { option { value: "{o}", "{o}" } }
                                }
                            }
                        }
                    }
                }
                match &*kits.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-grid-2",
                            for k in rows {
                                {
                                    let code = k.code.clone();
                                    let nm = if is_fa { k.name_fa.clone() } else { k.name_en.clone() };
                                    let price = k.sale_price_irr;
                                    rsx! {
                                        div { class: "ox-card",
                                            div { style: "display:flex;justify-content:space-between;align-items:center;",
                                                span { class: "ox-mono", style: "color:var(--accent-bright);font-size:0.82rem;", "{k.code}" }
                                                span { class: "ox-badge", "{k.category}" }
                                            }
                                            h3 { style: "margin:10px 0 6px;", if is_fa { "{k.name_fa}" } else { "{k.name_en}" } }
                                            p { style: "margin:0 0 12px;color:var(--text-muted);font-size:0.85rem;", "{k.spec_summary}" }
                                            div { style: "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;",
                                                span { style: "font-size:0.84rem;color:var(--text-subtle);", if is_fa { "موجودی آماده: {k.stock_qty}" } else { "In Stock: {k.stock_qty}" } }
                                                if is_auth && price > 0 {
                                                    div { style: "display:flex;align-items:center;gap:8px;",
                                                        span { class: "ox-mono", style: "color:var(--success);font-weight:700;", "{format_money(price, cur)}" }
                                                        button {
                                                            class: "ox-btn ox-btn-primary", r#type: "button",
                                                            onclick: move |_| {
                                                                let variant = format!("{} | {} | {} | {}", sel_display.read(), sel_sensor.read(), sel_power.read(), sel_standoff.read());
                                                                cart.write().push(CartLine {
                                                                    kit_code: code.clone(),
                                                                    name: nm.clone(),
                                                                    variant,
                                                                    qty: 10,
                                                                    unit_price_irr: price,
                                                                });
                                                                feedback.set(Some((true, if is_fa { format!("{code} به سبد اضافه شد (۱۰ عدد).") } else { format!("Added 10x {code} to cart.") })));
                                                            },
                                                            if is_fa { "+ افزودن ۱۰ عدد" } else { "+ Add 10x" }
                                                        }
                                                    }
                                                } else {
                                                    Link { to: Route::Login {}, class: "ox-badge ox-badge-accent", if is_fa { "تماس برای قیمت / ورود VIP" } else { "Request Quote / VIP Login" } }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", if is_fa { "خطا: {e}" } else { "Error: {e}" } } },
                    None => rsx! { div { class: "ox-card", if is_fa { "در حال بارگذاری..." } else { "Loading..." } } },
                }
                if !is_auth {
                    div { class: "ox-card", style: "margin-top:18px;",
                        h3 { style: "margin:0 0 10px;", if is_fa { "درخواست حساب VIP / استعلام قیمت کارخانه‌ها" } else { "Call Us / Request OEM Account" } }
                        div { class: "ox-grid-auto", style: "gap:10px;",
                            input { class: "ox-input", placeholder: if is_fa { "نام کارخانه" } else { "Company Name" }, value: "{req_company}", oninput: move |e| req_company.set(e.value()) }
                            input { class: "ox-input", placeholder: if is_fa { "نام رابط" } else { "Contact Person" }, value: "{req_contact}", oninput: move |e| req_contact.set(e.value()) }
                            input { class: "ox-input", placeholder: if is_fa { "شماره تماس" } else { "Phone" }, value: "{req_phone}", oninput: move |e| req_phone.set(e.value()) }
                            input { class: "ox-input", placeholder: if is_fa { "نوع دستگاه (اتوکلاو، انکوباتور...)" } else { "Machine Fleet" }, value: "{req_fleet}", oninput: move |e| req_fleet.set(e.value()) }
                        }
                        button {
                            class: "ox-btn ox-btn-primary", style: "margin-top:10px;", r#type: "button",
                            onclick: move |_| {
                                let c = req_company.read().clone();
                                let p = req_contact.read().clone();
                                let ph = req_phone.read().clone();
                                let fl = req_fleet.read().clone();
                                spawn(async move {
                                    match submit_public_oem_lead_action(c, p, ph, String::new(), fl).await {
                                        Ok(id) => feedback.set(Some((true, format!("Lead submitted: {id}")))),
                                        Err(e) => feedback.set(Some((false, e.to_string()))),
                                    }
                                });
                            },
                            if is_fa { "ثبت درخواست تماس" } else { "Submit Account Request" }
                        }
                    }
                }
            } else if tab == "cart" {
                if cart.read().is_empty() {
                    div { class: "ox-card", if is_fa { "سبد سفارش خالی است." } else { "Your order cart is empty." } }
                } else {
                    div { class: "ox-table-wrap",
                        table { class: "ox-table",
                            thead { tr { th { "Kit" } th { if is_fa { "پیکربندی" } else { "Variant" } } th { "Qty" } th { if is_fa { "مبلغ" } else { "Subtotal" } } th { "" } } }
                            tbody {
                                for (idx, line) in cart.read().iter().enumerate() {
                                    tr {
                                        td { class: "ox-mono", "{line.kit_code}" }
                                        td { style: "font-size:0.82rem;", "{line.variant}" }
                                        td { class: "ox-mono", "{line.qty}" }
                                        td { class: "ox-mono", "{format_money(line.unit_price_irr.saturating_mul(line.qty), cur)}" }
                                        td {
                                            button {
                                                class: "ox-lang-btn", r#type: "button",
                                                onclick: move |_| { cart.write().remove(idx); },
                                                if is_fa { "حذف" } else { "Remove" }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    div { class: "ox-card", style: "margin-top:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;",
                        span { class: "ox-mono", style: "font-weight:700;color:var(--success);", if is_fa { "جمع کل (بدون ارزش‌افزوده): {format_money(cart_total_irr, cur)}" } else { "Total (Non-VAT): {format_money(cart_total_irr, cur)}" } }
                        button {
                            class: "ox-lang-btn", r#type: "button",
                            onclick: move |_| cart.write().clear(),
                            if is_fa { "پاک کردن سبد" } else { "Clear Cart" }
                        }
                    }
                }
            } else {
                if !is_auth {
                    div { class: "ox-card", Link { to: Route::Login {}, class: "ox-btn ox-btn-primary", if is_fa { "ورود برای مشاهده سفارش‌ها" } else { "Sign in to view orders" } } }
                } else {
                    div { class: "ox-field", style: "max-width:360px;margin-bottom:12px;",
                        label { class: "ox-label", if is_fa { "کد پیگیری فیش بانکی" } else { "Bank Slip Reference" } }
                        input { class: "ox-input", placeholder: "SLIP-1405-001", value: "{slip_ref}", oninput: move |e| slip_ref.set(e.value()) }
                    }
                    match &*orders.read() {
                        Some(Ok(rows)) => rsx! {
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { "Order" } th { "Kit" } th { "Qty" } th { "Total" } th { "Status" } th { "Actions" } } }
                                    tbody {
                                        for o in rows {
                                            {
                                                let oid = o.order_id.clone();
                                                let kcode = o.kit_code.clone();
                                                let oqty = o.qty;
                                                let paused = o.slip_pending_review;
                                                let can_slip = o.status == "AWAITING_PREPAYMENT" && !paused;
                                                let unit = if oqty > 0 { o.total_irr / oqty } else { 0 };
                                                rsx! {
                                                    tr {
                                                        td { class: "ox-mono", "{o.order_id}" }
                                                        td { class: "ox-mono", "{o.kit_code}" }
                                                        td { class: "ox-mono", "{o.qty}" }
                                                        td { class: "ox-mono", "{format_money(o.total_irr, cur)}" }
                                                        td {
                                                            if paused {
                                                                span { class: "ox-badge ox-badge-accent", if is_fa { "SLA متوقف (فیش)" } else { "SLA PAUSED (SLIP)" } }
                                                            } else {
                                                                "{o.status}"
                                                            }
                                                        }
                                                        td {
                                                            div { style: "display:inline-flex;gap:6px;flex-wrap:wrap;",
                                                                button {
                                                                    class: "ox-lang-btn", r#type: "button",
                                                                    onclick: move |_| {
                                                                        cart.write().push(CartLine {
                                                                            kit_code: kcode.clone(),
                                                                            name: kcode.clone(),
                                                                            variant: "Reorder".to_string(),
                                                                            qty: oqty,
                                                                            unit_price_irr: unit,
                                                                        });
                                                                        active_tab.set("cart".to_string());
                                                                    },
                                                                    if is_fa { "سفارش مجدد" } else { "Reorder" }
                                                                }
                                                                if can_slip {
                                                                    button {
                                                                        class: "ox-lang-btn", r#type: "button",
                                                                        onclick: move |_| {
                                                                            let id = oid.clone();
                                                                            let r = slip_ref.read().trim().to_string();
                                                                            let ref_code = if r.is_empty() { format!("SLIP-{id}") } else { r };
                                                                            spawn(async move {
                                                                                match upload_bank_slip_action(id.clone(), ref_code).await {
                                                                                    Ok(()) => { feedback.set(Some((true, format!("{id}: SLA paused for review")))); orders.restart(); }
                                                                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                                                                }
                                                                            });
                                                                        },
                                                                        if is_fa { "ارسال فیش" } else { "Upload Slip" }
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
                }
            }
        }
    }
}
