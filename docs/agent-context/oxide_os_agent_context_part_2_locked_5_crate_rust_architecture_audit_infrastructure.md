# Oxide-OS Master Coding Agent Context — Part 2 of 3
## Locked 5-Crate Pure Rust Architecture, Commit `0970ced` Audit, Coding Standards & VPS Specs

---

## 1. Architectural Lock (DO NOT CHANGE)

The user explicitly designed and locked a **5-crate Pure Rust Dioxus Fullstack Workspace** backed by **SurrealDB**. **NEVER** propose rewriting into TypeScript/Node/Bun, Actix/Axum split repos, or adding PostgreSQL/Redis unless explicitly instructed in Phase 23 scale-out.

```text
oxide-tech/
├── src/main.rs                    # Dioxus Fullstack binary entrypoint + background workers
├── Cargo.toml / Cargo.lock        # Workspace manifest & pinned lockfile
├── Dioxus.toml / Makefile         # Fullstack build & orchestration
├── rust-toolchain.toml            # Pinned Rust toolchain
├── fixtures/                      # [TO CREATE IN PHASE 01] External JSON seed files
├── crates/
│   ├── oxide-core/                # Shared domain types, Rial(i64), Jalali, RBAC, i18n, validation
│   ├── oxide-calculators/         # Pure deterministic math + golden parity tests (1.13 MB vectors)
│   ├── oxide-db/                  # SurrealDB connection, versioned .surql migrations, JSON seed loader
│   ├── oxide-services/            # Modular ERP domain services + Rust integration tests
│   └── oxide-ui/                  # Dioxus Fullstack UI (pages/, components/, server_fns/, PWA assets)
├── deploy/                        # Dockerfile.fullstack-rust, build-release.sh, deploy.sh, backup.sh, nginx, systemd
├── docs/                          # Engineering docs + RUNBOOK + PHASE6_CUTOVER_RUNBOOK + screenshots
├── tests/e2e/                     # Playwright mobile PWA & RTL WASM E2E tests
└── legacy/v1-ts-react/            # Frozen read-only parity oracle (DELETE in Phase 12 after cutover)
```

---

## 2. Current Baseline Status (Phases 01–12 Local Complete — Post-`2158511`)

### 2.1 Active Rust Crates
* **`src/main.rs`** — Dioxus Fullstack launch entry with fail-closed `OXIDE_ENV=production` `SESSION_SECRET` ($\ge 32$ bytes) guard.
* **`crates/oxide-core/src/`**: `dto.rs`, `i18n.rs`, `invariants.rs` (`BasisPoints`, `NonNegativeQty`, `BalancedJournal`, `ApprovedStrike`, `ArchivedBom`), `jalali.rs` (incl. `fiscal_year_bounds` & `is_nowruz_holiday`), `lib.rs`, `money.rs`, `rbac.rs`, `validation.rs` (incl. `normalize_digits_to_ascii`, `is_valid_sayadi_id`, `is_safe_csv_filename`).
* **`crates/oxide-calculators/`**: `src/lib.rs`, `tests/golden_parity.rs` + `tests/golden_math_vectors.json` (`1.13 MB`, 500/500 vectors green).
* **`crates/oxide-db/`**:
  * `src/lib.rs`, `src/migrations.rs` (ledger-tracked `000..006`), `src/models.rs`, `src/seed.rs` (`8.4 KB` idempotent external JSON loader, zero silent error swallowing).
  * `migrations/`: `000_init_schema.surql`, `001_hardening_and_sla.surql`, `002_phase2_wms_tables.surql`, `003_phase3_accounting_pricing.surql`, `004_phase4_crm_vip_sla_cms.surql`, `005_full_schema.surql` (`5,278 B`, frozen at `5123b73`), `006_webauthn_comms_logistics_hr.surql` (forward-only: 5 fixture tables + `webauthn_credentials`, `comms_threads`, `shipments`, `equipment_calibrations` (`tool_code` unique), `attendance_logs`).
