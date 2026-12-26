# Changelog

All notable changes to **Oxide-OS** are documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and commits from `git log`.

## [Unreleased]

### Added
- **Brutal-Review Remediation & Stage 2/3 Service Foundations (HEAD `2158511`+):**
  - **VIP Portal Owner-Scoped Security (`sales.rs`, `crm_admin_ops.rs`, `pages/vip_portal.rs`):** Added `list_vip_orders_for_client` and `upload_bank_slip_for_client` (403 on cross-OEM IDOR), `AppRoute::VipPortal` server fns (`get_my_vip_portal_action`, `place_my_vip_orders_action` with authoritative SurrealDB kit prices, `upload_my_bank_slip_action`, `generate_my_invoice_pdf_action`), real cart checkout, store credit balance, PDF action, and unauthenticated public-wall guard.
  - **Server-Side WebAuthn Anti-Replay (`crates/oxide-services/src/webauthn.rs`):** Single-use 32-byte CSPRNG challenge issuance/consumption (5-min TTL, origin/purpose/owner checks) and strictly monotonic `sign_count` rollback protection with security audit events. *(COSE/ECDSA signature verification awaits `webauthn-rs` at TLS `RP_ID` deployment.)*
  - **Migration `005_full_schema` Ledger Tracking & Strict Seeding (`migrations.rs`, `seed.rs`, `005_full_schema.surql`):** Registered `005_full_schema` in `MIGRATIONS`, removed all 5 silent `let _ = db.query(...)` writes, declared `warehouses`/`workstations`/`operations`/`suppliers`/`quality_checklists` with `UNIQUE` `code` indexes, and added all 5 JSON fixture files under `fixtures/`.
  - **UI Decomposition & PWA Hardening:** Split `pages/ops.rs` (`34.1 KB`) into `pages/ops/{mod,stores_wms,altium_po_rma}.rs` (`< 25 KB` each), trimmed `theme.rs` to `24,744 B` (`< 25 KB`), gated `server_fns/auth_exec.rs` imports with `#[cfg(feature = "server")]`, hardened `sw.js` (`no-store` for `/api/*`/`/_server`/`__data`/JSON, cache-first for static assets), and moved root context docs to `docs/agent-context/`.
  - **Stage 2/3 Foundations (`oxide-services`):** Added `comms.rs` (opt-in Kavenegar/SMS.ir/Bale/Telegram + `@mention` threads), `logistics.rs` (Tipax/Chapar/Barbari/Tehran Peyk waybills), `calibration.rs` (`1500V Hipot`/bath overdue tracking), `attendance.rs` (shift check-in/out duration), and Phase 22 SHA-256 tamper-evident audit hash-chain verifier in `audit.rs`.
  - **New Integration Test Suites & Release WASM Measurement:** Added `audit_99e496c_fixes_tests.rs` (6/6 passing) and `stage2_stage3_foundations_tests.rs` (3/3 passing). Verified full sequential `cargo test -j 1 --workspace --locked` (**36/36 passed** prior to Stage 2/3 additions) and measured release WASM `oxide-os_bg.wasm`: `2,357,891 B` raw / `814,264 B` (`0.78 MB`) `gzip -9` (`< 1.2 MB` Iran-4G target).
