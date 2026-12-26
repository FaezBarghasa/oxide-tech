use dioxus::prelude::*;

/// Accessible centered Insight Modal turning raw ERP metrics into actionable diagnosis.
#[component]
pub fn InsightModal(
    title: String,
    open: Signal<bool>,
    children: Element,
) -> Element {
    if !*open.read() {
        return rsx! {};
    }
    rsx! {
        div {
            class: "ox-modal-backdrop",
            onclick: move |_| open.set(false),
            div {
                class: "ox-modal-card",
                role: "dialog",
                "aria-label": "{title}",
                onclick: move |e| e.stop_propagation(),
                div { class: "ox-drawer-head",
                    h3 { style: "margin:0;font-size:1.1rem;", "{title}" }
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        "aria-label": "Close",
                        onclick: move |_| open.set(false),
                        "✕"
                    }
                }
                div { class: "ox-drawer-body", {children} }
            }
        }
    }
}

/// Live `HH:MM:SS` ticking stopwatch bar with Start / Pause / Reset.
/// Uses a clean WASM `setInterval` or passive display on SSR.
#[component]
pub fn LiveStopwatchTicker(
    is_fa: bool,
    elapsed_secs: Signal<i64>,
    running: Signal<bool>,
) -> Element {
    let total = (*elapsed_secs.read()).max(0);
    let hrs = total / 3600;
    let mins = (total % 3600) / 60;
    let secs = total % 60;
    let formatted = format!("{hrs:02}:{mins:02}:{secs:02}");
    let is_running = *running.read();

    // Real 1-second auto-tick on WASM via browser Promise + setTimeout (zero extra crates).
    #[cfg(target_arch = "wasm32")]
    use_effect(move || {
        if *running.read() {
            spawn(async move {
                loop {
                    if !*running.read() {
                        break;
                    }
                    let promise = js_sys::Promise::new(&mut |resolve, _| {
                        if let Some(w) = web_sys::window() {
                            let _ = w.set_timeout_with_callback_and_timeout_and_arguments_0(
                                &resolve,
                                1000,
                            );
                        }
                    });
                    let _ = wasm_bindgen_futures::JsFuture::from(promise).await;
                    if *running.read() {
                        let next = *elapsed_secs.read() + 1;
                        elapsed_secs.set(next);
                    }
                }
            });
        }
    });

    rsx! {
        div { class: "ox-ticker-bar",
            div { style: "display:flex;align-items:center;gap:10px;",
                span {
                    class: if is_running { "ox-ticker-dot live" } else { "ox-ticker-dot" },
                }
                span { class: "ox-mono", style: "font-size:1.25rem;font-weight:700;letter-spacing:0.06em;", dir: "ltr", "{formatted}" }
            }
            div { style: "display:flex;gap:6px;",
                button {
                    class: if is_running { "ox-btn ox-btn-sm" } else { "ox-btn ox-btn-primary ox-btn-sm" },
                    r#type: "button",
                    onclick: move |_| {
                        let cur = *running.read();
                        running.set(!cur);
                        if !cur {
                            let next = *elapsed_secs.read() + 1;
                            elapsed_secs.set(next);
                        }
                    },
                    if is_running {
                        if is_fa { "توقف" } else { "Pause" }
                    } else if is_fa {
                        "شروع"
                    } else {
                        "Start"
                    }
                }
                button {
                    class: "ox-lang-btn", r#type: "button",
                    onclick: move |_| {
                        let cur = *elapsed_secs.read();
                        elapsed_secs.set(cur + 60);
                    },
                    dir: "ltr",
                    "+1m"
                }
                button {
                    class: "ox-lang-btn", r#type: "button",
                    onclick: move |_| { running.set(false); elapsed_secs.set(0); },
                    if is_fa { "صفر" } else { "Reset" }
                }
            }
        }
    }
}

/// Computes concise human-readable diagnostic insight from margin/profit metrics.
pub fn analyze_margin_health(revenue_irr: i64, crc_margin_irr: i64, is_fa: bool) -> (&'static str, String) {
    if revenue_irr <= 0 {
        return (
            "var(--text-muted)",
            if is_fa {
                "هنوز درآمدی ثبت نشده است."
            } else {
                "No revenue posted yet."
            }
            .to_string(),
        );
    }
    let pct = (crc_margin_irr as f64 / revenue_irr as f64) * 100.0;
    if pct >= 25.0 {
        (
            "var(--success)",
            if is_fa {
                format!("حاشیه واقعی CRC سالم است ({pct:.1}%). ریسک تورم تحت کنترل.")
            } else {
                format!("Healthy CRC real margin ({pct:.1}%). Inflation risk contained.")
            },
        )
    } else if pct >= 10.0 {
        (
            "var(--warning)",
            if is_fa {
                format!("حاشیه واقعی CRC متوسط ({pct:.1}%). شاخص‌های کلان را بررسی کنید.")
            } else {
                format!("Moderate CRC margin ({pct:.1}%). Review macro-index pricing.")
            },
        )
    } else {
        (
            "var(--danger)",
            if is_fa {
                format!("هشدار: حاشیه واقعی CRC پایین ({pct:.1}%). نیاز به بازنگری قیمت BOM.")
            } else {
                format!("Alert: low CRC margin ({pct:.1}%). Reprice affected BOMs now.")
            },
        )
    }
}
