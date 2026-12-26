use crate::Route;
use dioxus::prelude::*;

/// Polished bilingual marketing sections (Engineering Manifesto, Core Team,
/// Open-Source Stack, and Zero-Public-Price OEM Quote CTA).
#[component]
pub fn MarketingSections(is_fa: bool) -> Element {
    rsx! {
        section { id: "architects", class: "ox-section",
            div { style: "max-width:720px;margin-bottom:24px;",
                div { class: "ox-mono", style: "color:var(--accent-bright);font-size:0.78rem;margin-bottom:6px;", "04 // ARCHITECTS" }
                h2 { style: "margin:0 0 8px;font-size:1.65rem;", if is_fa { "تیم مهندسی و معماری سامانه" } else { "Engineering Architects" } }
                p { style: "margin:0;color:var(--text-muted);font-size:0.94rem;",
                    if is_fa {
                        "طراحی، تولید انبوه، کالیبراسیون EMI/EMC و استقرار هسته یکپارچه ERP/MES درون‌سازمانی."
                    } else {
                        "End-to-end hardware design, EMI/EMC qualification, SMT production, and local-first ERP/MES engineering."
                    }
                }
            }
            div { class: "ox-grid-3",
                for (name_fa, name_en, role_fa, role_en, desc_fa, desc_en) in [
                    ("فاتح برق‌آسا", "Fateh Barghasa", "مدیر فنی و معماری", "Principal Architect", "طراحی بردهای صنعتی، درایوهای قدرت و راهبری استراتژی تولید.", "Industrial PCB design, power drives, and production strategy."),
                    ("تیم خط SMT و تست", "SMT & Test Line", "مونتاژ و کنترل کیفیت", "Assembly & QA", "چیدمان دقیق، لحیم‌کاری، تست نهایی و تریاژ ۳-مرحله‌ای بردها.", "Hand pick-and-place, solder pot, final test, and 3-stage triage."),
                    ("عملیات و انبار", "Ops & WMS", "زنجیره تأمین و حسابداری", "Supply Chain & GL", "مدیریت ۷ انبار، سفارش‌های بسته‌ای، چک صیادی و قیمت‌گذاری پویا.", "7-warehouse WMS, pack purchasing, Sayadi checks, and dynamic pricing."),
                ] {
                    div { class: "ox-card",
                        div { class: "ox-badge ox-badge-accent", style: "margin-bottom:10px;", if is_fa { "{role_fa}" } else { "{role_en}" } }
                        h3 { style: "margin:0 0 6px;font-size:1.05rem;", if is_fa { "{name_fa}" } else { "{name_en}" } }
                        p { style: "margin:0;color:var(--text-muted);font-size:0.86rem;line-height:1.55;", if is_fa { "{desc_fa}" } else { "{desc_en}" } }
                    }
                }
            }
        }

        section { id: "opensource", class: "ox-section",
            div { class: "ox-card", style: "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px;",
                div { style: "max-width:620px;",
                    div { class: "ox-mono", style: "color:var(--success);font-size:0.78rem;margin-bottom:6px;", "OPEN-SOURCE · LOCAL-FIRST" }
                    h2 { style: "margin:0 0 8px;font-size:1.45rem;", if is_fa { "پشته تمام‌راست بدون وابستگی ابری" } else { "Pure-Rust Stack, Zero Cloud Lock-In" } }
                    p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;line-height:1.6;",
                        if is_fa {
                            "Dioxus 0.7 Fullstack · SurrealDB 4.1.5 (SurrealKV) · Rust 2024 no_std · فونت‌های محلی Vazirmatn/Outfit/JetBrains Mono."
                        } else {
                            "Dioxus 0.7 Fullstack · SurrealDB 4.1.5 (SurrealKV) · Rust 2024 no_std · Self-hosted Vazirmatn/Outfit/JetBrains Mono fonts."
                        }
                    }
                }
                div { style: "display:flex;flex-wrap:wrap;gap:10px;",
                    Link { to: Route::VipPortal {}, class: "ox-btn ox-btn-primary", if is_fa { "پرتال مشتریان OEM" } else { "OEM Portal" } }
                    Link { to: Route::Login {}, class: "ox-btn", if is_fa { "ورود تیم مهندسی" } else { "Team Sign In" } }
                }
            }
        }
    }
}
