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

#[derive(Clone, PartialEq)]
pub struct LineSeries {
    pub name: String,
    pub color: &'static str,
    pub points: Vec<f64>,
}

/// Vertical column chart (inline SVG) with horizontal gridlines and tabular value labels.
#[component]
pub fn ColumnChart(title: String, data: Vec<ChartDatum>) -> Element {
    let max_val = data
        .iter()
        .map(|d| d.value.abs())
        .fold(0.0f64, f64::max)
        .max(1.0);
    let count = data.len().max(1) as f64;
    let slot = 100.0 / count;
    let bar_w = (slot * 0.56).max(4.0);

    rsx! {
        div { class: "ox-card ox-chart-card",
            h3 { style: "margin:0 0 12px;font-size:0.98rem;", "{title}" }
            svg {
                view_box: "0 0 100 60",
                role: "img",
                "aria-label": "{title}",
                style: "width:100%;height:160px;display:block;",
                for gy in [10.0, 25.0, 40.0, 52.0] {
                    line { x1: "0", y1: "{gy}", x2: "100", y2: "{gy}", stroke: "rgba(255,255,255,0.08)", stroke_width: "0.35" }
                }
                for (i, d) in data.iter().enumerate() {
                    {
                        let h = ((d.value.abs() / max_val) * 42.0).max(1.5);
                        let x = (i as f64) * slot + (slot - bar_w) * 0.5;
                        let y = 52.0 - h;
                        let tx = x + bar_w * 0.5;
                        rsx! {
                            rect { x: "{x:.2}", y: "{y:.2}", width: "{bar_w:.2}", height: "{h:.2}", rx: "1.2", fill: "{d.color}" }
                            text { x: "{tx:.2}", y: "58", font_size: "3.1", fill: "#9ca3af", text_anchor: "middle", "{d.label}" }
                        }
                    }
                }
            }
        }
    }
}

/// Multi-series SVG Line & Area chart (supports historical cost curves & macro overlays).
#[component]
pub fn LineAreaChart(title: String, labels: Vec<String>, series: Vec<LineSeries>) -> Element {
    let max_val = series
        .iter()
        .flat_map(|s| s.points.iter().copied())
        .fold(0.0f64, f64::max)
        .max(1.0);
    let min_val = series
        .iter()
        .flat_map(|s| s.points.iter().copied())
        .fold(f64::MAX, f64::min);
    let lo = if min_val.is_finite() {
        min_val.min(0.0)
    } else {
        0.0
    };
    let span = (max_val - lo).max(1.0);

    rsx! {
        div { class: "ox-card ox-chart-card",
            div { style: "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;",
                h3 { style: "margin:0;font-size:0.98rem;", "{title}" }
                div { style: "display:flex;flex-wrap:wrap;gap:10px;font-size:0.74rem;",
                    for s in &series {
                        span { style: "display:inline-flex;align-items:center;gap:4px;color:var(--text-muted);",
                            span { style: "width:8px;height:8px;border-radius:50%;background:{s.color};display:inline-block;" }
                            "{s.name}"
                        }
                    }
                }
            }
            svg {
                view_box: "0 0 100 52",
                role: "img",
                "aria-label": "{title}",
                style: "width:100%;height:165px;display:block;",
                for gy in [6.0, 18.0, 30.0, 42.0] {
                    line { x1: "2", y1: "{gy}", x2: "98", y2: "{gy}", stroke: "rgba(255,255,255,0.08)", stroke_width: "0.35" }
                }
                for s in &series {
                    {
                        let n = s.points.len().max(2);
                        let coords: Vec<(f64, f64)> = s.points.iter().enumerate().map(|(i, v)| {
                            let x = 2.0 + (i as f64 / (n - 1) as f64) * 96.0;
                            let y = 42.0 - ((*v - lo) / span) * 36.0;
                            (x, y)
                        }).collect();
                        let line_pts: String = coords.iter().map(|(x, y)| format!("{x:.2},{y:.2}")).collect::<Vec<_>>().join(" ");
                        let area_pts = format!("2,42 {line_pts} 98,42");
                        rsx! {
                            polygon { points: "{area_pts}", fill: "{s.color}", fill_opacity: "0.10" }
                            polyline { points: "{line_pts}", fill: "none", stroke: "{s.color}", stroke_width: "1.1", stroke_linejoin: "round", stroke_linecap: "round" }
                            for (x, y) in coords {
                                circle { cx: "{x:.2}", cy: "{y:.2}", r: "1.2", fill: "{s.color}" }
                            }
                        }
                    }
                }
                for (i, lbl) in labels.iter().enumerate() {
                    {
                        let n = labels.len().max(2);
                        let x = 2.0 + (i as f64 / (n - 1) as f64) * 96.0;
                        rsx! {
                            text { x: "{x:.2}", y: "49.5", font_size: "2.9", fill: "#9ca3af", text_anchor: "middle", "{lbl}" }
                        }
                    }
                }
            }
        }
    }
}

