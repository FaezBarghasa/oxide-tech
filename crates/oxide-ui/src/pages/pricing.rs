use crate::components::charts::{BarChart, ChartDatum};
use crate::server_fns::{get_pricing_overview_action, update_macro_index_action};
use crate::{AppState, AuthRequiredCard, Route, WorkspaceChrome};
use dioxus::prelude::*;
use oxide_core::money::{format_money, CurrencyDisplay};

#[component]
pub fn Pricing() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();
    let mut feedback = use_signal(|| Option::<(bool, String)>::None);

    let mut idx_code = use_signal(|| "USD_FREE".to_string());
    let mut idx_base = use_signal(|| "580000".to_string());
    let mut idx_cur = use_signal(|| "650000".to_string());
    let mut idx_unit = use_signal(|| "IRR".to_string());

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "موتور قیمت‌گذاری پویا"
            } else {
                "Dynamic Pricing Engine"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let mut overview = use_server_future(get_pricing_overview_action)?;
            rsx! {
                h1 { style: "margin:0 0 6px;font-size:1.65rem;", if is_fa { "موتور قیمت‌گذاری پویا و شاخص‌ها" } else { "Dynamic Pricing & Macro Indices" } }
                p { style: "margin:0 0 16px;color:var(--text-muted);", if is_fa { "طلا، دلار یا شاخص سفارشی با پوشش CRC +15% و پیشنهادهای آبشاری BOM." } else { "Gold, USD/IRR, or custom index inputs with CRC +15% buffer and BOM cascade proposals." } }
                if let Some((ok, msg)) = feedback.read().as_ref() {
                    div { class: "ox-card", style: if *ok { "margin-bottom:14px;padding:10px 14px;color:var(--success);" } else { "margin-bottom:14px;padding:10px 14px;color:var(--danger);" }, "{msg}" }
                }
                div { class: "ox-card", style: "margin-bottom:16px;",
                    h3 { style: "margin:0 0 12px;", if is_fa { "بروزرسانی شاخص کلان (کاهشی یا افزایشی)" } else { "Update Macro Index (Up or Down)" } }
                    div { class: "ox-grid-auto", style: "gap:12px;",
                        div { class: "ox-field",
                            label { r#for: "idx-code", class: "ox-label", if is_fa { "کد شاخص" } else { "Index Code" } }
                            input { id: "idx-code", class: "ox-input", value: "{idx_code}", oninput: move |e| idx_code.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "idx-base", class: "ox-label", if is_fa { "مقدار پایه" } else { "Base Value" } }
                            input { id: "idx-base", class: "ox-input", r#type: "number", value: "{idx_base}", oninput: move |e| idx_base.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "idx-cur", class: "ox-label", if is_fa { "مقدار فعلی" } else { "Current Value" } }
                            input { id: "idx-cur", class: "ox-input", r#type: "number", value: "{idx_cur}", oninput: move |e| idx_cur.set(e.value()) }
                        }
                        div { class: "ox-field",
                            label { r#for: "idx-unit", class: "ox-label", if is_fa { "واحد" } else { "Unit" } }
                            input { id: "idx-unit", class: "ox-input", value: "{idx_unit}", oninput: move |e| idx_unit.set(e.value()) }
                        }
                    }
                    button {
                        class: "ox-btn ox-btn-primary", style: "margin-top:12px;", r#type: "button",
                        onclick: move |_| {
                            let code = idx_code.read().clone();
                            let bv = idx_base.read().trim().parse::<f64>().unwrap_or(1.0);
                            let cv = idx_cur.read().trim().parse::<f64>().unwrap_or(1.0);
                            let unit = idx_unit.read().clone();
                            spawn(async move {
                                match update_macro_index_action(code.clone(), code.clone(), code, bv, cv, unit).await {
                                    Ok(m) => { feedback.set(Some((true, m))); overview.restart(); }
                                    Err(e) => feedback.set(Some((false, e.to_string()))),
                                }
                            });
                        },
                        if is_fa { "ذخیره شاخص" } else { "Save Index" }
                    }
                }
                match &*overview.read() {
                    Some(Ok(data)) => rsx! {
                        div { class: "ox-grid-2", style: "gap:14px;margin-bottom:18px;",
                            BarChart {
                                title: (if is_fa { "درصد تغییر شاخص‌های کلان" } else { "Macro Index Drift (%)" }).to_string(),
                                data: data.indices.iter().map(|i| {
                                    let pct = if i.base_value > 0.0 { ((i.current_value - i.base_value) / i.base_value) * 100.0 } else { 0.0 };
                                    ChartDatum {
                                        label: i.code.clone(),
                                        value: pct,
                                        color: if pct >= 0.0 { "#c97a3a" } else { "#22c55e" },
                                    }
                                }).collect(),
                            }
                            BarChart {
                                title: (if is_fa { "پیشنهاد قیمت کیت‌ها (ریال)" } else { "Proposed Kit Prices (IRR)" }).to_string(),
                                data: data.proposals.iter().take(6).map(|p| ChartDatum {
                                    label: p.kit_id.clone(),
                                    value: p.proposed_price_irr as f64,
                                    color: "#38bdf8",
                                }).collect(),
                            }
                        }
                        h2 { style: "font-size:1.15rem;margin:14px 0 8px;", if is_fa { "شاخص‌های فعال" } else { "Active Macro Indices" } }
                        div { class: "ox-table-wrap", style: "margin-bottom:18px;",
                            table { class: "ox-table",
                                thead { tr { th { "Code" } th { if is_fa { "عنوان" } else { "Name" } } th { if is_fa { "پایه" } else { "Base" } } th { if is_fa { "فعلی" } else { "Current" } } th { if is_fa { "واحد" } else { "Unit" } } } }
                                tbody {
                                    for i in &data.indices {
                                        tr {
                                            td { class: "ox-mono", "{i.code}" }
                                            td { if is_fa { "{i.name_fa}" } else { "{i.name_en}" } }
                                            td { class: "ox-mono", "{i.base_value}" }
                                            td { class: "ox-mono", "{i.current_value}" }
                                            td { "{i.unit}" }
                                        }
                                    }
                                }
                            }
                        }
                        h2 { style: "font-size:1.15rem;margin:14px 0 8px;", if is_fa { "پیشنهادهای قیمت آبشاری" } else { "BOM Cascade Price Proposals" } }
                        div { class: "ox-table-wrap",
                            table { class: "ox-table",
                                thead { tr { th { "Kit" } th { if is_fa { "دلیل" } else { "Trigger" } } th { if is_fa { "قیمت قبلی" } else { "Old" } } th { if is_fa { "قیمت جدید" } else { "Proposed" } } th { "CRC %" } th { "Status" } } }
                                tbody {
                                    for p in &data.proposals {
                                        {
                                            let old_p = format_money(p.old_price_irr, CurrencyDisplay::Irr);
                                            let new_p = format_money(p.proposed_price_irr, CurrencyDisplay::Irr);
                                            rsx! {
                                                tr {
                                                    td { class: "ox-mono", "{p.kit_id}" }
                                                    td { "{p.trigger_reason}" }
                                                    td { class: "ox-mono", "{old_p}" }
                                                    td { class: "ox-mono", "{new_p}" }
                                                    td { class: "ox-mono", "{p.crc_buffer_pct}" }
                                                    td { "{p.status}" }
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

    rsx! { WorkspaceChrome { active: Route::Pricing {}, {content} } }
}