- **P0 / P1 / P2 & Phase 01–04 Hardening (`f20f2bb`):**
  - **External Fixtures (`fixtures/`):** Extracted 11 JSON fixture files (`accounts`, `bom_items`, `bom_revisions`, `crm_accounts`, `historical_board_costs`, `kits`, `macro_indices`, `sops`, `stores_parts`, `system_settings`, `users`) aligned with the real roster (Karen, Fatemeh, Marjan, Faez, Monib, Fateh, 7 VIP OEMs; zero `Vahid`/`Zahra`, zero plaintext passwords).
  - **Migration `005_full_schema.surql`:** Extracted inline SurrealQL schema DDL from `crates/oxide-db/src/seed.rs` (loaded via `include_str!`), shrinking `seed.rs` from `44.3 KB` → `8.7 KB`.
  - **Typed DB Row Models (`crates/oxide-db/src/models.rs`):** Added `SurrealValue` structs (`CountRow`, `AuditLogRow`, `KitRow`, `PartRow`, `WorkorderRow`) eliminating all 9 `serde_json::Value` occurrences in `oxide-ui/src/server_fns/`.
  - **Production Env Guard (`src/main.rs` & `.env.example`):** Added fail-closed `SESSION_SECRET` ($\ge 32$ bytes) validation when `OXIDE_ENV=production` and documented `OXIDE_ENV`, `SESSION_SECRET`, `BOOTSTRAP_ADMIN_*`, `OXIDE_FIXTURES_DIR`, `OXIDE_AUTO_SEED`, `OXIDE_SKIP_DEMO_SEED`, and `OXIDE_COOKIE_SECURE`.
  - **Admin User Creation (`crates/oxide-services/src/users.rs`):** Added `CreateUserInput` + `create_user(...)` (permission-gated `users:manage`, off-thread password hashing, works with `require_sms_verification = false`).
  - **WebAuthn Browser Bridge (`crates/oxide-ui/src/browser_bridge.rs`):** Added `webauthn_create_credential` and `webauthn_get_credential` (`navigator.credentials.create`/`get`).
- **Dynamic SLA & Auth Settings Wiring:**
  - `crates/oxide-services/src/sla_worker.rs` now reads `prepayment_deadline_days`, `delivery_grace_hold_days`, and `iranian_holidays_extra` from `system_settings` and executes Step 2 cancellation + `vip_store_credits` rollover inside one atomic `BEGIN TRANSACTION; ... COMMIT TRANSACTION;` block.
  - `crates/oxide-services/src/auth.rs` now wires `require_sms_verification` (default `false`), `allow_webauthn_biometrics`, `max_login_attempts`, and `session_ttl_hours` from `system_settings`.
- **UI & `server_fns` Modular Decomposition:**
  - Shrunk `crates/oxide-ui/src/lib.rs` from `110.5 KB` → `5.2 KB` by extracting `components/chrome.rs` (`Navbar`, `WorkspaceChrome`, `AuthRequiredCard`) and `pages/{home,login,executive,ops,workbench,vip_portal}.rs`.
  - Split `crates/oxide-ui/src/server_fns.rs` (`53.5 KB`) into `crates/oxide-ui/src/server_fns/{mod,auth_exec,wms_plm,finance_pricing,crm_admin_ops}.rs` with `0` `serde_json::Value` and `clippy -p oxide-ui --features server -- -D warnings` green.

### Removed
- Deleted duplicate root `assets/pics/` (`252 KB`, `.webp` versions live in `crates/oxide-ui/assets/pics/`).
- Verified via `sha256sum` and deleted 4 duplicate legacy PNGs in `docs/assets/screenshots/legacy/` (`desktop-{executive,ops,vip-portal,workbench}.png`, saving `~2.7 MB`); updated `docs/VISUAL_COMPARISON.md` to reference `desktop-login.png`.

