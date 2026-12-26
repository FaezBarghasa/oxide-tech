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

## 2. Exact Baseline Inventory (Commit `0970ced` — `371` entries, `12.9 MB`)

### 2.1 Active Rust Crates
* **`src/main.rs`** (`619 B`) — Dioxus Fullstack launch entry. *(Verify `sla_worker` background spawn!)*
* **`crates/oxide-core/src/`** (`67.4 KB` total):
  * `dto.rs` (`7.9 KB`), `i18n.rs` (`33.4 KB`), `jalali.rs` (`6.5 KB`), `lib.rs` (`803 B`), `money.rs` (`8.4 KB`), `rbac.rs` (`8.0 KB`), `validation.rs` (`2.9 KB`).
* **`crates/oxide-calculators/`**:
  * `src/lib.rs` (`9.7 KB`)
  * `tests/golden_parity.rs` (`6.7 KB`) + `tests/golden_math_vectors.json` (`1.13 MB`) — parity-verified against frozen `packages/shared/oxideMath.ts`.
* **`crates/oxide-db/`**:
  * `src/lib.rs` (`6.0 KB`), `src/migrations.rs` (`3.5 KB`), `src/models.rs` (`1.4 KB`), **`src/seed.rs` (`44.3 KB` — P0 HARDCODED BLOCKER!)**.
  * `migrations/`: `000_init_schema.surql` (`2.7 KB`), `001_hardening_and_sla.surql` (`810 B`), `002_phase2_wms_tables.surql` (`852 B`), `003_phase3_accounting_pricing.surql` (`696 B`), `004_phase4_crm_vip_sla_cms.surql` (`667 B`).
* **`crates/oxide-services/src/`** (`171.2 KB` across 22 modules):
  * `accounting.rs` (`25.9 KB`), `wms.rs` (`18.5 KB`), `pricing.rs` (`14.9 KB`), `auth.rs` (`12.1 KB`), `mes.rs` (`11.6 KB`), `crm.rs` (`10.2 KB`), `altium.rs` (`9.5 KB`), `sales.rs` (`9.2 KB`), `rma.rs` (`8.4 KB`), `timetracker.rs` (`6.3 KB`), `mrp.rs` (`5.9 KB`), `analytics.rs` (`5.4 KB`), `sla_worker.rs` (`5.2 KB`), `cms.rs` (`4.3 KB`), `todos.rs` (`3.9 KB`), `security.rs` (`3.7 KB`), `lib.rs` (`3.5 KB`), `settings.rs` (`3.2 KB`), `users.rs` (`2.4 KB`), `audit.rs` (`2.0 KB`), `predictions.rs` (`1.7 KB`), `error.rs` (`1.5 KB`).
* **`crates/oxide-services/tests/`** (`43.6 KB` across 6 suites):
  * `accounting_pricing_tests.rs` (`10.9 KB`), `wms_mrp_rma_tests.rs` (`10.2 KB`), `sla_and_security_tests.rs` (`7.4 KB`), `mes_quality_tests.rs` (`7.1 KB`), `analytics_predictions_backup_tests.rs` (`4.2 KB`), `auth_integration.rs` (`3.9 KB`).
* **`crates/oxide-ui/`**:
  * **`src/lib.rs` (`98.7 KB` — P1 GOD FILE, MUST SPLIT!)**
  * **`src/server_fns.rs` (`49.8 KB` — P1 GOD FILE, MUST SPLIT!)**
  * `src/theme.rs` (`16.4 KB`), `src/browser_bridge.rs` (`2.4 KB` — verify WebAuthn & offline queue depth)
  * `src/pages/`: `accounting.rs` (`12.3 KB`), `crm_vip.rs` (`12.8 KB`), `admin.rs` (`9.0 KB`), `pricing.rs` (`8.2 KB`), `mod.rs` (`69 B`)
  * `assets/`: `manifest.webmanifest`, `sw.js`, 4 PWA PNG icons, 4 self-hosted `.woff2` fonts (`vazirmatn`, `outfit`, `jetbrains-mono`), 7 `.webp`/`.svg` hero images, 6 `.webp` product photos (including `laminar-hood-flow.webp`).

---

## 3. Brutal Forensic Audit Findings (Active Blockers at `0970ced`)

The coding agent MUST treat these as top-priority remediation targets before production launch:

1. **P0 — Hardcoded `crates/oxide-db/src/seed.rs` (`44.3 KB`):**
   * Unchanged across 6 reviews. Violates the user's strict zero-hardcode rule.
   * **Fix:** Extract all items, 3-tier BOMs, 7 VIP OEMs, workstations, operations, and `1400–1405` historical costs into `fixtures/*.json` and shrink `seed.rs` to `< 8 KB` idempotent JSON `UPSERT` loader. Ensure `Vahid`/`Zahra` are completely purged.
2. **P0 — Silent Wiring Verification Required:**
   * `src/main.rs` (`619 B`), `auth.rs`, `users.rs`, `settings.rs`, and `sla_worker.rs` had `0 B` delta in `0970ced`.
   * **Verify & Fix:**
     * Is `sla_worker::spawn(...)` actually launched in `src/main.rs`?
     * Does `auth.rs` actually read `require_sms_verification` from `settings.rs` (defaulting to `false`)?
     * Does `browser_bridge.rs` (`2.4 KB`) implement real `navigator.credentials` WebAuthn + IndexedDB/localStorage offline stopwatch queueing, or is it a stub?
     * Does `sw.js` (`1.1 KB`) strictly bypass `/api/*` and server functions (`no-store`) to prevent cross-role cache poisoning?
3. **P1 — UI Monolith Bloat (`lib.rs` `98.7 KB` + `server_fns.rs` `49.8 KB`):**
   * Both files grew `+16.3 KB` in `0970ced`. Split `lib.rs` into `pages/*` + `components/*` (`< 12 KB` root) and split `server_fns.rs` into `server_fns/*.rs` (`< 15 KB` each) using strict typed DTOs instead of `serde_json::Value`.
4. **P1 — Financial & Concurrency Invariants to Verify:**
   * Zero `f64`/`f32` in money calculations across `oxide-core`, `oxide-calculators`, `oxide-services`.
   * Multi-table operations (MES triage + stock + wages, RMA parts + invoice + GL, SLA cancel + store credit, Sayadi check bounce) MUST execute inside atomic SurrealDB `BEGIN TRANSACTION ... COMMIT` blocks.
   * Karen's Strike $> 3$ MUST require Faez/Monib approval before debiting wages.
   * Bank-slip upload MUST pause the 5-day SLA timer (`payment_review_pending = true`), and SLA day counts MUST exclude Jalali/Nowruz holidays.
5. **P2 — Repo Bloat & Deploy Audit:**
   * Delete duplicate root `assets/pics/` (`238.9 KB`, includes unconverted `.jpg`) and 5 identical `672,878 B` legacy login screenshots in `docs/assets/screenshots/legacy/` (`2.7 MB`).
   * Verify `deploy/deploy.sh`, `deploy/backup.sh`, `deploy/nginx/oxide-os.conf`, `deploy/Dockerfile.fullstack-rust`, and `.github/workflows/ci.yml` contain zero stale `backend-rust/` or `frontend-dioxus/` paths.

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