# Oxide-OS v2.0 — Monolithic Pure-Rust Industrial ERP, MES & VIP OEM Platform

Single-binary pure-Rust application (**Dioxus 0.7 fullstack** + embedded **SurrealDB 4.1.5 / SurrealKV**) with direct in-process service calls (`oxide-ui` → `oxide-services` → `oxide-db` → `oxide-calculators` → `oxide-core`).

![Oxide-OS Home Showcase (RTL)](docs/assets/screenshots/desktop-home-fa.png)

| Executive Dashboard (EN / LTR) | Operations & Inventory (FA / RTL) |
| :---: | :---: |
| ![Executive Dashboard](docs/assets/screenshots/desktop-executive-en.png) | ![Operations Table](docs/assets/screenshots/desktop-ops.png) |

## Workspace Members

| Crate | Role |
| :--- | :--- |
| **`oxide-os` (root)** | Monolithic fullstack entrypoint (`src/main.rs`). |
| **`crates/oxide-core/`** | Exact integer `Rial(i64)` / `RialSum(i128)` money math, Jalali calendar, RBAC, bilingual FA/EN `i18n`, validation, and DTOs. |
| **`crates/oxide-calculators/`** | Manufacturing, MRP, dynamic pricing, asymmetric purchase rule, and 500-vector golden parity suite. |
| **`crates/oxide-db/`** | Embedded SurrealDB 4.1.5 schema, transactional migrations (`migrations/000..004`), and seed fixtures. |
| **`crates/oxide-services/`** | In-process auth, settings, audit, MES, timetracker, todos, WMS (7 warehouses), Altium BOM, MRP, RMA, Accounting v2, Dynamic Pricing, CRM v2, VIP Sales, SLA Worker, CMS, Analytics BI, and Warehouse Predictions. |
| **`crates/oxide-ui/`** | Dioxus 0.7 fullstack UI (`/`, `/login`, `/executive`, `/ops`, `/accounting`, `/pricing`, `/crm`, `/admin`, `/workbench`, `/vip-portal`), bundled local `.woff2` fonts & WebP assets via `asset!()`. |

## Quick Start

```bash
# Format, test (incl. 500/500 golden vectors & in-memory SurrealDB auth integration tests)
cargo fmt --check
cargo test --workspace

# Dev / Debug fullstack build
dx build --fullstack --platform web --force-sequential

# Optimized Release fullstack build (server ~63 MB, .wasm ~1.5 MB raw / ~0.51 MB gz)
dx build --fullstack --platform web --release --force-sequential

# Strict Playwright E2E gate
OXIDE_BASE_URL=http://127.0.0.1:8080 npx playwright test tests/e2e/mobile-rtl-wasm.spec.mjs
```

## Documentation

| Document | Scope |
| :--- | :--- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 6-crate workspace diagram, request/data flow, invariants, env vars |
| [docs/SECURITY.md](docs/SECURITY.md) | Cookie-only `HttpOnly` auth, Scrypt, native HTTP status codes, RBAC, audit rules |
| [docs/DATABASE.md](docs/DATABASE.md) | SurrealDB 4.1.5 schema & indexes, verified gotchas, SurrealKV notes |
| [docs/API_SERVER_FNS.md](docs/API_SERVER_FNS.md) | Complete Dioxus `#[server]` RPC reference |
| [docs/FRONTEND_AND_I18N.md](docs/FRONTEND_AND_I18N.md) | Obsidian/Copper tokens, `asset!()` bundling, RTL/LTR bidi & responsive rules |
| [docs/VISUAL_COMPARISON.md](docs/VISUAL_COMPARISON.md) | Side-by-side all-pages screenshot gallery (Legacy TS/React vs Rust v2.0) |
| [docs/TESTING_AND_QA.md](docs/TESTING_AND_QA.md) | Quality gates, test inventory, ephemeral Playwright E2E checklist |
| [docs/RUNBOOK.md](docs/RUNBOOK.md) | Build, deploy, rollback, TLS cookie flags, backups |
| [docs/PHASE6_CUTOVER_RUNBOOK.md](docs/PHASE6_CUTOVER_RUNBOOK.md) | Phase 6 staging rehearsal (`192.168.100.121`), Iranian VPS cutover, legacy retirement gate |
| [CHANGELOG.md](CHANGELOG.md) | Release and commit history (Keep a Changelog format) |
| [docs/oxide-tech-product-design-guide.md](docs/oxide-tech-product-design-guide.md) | Product design & UX guide |
| [docs/oxide-tech-visual-identity.md](docs/oxide-tech-visual-identity.md) | Brand visual identity & typography guide |

> **Legacy Reference & Honest Scope:** The frozen TS/React app lives in `legacy/v1-ts-react/` (`49,011` LOC across 14 backend route modules; requires `packages/shared/oxideMath.ts` import path fix to build standalone). See [`docs/RUNBOOK.md`](docs/RUNBOOK.md) for deployment notes.

## Parity Matrix (vs `legacy/v1-ts-react/`)

| Module / Capability | Status | Notes |
| :--- | :--- | :--- |
| Public showcase (`/`) & OEM catalog (`/vip-portal`) | **Shipped** | Local `.woff2` fonts & WebP assets, bilingual FA/EN |
| Auth & bootstrap (`/login`) | **Shipped** | Scrypt, atomic claim w/ phone, `HttpOnly; SameSite=Lax` cookie-only sessions, native HTTP `401`/`403`/`404`/`409`/`429` |
| Executive dashboard (`/executive`) & Audit Log | **Shipped** | RBAC-gated KPIs + live SurrealDB audit table |
| Warehouse inventory (`/ops`) | **Shipped** | Search + live `+10` / `-1` stock adjustments audited in DB |
| SMT Workbench (`/workbench`) | **Shipped** | Live `+1` / `Complete` workorder progress updates (`RETURN VALUE` verified) |
| Golden math engine (`oxide-calculators`) | **Shipped** | `500/500` bit-exact vectors matching `packages/shared/oxideMath.ts` |
| `pricing`, `mes`, `wms`, `altium`, `mrp`, `rma` | **Shipped (Phases 1–2 & 3)** | 7 warehouses, negative-stock lock, ECO archive, landed cost PO, paid RMA, Macro-Index & BOM cascade (`/ops`, `/pricing`) |
| `accountingV2`, `crmV2`, `sales` / `sla_worker`, `cms`, `analytics` | **Shipped (Phases 3–5)** | Balanced integer GL, Sayadi checks, cash-advance rollover, 7 OEMs, 5d/10d Nowruz SLA, store credit, BI & SHA-256 backup (`/accounting`, `/crm`, `/admin`) |
| `calibrationAttendance`, `comms`, `copilot`, `vendorPortal` | Deferred (Day 31+) | Post-freeze extras per Phase 6 runbook |
