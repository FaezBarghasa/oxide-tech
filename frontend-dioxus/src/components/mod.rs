use crate::models::{HardwareCatalogItem, Lang};
use crate::state::AppStore;
use crate::Route;
use dioxus::prelude::*;

/// Strict 3-Zone Top Bar Contract: Brand Wordmark — 4 concise single-line links — 1 primary CTA.
/// Includes a mobile-only slide-down navigation drawer on < 960px viewports.
#[component]
pub fn TopBar() -> Element {
    let mut store = AppStore::use_store();
    let lang = *store.lang.read();
    let logged_in = store.session.read().is_some();
    let mut mobile_open = use_signal(|| false);

    rsx! {
        header { class: "topbar",
            div { class: "container topbar-inner",
                // Zone 1: Single-line Brand Wordmark
                Link { to: Route::Index {}, class: "brand-wordmark",
                    "Oxide Tech"
                }

                // Zone 2: 4 concise single-line navigation links (Desktop)
                nav { class: "nav-links",
                    a { href: "#manifesto", class: "nav-link",
                        {lang.pick("معماری", "Architecture")}
                    }
                    a { href: "#hardware", class: "nav-link",
                        {lang.pick("سخت‌افزارها", "Hardware")}
                    }
                    a { href: "#team", class: "nav-link",
                        {lang.pick("تیم فنی", "Engineering")}
                    }
                    a { href: "#contact", class: "nav-link",
                        {lang.pick("تماس مستقیم", "Contact")}
                    }
                }

                // Zone 3: 1 primary action + compact mobile menu trigger
                div { style: "display: flex; align-items: center; gap: 8px; flex-shrink: 0;",
                    button {
                        class: "btn-ghost",
                        style: "padding: 6px 10px; font-size: 0.78rem; min-height: 38px;",
                        onclick: move |_| {
                            let next = if *store.lang.read() == Lang::Fa { Lang::En } else { Lang::Fa };
                            store.lang.set(next);
                        },
                        {lang.pick("EN", "فا")}
                    }

                    if logged_in {
                        Link { to: Route::Workspace {}, class: "btn-primary",
                            {lang.pick("ورود به پنل اکسید", "Open Oxide-OS")}
                        }
                    } else {
                        Link { to: Route::Login {}, class: "btn-primary",
                            {lang.pick("ورود به سامانه", "Sign In")}
                        }
                    }

                    button {
                        class: "btn-ghost mobile-only",
                        style: "padding: 6px 11px; font-size: 0.82rem; min-height: 40px;",
                        onclick: move |_| {
                            let next = !*mobile_open.read();
                            mobile_open.set(next);
                        },
                        if *mobile_open.read() { "×" } else { "≡" }
                    }
                }
            }

            // Mobile Slide-Down Navigation Drawer
            div { class: if *mobile_open.read() { "mobile-nav-drawer open" } else { "mobile-nav-drawer" },
                a { href: "#manifesto", class: "mobile-nav-link", onclick: move |_| mobile_open.set(false),
                    span { {lang.pick("معماری", "Architecture")} }
                    span { class: "mono", style: "font-size: 0.72rem; color: var(--ink-muted);", "01" }
                }
                a { href: "#hardware", class: "mobile-nav-link", onclick: move |_| mobile_open.set(false),
                    span { {lang.pick("سخت‌افزارها", "Hardware")} }
                    span { class: "mono", style: "font-size: 0.72rem; color: var(--ink-muted);", "02" }
                }
                a { href: "#team", class: "mobile-nav-link", onclick: move |_| mobile_open.set(false),
                    span { {lang.pick("تیم فنی", "Engineering")} }
                    span { class: "mono", style: "font-size: 0.72rem; color: var(--ink-muted);", "03" }
                }
                a { href: "#contact", class: "mobile-nav-link", onclick: move |_| mobile_open.set(false),
                    span { {lang.pick("تماس مستقیم", "Contact")} }
                    span { class: "mono", style: "font-size: 0.72rem; color: var(--ink-muted);", "04" }
                }
            }
        }
    }
}

