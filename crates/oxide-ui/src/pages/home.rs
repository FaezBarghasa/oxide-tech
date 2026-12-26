use crate::components::chrome::Navbar;
use crate::components::hologram_viewer::ViewerDevice;
use crate::components::marketing::MarketingSections;
use crate::components::webgl_cad_viewer::WebGlCadViewer;
use crate::server_fns::list_kits_action;
use crate::theme::{IMG_ENCLOSURE, IMG_EXEC_BANNER, IMG_OSCILLOSCOPE, IMG_SILICON, IMG_VIP_BANNER};
use crate::{AppState, Route};
use dioxus::prelude::*;
use oxide_core::money::{CurrencyDisplay, format_money};

struct ShowcaseDevice {
    code: &'static str,
    title_fa: &'static str,
    badge: &'static str,
    short_fa: &'static str,
    img: Asset,
}

#[component]
pub fn Home() -> Element {
    let state = use_context::<AppState>();
    let is_fa = *state.lang_fa.read();
    let kits = use_server_future(list_kits_action)?;

    let device_idx = use_signal(|| 0usize);

    let devices = [
        ShowcaseDevice {
            code: "01",
            title_fa: "محفظه صنعتی لبه (Edge Enclosure)",
            badge: "IP65 · Anodized Aluminum",
            short_fa: "01 محفظه لبه",
            img: IMG_ENCLOSURE,
        },
        ShowcaseDevice {
            code: "02",
            title_fa: "تست اسیلوسکوپ و کالیبراسیون",
            badge: "500MHz · Lab QA",
            short_fa: "02 اسیلوسکوپ",
            img: IMG_OSCILLOSCOPE,
        },
        ShowcaseDevice {
            code: "03",
            title_fa: "معماری سیلیکون و برد ۴ لایه",
            badge: "STM32H743 · ENIG",
            short_fa: "03 معماری برد",
            img: IMG_SILICON,
        },
        ShowcaseDevice {
            code: "04",
            title_fa: "مرکز فرماندهی و تله‌متری",
            badge: "Real-Time Telemetry",
            short_fa: "04 تله‌متری",
            img: IMG_EXEC_BANNER,
        },
        ShowcaseDevice {
            code: "05",
            title_fa: "بنر تولید انبوه OEM",
            badge: "Series Production",
            short_fa: "05 تولید OEM",
            img: IMG_VIP_BANNER,
        },
    ];
    let active = &devices[*device_idx.read() % devices.len()];

    rsx! {
        div { class: "ox-shell ox-pcb-bg", dir: if is_fa { "rtl" } else { "ltr" }, lang: if is_fa { "fa" } else { "en" },
            Navbar {}

            section { class: "ox-hero",
                div {
                    div { class: "ox-eyebrow",
                        span { class: "ox-eyebrow-line" }
                        span { if is_fa { "سیستم‌های نهفته صنعتی · RTIC v2 · Rust no_std" } else { "Industrial Embedded Systems · RTIC v2 · Rust no_std" } }
                    }
                    h1 {
                        if is_fa { "نسل جدید سیستم‌های نهفته و صنعتی؛" } else { "Next-Generation Embedded & Industrial Systems;" }
                        span { class: "ox-hero-accent",
                            if is_fa { "از پردازش لبه‌ای (Edge) تا هوش مصنوعی مستقل" } else { "From Edge Compute to Sovereign AI" }
                        }
                    }
                    div { class: "ox-hero-ticker",
                        strong { if is_fa { "زبان Rust (no_std)" } else { "Rust (no_std)" } }
                        span { "—" }
                        span { dir: "ltr", style: "unicode-bidi:isolate;", "{active.code} / 05" }
                    }
                    p { class: "ox-hero-lead",
                        if is_fa {
                            "ترکیب ۲۳ سال تجربه در طراحی سخت‌افزار با ایمنی و کارایی زبان Rust. ما سیستم‌هایی می‌سازیم که هوشمند، فوق‌العاده سریع و برای کارکرد دائمی در حساس‌ترین محیط‌های صنعتی و آزمایشگاهی طراحی شده‌اند."
                        } else {
                            "Combining 23+ years of industrial hardware design with Rust safety and determinism. Built for continuous operation in mission-critical factory and laboratory environments."
                        }
                    }
                    div { class: "ox-hero-ctas",
                        a { href: "#inventory", class: "ox-btn", if is_fa { "مشاهده راهکارهای فنی ←" } else { "Explore Hardware →" } }
                        Link { to: Route::VipPortal {}, class: "ox-btn ox-btn-ghost", if is_fa { "پرتال مشتریان OEM" } else { "OEM Portal" } }
                    }
                }

                WebGlCadViewer {
                    devices: devices
                        .iter()
                        .map(|d| ViewerDevice {
                            code: d.code,
                            title_fa: d.title_fa,
                            short_fa: d.short_fa,
                            badge: d.badge,
                            img: d.img,
                        })
                        .collect(),
                    active_idx: device_idx,
                    is_fa,
                }
            }

            div { class: "ox-kpi-strip",
                div { class: "ox-kpi", div { class: "ox-kpi-val", dir: "ltr", style: "color:var(--accent-bright);display:inline-block;", "23+" } div { class: "ox-kpi-lbl", if is_fa { "سال طراحی برد و EMI/EMC صنعتی" } else { "Years PCB & EMI/EMC Design" } } }
                div { class: "ox-kpi", div { class: "ox-kpi-val", dir: "ltr", style: "color:var(--success);display:inline-block;", "0 B" } div { class: "ox-kpi-lbl", if is_fa { "مصرف هیپ در فریمورک no_std" } else { "Heap Allocation in no_std Firmware" } } }
                div { class: "ox-kpi", div { class: "ox-kpi-val", dir: "ltr", style: "display:inline-block;", "1500V" } div { class: "ox-kpi-lbl", if is_fa { "ایزولاسیون گالوانیک باس صنعتی" } else { "Industrial Bus Galvanic Isolation" } } }
                div { class: "ox-kpi", div { class: "ox-kpi-val", dir: "ltr", style: "color:var(--accent-bright);display:inline-block;", "100%" } div { class: "ox-kpi-lbl", if is_fa { "ذخیره‌سازی مستقل SurrealKV" } else { "Local-First SurrealKV Storage" } } }
            }

            section { id: "manifesto", class: "ox-section",
                div { class: "ox-grid-2",
                    div {
                        h2 { class: "ox-section-title", if is_fa { "اصول مهندسی اکساید تک" } else { "Oxide-Tech Engineering Manifesto" } }
                        p { class: "ox-section-sub",
                            if is_fa {
                                "بدون وابستگی ابری، بدون حافظه پویای کنترل‌نشده و با تضمین بازگشت به حالت امن (Safe-State Failover) در سخت‌ترین شرایط محیطی."
                            } else {
                                "Zero cloud dependency, bounded static memory, and guaranteed Safe-State Failover in harsh industrial environments."
                            }
                        }
                        div { class: "ox-grid-2",
                            div { class: "ox-card", div { style: "color:var(--accent-bright);font-weight:700;margin-bottom:4px;", "Determinism" } div { style: "font-size:0.86rem;color:var(--text-muted);", if is_fa { "پاسخ قطعی لحظه‌ای با RTIC v2 و تایمرهای سخت‌افزاری." } else { "Deterministic real-time response with RTIC v2 and hardware timers." } } }
                            div { class: "ox-card", div { style: "color:var(--success);font-weight:700;margin-bottom:4px;", "Offline-First" } div { style: "font-size:0.86rem;color:var(--text-muted);", if is_fa { "فونت، تصویر، دیتابیس و احراز هویت ۱۰۰٪ محلی." } else { "100% local fonts, media, database, and authentication." } } }
                        }
                    }
                    img { src: IMG_SILICON, alt: "Industrial Silicon Architecture", class: "ox-card-img" }
                }
            }

            section { id: "techstack", class: "ox-section",
                h2 { class: "ox-section-title", if is_fa { "معماری فنی تمام‌راست" } else { "All-Rust Technical Architecture" } }
                p { class: "ox-section-sub", if is_fa { "یک باینری مستقل شامل رابط کاربری، منطق کسب‌وکار و موتور ذخیره‌سازی داخلی." } else { "A single self-contained binary bundling UI, business logic, and embedded storage." } }
                div { class: "ox-grid-3",
                    div { class: "ox-card", span { class: "ox-badge ox-badge-accent", "Firmware" } h3 { style: "margin:10px 0 6px;", "STM32 / ESP32 no_std" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", if is_fa { "RTIC v2، Embassy، Watchdog و پروتکل‌های RS485 / CAN-FD / MQTT." } else { "RTIC v2, Embassy, hardware watchdog, and RS485 / CAN-FD / MQTT." } } }
                    div { class: "ox-card", span { class: "ox-badge ox-badge-ok", "Backend" } h3 { style: "margin:10px 0 6px;", "Monolith + SurrealDB" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", if is_fa { "فراخوانی مستقیم درون‌پروسه‌ای با Scrypt، RBAC و لاگ ممیزی." } else { "Direct in-process calls with Scrypt auth, RBAC, and audit logging." } } }
                    div { class: "ox-card", span { class: "ox-badge", "Frontend" } h3 { style: "margin:10px 0 6px;", "Dioxus 0.7 Fullstack" } p { style: "margin:0;color:var(--text-muted);font-size:0.88rem;", if is_fa { "رندر سریع SSR/WASM با تایپوگرافی بومی Vazirmatn RTL." } else { "Fast SSR/WASM rendering with bundled local variable fonts." } } }
                }
            }

            section { id: "inventory", class: "ox-section",
                h2 { class: "ox-section-title", if is_fa { "ماژول‌های سخت‌افزاری" } else { "Hardware Modules" } }
                p { class: "ox-section-sub", if is_fa { "کاتالوگ زنده بردها و کنترلرهای صنعتی آماده سفارش OEM." } else { "Live catalog of industrial boards and controllers ready for OEM orders." } }
                match &*kits.read() {
                    Some(Ok(rows)) => rsx! {
                        div { class: "ox-grid-4",
                            for k in rows {
                                div { class: "ox-card",
                                    div { class: "ox-mono", style: "font-size:0.78rem;color:var(--accent-bright);", "{k.code}" }
                                    h3 { style: "font-size:1rem;margin:8px 0 6px;", if is_fa { "{k.name_fa}" } else { "{k.name_en}" } }
                                    p { style: "font-size:0.82rem;color:var(--text-subtle);margin:0 0 12px;", "{k.spec_summary}" }
                                    div { class: "ox-mono", style: "font-size:0.9rem;color:var(--success);font-weight:600;",
                                        "{format_money(k.sale_price_irr, CurrencyDisplay::Toman)}"
                                    }
                                }
                            }
                        }
                    },
                    Some(Err(e)) => rsx! { div { class: "ox-card", style: "color:var(--danger);", if is_fa { "خطا در دریافت کاتالوگ: {e}" } else { "Failed to load catalog: {e}" } } },
                    None => rsx! { div { class: "ox-card", if is_fa { "در حال بارگذاری کاتالوگ..." } else { "Loading catalog..." } } },
                }
            }

            section { id: "architects", class: "ox-section",
                h2 { class: "ox-section-title", if is_fa { "تیم رهبری و مهندسی" } else { "Leadership & Engineering" } }
                div { class: "ox-grid-2",
                    div { class: "ox-card", h3 { style: "margin:0 0 6px;", if is_fa { "معماری سیستم و فریمورک صنعتی" } else { "Systems & Industrial Firmware" } } p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "بیش از ۲۳ سال طراحی سخت‌افزارهای دقیق آزمایشگاهی، کنترل حرارتی و خطوط تولید." } else { "23+ years designing precision laboratory hardware, thermal control, and production lines." } } }
                    div { class: "ox-card", id: "opensource", h3 { style: "margin:0 0 6px;", if is_fa { "تعهد به اکوسیستم متن‌باز" } else { "Open-Source Commitment" } } p { style: "margin:0;color:var(--text-muted);font-size:0.9rem;", if is_fa { "انتشار درایورهای Rust نهفته و ابزارهای کلاینت MQTT بدون هیپ برای جامعه مهندسی." } else { "Publishing embedded Rust drivers and heapless MQTT client crates for the community." } } }
                }
            }

            MarketingSections { is_fa }
            footer { class: "ox-footer",
                div { if is_fa { "© 1405 اکساید تک — سیستم‌های نهفته و کنترل صنعتی" } else { "© 2026 Oxide-Tech — Embedded & Industrial Control Systems" } }
                div { class: "ox-mono", "oxide-tech.com" }
            }
        }
    }
}
