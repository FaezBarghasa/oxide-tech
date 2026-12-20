use crate::api::{fetch_public_cms, submit_public_inquiry};
use crate::components::{HardwareBlueprintStage, TopBar};
use crate::models::{Lang, HARDWARE_CATALOG};
use crate::state::AppStore;
use crate::Route;
use dioxus::prelude::*;
use serde_json::Value;

#[component]
pub fn IndexPage() -> Element {
    let mut store = AppStore::use_store();
    let lang = *store.lang.read();
    let active_idx = *store.active_product_idx.read();
    let layer_view = use_signal(|| 0u8);
    let active_item = HARDWARE_CATALOG
        .get(active_idx)
        .cloned()
        .unwrap_or_else(|| HARDWARE_CATALOG[0].clone());

    let mut cms_entries = use_signal(Vec::<Value>::new);
    let mut inq_company = use_signal(String::new);
    let mut inq_contact = use_signal(String::new);
    let mut inq_phone = use_signal(String::new);
    let mut inq_msg = use_signal(String::new);
    let mut inq_status = use_signal(|| Option::<String>::None);

    use_effect(move || {
        let l = *store.lang.read();
        spawn(async move {
            if let Ok(val) = fetch_public_cms(l).await {
                if let Some(arr) = val.get("entries").and_then(Value::as_array) {
                    cms_entries.set(arr.clone());
                }
            }
        });
    });

    let on_inquiry = move |ev: FormEvent| {
        ev.prevent_default();
        let co = inq_company.read().trim().to_string();
        let ct = inq_contact.read().trim().to_string();
        let ph = inq_phone.read().trim().to_string();
        let ms = inq_msg.read().trim().to_string();
        let l = *store.lang.read();
        if co.is_empty() || ph.is_empty() {
            inq_status.set(Some(
                l.pick(
                    "نام شرکت و شماره تماس الزامی است.",
                    "Company name and phone are required.",
                )
                .to_string(),
            ));
            return;
        }
        spawn(async move {
            match submit_public_inquiry(&co, &ct, &ph, &ms, l).await {
                Ok(_) => {
                    inq_company.set(String::new());
                    inq_contact.set(String::new());
                    inq_phone.set(String::new());
                    inq_msg.set(String::new());
                    inq_status.set(Some(
                        l.pick(
                            "درخواست استعلام OEM شما ثبت شد و در صف مهندسی قرار گرفت.",
                            "Your OEM inquiry has been logged directly into Oxide-OS CRM.",
                        )
                        .to_string(),
                    ));
                }
                Err(e) => inq_status.set(Some(e)),
            }
        });
    };

    rsx! {
        div {
            TopBar {}

            // Split Hero Section with Interactive Hardware Blueprint
            section { id: "hero", class: "hero-section",
                div { class: "container",
                    div { class: "hero-grid",
                        div { style: "display: flex; flex-direction: column; justify-content: center;",
                            div { class: "meta-line",
                                span { {lang.pick("طراحی سخت‌افزار صنعتی", "Industrial Hardware Engineering")} }
                                span { class: "meta-sep", "·" }
                                span { class: "mono dir-ltr", "Rust no_std / STM32 / SurrealDB" }
                                span { class: "meta-sep", "·" }
                                button {
                                    class: "seg-btn",
                                    style: "padding: 2px 8px; border: 1px solid var(--hairline);",
                                    onclick: move |_| {
                                        let next = if *store.lang.read() == Lang::Fa { Lang::En } else { Lang::Fa };
                                        store.lang.set(next);
                                    },
                                    {lang.pick("English", "فارسی")}
                                }
                            }

                            h1 { class: "hero-title", style: "margin-top: 16px;",
                                {lang.pick("مهندسی سخت‌افزار دقیق برای ", "Precision Hardware Engineering for ")}
                                span { class: "copper-text",
                                    {lang.pick("کنترل صنعتی و آزمایشگاهی", "Industrial & Lab Control")}
                                }
                            }

                            p { class: "hero-lead",
                                {lang.pick(
                                    "اکسید تک طراح و تولیدکننده بردهای کنترل صنعتی، سیستم‌های اتاقک تست محیطی و سامانه یکپارچه مدیریت تولید Oxide-OS با هسته تمام‌راست است.",
                                    "Oxide Tech engineers industrial controller PCBs, environmental test chamber electronics, and the full-Rust Oxide-OS ERP/MES operations platform."
                                )}
                            }

                            div { class: "hero-actions",
                                Link { to: Route::Login {}, class: "btn-primary",
                                    {lang.pick("ورود به سامانه Oxide-OS", "Launch Oxide-OS")}
                                }
                                a { href: "#hardware", class: "btn-ghost",
                                    {lang.pick("مشاهده بردهای صنعتی", "Explore Hardware")}
                                }
                                a { href: "#inquiry", class: "btn-ghost",
                                    {lang.pick("ثبت استعلام OEM", "Request OEM Quote")}
                                }
                            }
                        }

                        HardwareBlueprintStage {
                            item: active_item,
                            lang,
                            layer_view,
                        }
                    }

                    // Full-width architectural engineering specs strip
                    div { class: "hairline-grid", style: "margin-top: 40px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));",
                        div { class: "hairline-cell",
                            div { class: "meta-line", {lang.pick("معماری فریم‌ور", "Firmware Runtime")} }
                            div { class: "mono", style: "margin-top: 8px; font-size: 1.05rem; font-weight: 600;", "Rust no_std · DMA" }
                        }
                        div { class: "hairline-cell",
                            div { class: "meta-line", {lang.pick("پشته سرور و وب", "Web & API Stack")} }
                            div { class: "mono", style: "margin-top: 8px; font-size: 1.05rem; font-weight: 600;", "Dioxus WASM + Actix" }
                        }
                        div { class: "hairline-cell",
                            div { class: "meta-line", {lang.pick("پایگاه داده", "Unified Database")} }
                            div { class: "mono", style: "margin-top: 8px; font-size: 1.05rem; font-weight: 600;", "SurrealDB / SurrealKV" }
                        }
                        div { class: "hairline-cell",
                            div { class: "meta-line", {lang.pick("حسابداری و کنترل کیفیت", "Finance & QC")} }
                            div { class: "mono", style: "margin-top: 8px; font-size: 1.05rem; font-weight: 600;",
                                {lang.pick("دوطرفه + قانون ۳ اخطار", "Double-Entry · 3-Strike")}
                            }
                        }
                    }
                }
            }

            // Manifesto / Architecture Section
            section { id: "manifesto", class: "section",
                div { class: "container",
                    div { class: "section-header",
                        div {
                            div { class: "meta-line", {lang.pick("۰۱ · معماری مهندسی", "01. Engineering Principles")} }
                            h2 { class: "section-title", style: "margin-top: 6px;",
                                {lang.pick("یکپارچگی سخت‌افزار تا کارخانه بدون واسطه", "Hardware-to-Factory Determinism")}
                            }
                        }
                    }
                    div { class: "hairline-grid", style: "grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));",
                        div { class: "hairline-cell",
                            h3 { style: "font-size: 1.05rem;", {lang.pick("۰۱. بردهای چندلایه ضدنویز", "01. EMC-Hardened Multi-Layer PCBs")} }
                            p { style: "margin-top: 10px; font-size: 0.9rem; color: var(--ink-secondary);",
                                {lang.pick(
                                    "طراحی ۴ و ۶ لایه با ایزولاسیون گالوانیک ورودی‌های دما، حفاظت ESD و پایداری در محیط‌های صنعتی پرفشار.",
                                    "4- and 6-layer industrial PCB design with galvanic sensor isolation, ESD protection, and thermal headroom."
                                )}
                            }
                        }
                        div { class: "hairline-cell",
                            h3 { style: "font-size: 1.05rem;", {lang.pick("۰۲. قیمت‌گذاری نامتقارن و MRP", "02. Asymmetric Pricing & MRP")} }
                            p { style: "margin-top: 10px; font-size: 0.9rem; color: var(--ink-secondary);",
                                {lang.pick(
                                    "ثبت خودکار سود تدارکات در سرفصل GL 4300 هنگام خرید ارزان‌تر و به‌روزرسانی آبشاری BOM هنگام افزایش قیمت قطعه.",
                                    "Automatic GL 4300 margin capture on below-reference procurement and upward BOM cascade on component inflation."
                                )}
                            }
                        }
                        div { class: "hairline-cell",
                            h3 { style: "font-size: 1.05rem;", {lang.pick("۰۳. اجرای تمام‌راست (WASM + Actix)", "03. End-to-End Rust Execution")} }
                            p { style: "margin-top: 10px; font-size: 0.9rem; color: var(--ink-secondary);",
                                {lang.pick(
                                    "فرانت‌اند Dioxus WebAssembly و بک‌اند Actix-Web تک‌فایل با حافظه حداقلی برای سرورهای ۱ گیگابایتی.",
                                    "Dioxus WebAssembly frontend paired with a single-binary Actix-Web + SurrealKV daemon engineered for minimal RAM."
                                )}
                            }
                        }
                    }
                }
            }

            // Hardware Catalog Section
            section { id: "hardware", class: "section",
                div { class: "container",
                    div { class: "section-header",
                        div {
                            div { class: "meta-line", {lang.pick("۰۲ · سبد سخت‌افزار صنعتی", "02. Industrial Hardware Portfolio")} }
                            h2 { class: "section-title", style: "margin-top: 6px;",
                                {lang.pick("ماژول‌ها و کنترلرهای تولیدی اکسید تک", "Oxide Tech Production Modules")}
                            }
                        }
                    }
                    div { class: "hairline-grid", style: "grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));",
                        for (idx, item) in HARDWARE_CATALOG.iter().enumerate() {
                            div {
                                key: "{item.code}",
                                class: "hairline-cell",
                                style: "display: flex; flex-direction: column; justify-content: space-between; gap: 14px;",
                                div {
                                    div { class: "meta-line",
                                        span { class: "mono dir-ltr", "{item.code}" }
                                        span { class: "meta-sep", "·" }
                                        span { {lang.pick(item.category_fa, item.category_en)} }
                                    }
                                    h3 { style: "margin-top: 8px; font-size: 1.05rem;",
                                        {lang.pick(item.name_fa, item.name_en)}
                                    }
                                    p { style: "margin-top: 8px; font-size: 0.86rem; color: var(--ink-secondary);",
                                        {lang.pick(item.specs_fa, item.specs_en)}
                                    }
                                }
                                div { style: "display: flex; align-items: center; justify-content: space-between; gap: 12px;",
                                    span { class: "mono dir-ltr", style: "font-size: 0.78rem; color: var(--ink-muted);", "{item.mcu}" }
                                    button {
                                        class: if active_idx == idx { "btn-primary" } else { "btn-ghost" },
                                        style: "padding: 6px 12px; min-height: 34px; font-size: 0.78rem;",
                                        onclick: move |_| store.active_product_idx.set(idx),
                                        {lang.pick("نمایش شماتیک", "Inspect Board")}
                                    }
                                }
                            }
                        }
                    }
                    div { class: "hairline-grid", style: "margin-top: 24px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));",
                        for (src, alt_fa, alt_en) in [
                            ("/assets/pics/laminar-hood-flow.webp", "کنترلر هود لامینار جریان آرام", "Laminar Flow Hood Controller"),
                            ("/assets/pics/laboratory-autoclaves.webp", "کنترلر اتوکلاو آزمایشگاهی", "Laboratory Autoclave Controller"),
                            ("/assets/pics/incubator_with_cooler.webp", "کنترلر انکوباتور یخچال‌دار", "Cooled Incubator Controller"),
                            ("/assets/pics/laboratory-incubator-oven.webp", "کنترلر آون و انکوباتور صنعتی", "Industrial Oven & Incubator"),
                            ("/assets/pics/centrifuge-rotator.webp", "کنترلر سانتریفیوژ و روتاتور", "Centrifuge & Rotator Drive"),
                            ("/assets/pics/Thermocouple+Sensing+Temperature+Controller.webp", "سنسور ترموکوپل و کنترلر دما", "Thermocouple Temperature Controller"),
                        ] {
                            figure { class: "hairline-cell", style: "margin: 0; display: flex; flex-direction: column; gap: 10px;",
                                img {
                                    src: "{src}",
                                    alt: "{lang.pick(alt_fa, alt_en)}",
                                    loading: "lazy",
                                    style: "width: 100%; height: 150px; object-fit: cover; border-radius: 6px; border: 1px solid var(--hairline);",
                                }
                                figcaption { style: "font-size: 0.82rem; color: var(--ink-secondary);",
                                    {lang.pick(alt_fa, alt_en)}
                                }
                            }
                        }
                    }
                }
            }

            // Live Engineering Notes & CMS Articles
            if !cms_entries.read().is_empty() {
                section { id: "articles", class: "section",
                    div { class: "container",
                        div { class: "section-header",
                            div {
                                div { class: "meta-line", {lang.pick("۰۳ · یادداشت‌های مهندسی و انتشارها", "03. Engineering Notes & Releases")} }
                                h2 { class: "section-title", style: "margin-top: 6px;",
                                    {lang.pick("آخرین گزارش‌های فنی اکسید تک", "Latest Oxide Tech Briefings")}
                                }
                            }
                        }
                        div { class: "hairline-grid", style: "grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));",
                            for art in cms_entries.read().iter() {
                                div { class: "hairline-cell",
                                    div { class: "meta-line",
                                        span { class: "mono", "{art.get(\"category\").and_then(Value::as_str).unwrap_or(\"ENGINEERING\")}" }
                                        span { class: "meta-sep", "·" }
                                        span { class: "mono dir-ltr", "{art.get(\"slug\").and_then(Value::as_str).unwrap_or(\"\")}" }
                                    }
                                    h3 { style: "margin-top: 8px; font-size: 1.05rem;",
                                        if lang.is_rtl() {
                                            "{art.get(\"title_fa\").and_then(Value::as_str).unwrap_or(\"\")}"
                                        } else {
                                            "{art.get(\"title_en\").and_then(Value::as_str).unwrap_or(\"\")}"
                                        }
                                    }
                                    p { style: "margin-top: 8px; font-size: 0.88rem; color: var(--ink-secondary);",
                                        if lang.is_rtl() {
                                            "{art.get(\"summary_fa\").and_then(Value::as_str).unwrap_or(\"\")}"
                                        } else {
                                            "{art.get(\"summary_en\").and_then(Value::as_str).unwrap_or(\"\")}"
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Public OEM Technical Quote / Inquiry Form
            section { id: "inquiry", class: "section",
                div { class: "container",
                    div { class: "section-header",
                        div {
                            div { class: "meta-line", {lang.pick("۰۴ · ثبت سفارش OEM و استعلام فنی", "04. OEM Quote & Technical Inquiry")} }
                            h2 { class: "section-title", style: "margin-top: 6px;",
                                {lang.pick("درخواست طراحی یا تامین برد صنعتی", "Request Board Supply or Custom Design")}
                            }
                        }
                    }
                    form { onsubmit: on_inquiry, class: "panel", style: "padding: 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px;",
                        div {
                            label { class: "field-label", {lang.pick("نام کارخانه / شرکت", "Factory / Company Name")} }
                            input { class: "input", value: "{inq_company}", oninput: move |e| inq_company.set(e.value()) }
                        }
                        div {
                            label { class: "field-label", {lang.pick("نام رابط فنی", "Technical Contact Name")} }
                            input { class: "input", value: "{inq_contact}", oninput: move |e| inq_contact.set(e.value()) }
                        }
                        div {
                            label { class: "field-label", {lang.pick("شماره تماس", "Phone Number")} }
                            input { class: "input dir-ltr", value: "{inq_phone}", oninput: move |e| inq_phone.set(e.value()) }
                        }
                        div { style: "grid-column: 1 / -1;",
                            label { class: "field-label", {lang.pick("شرح نیاز فنی / تیراژ ماهانه", "Technical Spec / Monthly Volume")} }
                            input { class: "input", value: "{inq_msg}", oninput: move |e| inq_msg.set(e.value()) }
                        }
                        div { style: "grid-column: 1 / -1; display: flex; align-items: center; gap: 16px; flex-wrap: wrap;",
                            button { class: "btn-primary", r#type: "submit",
                                {lang.pick("ارسال استعلام مستقیم به CRM", "Submit Direct OEM Inquiry")}
                            }
                            if let Some(st) = inq_status.read().as_ref() {
                                span { class: "state-ok", style: "font-size: 0.88rem;", "{st}" }
                            }
                        }
                    }
                }
            }

            // Direct Engineering Leadership Contact
            section { id: "team", class: "section",
                div { id: "contact", class: "container",
                    div { class: "section-header",
                        div {
                            div { class: "meta-line", {lang.pick("۰۵ · ارتباط مستقیم مهندسی", "05. Direct Engineering Leadership")} }
                            h2 { class: "section-title", style: "margin-top: 6px;",
                                {lang.pick("بنیان‌گذاران و معماران سیستم", "Founders & System Architects")}
                            }
                        }
                    }
                    div { class: "hairline-grid", style: "grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));",
                        div { class: "hairline-cell",
                            div { class: "meta-line",
                                span { {lang.pick("مدیرعامل و معمار سیستم‌های نهفته", "CEO & Embedded Systems Architect")} }
                            }
                            h3 { style: "margin-top: 8px; font-size: 1.2rem;", {lang.pick("منیب مختاری", "Monib Mokhtari")} }
                            p { style: "margin-top: 8px; font-size: 0.88rem; color: var(--ink-secondary);",
                                {lang.pick("طراحی سخت‌افزار، معماری بردهای صنعتی و قراردادهای ایمنی", "Hardware Co-Design, Industrial PCB & Safety Architecture")}
                            }
                            div { class: "meta-line", style: "margin-top: 16px;",
                                a { href: "tel:+989123069848", class: "mono dir-ltr state-copper", "+98 912 3069 848" }
                                span { class: "meta-sep", "·" }
                                a { href: "mailto:monib.mokhtari85@gmail.com", class: "mono dir-ltr", "monib.mokhtari85@gmail.com" }
                            }
                        }
                        div { class: "hairline-cell",
                            div { class: "meta-line",
                                span { {lang.pick("مدیر ارشد فناوری (CTO) و مهندس سیستم", "CTO & Lead Systems Engineer")} }
                            }
                            h3 { style: "margin-top: 8px; font-size: 1.2rem;", {lang.pick("فائز برق‌آسا", "Faez Barghasa")} }
                            p { style: "margin-top: 8px; font-size: 0.88rem; color: var(--ink-secondary);",
                                {lang.pick("توسعه هسته Rust no_std، پایپلاین‌های Zero-Copy و هوش لبه‌ای", "Rust no_std, Zero-Copy DMA & Edge AI Deployment")}
                            }
                            div { class: "meta-line", style: "margin-top: 16px;",
                                a { href: "tel:+989355085393", class: "mono dir-ltr state-copper", "+98 935 5085 393" }
                                span { class: "meta-sep", "·" }
                                a { href: "mailto:faez.barghasa.org@gmail.com", class: "mono dir-ltr", "faez.barghasa.org@gmail.com" }
                            }
                        }
                    }
                }
            }

            footer { style: "padding: 32px 0;",
                div { class: "container", style: "display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; font-size: 0.82rem; color: var(--ink-muted);",
                    span { "© 2026 Oxide Tech · Industrial Electronics & Embedded Systems" }
                    div { style: "display: flex; align-items: center; gap: 20px;",
                        Link { to: Route::Login {}, class: "nav-link",
                            {lang.pick("ورود پرسنل و مشتریان VIP", "Staff & VIP Sign In")}
                        }
                    }
                }
            }
        }
    }
}
