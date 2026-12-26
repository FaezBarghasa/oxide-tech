use dioxus::prelude::*;

pub static FONT_VAZIR_ARABIC: Asset = asset!("/assets/fonts/vazirmatn-arabic-wght-normal.woff2");
pub static FONT_VAZIR_LATIN: Asset = asset!("/assets/fonts/vazirmatn-latin-wght-normal.woff2");
pub static FONT_OUTFIT_LATIN: Asset = asset!("/assets/fonts/outfit-latin-wght-normal.woff2");
pub static FONT_JBMONO_LATIN: Asset = asset!("/assets/fonts/jetbrains-mono-latin-wght-normal.woff2");

pub static IMG_LOGO: Asset = asset!("/assets/images/abstract_logo_symbol.svg");
pub static IMG_AUTH_HERO: Asset = asset!("/assets/images/auth_hardware_hero_1797423050428.webp");
pub static IMG_EXEC_BANNER: Asset =
    asset!("/assets/images/executive_command_visual_1797423052763.webp");
pub static IMG_ENCLOSURE: Asset = asset!("/assets/images/index_edge_enclosure_1797423893169.webp");
pub static IMG_OSCILLOSCOPE: Asset =
    asset!("/assets/images/index_lab_oscilloscope_1797423896416.webp");
pub static IMG_SILICON: Asset = asset!("/assets/images/index_manifesto_silicon_1797423891823.webp");
pub static IMG_VIP_BANNER: Asset = asset!("/assets/images/vip_oem_banner_1797423051272.webp");

