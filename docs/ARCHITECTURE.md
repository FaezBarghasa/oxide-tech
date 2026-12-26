# Oxide-OS v2.0 Architecture

Oxide-OS v2.0 is a **single-binary monolithic pure-Rust application** combining a Dioxus 0.7 fullstack UI (SSR + WASM), in-process domain services, deterministic financial/manufacturing calculators, and an embedded SurrealDB 4.1.5 (`SurrealKV`) database.

> **Design Principle:** Zero Node/Bun runtime in production, zero inner HTTP/REST/protobuf hops between UI and business logic, zero external CDN dependencies, and offline-first operation.

---

## 1. Crate Dependency Graph

```mermaid
flowchart TD
    APP["oxide-os (src/main.rs)\nSingle Monolithic Binary"] --> UI["oxide-ui\nDioxus 0.7 Fullstack\nSSR + WASM + #[server]"]
    UI --> CORE["oxide-core\nRial(i64)/i128, Jalali,\nRBAC, i18n, Validation, DTOs"]
    UI -. "feature = server" .-> SVC["oxide-services\nAuth, Users, Audit,\nSecurity, Rate Limiter"]
    SVC --> CORE
    SVC --> DB["oxide-db\nSurrealDB 4.1.5\nMigrations + Seed"]
    CALC["oxide-calculators\nMRP, Dynamic Pricing,\n500 Golden Vectors"] --> CORE
```

