# Testing, Verification & QA Guide

Oxide-OS v2.0 verifies correctness across static analysis, exact golden math vectors, real embedded SurrealDB integration tests, fullstack WASM compilation, and headless Playwright E2E checks.

---

## 1. Local Quality Gates

```bash
# 1. Formatting & strict lints (must pass with 0 errors and 0 warnings)
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings

# 2. All unit, golden-parity, and in-memory SurrealDB integration tests
cargo test --workspace

# 3. Debug fullstack build (WASM + server + 11/11 local assets)
make build

# 4. Release fullstack build + strict Playwright E2E gate (ephemeral mem:// DB)
make e2e-release
```

---

## 2. Test Suite Inventory

| Crate / File | Tests | What It Proves |
| :--- | :--- | :--- |
| `crates/oxide-core` | 9 unit tests | Jalali Nowruz 1400–1405 & 1390–1420 roundtrip, `Rial`/`Toman` exact conversions, double-entry invariant, bps/CRC math, bilingual `UiKey` parity, RBAC isolation, phone/backup validation |
| `crates/oxide-calculators` | 1 unit + 1 golden test | **`500/500`** bit-exact parity vectors vs `packages/shared/oxideMath.ts` (incl. `EXPENSIVE_BUY_CASCADE_UP`) |
| `crates/oxide-services/src/security.rs` | 3 unit tests | Scrypt hash/verify (incl. wrong/None/malformed), 64-hex token generation & SHA-256 hashing, per-key rate-limit isolation |
| `crates/oxide-services/tests/auth_integration.rs` | 1 full-lifecycle test | Real in-memory SurrealDB: bootstrap status, atomic admin claim + phone persistence, double-claim `409 Conflict`, login `RecordId -> String`, `verify_session`, `list_users`, rate-limit isolation, `change_password`, non-admin denial, inactive user rejection |
| `crates/oxide-services/tests/sla_and_security_tests.rs` | 2 integration tests | 5-day prepayment auto-cancel, bank-slip pause, Nowruz holiday exclusion, atomic 10-day hold → VIP store credit rollover, CRM lead graduation, samples, health score, CMS & RBAC |
| `crates/oxide-services/tests/analytics_predictions_backup_tests.rs` | 2 integration tests | Executive BI snapshot, CSV export, SHA-256 backup tamper check, stockout runway & dead-stock alerts |
| `crates/oxide-services/tests/mes_quality_tests.rs` | 3 integration tests | 3-strike warning + Faez/Monib approval gate, triage Good/Fixable/Dead + negative-stock lock, offline stopwatch idempotency & To-Dos |
| `crates/oxide-services/tests/wms_mrp_rma_tests.rs` | 4 integration tests | 7-warehouse WMS, negative-stock lock, cycle count, landed-cost PO, Altium CSV + immutable ECO archive, hybrid MTS/MTO MRP, paid Non-VAT RMA + balanced GL |
| `crates/oxide-services/tests/accounting_pricing_tests.rs` | 4 integration tests | Balanced double-entry GL + fiscal lock, payroll cash-advance rollover, Sayadi check cleared/bounced + reversal + To-Do, asymmetric 3-way pricing + BOM cascade |
| `crates/oxide-services/tests/audit_99e496c_fixes_tests.rs` | 6 integration tests | Migration `005_full_schema` ledger + idempotent 5-fixture double-seed, admin `create_user` with SMS disabled + 403 RBAC lock, PDF 1.4 Non-VAT invoice, dynamic `sla_worker` deadline, VIP Portal IDOR/owner-scoping, WebAuthn single-use challenge + `sign_count` rollback rejection |
| `crates/oxide-services/tests/stage2_stage3_foundations_tests.rs` | 3 integration tests | Phase 17 opt-in SMS/internal `@mention` threads + Tipax/carrier waybills, Phase 18 equipment calibration overdue + shift attendance duration, Phase 22 SHA-256 audit hash-chain tamper detection |

---

## 3. Ephemeral Server Launch for Playwright

Always prefer `SURREALDB_URL=mem://` and an unused local port (e.g. `18090`) so tests never pollute `data/oxide-os.surrealkv`:

```bash
SURREALDB_URL=mem:// IP=127.0.0.1 PORT=18090 \
  ./target/dx/oxide-os/release/web/server &
SRV_PID=$!
trap "kill $SRV_PID 2>/dev/null || true" EXIT

OXIDE_BASE_URL=http://127.0.0.1:18090 \
  npx playwright test tests/e2e/mobile-rtl-wasm.spec.mjs
```

---

## 4. Release Acceptance Checklist

- [ ] `cargo clippy --workspace --all-targets -- -D warnings` exits `0` with zero warnings.
- [ ] `cargo test -j 1 --workspace --locked` exits `0` (`39/39` passing; use `-j 1` to avoid parallel `mold` linker OOM on SurrealDB test binaries).
- [ ] `consoleErrors === []` and `pageErrors === []` on `--release` build.
- [ ] Zero horizontal overflow at `1440×900` (desktop) and `390×844` (mobile).
- [ ] `brokenImgs === 0` and `unlabeledInputs === 0`.
- [ ] `login_action` returns native `HTTP 401` on wrong password and `HTTP 200` + `Set-Cookie: oxide_session=...; HttpOnly; SameSite=Lax` on valid login.
- [ ] `localStorage` contains **no** session token key.
- [ ] `/ops` (`+10` / `-1`) and `/workbench` (`+1` / `Complete`) mutate SurrealDB and emit corresponding `audit_logs` rows visible on `/executive`.
- [ ] Fresh screenshots visually inspected after any UI/CSS edit.

---

## 5. Known Debug vs Release Differences

- **Debug build (`make build`):** Emits harmless `WebSocket ws://.../_dioxus?build_id=0` console errors (hot-reload client expecting `dx serve`) and larger `.wasm` artifacts.
- **Release build (`dx build --release --platform web`):** Measured `target/dx/oxide-os/release/web/public/wasm/oxide-os_bg.wasm` = `2,357,891 B` (`2.25 MB`) raw / **`814,264 B` (`0.78 MB`) `gzip -9`** (under the `1.2 MB` Iran-4G budget).

---

## 6. Latest Playwright Visual Verification Snapshots

Captured against an ephemeral `SURREALDB_URL=mem://` instance after running the full auth + mutation flow:

| Live `/ops` Mutation (`+10` → `170`) | Live `/executive` Audit Log (EN) | Mobile Sticky Topbar Drawer |
| :---: | :---: | :---: |
| ![Ops Mutated](assets/screenshots/desktop-ops.png) | ![Executive Audit](assets/screenshots/desktop-executive-en.png) | ![Mobile Drawer](assets/screenshots/mobile-vip-drawer.png) |