* **`crates/oxide-services/src/`** (28 modules):
  * Core Stage 1: `accounting.rs` (16-digit Sayadi validation w/ Persian digits), `altium.rs` (UTF-8 BOM, `,`/`;` delim, multi-designator expansion, read-only ECO guard), `analytics.rs`, `audit.rs` (SHA-256 chain verifier), `auth.rs` (`bootstrap_admin_from_env`, `login_with_webauthn`, hashed 6-digit SMS OTP w/ 5-min TTL & 3-attempt lock), `cms.rs`, `crm.rs`, `error.rs`, `lib.rs` (`revoke_all_user_sessions` handling SurrealDB `RecordId` prefixes), `mes.rs` (Strike `> 3` To-Do alert injection, self-approval lock, `accrue_piecework`), `mrp.rs`, `pdf_tools.rs`, `predictions.rs`, `pricing.rs`, `rma.rs`, `sales.rs` (owner-scoped VIP endpoints), `security.rs` (**Argon2id** `$argon2id$` hashing + legacy Scrypt verify), `settings.rs`, `sla_worker.rs`, `timetracker.rs`, `todos.rs`, `users.rs` (`set_user_status`, `update_user_assignment`, `revoke_all_sessions`), `webauthn.rs` (real CBOR/COSE **ES256/RS256** verification, `RP_ID` hash, `UP`/`UV` flags, monotonic `sign_count`), `wms.rs`.
  * Stage 2/3 foundations: `comms.rs`, `logistics.rs`, `calibration.rs`, `attendance.rs`.
* **`crates/oxide-services/tests/`** (9 suites — all passing offline):
  * `accounting_pricing_tests.rs` (4/4), `wms_mrp_rma_tests.rs` (4/4), `sla_and_security_tests.rs` (2/2), `mes_quality_tests.rs` (3/3), `analytics_predictions_backup_tests.rs`, `auth_integration.rs` (3/3), `audit_99e496c_fixes_tests.rs` (7/7), `conservation_sim_tests.rs` (10,000-step deterministic conservation proof, 1/1), `stage2_stage3_foundations_tests.rs`.
* **`crates/oxide-ui/`** (every `.rs` file `< 25 KB`; max `theme.rs` `24,744 B`, `vip_portal.rs` `24,678 B`):
  * `src/lib.rs` (`5.3 KB`, spawns `sla_worker` once inside `server_ctx::get_context()`), `src/theme.rs`, `src/browser_bridge.rs` (`localStorage` offline stopwatch queue + `pending_stopwatch_count()` + `remove_stopwatch_event()` + WebAuthn JS bridge).
  * `src/server_fns/{mod,auth_exec,crm_admin_ops,finance_pricing,webauthn_users,wms_plm}.rs` (zero `serde_json::Value`; `OXIDE_COOKIE_SECURE` defaults `true` in `OXIDE_ENV=production`).
  * `src/pages/`: `home.rs`, `login.rs` (passkey login button), `executive.rs`, `ops/{mod,stores_wms,altium_po_rma}.rs`, `workbench.rs`, `accounting.rs`, `pricing.rs`, `crm_vip.rs`, `vip_portal.rs`, `admin.rs` (user create / verify phone / suspend / revoke sessions).
  * `src/components/chrome.rs` (live `Offline Queue Pending (N)` badge).
  * `assets/`: `manifest.webmanifest`, `sw.js` (pre-cache shell `["/", "/login"]` only; strict `no-store` for `/api/`, `/_server`, `/_dioxus/`, `__data`, `application/json`, `application/cbor`; `CLEAR_CACHE` message handler). Release WASM: `2,357,891 B` (`2.25 MB`) raw / `814,264 B` (`0.78 MB`) `gzip -9`.
* **CI & Offline Crypto (`Cargo.toml`):**
  * Exact-pinned offline-cached crates: `surrealdb = "=4.1.5"`, `argon2 = "=0.5.3"`, `base64 = "=0.22.1"`, `ciborium = "=0.2.2"`, `p256 = "=0.13.2"`, `rsa = "=0.9.10"`.
  * `.github/workflows/ci.yml`: includes forbidden-pattern hygiene gate (`serde_json::Value` in `server_fns/`, `Vahid|Zahra|password123` in `fixtures/` & `crates/`) and `--locked` flags.
