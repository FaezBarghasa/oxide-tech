use dioxus::prelude::*;

#[derive(Clone, PartialEq)]
pub struct ChartDatum {
    pub label: String,
    pub value: f64,
    pub color: &'static str,
}

/// Pure-Rust zero-JS horizontal bar chart rendered as crisp inline SVG + tabular labels.
#[component]
pub fn BarChart(title: String, data: Vec<ChartDatum>) -> Element {
    let max_val = data
        .iter()
        .map(|d| d.value.abs())
        .fold(0.0f64, f64::max)
        .max(1.0);

    rsx! {
        div { class: "ox-card ox-chart-card",
            h3 { style: "margin:0 0 12px;font-size:0.98rem;", "{title}" }
            if data.is_empty() {
                div { style: "color:var(--text-subtle);font-size:0.84rem;", "—" }
            } else {
                div { style: "display:flex;flex-direction:column;gap:10px;",
                    for item in data {
                        {
                            let pct = ((item.value.abs() / max_val) * 100.0).clamp(2.0, 100.0);
                            let val_fmt = if item.value.fract().abs() < 0.01 {
                                format!("{:.0}", item.value)
                            } else {
                                format!("{:.1}", item.value)
                            };
                            rsx! {
                                div { style: "display:grid;grid-template-columns:minmax(90px,150px) 1fr auto;align-items:center;gap:10px;font-size:0.82rem;",
                                    span { style: "color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", "{item.label}" }
                                    svg {
                                        view_box: "0 0 100 8",
                                        preserve_aspect_ratio: "none",
                                        style: "width:100%;height:10px;border-radius:999px;background:rgba(255,255,255,0.06);overflow:hidden;",
                                        rect {
                                            x: "0", y: "0",
                                            width: "{pct:.2}", height: "8",
                                            rx: "4", fill: "{item.color}",
                                        }
                                    }
                                    span { class: "ox-mono", style: "min-width:48px;text-align:end;color:var(--text);", dir: "ltr", "{val_fmt}" }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/// Pure-Rust zero-JS Donut / Ring gauge rendered via inline SVG `stroke-dasharray`.
#[component]
pub fn DonutChart(title: String, data: Vec<ChartDatum>) -> Element {
    let total: f64 = data.iter().map(|d| d.value.max(0.0)).sum::<f64>().max(1.0);
    let r = 36.0f64;
    let circ = 2.0 * std::f64::consts::PI * r;
    let mut offset = 0.0f64;
    let mut segments: Vec<(String, f64, f64, f64, &'static str)> = Vec::with_capacity(data.len());
    for d in &data {
        let v = d.value.max(0.0);
        let frac = v / total;
        let dash = frac * circ;
        segments.push((d.label.clone(), v, dash, offset, d.color));
        offset += dash;
    }

    rsx! {
        div { class: "ox-card ox-chart-card",
            h3 { style: "margin:0 0 12px;font-size:0.98rem;", "{title}" }
            div { style: "display:flex;flex-wrap:wrap;align-items:center;gap:18px;",
                svg {
                    view_box: "0 0 100 100",
                    style: "width:108px;height:108px;flex-shrink:0;transform:rotate(-90deg);",
                    circle {
                        cx: "50", cy: "50", r: "{r}",
                        fill: "none", stroke: "rgba(255,255,255,0.06)", stroke_width: "12",
                    }
                    for (_lbl, _v, dash, off, color) in &segments {
                        circle {
                            cx: "50", cy: "50", r: "{r}",
                            fill: "none", stroke: "{color}", stroke_width: "12",
                            stroke_dasharray: "{dash:.2} {circ:.2}",
                            stroke_dashoffset: "{-off:.2}",
                        }
                    }
                }
                div { style: "display:flex;flex-direction:column;gap:6px;flex:1;min-width:140px;",
                    for (lbl, v, _d, _o, color) in &segments {
                        div { style: "display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:0.82rem;",
                            div { style: "display:flex;align-items:center;gap:6px;",
                                span { style: "width:9px;height:9px;border-radius:2px;background:{color};display:inline-block;" }
                                span { style: "color:var(--text-muted);", "{lbl}" }
                            }
                            span { class: "ox-mono", dir: "ltr", "{v:.0}" }
                        }
                    }
                }
            }
        }
    }
}
