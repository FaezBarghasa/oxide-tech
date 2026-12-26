# Phase 6: Staging Rehearsal, VPS Cutover & Legacy Retirement Runbook

**Target:** Oxide-OS v2.0 (5-crate Dioxus 0.7 Fullstack + embedded SurrealDB 4.1.5)  
**Baseline Tag (before cutover):** `legacy-ts-oracle-2c50f34`

> [!IMPORTANT]
> Do **not** delete `legacy/v1-ts-react/` until **7 consecutive green production days** pass with verified nightly backups and balanced Trial Balance (`sum(debit) == sum(credit)`).

## 1. Pre-Flight Quality Gate (Desktop)

```bash
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
bash deploy/build-release.sh --vendor   # optional offline archive for Iran resilience
bash deploy/build-release.sh            # outputs dist-release/oxide-os-vps-bundle.tar.gz
```

Note: `deploy/build-release.sh` packages `oxide-os`, `public/`, `oxide-os.env`, `oxide-os.service`, and `deploy-vps.sh` into `dist-release/oxide-os-vps-bundle.tar.gz`.

## 2. Local HTTPS Staging Rehearsal (`192.168.100.121`)

1. Provision local TLS via `mkcert 192.168.100.121 localhost 127.0.0.1`.
2. Start `oxide-os` behind HTTPS with `OXIDE_COOKIE_SECURE=true` and `SURREALDB_URL=surrealkv://data/oxide-staging.surrealkv`.
3. Verify all 6 staff roles on real phones (Android Chrome + iOS Safari):
   - **Karen, Fatemeh, Marjan:** `/workbench` (RTL, offline stopwatch sync, triage, 3-strike gate).
   - **Faez, Monib:** `/ops` (7-warehouse transfer, negative-stock lock, Altium CSV BOM import, pack PO landed cost, Paid RMA Non-VAT invoice).
   - **Fateh:** `/executive`, `/accounting` (IRR/Toman toggle, Trial Balance, Sayadi check Clear/Bounce, P&L Historical vs CRC Real Margin), `/pricing` (Macro-Index up/down + BOM cascade), `/crm` (7 OEM profiles + Graduate Lead to VIP), `/admin` (SLA sweep + CMS).
4. Verify `Cache-Control: no-store` header on authenticated server function responses and `HttpOnly; SameSite=Lax; Secure` on `oxide_session`.

## 3. Iranian NVMe VPS Cutover

1. Firewall & intrusion prevention:
   ```bash
   sudo ufw allow 22/tcp 80/tcp 443/tcp
   sudo ufw enable
   sudo systemctl enable --now fail2ban
   ```
2. Upload & deploy atomically from desktop:
   ```bash
   bash deploy/build-release.sh --push=root@YOUR_VPS_IP
   ```
3. Configure HTTPS (`certbot --nginx` with HSTS) and set in `/etc/oxide-os/oxide-os.env` (or `oxide-os.env`):
   - `OXIDE_COOKIE_SECURE=true`
   - `RP_ID=erp.oxide-tech.com`
   - `ORIGIN=https://erp.oxide-tech.com`
4. Verify `systemd` memory cap (`MemoryMax=2G`) and health endpoint.
5. Schedule nightly encrypted SurrealDB export + off-site copy, and confirm clean blank-DB restore via SHA-256 + Trial Balance (`oxide_services::analytics::verify_backup_snapshot`).

## 4. Legacy Retirement Gate (After 7 Green Live Days)

```bash
git tag legacy-ts-oracle-2c50f34 2c50f34
git push origin legacy-ts-oracle-2c50f34
# Only after 7 green days + executive sign-off:
git rm -r legacy/v1-ts-react
```

## 5. 30-Day Production Freeze

- **Allowed:** bug fixes, security patches, backup/monitoring tweaks.
- **Deferred until Day 31+:** Iranian SMS/Bale bots, Tipax API, Vendor RFQ portal, calibration tracker, AI Copilot, serial test-jig bridge.