### Added (Prior Phases 1–6 Baseline)
- **Phases 1–6 pure-Rust ERP, MES, WMS, Accounting v2, Pricing, CRM v2, SLA & BI (5-crate architecture):**
  - **Phase 1 (`oxide-services`):** `mes.rs` (post-test triage & 3-strike approval gate), `timetracker.rs` (idempotent offline stopwatch sync), `todos.rs` (Smart To-Do Hub + factory alerts), `settings.rs`, `audit.rs`. Fixed SurrealDB 4.1.5 `RecordId` projection/filter in `todos.rs`.
  - **Phase 2 (`oxide-services`, migration `002`):** `wms.rs` (7 canonical warehouses, negative-stock-locked transfers, cycle counts, 100-board buffer, substitutes, 100–500 pack PO + freight landed cost), `altium.rs` (CSV BOM parser, `stores_parts` match, read-only ECO archive), `mrp.rs` (hybrid MTS/MTO + 1%–5% scrap + station load), `rma.rs` (paid Non-VAT repair invoice + balanced GL). Added `/ops` bilingual tabs and `wms_mrp_rma_tests.rs`.
  - **Phase 3 (`oxide-services`, migration `003`):** `accounting.rs` (integer `Rial`/`RialSum` double-entry GL, fiscal period lock, Trial Balance, party statements, Sayadi check lifecycle with bounce reversal + To-Do alert, piecework payroll cash-advance debt rollover, P&L Historical vs. CRC Real Margin), `pricing.rs` (Macro-Index up/down editor + asymmetric reference price engine booking `GL 4300 Procurement Profit Margin` on cheaper buys and cascading BOM upward on higher buys). Added `AppRoute::Accounting`/`Pricing`, `pages/accounting.rs` (`/accounting`), `pages/pricing.rs` (`/pricing`), and `accounting_pricing_tests.rs`.
  - **Phase 4 (`oxide-services`, migration `004`):** `crm.rs` (7 OEM profiles, public wall lead intake, 1-click Graduate Lead to VIP Account, engineering samples, OEM Health Score, volume-tiered quotes), `sales.rs` (50% prepayment, VIP Store Credit auto-apply, bank-slip SLA pause), `sla_worker.rs` (5-business-day Nowruz/Friday-aware prepayment cancel, 10-day balance cancel to VIP Store Credit, `run_sla_sweep_now`, Tokio `spawn_sla_worker`), `cms.rs` (bilingual headless CMS). Added `AppRoute::Crm`/`Admin`, `pages/crm_vip.rs` (`/crm`), `pages/admin.rs` (`/admin`), and `sla_and_security_tests.rs`.
  - **Phase 5 (`oxide-services` & `oxide-ui`):** `analytics.rs` (Executive BI snapshot, CSV export, SHA-256 + Trial Balance backup verification), `predictions.rs` (stockout runway & dead-stock alerts), `Cache-Control: no-store` header (`HeaderValue::from_static`) on all authenticated `#[server]` routes, `get_executive_bi_action`, and `analytics_predictions_backup_tests.rs`.
  - **Phase 6 (Cutover Prep):** Added `docs/PHASE6_CUTOVER_RUNBOOK.md` and verified full `dx build --fullstack --platform web --force-sequential` (`24.23s`).
- **Documentation suite:**
  - `docs/ARCHITECTURE.md` — 6-crate dependency graph, request/auth sequence diagram, invariants, and environment variables (`ae0ac6d`).
  - `docs/SECURITY.md` — cookie-only `HttpOnly; SameSite=Lax` auth, Scrypt KDF, rate-limiting, RBAC, and audit integrity rules (`ae0ac6d`).
  - `docs/DATABASE.md` — SurrealDB 4.1.5 schema/index catalog from migrations `000`–`001` and verified gotchas (`ae0ac6d`).
  - `docs/API_SERVER_FNS.md` — complete Dioxus 0.7 `#[server]` RPC reference (`ae0ac6d`).
  - `docs/FRONTEND_AND_I18N.md` — Obsidian/Copper tokens, `asset!()` bundling, RTL/LTR bidi rules, accessibility, and mobile collapse (`5b87d28`).
  - `docs/TESTING_AND_QA.md` — quality gates, test inventory (`15/15` incl. `500/500` golden vectors), and ephemeral `mem://` Playwright checklist (`5b87d28`).
- **Release E2E gate & parity matrix:** Added `make e2e-release` target in `Makefile` and honest 14-module parity matrix in `README.md` (`ad257d3`).
- **Cookie-only auth & native HTTP status codes:**
  - Added `service_err` / `http_err` mapping `ServiceError::status_code()` to native HTTP `400`/`401`/`403`/`404`/`409`/`429` responses inside Dioxus `#[server]` functions (`3778eb4`).
  - Added `set_session_cookie` emitting `oxide_session=<token>; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800` (plus `; Secure` when `OXIDE_COOKIE_SECURE=true`/`1`) and clearing on logout (`3778eb4`).
- **Full bilingual `EN`/`FA` UI coverage:** Translated below-the-fold `/` sections, `AuthRequiredCard`, `Executive` (incl. `action_en`), `Ops` table headers, and `VipPortal` (`name_en`) (`7440444`).
- **Optional admin phone persistence:** Wired `#claim-phone` through `claim_admin_action` → `oxide_services::auth::claim_super_admin` and asserted persistence in `auth_integration` (`b0e70fb`).

