# Oxide-OS v2.0 — Monolithic Pure-Rust Industrial ERP, MES & VIP OEM Platform

Single-binary pure-Rust application (**Dioxus 0.7 fullstack** + embedded **SurrealDB 4.1.5 / SurrealKV**) with direct in-process service calls (`oxide-ui` → `oxide-services` → `oxide-db` → `oxide-calculators` → `oxide-core`).

## Workspace Members

| Crate | Role |
| :--- | :--- |
| **`oxide-os` (root)** | Monolithic fullstack entrypoint (`src/main.rs`). |
| **`crates/oxide-core/`** | Exact integer `Rial(i64)` / `RialSum(i128)` money math, Jalali calendar, RBAC, bilingual FA/EN `i18n`, validation, and DTOs. |
| **`crates/oxide-calculators/`** | Manufacturing, MRP, dynamic pricing, asymmetric purchase rule, and 500-vector golden parity suite. |
| **`crates/oxide-db/`** | Embedded SurrealDB 4.1.5 schema, transactional migrations (`migrations/000..001`), and seed fixtures. |
| **`crates/oxide-services/`** | In-process auth (Scrypt + sessions + rate limiting), users, RBAC enforcement, and audit logging. |
| **`crates/oxide-ui/`** | Dioxus 0.7 fullstack UI (`/` showcase, `/login` 50/50 split claim/login, `/executive`, `/ops`, `/workbench`, `/vip-portal`), bundled local `.woff2` fonts & WebP assets via `asset!()`. |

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

> **Legacy Reference:** The frozen TS/React app lives in `legacy/v1-ts-react/`. See [`docs/RUNBOOK.md`](docs/RUNBOOK.md) for deployment notes.