/// Compact inline SVG Sparkline for KPI cards.
#[component]
pub fn Sparkline(points: Vec<f64>, color: &'static str) -> Element {
    let max_v = points.iter().copied().fold(0.0f64, f64::max).max(1.0);
    let min_v = points.iter().copied().fold(f64::MAX, f64::min);
    let lo = if min_v.is_finite() { min_v } else { 0.0 };
    let span = (max_v - lo).max(1.0);
    let n = points.len().max(2);
    let pts: String = points
        .iter()
        .enumerate()
        .map(|(i, v)| {
            let x = (i as f64 / (n - 1) as f64) * 100.0;
            let y = 22.0 - ((*v - lo) / span) * 18.0;
            format!("{x:.1},{y:.1}")
        })
        .collect::<Vec<_>>()
        .join(" ");
    rsx! {
        svg {
            view_box: "0 0 100 24",
            style: "width:100%;height:28px;display:block;",
            polyline { points: "{pts}", fill: "none", stroke: "{color}", stroke_width: "2", stroke_linecap: "round", stroke_linejoin: "round" }
        }
    }
}

/// Semicircular 180° Radial Gauge (buffer %, capacity load %, SLA health %).
#[component]
pub fn RadialGauge(title: String, value_pct: f64, color: &'static str) -> Element {
    let pct = value_pct.clamp(0.0, 100.0);
    let arc_len = std::f64::consts::PI * 36.0;
    let dash = (pct / 100.0) * arc_len;
    rsx! {
        div { class: "ox-card ox-chart-card", style: "text-align:center;",
            h3 { style: "margin:0 0 8px;font-size:0.95rem;", "{title}" }
            svg {
                view_box: "0 0 100 58",
                role: "img",
                "aria-label": "{title}",
                style: "width:150px;height:86px;margin:0 auto;display:block;",
                path { d: "M 14 50 A 36 36 0 0 1 86 50", fill: "none", stroke: "rgba(255,255,255,0.08)", stroke_width: "9", stroke_linecap: "round" }
                path { d: "M 14 50 A 36 36 0 0 1 86 50", fill: "none", stroke: "{color}", stroke_width: "9", stroke_linecap: "round", stroke_dasharray: "{dash:.2} {arc_len:.2}" }
                text { x: "50", y: "46", font_size: "13", font_weight: "700", fill: "#f3f4f6", text_anchor: "middle", "{pct:.0}%" }
            }
        }
    }
}

/// Tapered Conversion Funnel chart (Leads → Samples → VIP → Repeat).
#[component]
pub fn FunnelChart(title: String, stages: Vec<ChartDatum>) -> Element {
    let max_v = stages
        .iter()
        .map(|s| s.value.max(0.0))
        .fold(0.0f64, f64::max)
        .max(1.0);
    rsx! {
        div { class: "ox-card ox-chart-card",
            h3 { style: "margin:0 0 12px;font-size:0.98rem;", "{title}" }
            div { style: "display:flex;flex-direction:column;align-items:center;gap:6px;",
                for s in stages {
                    {
                        let w = ((s.value.max(0.0) / max_v) * 100.0).clamp(18.0, 100.0);
                        rsx! {
                            div {
                                style: "width:{w:.1}%;padding:7px 12px;border-radius:8px;background:{s.color};color:#0b0d11;font-size:0.8rem;font-weight:700;display:flex;justify-content:space-between;align-items:center;",
                                span { "{s.label}" }
                                span { class: "ox-mono", dir: "ltr", "{s.value:.0}" }
                            }
                        }
                    }
                }
            }
        }
    }
}