| Crate | Path | Responsibility | Feature Notes |
| :--- | :--- | :--- | :--- |
| **`oxide-os`** | [src/main.rs](file:///home/jrad/WebstormProjects/oxide-tech/src/main.rs) | Initializes `tracing_subscriber` (server only) and calls `dioxus::launch(oxide_ui::App)` | Root binary |
| **`oxide-core`** | `crates/oxide-core/` | Pure domain primitives: `Rial(i64)`, `RialSum(i128)`, Jalali calendar (1390–1420 verified), RBAC (`AppRoute`, `can_access_route`), bilingual `i18n` (`Lang`, `UiKey`), validation, DTOs | WASM + Server compatible |
| **`oxide-calculators`** | `crates/oxide-calculators/` | Manufacturing cost, BOM roll-up, MRP, dynamic pricing, asymmetric purchase cascade rule (`EXPENSIVE_BUY_CASCADE_UP`) | Verified against 500 bit-exact golden vectors from `packages/shared/oxideMath.ts` |
| **`oxide-db`** | `crates/oxide-db/` | Embedded `Surreal<Any>` handle (`surrealkv://` or `mem://`), versioned SQL migrations (`000`–`005`, all ledger-tracked in `schema_migrations`), typed `SurrealValue` row models (`models.rs`), and strict idempotent external JSON fixture loader (16 JSON files in `fixtures/*.json` via `seed.rs`, `8,427 B`, zero silent write errors) | Server only |
| **`oxide-services`** | `crates/oxide-services/` | `OxideContext`, Scrypt password hashing, `DashMap` session cache, per-identifier rate limiter, atomic admin claim, user management, WebAuthn anti-replay (`webauthn.rs`), audit logger + SHA-256 hash chain (`audit.rs`), MES/WMS/Altium/MRP/RMA/Accounting v2/Pricing/CRM v2/Sales/SLA/CMS/BI/Predictions, plus Stage 2/3 foundations (`comms.rs`, `logistics.rs`, `calibration.rs`, `attendance.rs`) | Server only |
| **`oxide-ui`** | `crates/oxide-ui/` | Dioxus 0.7 router (`lib.rs` `5.2 KB`), `components/chrome.rs` + `pages/{home,login,executive,accounting,pricing,crm_vip,admin,workbench,vip_portal}.rs` + `pages/ops/{mod,stores_wms,altium_po_rma}.rs` (all `< 25 KB`), `theme.rs` (`24,744 B`), modular `server_fns/{mod,auth_exec,wms_plm,finance_pricing,crm_admin_ops}.rs` (`0` `serde_json::Value`), hardened `sw.js` (`no-store` for API/RPCs), `asset!()` fonts/images | `web` & `server` features |

---

## 2. Request & Data Flow

```mermaid
sequenceDiagram
    participant Browser as Browser (WASM)
    participant Server as oxide-os (Dioxus 0.7 Server)
    participant Svc as oxide-services
    participant DB as SurrealDB 4.1.5 (Embedded)

    Browser->>Server: POST /api/login_action (identifier, password)
    Server->>Svc: auth::login(&ctx, ident, pass, "id:<norm>")
    Svc->>DB: SELECT user WHERE username/email matches
    Svc->>Svc: Scrypt verify + generate 32B hex token
    Svc->>DB: INSERT sessions (token_hash = SHA-256)
    Server-->>Browser: HTTP 200 + Set-Cookie: oxide_session=<tok>; HttpOnly; SameSite=Lax

    Browser->>Server: POST /api/adjust_part_stock_action (Cookie sent automatically)
    Server->>Server: read_session_cookie() via FullstackContext::extract::<HeaderMap>
    Server->>Svc: verify_session(&ctx, token) + RBAC(AppRoute::Ops)
    Server->>DB: UPDATE stores_parts ... RETURN VALUE stock_qty
    Server->>Svc: ctx.record_audit(...)
    Server-->>Browser: HTTP 200 (updated qty)
```

---

## 3. Core Invariants

1. **Exact Integer Money:** All monetary math uses `Rial(i64)` / `RialSum(i128)` — zero floating-point currency rounding drift.
2. **Bit-Exact Pricing Oracle:** `crates/oxide-calculators/tests/golden_parity.rs` checks 500 vectors against the frozen TS oracle (`packages/shared/oxideMath.ts`).
3. **Single Session Authority:** Raw session tokens exist only inside the `HttpOnly` cookie and hashed (`SHA-256`) inside SurrealDB `sessions.token_hash`.
4. **Offline-First Assets:** All 4 `.woff2` variable fonts, 6 `.webp` images, and 1 `.svg` logo are bundled via Dioxus `asset!()` into `public/assets/` — zero external network requests at runtime.
5. **Typed Server Errors:** `ServiceError::status_code()` maps directly to `ServerFnError::ServerError { code, message, details: None }` so proxies and clients see real HTTP `400/401/403/404/409/429` codes.

---

## 4. Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `SURREALDB_URL` | `surrealkv://data/oxide-os.surrealkv` | Embedded storage path (`mem://` for ephemeral tests) |
| `SURREALDB_NS` | `oxide` | SurrealDB namespace |
| `SURREALDB_DB` | `erp` | SurrealDB database name |
| `SURREALDB_USER` / `SURREALDB_PASS` | unset | Optional root credentials for remote SurrealDB |
| `IP` / `PORT` | Dioxus default (`127.0.0.1:8080`) | HTTP listen address and port |
| `OXIDE_ENV` | `development` | Runtime mode (`development` / `staging` / `production`); fail-closed `SESSION_SECRET` guard active in `production` |
| `SESSION_SECRET` | unset | Required in `production` ($\ge 32$ bytes) |
| `OXIDE_FIXTURES_DIR` | `fixtures` | Path to external JSON seed fixtures (`./fixtures`, `../../fixtures` fallback) |
| `OXIDE_AUTO_SEED` | `true` | Toggle automatic fixture loading on empty tables |
| `OXIDE_SKIP_DEMO_SEED` | `false` | Set `1`/`true` to skip loading optional enterprise fixtures |
| `OXIDE_COOKIE_SECURE` | `false` | Set `true` or `1` behind HTTPS to append `; Secure` to `oxide_session` |
| `RUST_LOG` | `info` | `tracing_subscriber` log filter |

---

## 5. Related Documents

- [Security & Auth Model](SECURITY.md)
- [Database Schema & SurrealDB Gotchas](DATABASE.md)
- [Server Functions API Reference](API_SERVER_FNS.md)
- [Frontend Design System, RTL & i18n](FRONTEND_AND_I18N.md)
- [Testing & QA Guide](TESTING_AND_QA.md)
- [Operations Runbook](RUNBOOK.md)
