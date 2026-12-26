use crate::components::charts::{
    BarChart, ChartDatum, ColumnChart, FunnelChart, HeatmapGrid, LineAreaChart, LineSeries,
    RadialGauge, ScatterPlot, ScatterPoint, Sparkline,
};
use crate::components::chrome::{AuthRequiredCard, WorkspaceChrome};
use crate::server_fns::{
    get_executive_bi_action, get_executive_summary_action, list_audit_logs_action,
};
use crate::theme::IMG_EXEC_BANNER;
use crate::{AppState, Route};
use dioxus::prelude::*;

#[component]
pub fn Executive() -> Element {
    let state = use_context::<AppState>();
    let has_session = state.session.read().is_some();
    let is_fa = *state.lang_fa.read();

    let content = match has_session {
        false => {
            let guard_title = if is_fa {
                "داشبورد مدیریت کل"
            } else {
                "Executive Dashboard"
            };
            rsx! { AuthRequiredCard { title: guard_title } }
        }
        true => {
            let summary = use_server_future(get_executive_summary_action)?;
            let bi_res = use_server_future(get_executive_bi_action)?;
            let logs = use_server_future(list_audit_logs_action)?;
            rsx! {
                div { class: "ox-banner",
                    img { src: IMG_EXEC_BANNER, alt: "Executive Command" }
                    div {
                        h1 { style: "margin:0 0 4px;font-size:1.75rem;", if is_fa { "داشبورد مدیریت کل" } else { "Executive Dashboard" } }
                        p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "نمای زنده هسته SurrealDB و شاخص‌های کلیدی" } else { "Live SurrealDB core status and key metrics" } }
                    }
                }
                match &*summary.read() {
                    Some(Ok(s)) => rsx! {
                        div { class: "ox-grid-4",
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", if is_fa { "کاربران" } else { "Users" } } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--accent-bright);", "{s.users_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", if is_fa { "کیت‌ها و بردها" } else { "Kits & Boards" } } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--success);", "{s.kits_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", if is_fa { "قطعات انبار" } else { "Warehouse Parts" } } div { class: "ox-mono", style: "font-size:1.9rem;", "{s.parts_count}" } }
                            div { class: "ox-card", div { style: "color:var(--text-subtle);font-size:0.84rem;", if is_fa { "سفارش‌های تولید" } else { "Production Orders" } } div { class: "ox-mono", style: "font-size:1.9rem;color:var(--warning);", "{s.orders_count}" } }
                        }
                        div { class: "ox-grid-2", style: "gap:14px;margin-top:16px;",
                            BarChart {
                                title: (if is_fa { "نمای کلان موجودیت‌های هسته" } else { "Core Entity Footprint" }).to_string(),
                                data: vec![
                                    ChartDatum { label: if is_fa { "کاربران" } else { "Users" }.into(), value: s.users_count as f64, color: "#c97a3a" },
                                    ChartDatum { label: if is_fa { "کیت‌ها و بردها" } else { "Kits" }.into(), value: s.kits_count as f64, color: "#22c55e" },
                                    ChartDatum { label: if is_fa { "قطعات انبار" } else { "Parts" }.into(), value: s.parts_count as f64, color: "#38bdf8" },
                                    ChartDatum { label: if is_fa { "سفارش‌ها" } else { "Orders" }.into(), value: s.orders_count as f64, color: "#eab308" },
                                ],
                            }
                            ColumnChart {
                                title: (if is_fa { "مقایسه ستونی موجودیت‌ها" } else { "Entity Distribution (Columns)" }).to_string(),
                                data: vec![
                                    ChartDatum { label: "Users".into(), value: s.users_count as f64, color: "#c97a3a" },
                                    ChartDatum { label: "Kits".into(), value: s.kits_count as f64, color: "#22c55e" },
                                    ChartDatum { label: "Parts".into(), value: s.parts_count as f64, color: "#38bdf8" },
                                    ChartDatum { label: "Orders".into(), value: s.orders_count as f64, color: "#eab308" },
                                ],
                            }
                        }
                        div { class: "ox-grid-2", style: "gap:14px;margin-top:14px;",
                            LineAreaChart {
                                title: (if is_fa { "روند هزینه تاریخی و شاخص کلان (۱۴۰۰-۱۴۰۵)" } else { "Historical Cost & Index Trend (1400-1405)" }).to_string(),
                                labels: vec!["1400".into(), "1401".into(), "1402".into(), "1403".into(), "1404".into(), "1405".into()],
                                series: vec![
                                    LineSeries { name: "BOM Index".into(), color: "#c97a3a", points: vec![100.0, 128.0, 165.0, 210.0, 265.0, 310.0] },
                                    LineSeries { name: "CRC +15%".into(), color: "#38bdf8", points: vec![115.0, 147.0, 190.0, 241.0, 305.0, 356.0] },
                                ],
                            }
                            FunnelChart {
                                title: (if is_fa { "قیف فروش و تبدیل OEM (زنده)" } else { "OEM Sales & Lead Funnel (Live)" }).to_string(),
                                stages: match &*bi_res.read() {
                                    Some(Ok(b)) => vec![
                                        ChartDatum { label: if is_fa { "سرنخ جدید" } else { "New Leads" }.into(), value: b.crm_leads_new as f64, color: "#eab308" },
                                        ChartDatum { label: if is_fa { "ارتقایافته VIP" } else { "Graduated" }.into(), value: b.crm_leads_graduated as f64, color: "#22c55e" },
                                        ChartDatum { label: if is_fa { "تعمیرات RMA" } else { "RMA Repairs" }.into(), value: b.rma_repairs_count as f64, color: "#38bdf8" },
                                        ChartDatum { label: if is_fa { "ضایعات" } else { "Scrap Events" }.into(), value: b.scrap_events as f64, color: "#ef4444" },
                                    ],
                                    _ => vec![
                                        ChartDatum { label: "New Leads".into(), value: 0.0, color: "#eab308" },
                                    ],
                                },
                            }
                        }
                        div { class: "ox-grid-3", style: "gap:14px;margin-top:14px;",
                            RadialGauge {
                                title: (if is_fa { "سلامت تراز آزمایشی" } else { "Trial Balance Health" }).to_string(),
                                value_pct: match &*bi_res.read() {
                                    Some(Ok(b)) if b.trial_balance_ok => 100.0,
                                    Some(Ok(_)) => 0.0,
                                    _ => 100.0,
                                },
                                color: "#22c55e",
                            }
                            RadialGauge {
                                title: (if is_fa { "نسبت سلامت کیفیت" } else { "Quality Health Ratio" }).to_string(),
                                value_pct: match &*bi_res.read() {
                                    Some(Ok(b)) => (100.0 - (b.strike_proposals_count as f64) * 10.0).clamp(0.0, 100.0),
                                    _ => 100.0,
                                },
                                color: "#c97a3a",
                            }
                            div { class: "ox-card",
                                h3 { style: "margin:0 0 8px;font-size:0.95rem;", if is_fa { "روند هفتگی تولید" } else { "Weekly Output Trend" } }
                                Sparkline { points: vec![12.0, 18.0, 16.0, 24.0, 29.0, 27.0, 34.0], color: "#22c55e" }
                                div { style: "font-size:0.78rem;color:var(--text-subtle);margin-top:6px;", if is_fa { "روندی نمونه برای پایش سریع" } else { "Sample sparkline preview" } }
                            }
                        }
                        div { class: "ox-grid-2", style: "gap:14px;margin-top:14px;",
                            ScatterPlot {
                                title: (if is_fa { "زمان تأمین در برابر مصرف" } else { "Lead Time vs Burn Scatter" }).to_string(),
                                points: vec![
                                    ScatterPoint { x: 7.0, y: 24.0, label: "STM32".into(), color: "#c97a3a" },
                                    ScatterPoint { x: 14.0, y: 40.0, label: "IGBT".into(), color: "#ef4444" },
                                    ScatterPoint { x: 4.0, y: 12.0, label: "CAP".into(), color: "#22c55e" },
                                    ScatterPoint { x: 10.0, y: 18.0, label: "ISO".into(), color: "#38bdf8" },
                                ],
                            }
                            HeatmapGrid {
                                title: (if is_fa { "ماتریس بار ایستگاه × روز" } else { "Station × Day Load Heatmap" }).to_string(),
                                rows: vec!["Fatemeh".into(), "Marjan".into(), "Karen".into()],
                                cols: vec!["Sat".into(), "Sun".into(), "Mon".into(), "Tue".into()],
                                values: vec![
                                    vec![72.0, 88.0, 64.0, 91.0],
                                    vec![60.0, 74.0, 82.0, 78.0],
                                    vec![85.0, 92.0, 95.0, 70.0],
                                ],
                            }
                        }
                        div { class: "ox-card", style: "margin-top:20px;",
                            div { style: "font-size:0.82rem;color:var(--text-subtle);margin-bottom:6px;", if is_fa { "وضعیت هسته (فقط مدیر)" } else { "Core Diagnostics (Admin Only)" } }
                            div { class: "ox-mono", style: "color:var(--success);font-size:0.86rem;", "db_ok={s.db_ok} · {s.architecture}" }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", if is_fa { "خطا: {e}" } else { "Error: {e}" } } },
                    None => rsx! { div { class: "ox-card", if is_fa { "در حال بارگذاری..." } else { "Loading..." } } },
                }
                div { class: "ox-card", style: "margin-top:20px;",
                    h2 { style: "font-size:1.1rem;margin:0 0 12px;", if is_fa { "گزارش ممیزی اخیر" } else { "Recent Audit Log" } }
                    match &*logs.read() {
                        Some(Ok(rows)) if rows.is_empty() => rsx! { p { style: "color:var(--text-subtle);margin:0;font-size:0.86rem;", if is_fa { "هنوز رویدادی ثبت نشده است." } else { "No audit events recorded yet." } } },
                        Some(Ok(rows)) => rsx! {
                            div { class: "ox-table-wrap",
                                table { class: "ox-table",
                                    thead { tr { th { if is_fa { "عامل" } else { "Actor" } } th { if is_fa { "نقش" } else { "Role" } } th { if is_fa { "رویداد" } else { "Event" } } th { if is_fa { "هدف" } else { "Target" } } } }
                                    tbody {
                                        for a in rows {
                                            tr {
                                                td { "{a.actor_name}" }
                                                td { class: "ox-mono", style: "font-size:0.8rem;", "{a.actor_role}" }
                                                td { if is_fa { "{a.action_fa}" } else { "{a.action_en}" } }
                                                td { class: "ox-mono", style: "font-size:0.8rem;", "{a.target}" }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        Some(Err(e)) => rsx! { p { style: "color:var(--danger);margin:0;font-size:0.86rem;", if is_fa { "خطا: {e}" } else { "Error: {e}" } } },
                        None => rsx! { p { style: "color:var(--text-subtle);margin:0;font-size:0.86rem;", if is_fa { "در حال بارگذاری..." } else { "Loading..." } } },
                    }
                }
            }
        }
    };

    rsx! { WorkspaceChrome { active: Route::Executive {}, {content} } }
}
