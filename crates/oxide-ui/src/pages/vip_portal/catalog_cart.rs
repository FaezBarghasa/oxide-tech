use super::CartLine;
use crate::Route;
use crate::server_fns::{
    KitSummary, PlaceVipOrderLineRequest, place_my_vip_orders_action, submit_public_oem_lead_action,
};
use dioxus::prelude::*;
use oxide_core::money::{CurrencyDisplay, format_money};

#[component]
pub(super) fn VipCatalogTab(
    is_fa: bool,
    is_auth: bool,
    cur: CurrencyDisplay,
    kits: Resource<Result<Vec<KitSummary>, ServerFnError>>,
    mut cart: Signal<Vec<CartLine>>,
    mut feedback: Signal<Option<(bool, String)>>,
) -> Element {
    let mut sel_display = use_signal(|| "LED 7-Seg".to_string());
    let mut sel_sensor = use_signal(|| "NTC 75cm".to_string());
    let mut sel_power = use_signal(|| "Triac 16A".to_string());
    let mut sel_standoff = use_signal(|| "10mm Brass".to_string());

    let mut req_company = use_signal(String::new);
    let mut req_contact = use_signal(String::new);
    let mut req_phone = use_signal(String::new);
    let mut req_fleet = use_signal(String::new);

    rsx! {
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
            Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", "{e}" } },
            None => rsx! { div { class: "ox-card", if is_fa { "در حال بارگذاری..." } else { "Loading..." } } },
        }
        if !is_auth {
            div { class: "ox-card", style: "margin-top:18px;",
                h3 { style: "margin:0 0 10px;", if is_fa { "درخواست حساب VIP / استعلام قیمت کارخانه‌ها" } else { "Call Us / Request OEM Account" } }
                div { class: "ox-grid-auto", style: "gap:10px;",
                    input { class: "ox-input", "aria-label": if is_fa { "نام کارخانه" } else { "Company Name" }, placeholder: if is_fa { "نام کارخانه" } else { "Company Name" }, value: "{req_company}", oninput: move |e| req_company.set(e.value()) }
                    input { class: "ox-input", "aria-label": if is_fa { "نام رابط" } else { "Contact Person" }, placeholder: if is_fa { "نام رابط" } else { "Contact Person" }, value: "{req_contact}", oninput: move |e| req_contact.set(e.value()) }
                    input { class: "ox-input", "aria-label": if is_fa { "شماره تماس" } else { "Phone" }, placeholder: if is_fa { "شماره تماس" } else { "Phone" }, value: "{req_phone}", oninput: move |e| req_phone.set(e.value()) }
                    input { class: "ox-input", "aria-label": if is_fa { "نوع دستگاه" } else { "Machine Fleet" }, placeholder: if is_fa { "نوع دستگاه (اتوکلاو، انکوباتور...)" } else { "Machine Fleet" }, value: "{req_fleet}", oninput: move |e| req_fleet.set(e.value()) }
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
    }
}

#[component]
pub(super) fn VipCartTab(
    is_fa: bool,
    cur: CurrencyDisplay,
    mut cart: Signal<Vec<CartLine>>,
    mut active_tab: Signal<String>,
    mut feedback: Signal<Option<(bool, String)>>,
) -> Element {
    let cart_total_irr: i64 = cart.read().iter().fold(0_i64, |acc, l| {
        acc.saturating_add(l.unit_price_irr.saturating_mul(l.qty))
    });

    if cart.read().is_empty() {
        return rsx! { div { class: "ox-card", if is_fa { "سبد سفارش خالی است." } else { "Your order cart is empty." } } };
    }

    rsx! {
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
                                button { class: "ox-lang-btn", r#type: "button", onclick: move |_| { cart.write().remove(idx); }, if is_fa { "حذف" } else { "Remove" } }
                            }
                        }
                    }
                }
            }
        }
        div { class: "ox-card", style: "margin-top:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;",
            span { class: "ox-mono", style: "font-weight:700;color:var(--success);", if is_fa { "جمع کل (بدون ارزش‌افزوده): {format_money(cart_total_irr, cur)}" } else { "Total (Non-VAT): {format_money(cart_total_irr, cur)}" } }
            div { style: "display:flex;gap:8px;",
                button { class: "ox-lang-btn", r#type: "button", onclick: move |_| cart.write().clear(), if is_fa { "پاک کردن سبد" } else { "Clear Cart" } }
                button {
                    class: "ox-btn ox-btn-primary", r#type: "button",
                    onclick: move |_| {
                        let lines: Vec<PlaceVipOrderLineRequest> = cart
                            .read()
                            .iter()
                            .map(|l| PlaceVipOrderLineRequest {
                                kit_code: l.kit_code.clone(),
                                variant_label: l.variant.clone(),
                                qty: l.qty,
                            })
                            .collect();
                        spawn(async move {
                            match place_my_vip_orders_action(lines).await {
                                Ok(ids) => {
                                    cart.write().clear();
                                    feedback.set(Some((true, format!("Orders created: {}", ids.join(", ")))));
                                    active_tab.set("orders".to_string());
                                }
                                Err(e) => feedback.set(Some((false, e.to_string()))),
                            }
                        });
                    },
                    if is_fa { "ثبت نهایی سفارش" } else { "Place Order" }
                }
            }
        }
    }
}