pub fn build_stylesheet() -> String {
    format!(
        r#"
@font-face {{
  font-family: 'Vazirmatn Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url('{vaz_ar}') format('woff2');
  unicode-range: U+0600-06FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFF;
}}
@font-face {{
  font-family: 'Vazirmatn Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url('{vaz_lat}') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}}
@font-face {{
  font-family: 'Outfit Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url('{outfit}') format('woff2');
}}
@font-face {{
  font-family: 'JetBrains Mono Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 800;
  src: url('{jbmono}') format('woff2');
}}
:root {{
  --bg: #09090b;
  --surface: #111114;
  --elevated: #151519;
  --border: #27272a;
  --border-subtle: rgba(255,255,255,0.08);
  --border-input: #71717a;
  --text: #f8f8fa;
  --text-muted: #b8b5be;
  --text-subtle: #9492a0;
  --accent: #c1552c;
  --accent-bright: #ff7f41;
  --on-accent: #ffffff;
  --success: #10b981;
  --warning: #eab308;
  --danger: #f87171;
  --font-sans: 'Vazirmatn Variable', 'Outfit Variable', system-ui, -apple-system, sans-serif;
  --font-mono: 'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, monospace;
}}
*, *::before, *::after {{ box-sizing: border-box; }}
html, body {{
  margin: 0; padding: 0; min-height: 100dvh;
  background: var(--bg); color: var(--text);
  font-family: var(--font-sans); line-height: 1.75;
  -webkit-font-smoothing: antialiased;
  overflow-x: hidden;
}}
[dir="rtl"] h1, [dir="rtl"] h2, [dir="rtl"] h3, [dir="rtl"] p, [dir="rtl"] a, [dir="rtl"] button, [dir="rtl"] label, [dir="rtl"] input {{
  letter-spacing: 0 !important;
}}
.ox-shell {{ min-height: 100dvh; background: var(--bg); color: var(--text); }}
.ox-mono {{ font-family: var(--font-mono); font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: isolate; }}
input[type="range"] {{ -webkit-appearance: none; appearance: none; background: transparent; cursor: pointer; height: 22px; }}
input[type="range"]::-webkit-slider-runnable-track {{ height: 6px; border-radius: 999px; background: var(--bg-surface-2, #23262e); border: 1px solid var(--border-subtle); }}
input[type="range"]::-webkit-slider-thumb {{ -webkit-appearance: none; appearance: none; margin-top: -5px; width: 16px; height: 16px; border-radius: 50%; background: var(--accent); border: 2px solid #0b0d11; box-shadow: 0 0 0 2px rgba(201,122,58,0.28); }}
input[type="range"]::-moz-range-track {{ height: 6px; border-radius: 999px; background: var(--bg-surface-2, #23262e); border: 1px solid var(--border-subtle); }}
input[type="range"]::-moz-range-thumb {{ width: 16px; height: 16px; border-radius: 50%; background: var(--accent); border: 2px solid #0b0d11; }}
.ox-auth-mobile-brand {{ display: none; align-items: center; justify-content: space-between; margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid var(--border-subtle); }}
.ox-holo-stage {{ position: relative; height: 340px; overflow: hidden; display: flex; align-items: center; justify-content: center; perspective: 1100px; cursor: grab; user-select: none; background: radial-gradient(circle at 50% 45%, rgba(201,122,58,0.10), rgba(8,10,14,0.96) 68%); border-top: 1px solid var(--border-subtle); border-bottom: 1px solid var(--border-subtle); }}
.ox-holo-stage:active {{ cursor: grabbing; }}
.ox-holo-stage.cad-mode {{ background: radial-gradient(circle at 50% 50%, rgba(56,189,248,0.12), rgba(6,10,18,0.98) 70%), repeating-linear-gradient(0deg, rgba(56,189,248,0.08) 0 1px, transparent 1px 28px), repeating-linear-gradient(90deg, rgba(56,189,248,0.08) 0 1px, transparent 1px 28px); }}
.ox-holo-scene {{ width: 78%; height: 78%; display: flex; align-items: center; justify-content: center; transform-style: preserve-3d; }}
.ox-holo-stack {{ position: relative; width: 100%; height: 100%; transform-style: preserve-3d; transition: transform 0.28s cubic-bezier(0.22,1,0.36,1); }}
.ox-holo-layer {{ position: absolute; inset: 0; border-radius: 12px; transition: transform 0.28s cubic-bezier(0.22,1,0.36,1), border-color 0.25s; display: flex; align-items: center; justify-content: center; }}
.ox-holo-back {{ background: linear-gradient(135deg, rgba(24,26,32,0.92), rgba(10,11,14,0.96)); border: 1px solid rgba(201,122,58,0.35); box-shadow: inset 0 0 24px rgba(0,0,0,0.65); }}
.ox-holo-pcb {{ background: repeating-linear-gradient(45deg, rgba(201,122,58,0.11) 0 2px, transparent 2px 14px); border: 1px dashed rgba(201,122,58,0.55); align-items: flex-end; justify-content: flex-start; padding: 10px; }}
.ox-holo-core {{ overflow: hidden; border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 22px 48px rgba(0,0,0,0.62); }}
.ox-holo-core img {{ width: 100%; height: 100%; object-fit: cover; pointer-events: none; }}
.ox-holo-stage.cad-mode .ox-holo-core img {{ filter: grayscale(1) sepia(1) hue-rotate(165deg) saturate(2.2) brightness(0.92); opacity: 0.72; }}
.ox-holo-glass {{ border: 1px solid rgba(201,122,58,0.45); background: linear-gradient(145deg, rgba(255,255,255,0.06), rgba(201,122,58,0.04)); align-items: flex-start; justify-content: flex-end; padding: 10px; pointer-events: none; }}
.ox-holo-stage.cad-mode .ox-holo-glass {{ border-color: rgba(56,189,248,0.65); }}
.ox-holo-tag {{ font-size: 0.66rem; padding: 2px 7px; border-radius: 999px; background: rgba(9,9,11,0.78); color: var(--accent-bright); border: 1px solid rgba(201,122,58,0.4); }}
.ox-holo-stage.cad-mode .ox-holo-tag {{ color: #7dd3fc; border-color: rgba(56,189,248,0.55); }}
.ox-holo-corner {{ position: absolute; width: 14px; height: 14px; border-color: rgba(201,122,58,0.6); pointer-events: none; }}
.ox-holo-stage.cad-mode .ox-holo-corner {{ border-color: rgba(56,189,248,0.8); }}
.ox-holo-corner.tl {{ top: 10px; left: 10px; border-top: 2px solid; border-left: 2px solid; }}
.ox-holo-corner.tr {{ top: 10px; right: 10px; border-top: 2px solid; border-right: 2px solid; }}
.ox-holo-corner.bl {{ bottom: 10px; left: 10px; border-bottom: 2px solid; border-left: 2px solid; }}
.ox-holo-corner.br {{ bottom: 10px; right: 10px; border-bottom: 2px solid; border-right: 2px solid; }}
.ox-holo-hint {{ position: absolute; bottom: 10px; inset-inline-end: 12px; font-size: 0.68rem; padding: 2px 8px; border-radius: 999px; background: rgba(9,9,11,0.72); color: var(--text-subtle); border: 1px solid var(--border-subtle); pointer-events: none; }}
.ox-holo-controls {{ display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; background: rgba(12,14,18,0.85); }}
.ox-holo-slider-wrap {{ display: flex; align-items: center; gap: 8px; flex: 1; min-width: 170px; font-size: 0.8rem; color: var(--text-muted); }}
.ox-holo-slider-wrap input[type="range"] {{ flex: 1; min-width: 80px; }}
.ox-holo-btns {{ display: flex; flex-wrap: wrap; gap: 5px; }}
.ox-lang-btn.active {{ background: rgba(201,122,58,0.18); border-color: var(--accent); color: var(--accent-bright); }}
h1, h2 {{ text-wrap: balance; }}
:focus-visible {{ outline: 2px solid var(--accent-bright); outline-offset: 2px; }}
.ox-pcb-bg {{
  background-image:
    radial-gradient(circle at 82% 14%, rgba(193,85,44,0.18), transparent 44%),
    radial-gradient(circle at 12% 72%, rgba(255,127,65,0.09), transparent 38%),
    linear-gradient(125deg, transparent 48%, rgba(255,127,65,0.04) 49%, transparent 50%),
    linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px);
  background-size: 100% 100%, 100% 100%, 100% 100%, 56px 56px, 56px 56px;
}}

/* Navbar */
.ox-nav {{
  position: sticky; top: 0; z-index: 40;
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 14px 28px;
  background: rgba(9,9,11,0.92); backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border-subtle);
}}
.ox-brand {{
  display: inline-flex; align-items: center; gap: 10px;
  font-family: var(--font-mono); font-weight: 700; font-size: 1rem;
  color: var(--text); text-decoration: none; direction: ltr; white-space: nowrap; flex-shrink: 0;
}}
.ox-brand img {{ width: 28px; height: 28px; }}
.ox-brand-accent {{ color: var(--accent-bright); }}
.ox-nav-center {{ display: flex; align-items: center; gap: 22px; }}
.ox-nav-link {{ color: var(--text-muted); text-decoration: none; font-size: 0.88rem; white-space: nowrap; transition: color 120ms; }}
.ox-nav-link:hover, .ox-nav-link.active {{ color: var(--text); }}
.ox-nav-actions {{ display: flex; align-items: center; gap: 10px; flex-shrink: 0; }}
.ox-lang-btn {{
  padding: 6px 10px; border-radius: 6px; border: 1px solid var(--border-subtle);
  background: transparent; color: var(--text-muted); font-family: var(--font-mono); font-size: 0.78rem; cursor: pointer;
}}
.ox-lang-btn:hover {{ color: var(--text); border-color: var(--border-input); }}
.ox-menu-btn {{
  display: none; padding: 7px 10px; border-radius: 6px;
  border: 1px solid var(--border-subtle); background: var(--surface); color: var(--text); cursor: pointer;
}}
.ox-drawer {{
  display: flex; flex-direction: column; gap: 12px; padding: 16px 24px 20px;
  background: var(--surface); border-bottom: 1px solid var(--border-subtle);
}}

/* Buttons */
.ox-btn {{
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  padding: 10px 18px; border-radius: 7px; border: 1px solid transparent;
  background: var(--accent); color: var(--on-accent);
  font-family: var(--font-sans); font-weight: 600; font-size: 0.9rem;
  text-decoration: none; cursor: pointer; white-space: nowrap; transition: background 120ms;
}}
.ox-btn:hover {{ background: #d9531e; }}
.ox-btn:disabled {{ opacity: 0.55; cursor: not-allowed; }}
.ox-btn-ghost {{ background: transparent; border-color: var(--border); color: var(--text); }}
.ox-btn-ghost:hover {{ background: var(--surface); border-color: var(--border-input); }}
.ox-btn-sm {{ padding: 6px 12px; font-size: 0.82rem; }}

/* Hero */
.ox-hero {{
  max-width: 1320px; margin: 0 auto; padding: 48px 28px 36px;
  display: grid; grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr); gap: 40px; align-items: center;
}}
.ox-eyebrow {{
  display: inline-flex; align-items: center; gap: 10px;
  color: var(--accent-bright); font-size: 0.84rem; font-weight: 600; margin-bottom: 16px;
}}
.ox-eyebrow-line {{ width: 28px; height: 2px; background: var(--accent-bright); display: inline-block; }}
.ox-hero h1 {{ font-size: clamp(2rem, 3.8vw, 3.35rem); line-height: 1.24; margin: 0 0 18px; font-weight: 800; }}
.ox-hero-accent {{ color: var(--accent-bright); display: block; margin-top: 6px; }}
.ox-hero-ticker {{
  display: flex; align-items: center; gap: 12px; margin-bottom: 18px;
  font-family: var(--font-mono); font-size: 0.82rem; color: var(--text-subtle);
}}
.ox-hero-ticker strong {{ color: var(--accent-bright); font-family: var(--font-sans); font-size: 0.9rem; }}
.ox-hero-lead {{ color: var(--text-muted); font-size: 1rem; margin: 0 0 28px; max-width: 56ch; }}
.ox-hero-ctas {{ display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }}
.ox-kpi-strip {{
  max-width: 1320px; margin: 0 auto; padding: 20px 28px 44px;
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px;
  border-top: 1px solid var(--border-subtle);
}}
.ox-kpi {{ padding: 14px 4px; }}
.ox-kpi-val {{ font-size: 1.6rem; font-weight: 800; color: var(--text); font-family: var(--font-mono); }}
.ox-kpi-lbl {{ font-size: 0.84rem; color: var(--text-subtle); margin-top: 2px; }}

/* Showcase Card */
.ox-showcase {{
  background: var(--surface); border: 1px solid var(--border); border-radius: 12px; overflow: hidden;
  box-shadow: 0 20px 50px -24px rgba(0,0,0,0.8);
}}
.ox-showcase-head {{
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 12px 16px; border-bottom: 1px solid var(--border-subtle); font-size: 0.84rem;
}}
.ox-showcase-stage {{ position: relative; background: #0c0c0f; aspect-ratio: 4 / 3; overflow: hidden; }}
.ox-showcase-stage img {{ width: 100%; height: 100%; object-fit: cover; transition: transform 240ms ease, filter 240ms ease; }}
.ox-stage-badge {{
  position: absolute; top: 12px; inset-inline-end: 12px;
  padding: 4px 10px; border-radius: 6px;
  background: rgba(9,9,11,0.85); border: 1px solid var(--border);
  font-family: var(--font-mono); font-size: 0.72rem; color: var(--text-muted); direction: ltr;
}}
.ox-showcase-controls {{
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 14px; border-top: 1px solid var(--border-subtle); font-size: 0.78rem; color: var(--text-subtle);
}}
.ox-showcase-tabs {{
  display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));
  border-top: 1px solid var(--border-subtle); background: #0c0c0f;
}}
.ox-showcase-tab {{
  padding: 10px 6px; border: none; border-inline-start: 1px solid var(--border-subtle);
  background: transparent; color: var(--text-subtle); font-family: var(--font-sans); font-size: 0.72rem;
  cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}}
.ox-showcase-tab.active {{ color: var(--accent-bright); background: rgba(193,85,44,0.12); font-weight: 600; }}

/* Sections */
.ox-section {{ max-width: 1320px; margin: 0 auto; padding: 64px 28px; border-top: 1px solid var(--border-subtle); }}
.ox-section-title {{ font-size: clamp(1.5rem, 2.5vw, 2.2rem); margin: 0 0 10px; font-weight: 700; }}
.ox-section-sub {{ color: var(--text-muted); margin: 0 0 28px; max-width: 64ch; }}
.ox-grid-2 {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; align-items: center; }}
.ox-grid-3 {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }}
.ox-grid-4 {{ display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }}
.ox-card {{ background: var(--surface); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 22px; }}
.ox-card-img {{ width: 100%; border-radius: 10px; border: 1px solid var(--border-subtle); object-fit: cover; max-height: 360px; }}
.ox-badge {{
  display: inline-block; padding: 3px 9px; border-radius: 999px;
  font-size: 0.74rem; font-weight: 600; border: 1px solid var(--border);
  background: var(--elevated); color: var(--text-muted);
}}
.ox-badge-ok {{ color: var(--success); border-color: rgba(16,185,129,0.35); background: rgba(16,185,129,0.08); }}
.ox-badge-accent {{ color: var(--accent-bright); border-color: rgba(255,127,65,0.35); background: rgba(255,127,65,0.08); }}

/* Auth 50/50 split */
.ox-grid-auto {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 18px; }}
.ox-auth-split {{ min-height: 100dvh; display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); background: var(--bg); }}
.ox-auth-visual {{ order: 1; position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; padding: 28px 40px; background: #060608; }}
.ox-auth-form-pane {{ order: 2; display: flex; flex-direction: column; justify-content: space-between; padding: 24px 40px; border-inline-start: 1px solid var(--border-subtle); }}
.ox-auth-visual img.ox-auth-bg {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.58; }}
.ox-auth-visual::after {{ content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(9,9,11,0.72) 0%, rgba(9,9,11,0.48) 38%, rgba(9,9,11,0.97) 100%); }}
.ox-auth-visual > * {{ position: relative; z-index: 2; }}
.ox-form-grid-2 {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }}
.ox-field {{ display: flex; flex-direction: column; gap: 6px; }}
.ox-label {{ font-size: 0.84rem; color: var(--text-muted); }}
.ox-input {{
  padding: 10px 12px; border-radius: 7px; border: 1px solid var(--border-input);
  background: var(--surface); color: var(--text); font-family: var(--font-sans); font-size: 0.92rem;
}}
.ox-input:focus {{ outline: 2px solid var(--accent-bright); outline-offset: 1px; border-color: var(--accent-bright); }}
.ox-auth-meta {{
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px;
  padding-top: 18px; border-top: 1px solid rgba(255,255,255,0.14); font-size: 0.82rem;
}}

/* Workspace Chrome */
.ox-ws {{ min-height: 100dvh; display: grid; grid-template-columns: 248px minmax(0, 1fr); background: var(--bg); }}
.ox-ws-side {{
  background: var(--surface); border-inline-end: 1px solid var(--border-subtle);
  padding: 20px 16px; display: flex; flex-direction: column; gap: 18px;
}}
.ox-ws-nav {{ display: flex; flex-direction: column; gap: 6px; }}
.ox-ws-link {{
  display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 7px;
  color: var(--text-muted); text-decoration: none; font-size: 0.88rem;
}}
.ox-ws-link:hover {{ background: var(--elevated); color: var(--text); }}
.ox-ws-link.active {{ background: rgba(193,85,44,0.16); color: var(--accent-bright); font-weight: 600; }}
.ox-ws-mobile-bar {{
  display: none; position: sticky; top: 0; z-index: 40;
  align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 16px; background: rgba(9,9,11,0.95); backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border-subtle);
}}
.ox-ws-drawer {{
  display: flex; flex-direction: column; gap: 8px; padding: 12px 16px 16px;
  background: var(--surface); border-bottom: 1px solid var(--border-subtle);
}}
.ox-ws-main {{ padding: 28px 32px; min-width: 0; }}
.ox-banner {{
  position: relative; border-radius: 12px; overflow: hidden; border: 1px solid var(--border);
  margin-bottom: 24px; min-height: 148px; display: flex; align-items: flex-end; padding: 22px 26px;
}}
.ox-banner img {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.36; }}
.ox-banner::after {{ content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, rgba(9,9,11,0.45), rgba(9,9,11,0.94)); }}
.ox-banner > div {{ position: relative; z-index: 2; }}

/* Table */
.ox-table-wrap {{ overflow-x: auto; border: 1px solid var(--border-subtle); border-radius: 10px; background: var(--surface); }}
.ox-table {{ width: 100%; border-collapse: collapse; font-size: 0.88rem; }}
.ox-table th {{ text-align: start; padding: 12px 14px; color: var(--text-subtle); border-bottom: 1px solid var(--border); font-weight: 600; white-space: nowrap; }}
.ox-table td {{ padding: 12px 14px; border-bottom: 1px solid var(--border-subtle); }}
.ox-table tr:last-child td {{ border-bottom: none; }}

/* Removed floating FAB */

/* Footer */
.ox-footer {{
  border-top: 1px solid var(--border-subtle); padding: 28px;
  color: var(--text-subtle); font-size: 0.84rem;
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
  max-width: 1320px; margin: 0 auto;
}}

/* Micro-Interactions & Motion Craft (GPU-composited, reduced-motion safe) */
@keyframes ox-fade-up {{
  from {{ opacity: 0; transform: translate3d(0, 10px, 0); }}
  to {{ opacity: 1; transform: translate3d(0, 0, 0); }}
}}
@keyframes ox-bar-grow {{
  from {{ transform: scaleX(0); }}
  to {{ transform: scaleX(1); }}
}}
.ox-card, .ox-kpi, .ox-banner, .ox-chart-card {{
  animation: ox-fade-up 0.36s cubic-bezier(0.22, 1, 0.36, 1) both;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease, box-shadow 0.22s ease;
}}
.ox-card:hover, .ox-kpi:hover {{
  transform: translate3d(0, -2px, 0);
  border-color: rgba(201, 122, 58, 0.38);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.36), 0 0 0 1px rgba(201, 122, 58, 0.14);
}}
.ox-btn, .ox-lang-btn, .ox-showcase-tab, .ox-ws-link {{
  transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease, box-shadow 0.2s ease;
}}
.ox-btn:active, .ox-lang-btn:active {{
  transform: translate3d(0, 1px, 0) scale(0.985);
}}
.ox-btn-primary:hover {{
  box-shadow: 0 6px 20px rgba(201, 122, 58, 0.34);
}}
.ox-chart-card svg rect {{
  transform-box: fill-box;
  transform-origin: left center;
  animation: ox-bar-grow 0.52s cubic-bezier(0.22, 1, 0.36, 1) both;
}}
.ox-ws-drawer {{
  animation: ox-fade-up 0.2s cubic-bezier(0.22, 1, 0.36, 1) both;
}}

/* Slide-over sub-drawer & Print stylesheet */
.ox-drawer-backdrop {{
  position: fixed; inset: 0; z-index: 80;
  background: rgba(5, 6, 8, 0.72); backdrop-filter: blur(4px);
  display: flex; justify-content: flex-end;
}}
.ox-drawer-panel {{
  width: min(520px, 100vw); height: 100vh;
  background: var(--bg-surface); border-inline-start: 1px solid var(--border-subtle);
  display: flex; flex-direction: column; overflow: hidden;
  animation: ox-fade-up 0.2s cubic-bezier(0.22, 1, 0.36, 1) both;
}}
.ox-drawer-head {{
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 20px; border-bottom: 1px solid var(--border-subtle);
}}
.ox-drawer-body {{ padding: 20px; overflow-y: auto; flex: 1; }}
.ox-modal-backdrop {{
  position: fixed; inset: 0; z-index: 90;
  background: rgba(5, 6, 8, 0.76); backdrop-filter: blur(5px);
  display: flex; align-items: center; justify-content: center; padding: 16px;
}}
.ox-modal-card {{
  width: min(560px, 100%); max-height: 85vh;
  background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: 14px;
  display: flex; flex-direction: column; overflow: hidden;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  animation: ox-fade-up 0.2s cubic-bezier(0.22, 1, 0.36, 1) both;
}}
.ox-ticker-bar {{
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 14px; border-radius: 10px;
  background: rgba(12, 14, 18, 0.85); border: 1px solid var(--border-subtle);
  margin-bottom: 12px;
}}
.ox-ticker-dot {{ width: 9px; height: 9px; border-radius: 50%; background: var(--text-subtle); display: inline-block; }}
.ox-ticker-dot.live {{ background: var(--success); box-shadow: 0 0 10px var(--success); }}
@media print {{
  .ox-nav, .ox-ws-side, .ox-ws-mobile-bar, .ox-ws-drawer, .ox-btn, .ox-lang-btn, .ox-drawer-backdrop {{ display: none !important; }}
  body, .ox-shell, .ox-ws, .ox-ws-main, .ox-card {{ background: #fff !important; color: #000 !important; box-shadow: none !important; border-color: #ccc !important; }}
  .ox-ws {{ grid-template-columns: 1fr !important; }}
}}

/* Responsive */
@media (prefers-reduced-motion: reduce) {{
  *, *::before, *::after {{ animation: none !important; transition: none !important; }}
}}
@media (max-width: 960px) {{
  .ox-hero, .ox-grid-2, .ox-auth-split, .ox-ws {{ grid-template-columns: 1fr; }}
  .ox-grid-3, .ox-grid-4, .ox-kpi-strip {{ grid-template-columns: repeat(2, minmax(0, 1fr)); }}
  .ox-auth-visual {{ min-height: 220px; }}
  .ox-ws-side {{ display: none; }}
  .ox-ws-mobile-bar {{ display: flex; }}
}}
@media (max-width: 768px) {{
  .ox-nav {{ padding: 12px 16px; }}
  .ox-nav-center {{ display: none; }}
  .ox-menu-btn {{ display: inline-flex; }}
  .ox-hero {{ padding: 28px 16px 24px; gap: 24px; }}
  .ox-kpi-strip {{ padding: 16px 16px 76px; }}
  .ox-section {{ padding: 40px 16px; }}
  .ox-grid-3, .ox-grid-4 {{ grid-template-columns: 1fr; }}
  .ox-form-grid-2 {{ grid-template-columns: 1fr; }}
  .ox-auth-form-pane {{ padding: 20px 18px; border-inline-end: none; }}
  .ox-auth-visual {{ display: none; }}
  .ox-auth-mobile-brand {{ display: flex; }}
  .ox-hero-ctas a, .ox-hero-ctas button {{ width: 100%; justify-content: center; }}
  .ox-ws-main {{ padding: 20px 16px; }}
  .ox-showcase-tabs {{ grid-template-columns: repeat(3, minmax(0, 1fr)); }}
}}
"#,
        vaz_ar = FONT_VAZIR_ARABIC,
        vaz_lat = FONT_VAZIR_LATIN,
        outfit = FONT_OUTFIT_LATIN,
        jbmono = FONT_JBMONO_LATIN,
    )
}