/// Interactive zero-WebGL-bloat isometric PCB hardware blueprint showcase for instant 60fps rendering on any device.
#[component]
pub fn HardwareBlueprintStage(
    item: HardwareCatalogItem,
    lang: Lang,
    mut layer_view: Signal<u8>,
) -> Element {
    let active_layer = *layer_view.read();

    rsx! {
        div { class: "panel", style: "padding: 18px; display: flex; flex-direction: column; justify-content: space-between; gap: 16px; height: 100%;",
            div { style: "display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;",
                div {
                    div { class: "meta-line",
                        span { class: "mono dir-ltr", "{item.code}" }
                        span { class: "meta-sep", "·" }
                        span { "{item.layers}-Layer PCB" }
                        span { class: "meta-sep", "·" }
                        span { class: "mono dir-ltr", "{item.mcu}" }
                    }
                    h3 { style: "margin-top: 6px; font-size: 1.15rem;",
                        {lang.pick(item.name_fa, item.name_en)}
                    }
                }

                // Interactive layer selector (segmented control)
                div { class: "segmented",
                    button {
                        class: if active_layer == 0 { "seg-btn active" } else { "seg-btn" },
                        onclick: move |_| layer_view.set(0),
                        {lang.pick("نما کلی", "Assembly")}
                    }
                    button {
                        class: if active_layer == 1 { "seg-btn active" } else { "seg-btn" },
                        onclick: move |_| layer_view.set(1),
                        {lang.pick("مسیر مس", "Copper")}
                    }
                    button {
                        class: if active_layer == 2 { "seg-btn active" } else { "seg-btn" },
                        onclick: move |_| layer_view.set(2),
                        {lang.pick("حرارتی", "Thermal")}
                    }
                }
            }

            // Precision SVG industrial PCB schematic rendering (zero external dependency, instant WASM render)
            div {
                style: "position: relative; background: #09090c; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; padding: 14px; min-height: 220px; display: flex; align-items: center; justify-content: center;",
                svg {
                    view_box: "0 0 520 260",
                    width: "100%",
                    style: "max-height: 240px; height: auto;",
                    role: "img",
                    title { "{item.name_en}" }
                    // Subtle PCB coordinate grid
                    defs {
                        pattern { id: "pcbGrid", width: "20", height: "20", pattern_units: "userSpaceOnUse",
                            circle { cx: "2", cy: "2", r: "0.8", fill: "rgba(255,255,255,0.12)" }
                        }
                    }
                    rect { x: "0", y: "0", width: "520", height: "260", fill: "url(#pcbGrid)" }

                    // Main matte obsidian PCB substrate
                    rect {
                        x: "56", y: "32", width: "408", height: "196", rx: "8",
                        fill: if active_layer == 2 { "#181012" } else { "#121318" },
                        stroke: if active_layer == 1 { "#ff7f41" } else { "rgba(255,255,255,0.18)" },
                        stroke_width: "1.5"
                    }

                    // Copper differential pairs / traces
                    path {
                        d: "M 92 84 H 178 L 196 102 H 230 M 92 98 H 172 L 190 116 H 230 M 292 108 H 346 L 368 86 H 426 M 292 128 H 352 L 374 150 H 426 M 260 162 V 196 H 388",
                        fill: "none",
                        stroke: if active_layer == 1 { "#ff7f41" } else { "rgba(255,127,65,0.52)" },
                        stroke_width: if active_layer == 1 { "2.2" } else { "1.4" },
                        stroke_linecap: "round"
                    }

                    // Thermal dissipation contour when Thermal view active
                    if active_layer == 2 {
                        circle { cx: "260", cy: "126", r: "64", fill: "rgba(255,127,65,0.12)" }
                        circle { cx: "260", cy: "126", r: "38", fill: "rgba(217,83,30,0.22)" }
                    }

                    // Central MCU package
                    rect {
                        x: "226", y: "92", width: "68", height: "68", rx: "4",
                        fill: "#1a1b22",
                        stroke: "#ff7f41",
                        stroke_width: "1.4"
                    }
                    text {
                        x: "260", y: "124",
                        text_anchor: "middle",
                        fill: "#f6f6f8",
                        font_size: "10",
                        font_family: "JetBrains Mono, monospace",
                        "{item.code}"
                    }
                    text {
                        x: "260", y: "140",
                        text_anchor: "middle",
                        fill: "#a8a6b2",
                        font_size: "8",
                        font_family: "JetBrains Mono, monospace",
                        "RUST NO_STD"
                    }

                    // Terminal blocks (Left: isolated power & Pt100, Right: RS-485 / CAN-FD)
                    rect { x: "72", y: "66", width: "22", height: "124", rx: "2", fill: "#1b2822", stroke: "rgba(16,185,129,0.55)", stroke_width: "1" }
                    rect { x: "426", y: "66", width: "22", height: "124", rx: "2", fill: "#1c1f28", stroke: "rgba(255,255,255,0.28)", stroke_width: "1" }

                    // Brass M3 mounting standoffs
                    circle { cx: "70", cy: "46", r: "5", fill: "none", stroke: "#eab308", stroke_width: "1.6" }
                    circle { cx: "450", cy: "46", r: "5", fill: "none", stroke: "#eab308", stroke_width: "1.6" }
                    circle { cx: "70", cy: "214", r: "5", fill: "none", stroke: "#eab308", stroke_width: "1.6" }
                    circle { cx: "450", cy: "214", r: "5", fill: "none", stroke: "#eab308", stroke_width: "1.6" }
                }
            }

            p { style: "font-size: 0.875rem; color: var(--ink-secondary);",
                {lang.pick(item.specs_fa, item.specs_en)}
            }
        }
    }
}
