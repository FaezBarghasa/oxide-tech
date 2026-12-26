# Oxide-OS v2.0 Operations Runbook

Canonical operations runbook for the **Oxide-OS v2.0** pure-Rust monolith (`oxide-os`: Dioxus 0.7 fullstack + embedded SurrealDB 4.1.5 / `SurrealKV`). Zero Node/Bun runtime in production.

---

## 1. Local & Staging Build (Offline-First)

Build on your Pop!\_OS / Linux workstation — never run `cargo` or `dx` on a constrained production VPS:

```bash
# Development / debug fullstack build (target/dx/oxide-os/debug/web/)
make build

# Optimized release fullstack build (target/dx/oxide-os/release/web/)
make release
```

Release artifacts produced by `dx build --fullstack --platform web --release --force-sequential`:
- Server binary: `target/dx/oxide-os/release/web/server` (~`63 MB`)
- Client assets & WASM: `target/dx/oxide-os/release/web/public/` (`.wasm` ~`1.5 MB` raw / ~`0.51 MB` gz, plus 11 local fonts/images/SVG)

---

## 2. Pre-Deploy Verification Gate

```bash
make fmt
make clippy
make test
make e2e-release
```

Every command must exit `0`:
- `make clippy` enforces `-D warnings` with zero manifest warnings.
- `make test` runs all 15 tests including the `500/500` golden math parity suite and in-memory SurrealDB auth lifecycle integration test.
- `make e2e-release` builds release, boots against ephemeral `SURREALDB_URL=mem://`, and runs Playwright E2E checks.

---

## 3. Running in Production

Required environment variables:

```bash
export SURREALDB_URL="surrealkv:///opt/oxide-tech/data/oxide-os.surrealkv"
export SURREALDB_NS="oxide"
export SURREALDB_DB="erp"
export IP="127.0.0.1"
export PORT="8080"
export OXIDE_COOKIE_SECURE="true"   # Mandatory behind TLS reverse proxy
export RUST_LOG="info"

/opt/oxide-tech/current/server
```

First-boot checklist:
1. Confirm reverse proxy terminates TLS and forwards `Cookie` / `Set-Cookie` headers untouched.
2. Open `https://<domain>/login` immediately and complete the one-time **Super Admin claim** (username, optional phone, password `>= 8` chars).
3. Verify subsequent claim attempts return `HTTP 409 Conflict`.
4. Confirm `OXIDE_COOKIE_SECURE=true` sets `; Secure` on the `oxide_session` cookie.

---

## 4. Atomic Release & Rollback

```bash
# Deploy new release directory and swap symlink atomically
ln -sfn /opt/oxide-tech/releases/<NEW_SHA> /opt/oxide-tech/current.next
mv -Tf /opt/oxide-tech/current.next /opt/oxide-tech/current
sudo systemctl restart oxide-os.service

# Manual instant rollback
ls -1dt /opt/oxide-tech/releases/*
ln -sfn /opt/oxide-tech/releases/<PREVIOUS_SHA> /opt/oxide-tech/current.next
mv -Tf /opt/oxide-tech/current.next /opt/oxide-tech/current
sudo systemctl restart oxide-os.service
```

---

## 5. Backups & Host Memory Hygiene

- **Backup:** Quiesce/stop the service (or snapshot the filesystem) before archiving `/opt/oxide-tech/data/oxide-os.surrealkv`; record `sha256sum` and periodically test restoring into a fresh directory.
- **Memory caps:** SurrealKV 4.1.5 logs large default cache/memtable capacities on startup (`1 GB` memtable / `30.3 GB` block cache). Set explicit `MemoryMax=` in your systemd unit (or container limit) sized to the VPS.

---

## 6. Legacy TS/React Reference

The frozen v1 TS/React codebase resides in `legacy/v1-ts-react/` (`49,011` LOC across 14 route modules). Do not remove it until every required module in the [README Parity Matrix](../README.md#parity-matrix-vs-legacyv1-ts-react) is ported and verified in production.
