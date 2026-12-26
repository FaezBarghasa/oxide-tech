use dioxus::prelude::*;

#[derive(Clone, Copy, PartialEq)]
pub struct ViewerDevice {
    pub code: &'static str,
    pub title_fa: &'static str,
    pub short_fa: &'static str,
    pub badge: &'static str,
    pub img: Asset,
}

/// Pure-Rust / CSS-3D Interactive CAD & Hologram Viewer (zero external JS/Three.js bloat).
/// Supports pointer-drag orbit, layered Z-axis explode slider, camera presets (3/4, Front, Top, CAD),
/// hologram wireframe mode, and instant reset.
#[component]
pub fn HologramViewer(
    devices: Vec<ViewerDevice>,
    active_idx: Signal<usize>,
    is_fa: bool,
) -> Element {
    let mut explode = use_signal(|| 0i32);
    let mut yaw = use_signal(|| -22.0f64);
    let mut pitch = use_signal(|| 12.0f64);
    let mut cad_mode = use_signal(|| false);
    let mut preset = use_signal(|| "iso");
    let mut dragging = use_signal(|| false);
    let mut last_x = use_signal(|| 0.0f64);
    let mut last_y = use_signal(|| 0.0f64);

    let len = devices.len().max(1);
    let idx = (*active_idx.read()).min(len - 1);
    let active = devices[idx];

    let exp = *explode.read();
    let exp_z = (exp as f64) * 1.15; // max ~115px Z separation across layers
    let cur_yaw = *yaw.read();
    let cur_pitch = *pitch.read();
    let is_cad = *cad_mode.read();
    let cur_preset = *preset.read();

    let stage_cls = if is_cad {
        "ox-holo-stage cad-mode"
    } else {
        "ox-holo-stage"
    };

    rsx! {
        div { class: "ox-showcase ox-holo-card",
            div { class: "ox-showcase-head",
                div { style: "font-weight:600;display:flex;align-items:center;gap:8px;",
                    span { class: "ox-mono", style: "color:var(--accent-bright);", "{active.code}" }
                    span { "{active.title_fa}" }
                }
                div { style: "display:flex;gap:6px;",
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        aria_label: if is_fa { "قبلی" } else { "Previous" },
                        onclick: move |_| {
                            let cur = *active_idx.read();
                            active_idx.set(if cur == 0 { len - 1 } else { cur - 1 });
                        },
                        "‹"
                    }
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        aria_label: if is_fa { "بعدی" } else { "Next" },
                        onclick: move |_| {
                            let cur = *active_idx.read();
                            active_idx.set((cur + 1) % len);
                        },
                        "›"
                    }
                }
            }

            div {
                class: "{stage_cls}",
                onpointerdown: move |e| {
                    dragging.set(true);
                    let pt = e.client_coordinates();
                    last_x.set(pt.x);
                    last_y.set(pt.y);
                },
                onpointermove: move |e| {
                    if *dragging.read() {
                        let pt = e.client_coordinates();
                        let dx = pt.x - *last_x.read();
                        let dy = pt.y - *last_y.read();
                        last_x.set(pt.x);
                        last_y.set(pt.y);
                        let ny = (*yaw.read() + dx * 0.45).clamp(-65.0, 65.0);
                        let np = (*pitch.read() - dy * 0.35).clamp(-35.0, 55.0);
                        yaw.set(ny);
                        pitch.set(np);
                        preset.set("free");
                    }
                },
                onpointerup: move |_| dragging.set(false),
                onpointerleave: move |_| dragging.set(false),

                // Corner CAD reticles
                span { class: "ox-holo-corner tl" }
                span { class: "ox-holo-corner tr" }
                span { class: "ox-holo-corner bl" }
                span { class: "ox-holo-corner br" }

                div { class: "ox-holo-scene",
                    div {
                        class: "ox-holo-stack",
                        style: "transform: rotateX({cur_pitch}deg) rotateY({cur_yaw}deg);",

                        // Layer 0: Rear Anodized Enclosure Plate
                        div {
                            class: "ox-holo-layer ox-holo-back",
                            style: "transform: translateZ({-exp_z}px);",
                        }
                        // Layer 1: 4-Layer FR4 PCB Wireframe Plane
                        div {
                            class: "ox-holo-layer ox-holo-pcb",
                            style: "transform: translateZ({-exp_z * 0.45}px);",
                            span { class: "ox-mono ox-holo-tag", "4L ENIG · GND/PWR" }
                        }
                        // Layer 2: Primary Hardware Render
                        div {
                            class: "ox-holo-layer ox-holo-core",
                            style: "transform: translateZ(0px);",
                            img {
                                src: active.img,
                                alt: active.title_fa,
                                draggable: "false",
                            }
                        }
                        // Layer 3: Front Hologram / Sensor Overlay
                        div {
                            class: "ox-holo-layer ox-holo-glass",
                            style: "transform: translateZ({exp_z * 0.65}px);",
                            span { class: "ox-mono ox-holo-tag", "{active.badge}" }
                        }
                    }
                }

                span { class: "ox-stage-badge", "{active.badge}" }
                span { class: "ox-holo-hint ox-mono", if is_fa { "بکشید · 3D" } else { "DRAG · 3D" } }
            }

            div { class: "ox-holo-controls",
                div { class: "ox-holo-slider-wrap",
                    label { r#for: "holo-explode", if is_fa { "انفجاری" } else { "Explode" } }
                    input {
                        id: "holo-explode", r#type: "range", min: "0", max: "100",
                        value: "{exp}",
                        oninput: move |e| {
                            if let Ok(v) = e.value().parse::<i32>() { explode.set(v); }
                        },
                    }
                    span { class: "ox-mono", style: "min-width:34px;font-size:0.74rem;color:var(--text-muted);", dir: "ltr", "{exp}%" }
                }
                div { class: "ox-holo-btns",
                    button {
                        class: if cur_preset == "iso" { "ox-lang-btn active" } else { "ox-lang-btn" },
                        r#type: "button", dir: "ltr",
                        onclick: move |_| { yaw.set(-22.0); pitch.set(12.0); preset.set("iso"); },
                        "3/4"
                    }
                    button {
                        class: if cur_preset == "front" { "ox-lang-btn active" } else { "ox-lang-btn" },
                        r#type: "button",
                        onclick: move |_| { yaw.set(0.0); pitch.set(0.0); preset.set("front"); },
                        if is_fa { "جلو" } else { "Front" }
                    }
                    button {
                        class: if cur_preset == "top" { "ox-lang-btn active" } else { "ox-lang-btn" },
                        r#type: "button",
                        onclick: move |_| { yaw.set(0.0); pitch.set(38.0); preset.set("top"); },
                        if is_fa { "بالا" } else { "Top" }
                    }
                    button {
                        class: if is_cad { "ox-lang-btn active" } else { "ox-lang-btn" },
                        r#type: "button", dir: "ltr",
                        onclick: move |_| {
                            let cur = *cad_mode.read();
                            cad_mode.set(!cur);
                        },
                        "CAD"
                    }
                    button {
                        class: "ox-lang-btn", r#type: "button",
                        aria_label: if is_fa { "بازنشانی" } else { "Reset" },
                        onclick: move |_| {
                            yaw.set(-22.0);
                            pitch.set(12.0);
                            explode.set(0);
                            cad_mode.set(false);
                            preset.set("iso");
                        },
                        "↺"
                    }
                }
            }

            div { class: "ox-showcase-tabs",
                for (i, d) in devices.iter().enumerate() {
                    button {
                        r#type: "button",
                        class: if idx == i { "ox-showcase-tab active" } else { "ox-showcase-tab" },
                        onclick: move |_| active_idx.set(i),
                        "{d.short_fa}"
                    }
                }
            }
        }
    }
}
