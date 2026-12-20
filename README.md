# Oxide-OS — 100% Pure Rust Industrial Factory ERP, MES & VIP OEM Platform

Sovereign manufacturing, inventory, dynamic pricing, Iranian double-entry accounting (`Rial(i64)` / `i128`), and VIP OEM portal engineered for **Oxide-Tech** (`oxide-tech.com`, `erp.oxide-tech.com`, `eshop.oxide-tech.com`).

## Pure-Rust Cargo Workspace (`Track C`)

| Workspace Member | Role |
| :--- | :--- |
| **`crates/oxide-shared/`** | Single source of truth for exact integer `Rial(i64)` / `RialSum(i128)` money math, Jalali calendar & holidays, RBAC permissions, bilingual FA/EN `i18n`, manufacturing/pricing formulas, validation, and shared API DTOs. |
| **`backend-rust/`** | High-concurrency Actix-Web 4 + exact-pinned SurrealDB (`=2.2.1`) server, transactional versioned migrations (`migrations/000..00N`), role-scoped SSE realtime hub, hourly SLA worker, and immutable static asset cache. |
| **`frontend-dioxus/`** | Mobile-first Persian RTL Dioxus WASM PWA with bundled WebP product photography, offline IndexedDB/LocalStorage stopwatch queue (`client_event_id` idempotency), and WebAuthn biometric passkey login. |

> **Parity Oracle Policy:** Legacy TypeScript/React directories (`src/`, `server/`, `packages/`) remain strictly frozen as a read-only Parity Oracle for golden test vectors until 7 consecutive green live days on production VPS, after which they are retired cleanly per `docs/RUNBOOK.md`.

## Quick Start (Pop!\_OS Staging / CI)

```bash
# 1. Verify Rust formatting, lints, 500 golden math vectors & security tests
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace --all-targets

# 2. Vendor crates once for offline / Iran-outage-proof builds
./deploy/build-release.sh --vendor

# 3. Build optimized offline release tarball (Rust binary + wasm-opt -Oz + Brotli-11)
./deploy/build-release.sh --offline
```

## Production Operations & Runbook

See **[`docs/RUNBOOK.md`](docs/RUNBOOK.md)** for the canonical 5-command guide covering off-VPS builds, atomic `deploy/deploy.sh` symlink releases with automatic rollback, nightly encrypted backups & clean restore verification drills (`deploy/backup.sh --verify-restore`), bounced Sayadi check reversals, and post-cutover cleanup.