* **`fixtures/`** (`140 KB` across 16 JSON files):
  * Populated from `/home/jrad/WebstormProjects/ERPNext/erpnext-config/fixtures/` and `fine-writed-docs/datasets/sources/board_costs_1401..1405.json` (`stores_parts.json` 40 items, `bom_revisions.json` 10 BOMs, `bom_items.json` 47 lines, `historical_board_costs.json` 134 rows, `crm_accounts.json` 7 VIP OEMs, plus `warehouses`, `workstations`, `operations`, `suppliers`, `quality_checklists`, `users` scrubbed of secrets/phones).

---

## 3. Remediation Status & Remaining Items

1. **[DONE] `seed.rs` (`44.3 KB` → `8.4 KB`) + Real `erpnext-configs` Fixtures (`140 KB`):** All 16 JSON fixtures populated; zero `Vahid`/`Zahra`/`password123` matches; zero silent `let _ = db.query(...)` writes.
2. **[DONE] Forward-Only Migrations (`000..006`):** `005_full_schema.surql` restored to `5123b73` (`5,278 B`); new tables live in `006_webauthn_comms_logistics_hr.surql` (upgraded `tool_code` unique index).
3. **[DONE] UI Monolith Decomposition & RBAC:** `lib.rs` split (`98.7 KB` → `5.3 KB`), `server_fns/` split into 6 typed modules, `ops.rs` split into `ops/{mod,stores_wms,altium_po_rma}.rs`, all files `< 25 KB`, `clippy --workspace --all-targets -- -D warnings` clean.
4. **[DONE] Auth v2 & Real Cryptographic WebAuthn:** Argon2id password hashing (+ legacy Scrypt verify), `bootstrap_admin_from_env()`, CBOR/COSE ES256/RS256 verification (`p256` + `rsa` + `ciborium`), hashed 6-digit SMS OTP (default `false`), `revoke_all_user_sessions`, Admin UI user lifecycle, and passkey login wired.
5. **[DONE] Phase 12 Local QA Gate:** 10,000-step deterministic conservation simulator (`conservation_sim_tests.rs`), CI forbidden-pattern gate, `bash -n deploy/*.sh` syntax check, zero stale paths.
6. **[OPEN] Deferred / Requires Explicit Approval:**
   * Non-ledger percentage/forecasting ratios still use `f64` (`oxide-calculators/src/lib.rs`, `pricing.rs`, `mrp.rs`, `predictions.rs`, `wms.rs`, `dto.rs`, `jalali.rs`). Ledger balances (`Rial(i64)` / `RialSum(i128)`) are strictly integer.
   * Upgrade `browser_bridge.rs` offline stopwatch queue from `localStorage` to `IndexedDB`.
   * Install `brotli`/`wasm-opt`/`twiggy` on build host to measure exact `.wasm.br` (already `0.78 MB` with `gzip -9`).
   * Run Playwright E2E specs (`tests/e2e/`) against a live local HTTPS build for browser WebAuthn & mobile RTL verification.
   * Complete Phase 12 remote VPS cutover, live `surreal export` restore drill, git tag `legacy-ts-oracle-v1`, and `legacy/v1-ts-react/` removal only after explicit approval.

### 3.1 Mandatory Diagnostic Commands (Run First!)
```bash
# 1. Check hardcoded secrets/names & sla_worker startup spawn
rg -n "0912|password123|Vahid|Zahra|DEFAULT_" crates/oxide-db/src/seed.rs
rg -n "sla_worker|tokio::spawn" src/main.rs crates/oxide-ui/src/

# 2. Check WebAuthn, offline timer queue, & optional SMS wiring
rg -n "webauthn|credentials|localStorage|indexedDB|serviceWorker" crates/oxide-ui/src/browser_bridge.rs crates/oxide-ui/assets/sw.js
rg -n "require_sms|webauthn|passkey|settings" crates/oxide-services/src/auth.rs crates/oxide-services/src/users.rs

# 3. Check untyped JSON in server_fns & float money math / stubs in services
rg -c "serde_json::Value" crates/oxide-ui/src/server_fns.rs
rg -n "\bf64\b|\bf32\b|todo!\(|unimplemented!\(" crates/oxide-services/src/ crates/oxide-core/src/ crates/oxide-calculators/src/

# 4. Check stale paths in deploy/CI
rg -n "backend-rust|frontend-dioxus" deploy/ .github/ Makefile

# 5. Full workspace test & strict clippy gate
cargo test --workspace && cargo clippy --workspace --all-targets -- -D warnings
```