#[derive(Clone, PartialEq)]
pub struct ScatterPoint {
    pub x: f64,
    pub y: f64,
    pub label: String,
    pub color: &'static str,
}

/// X/Y Scatter Plot (e.g. cost vs lead-time / defect rate).
#[component]
pub fn ScatterPlot(title: String, points: Vec<ScatterPoint>) -> Element {
    let max_x = points.iter().map(|p| p.x).fold(0.0f64, f64::max).max(1.0);
    let max_y = points.iter().map(|p| p.y).fold(0.0f64, f64::max).max(1.0);
    rsx! {
        div { class: "ox-card ox-chart-card",
            h3 { style: "margin:0 0 10px;font-size:0.98rem;", "{title}" }
            svg {
                view_box: "0 0 100 60",
                role: "img",
                "aria-label": "{title}",
                style: "width:100%;height:150px;display:block;",
                for gy in [10.0, 25.0, 40.0, 52.0] {
                    line { x1: "6", y1: "{gy}", x2: "96", y2: "{gy}", stroke: "rgba(255,255,255,0.08)", stroke_width: "0.35" }
                }
                for p in points {
                    {
                        let cx = 6.0 + (p.x.max(0.0) / max_x) * 88.0;
                        let cy = 52.0 - (p.y.max(0.0) / max_y) * 42.0;
                        rsx! {
                            circle { cx: "{cx:.2}", cy: "{cy:.2}", r: "2.3", fill: "{p.color}", fill_opacity: "0.85" }
                            text { x: "{cx:.2}", y: "{(cy - 3.2).max(4.0):.2}", font_size: "2.7", fill: "#cbd5e1", text_anchor: "middle", "{p.label}" }
                        }
                    }
                }
            }
        }
    }
}

/// Intensity Heatmap Grid (e.g. station × day load or warehouse × SKU coverage).
#[component]
pub fn HeatmapGrid(
    title: String,
    rows: Vec<String>,
    cols: Vec<String>,
    values: Vec<Vec<f64>>,
) -> Element {
    let max_v = values
        .iter()
        .flat_map(|r| r.iter().copied())
        .fold(0.0f64, f64::max)
        .max(1.0);
    let col_style = format!(
        "display:grid;grid-template-columns:88px repeat({}, minmax(0, 1fr));gap:4px;align-items:center;",
        cols.len().max(1)
    );
    rsx! {
        div { class: "ox-card ox-chart-card",
            h3 { style: "margin:0 0 12px;font-size:0.98rem;", "{title}" }
            div { style: "display:flex;flex-direction:column;gap:4px;font-size:0.74rem;",
                div { style: "{col_style}",
                    span {}
                    for c in &cols {
                        span { style: "text-align:center;color:var(--text-subtle);", "{c}" }
                    }
                }
                for (ri, rname) in rows.iter().enumerate() {
                    div { style: "{col_style}",
                        span { style: "color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", "{rname}" }
                        for (ci, _) in cols.iter().enumerate() {
                            {
                                let v = values.get(ri).and_then(|r| r.get(ci)).copied().unwrap_or(0.0);
                                let alpha = (0.14 + (v / max_v) * 0.78).clamp(0.14, 0.92);
                                rsx! {
                                    div {
                                        class: "ox-mono",
                                        style: "padding:6px 0;text-align:center;border-radius:6px;background:rgba(201,122,58,{alpha:.2});color:#f8fafc;",
                                        dir: "ltr",
                                        "{v:.0}"
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