### Changed
- **Removed `localStorage` session tokens:** Dropped `SESSION_STORAGE_KEY` and `token: String` parameters from all private `#[server]` functions and `SessionInfo`; server now reads `Cookie: oxide_session=<token>` exclusively via `FullstackContext::extract::<HeaderMap, _>()` (`1e6f22b`).
- **Visual & RTL/LTR parity upgrades:**
  - Collapsed `WorkspaceChrome` sidebar into sticky `.ox-ws-mobile-bar` + toggleable `.ox-ws-drawer` at `<= 960px` (`b0e70fb`).
  - Fixed `/login` RTL split orientation (`visual` right / `form` left), strengthened banner/auth scrims, added ambient copper trace accent to `.ox-pcb-bg`, and switched `/workbench` cards to adaptive `.ox-grid-auto` (`1e6f22b`).
  - Added global `:focus-visible`, `input[type="range"] { accent-color: var(--accent); }`, `@media (prefers-reduced-motion: reduce)`, and removed floating `.ox-fab` (`b0e70fb`).
  - Fixed `.ox-mono` (`unicode-bidi: isolate;` without `text-align: left;`) for clean RTL table alignment and added `dir="ltr"` to `/ops` `+10`/`-1` and `/workbench` `+1` buttons (`b0e70fb`, `1e6f22b`).
- **Upgraded `docs/RUNBOOK.md` & `README.md`:** Replaced stale v1 references with v2.0 monolith build, TLS cookie, rollback, and documentation index (`5b87d28`).

### Fixed
- **Audit integrity on workorders:** Verified `UPDATE workorders ... RETURN VALUE type::string(id)` before calling `ctx.record_audit(...)` so nonexistent IDs return `HTTP 404` instead of logging false updates (`b0e70fb`).
- **Audit log IDs:** Projected `type::string(id) AS id` in `list_audit_logs_action` instead of dropping SurrealDB `RecordId`s (`b0e70fb`).
- **Public health fingerprint disclosure:** Stripped `architecture` string from public `get_health()` (retained inside protected `get_executive_summary_action`) (`b0e70fb`).
- **Workspace clippy & manifest cleanliness:** Derived `Default` on `Lang`, collapsed nested `if` blocks, and removed unused dependencies (`oxide-core`, `oxide-calculators`, `gloo-storage`) for zero-warning `cargo clippy --workspace --all-targets -- -D warnings` (`b0e70fb`, `7440444`).
- **Git hygiene:** Added `.oxide/` to `.gitignore` (`7440444`).

## [2.0.0] - 2026-12-25

### Added
- **Oxide-OS v2.0 pure-Rust monolith:** Single-binary workspace (`oxide-os`, `oxide-core`, `oxide-calculators`, `oxide-db`, `oxide-services`, `oxide-ui`) running Dioxus 0.7 fullstack + embedded SurrealDB 4.1.5 (`SurrealKV`).
- **Local offline assets & design tokens:** Bundled 4 variable `.woff2` fonts (`Vazirmatn`, `Outfit`, `JetBrains Mono`), 6 `.webp` hardware images, and `abstract_logo_symbol.svg` via `asset!()`, with WCAG AA verified tokens (`9c47d23`, `e52d20a`, `86d60ab`).
- **Auth & RBAC hardening:** Atomic `claim_super_admin`, per-identifier login rate limiting, `type::string(id)` query normalization, JSON `null` → `NONE` coercion, and `auth_full_lifecycle_in_memory_surreal` integration test (`827e682`, `9774ca6`, `05e2bb3`, `be50141`).
- **Session & audit endpoints:** Added `get_session_action` and `list_audit_logs_action`, plus `adjust_part_stock_action` and `update_workorder_progress_action` (`a5d627d`, `b0e70fb`).
- **Playwright E2E assertions:** Console error checks, font loading validation, and `EN`/`FA` language toggle checks (`c13563b`).

### Removed
- Cleaned up legacy TypeScript frontend files outside `legacy/v1-ts-react/` (`5ca919e`).