---

## 4. Non-Negotiable Engineering & Security Standards

1. **Money & Percentages:** Use `Rial(i64)` with checked arithmetic (`checked_add`, `checked_sub`, `checked_mul`) and `BasisPoints(i32)` (`10_000 = 100.00%`). No floating-point money anywhere.
2. **Error Handling:** No `.unwrap()` or `.expect()` in production crate code (`oxide-services`, `oxide-db`, `oxide-ui/src/server_fns`). Return structured domain `ServiceError` mapped cleanly to safe HTTP/server-fn errors without leaking internal DB queries or stack traces.
3. **Auth & Session Security:**
   * Passwords hashed with `Argon2id`.
   * Sessions use `HttpOnly; Secure; SameSite=Lax` signed cookies with `SESSION_SECRET` ($\ge 32$ bytes from env; fail-closed in production).
   * Every sensitive `#[server]` function calls `require_permission(Permission::...)` as its first line.
   * WebAuthn verifies cryptographic assertions + monotonic sign counters bound to `RP_ID` & `ORIGIN`.
4. **Database & Migrations:**
   * Pin exact SurrealDB version (`=X.Y.Z`) in `Cargo.toml`.
   * All schema changes live in numbered, forward-only `crates/oxide-db/migrations/NNN_*.surql` files tracked in a `schema_migrations` table.
   * Never `cp` live RocksDB/SurrealKV files while running; always use `surreal export` $\rightarrow$ `gzip` $\rightarrow$ `sha256sum` $\rightarrow$ `age`/`gpg` encryption $\rightarrow$ off-site sync + monthly bare-metal restore verification.
5. **Iran 4G & PWA Performance:**
   * Self-host all fonts (`Vazirmatn`, `Outfit`, `JetBrains Mono`) and WebP assets. Zero external CDN dependencies (no Google Fonts, no unpkg, no jsDelivr).
   * Compile WASM with `opt-level = "z"`, `lto = true`, `codegen-units = 1`, `wasm-opt -Oz`, and pre-compress `.br`/`.gz` (target `< 1.2 MB` Brotli).
   * Support `cargo vendor` so builds never fail due to `crates.io` / sanctions / network blocks inside Iran.

---

## 5. Production VPS Sizing & Nginx Specification (30 Users)

* **Recommended VPS:** Iranian NVMe KVM VPS (*ArvanCloud*, *ParsPack*, *Shatel*, *Asiatech*) — **2–4 vCPU, 4 GB RAM (+ 2 GB swap), 60–80 GB NVMe SSD, Ubuntu 24.04 LTS** (`< 25 ms` latency to workshop phones).
* **Peak Memory Footprint:** `~1.15 GB – 2.40 GB` (OS + Nginx `~350 MB`, Dioxus Fullstack Rust binary `~40–120 MB`, SurrealDB RocksDB/SurrealKV caches `~300–900 MB`, export/report headroom `~500 MB–1 GB`).
* **Build Rule:** **NEVER compile Rust/WASM on the production VPS.** Cross-compile/build off-VPS, ship a versioned tarball (`releases/YYYYMMDD-sha.tar.gz`), and flip `/var/www/oxide-os/current` atomically for 5-second rollback.
* **Nginx Rules (`deploy/nginx/oxide-os.conf`):**
  * Serve `.wasm`, `.js`, `.css`, `.webp`, `.woff2` with `gzip_static on` / `brotli_static on` and `Cache-Control: public, max-age=31536000, immutable`.
  * Serve `/sw.js` with `Cache-Control: no-cache, no-store, must-revalidate`.
  * Proxy `/api/` and Dioxus server-fn endpoints to `127.0.0.1:8080` with `Cache-Control: no-store` and WebSocket upgrade headers.
  * Enforce HTTPS via `certbot --nginx` + HSTS (mandatory for phone WebAuthn biometrics). Open only UFW ports `22` (SSH key-only), `80`, `443` + `fail2ban`.