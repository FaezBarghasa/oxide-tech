# Oxide-OS Pure-Rust Operations Runbook

Canonical production runbook for **Oxide-OS** (`oxide-tech.com`, `erp.oxide-tech.com`, `eshop.oxide-tech.com`).
Zero Node/Bun/ERPNext runtime in production — single Rust workspace (`crates/oxide-shared` + `backend-rust` + `frontend-dioxus` WASM).

---

## 1. Off-VPS Build & Vendor (Iran Registry Outage Protection)

Run on your build workstation (e.g. Pop!\_OS 24.04 staging `192.168.100.121`) — **never** run `cargo` or `npm` on the production VPS:

```bash
# First time / dependency update: vendor all crates into ./vendor/
./deploy/build-release.sh --vendor

# Standard offline release build (WASM + wasm-opt -Oz + Brotli-11 + Rust binary tarball)
./deploy/build-release.sh --offline
```

---

## 2. Automated Verification Suite

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace --all-targets
```

Includes 500 bit-for-bit golden math parity vectors (`crates/oxide-shared/tests/golden_parity.rs`), 1,000-entry integer Rial Trial Balance invariant, asymmetric Dynamic Pricing rules, RBAC isolation, and command-injection checks.

---

## 3. Atomic VPS Deploy & Automatic Rollback

Copy the release tarball built in Step 1 to the VPS and deploy atomically:

```bash
scp dist-release/oxide-os-*.tar.gz deploy@erp.oxide-tech.com:/tmp/
ssh deploy@erp.oxide-tech.com "sudo /opt/oxide-tech/current/deploy/deploy.sh /tmp/oxide-os-*.tar.gz $(git rev-parse --short HEAD)"
```

`deploy/deploy.sh` unpacks to `/opt/oxide-tech/releases/<sha>/`, swaps `/opt/oxide-tech/current` atomically, restarts `oxide-rust.service`, and probes `http://127.0.0.1:3000/api/health`. If the health probe fails, it automatically rolls back to the previous release symlink.

### Manual Instant Rollback
```bash
ls -1dt /opt/oxide-tech/releases/*
sudo ln -sfn /opt/oxide-tech/releases/<PREVIOUS_SHA> /opt/oxide-tech/current.next
sudo mv -Tf /opt/oxide-tech/current.next /opt/oxide-tech/current
sudo systemctl restart oxide-rust.service
curl -fsS http://127.0.0.1:3000/api/health
```

---

## 4. Nightly Backup & Clean Restore Drill

Automated nightly backups run via `oxide-backup.timer` (`deploy/backup.sh`). To run an on-demand backup + encrypted off-site sync + clean restore verification drill:

```bash
sudo /opt/oxide-tech/current/deploy/backup.sh --verify-restore
```

Verify output shows matching `sha256sum` and zero errors on restore into a fresh temporary database directory.

---

## 5. Accounting Incident: Bounced Sayadi Check Reversal (`چک برگشتی`)

1. Open **Accounting v2 → Sayadi Checks** (`finance:manage` required).
2. Set the check status to `BOUNCED` with bank return reason (`PATCH /api/accounting/v2/checks/{id}/status`).
3. Oxide-OS atomically marks the check `BOUNCED`, posts a balanced 128-bit integer GL reversal (`Dr 1200 AR / Cr 1120 Checks Receivable` for receivable checks; `Dr 2120 / Cr 2000` for payable checks), and creates an `URGENT` To-Do for Fateh (`usr-admin-01`).
4. Verify Trial Balance remains balanced (`SUM(debit) == SUM(credit)`) before closing the fiscal period.

---

## 6. Post-Cutover Legacy TS/React Retirement (After 7 Green Live Days)

Once production has run cleanly for 7 consecutive days on Pure Rust:
```bash
git tag legacy-ts-oracle-c9ec241
git push origin legacy-ts-oracle-c9ec241
git rm -r src server server.ts packages package.json bun.lock vite.config.ts tsconfig.json tests
```
