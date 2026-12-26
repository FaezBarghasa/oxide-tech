# Changelog

All notable changes to **Oxide-OS** are documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and commits from `git log`.

## [Unreleased]

### Added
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
