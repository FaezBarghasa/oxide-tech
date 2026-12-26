# Frontend Design System, RTL & Bilingual i18n

The Oxide-OS v2.0 UI lives in `crates/oxide-ui/` (`Dioxus 0.7`, SSR + WASM). Every font, image, and icon is bundled locally via `asset!()` — zero external CDN or Google Fonts requests.

---

## 1. Routes

| Route | Component | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `/` | `Home` | Public | Industrial hero, 5-slide hardware showcase, KPIs, manifesto, tech stack, live kit catalog |
| `/login` | `Login` | Public | 50/50 split auth screen (visual right / form left in RTL); auto-switches between initial admin claim & login |
| `/executive` | `Executive` | `AppRoute::Executive` | Live KPI counts, admin-only core diagnostics, recent Audit Log table |
| `/ops` | `Ops` | `AppRoute::Ops` | Central warehouse search (`#ops-search`) + `stores_parts` table + `+10` / `-1` stock adjustment |
| `/workbench` | `Workbench` | `AppRoute::Workbench` | Shop-floor `workorders` cards (`ox-grid-auto`) + `+1` / `Complete` progress controls |
| `/vip-portal` | `VipPortal` | Public | OEM catalog with formatted Toman pricing (`CurrencyDisplay::Toman`) |
| `/*` | `NotFound` | Public | Styled RTL/LTR 404 screen with mono path readout |

---

## 2. Obsidian / Copper Design Tokens

Defined in [crates/oxide-ui/src/theme.rs](file:///home/jrad/WebstormProjects/oxide-tech/crates/oxide-ui/src/theme.rs) and contrast-verified in `replica/design/tokens.json` (`13 pairs, 0 failing WCAG AA`):

| Token | Value | Role |
| :--- | :--- | :--- |
| `--bg` | `#09090b` | Root canvas |
| `--surface` | `#111114` | Cards, sidebar, drawers |
| `--elevated` | `#151519` | Badges, nested surfaces |
| `--border` / `--border-subtle` | `#27272a` / `rgba(255,255,255,0.08)` | Structural dividers |
| `--border-input` | `#71717a` | High-contrast input borders |
| `--text` / `--text-muted` / `--text-subtle` | `#f8f8fa` / `#b8b5be` / `#9492a0` | Body & secondary hierarchy |
| `--accent` / `--accent-bright` | `#c1552c` / `#ff7f41` | Primary copper CTA & highlights |
| `--success` / `--warning` / `--danger` | `#10b981` / `#eab308` / `#f87171` | Semantic status |

---

## 3. Bundled Local Assets (`asset!()`)

All 11 assets are copied and fingerprinted by `dx build` into `public/assets/`:
- **Fonts (variable `.woff2`):** `vazirmatn-arabic-wght-normal.woff2`, `vazirmatn-latin-wght-normal.woff2`, `outfit-latin-wght-normal.woff2`, `jetbrains-mono-latin-wght-normal.woff2`
- **Images (`.webp` / `.svg`):** `abstract_logo_symbol.svg`, `auth_hardware_hero_*.webp`, `executive_command_visual_*.webp`, `index_edge_enclosure_*.webp`, `index_lab_oscilloscope_*.webp`, `index_manifesto_silicon_*.webp`, `vip_oem_banner_*.webp`

> **Dioxus 0.7 rule:** Assets must be referenced via `asset!()` in Rust code (`theme.rs`). Listing `asset_dir` in `Dioxus.toml` alone does not guarantee copying/hashing into `public/assets/`.

---

## 4. RTL / LTR Bidi Engineering Rules

1. **`.ox-mono` uses `unicode-bidi: isolate;` without `text-align: left;`:** Keeps monospace part codes and numbers aligned with RTL table headers while preserving LTR character order.
2. **Always wrap signed buttons, paths, and numeric counters in `dir="ltr"`:**
   - `/ops`: `+10`, `-1` buttons (`dir: "ltr"`)
   - `/workbench`: `+1` button (`dir: "ltr"`)
   - `/login`: `<span dir="ltr">/login</span>` and `tel` phone input (`dir: "ltr"`)
   - Hero: `01 / 05` counter and KPI numbers (`23+`, `0 B`, `1500V`, `100%`)
3. **Letter-spacing reset in RTL:** `[dir="rtl"]` resets `letter-spacing: 0 !important;` so Persian glyph joining never breaks.
4. **Search placeholder punctuation:** Avoid trailing `...` in mixed-script RTL placeholders (use `مثلاً STM32 یا CAP`).

---

## 5. Accessibility & Responsive Rules

- **Keyboard focus:** Global `:focus-visible { outline: 2px solid var(--accent-bright); outline-offset: 2px; }`.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` disables image/button transitions.
- **Range slider styling:** `input[type="range"] { accent-color: var(--accent); }` prevents browser-default blue chrome.
- **Mobile workspace collapse (`<= 960px`):** `WorkspaceChrome` hides the desktop sidebar and renders a compact sticky `.ox-ws-mobile-bar` with a toggleable `.ox-ws-drawer`.
- **Adaptive card grid:** `.ox-grid-auto` (`repeat(auto-fit, minmax(320px, 1fr))`) eliminates orphan empty half-rows on `/workbench`.

---

## 6. Reference Screenshots

### Desktop (`1440×900`)

| Route | Preview |
| :--- | :---: |
| `/` (FA / RTL) | ![Home FA](assets/screenshots/desktop-home-fa.png) |
| `/` (EN / LTR) | ![Home EN](assets/screenshots/desktop-home-en.png) |
| `/login` (Split Claim/Auth) | ![Login](assets/screenshots/desktop-login.png) |
| `/executive` (EN / Audit Log) | ![Executive EN](assets/screenshots/desktop-executive-en.png) |
| `/ops` (RTL Table + `+10`/`-1`) | ![Ops](assets/screenshots/desktop-ops.png) |
| `/workbench` (SMT Workorders) | ![Workbench](assets/screenshots/desktop-workbench.png) |
| `404` (`NotFound`) | ![404](assets/screenshots/desktop-404.png) |

### Mobile (`390×844`)

| Home (`/`) | Workspace Topbar (`/vip-portal`) | Hamburger Drawer |
| :---: | :---: | :---: |
| ![Mobile Home](assets/screenshots/mobile-home.png) | ![Mobile VIP Portal](assets/screenshots/mobile-vip-portal.png) | ![Mobile Drawer](assets/screenshots/mobile-vip-drawer.png) |
