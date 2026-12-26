# Database Layer & SurrealDB 4.1.5 Guide

Oxide-OS uses an embedded **SurrealDB 4.1.5 (`SurrealKV`)** instance opened once inside `OxideDb::connect` and shared across services via `Arc<OxideContext>`.

---

## 1. Connection Modes

| `SURREALDB_URL` | Use Case | Persistence |
| :--- | :--- | :--- |
| `surrealkv://data/oxide-os.surrealkv` | Default local / production monolith | Disk-backed (`data/`) |
| `mem://` | Integration tests & ephemeral Playwright E2E | In-memory, zero disk files |

---

## 2. Schema & Migrations

Migrations live in `crates/oxide-db/migrations/` and run idempotently on startup.

### Migration `000_init_schema.surql` — Core Tables & Unique Indexes

| Domain | Tables | Unique Indexes |
| :--- | :--- | :--- |
| **Auth & Security** | `users`, `sessions`, `webauthn_credentials`, `sms_otps` | `idx_users_id`, `idx_users_username`, `idx_users_email`, `idx_sessions_hash`, `idx_wa_user` (non-unique), `idx_otp_phone` (non-unique) |
| **System & Audit** | `system_settings`, `audit_logs` | `idx_settings_key` |
| **Inventory & Catalog** | `stores_parts`, `kits`, `bom_revisions` | `idx_parts_code`, `idx_kits_id` |
| **MES & Production** | `work_orders`, `mes_lots`, `piecework_logs`, `worker_strikes` | — |
| **Accounting (v2)** | `accounts`, `journal_entries`, `journal_lines`, `bank_wallets`, `sayadi_checks`, `fiscal_period_locks`, `invoices` | `idx_accounts_code` |
| **Pricing** | `macro_indices`, `price_proposals`, `historical_board_costs` | — |
| **CRM, Orders & Ops** | `crm_accounts`, `orders`, `rma_repairs`, `shipments`, `vendor_rfqs`, `projects`, `timetracker_sessions`, `attendance_logs`, `leave_requests`, `equipment_calibrations`, `todos`, `cms_entries`, `comms_threads` | — |

### Migration `001_hardening_and_sla.surql` — Hardening & Ledger

| Table | Unique Index | Purpose |
| :--- | :--- | :--- |
| `schema_migrations` | `idx_mig_version` | Tracks applied migration versions |
| `webauthn_challenges` | `idx_wa_challenge` | Hardened FIDO2 challenge storage |
| `quality_strike_proposals` | `idx_qsp_id` | Quality review escalation records |
| `vip_store_credits` | `idx_vsc_client` | OEM VIP account credit ledger |
| `hardware_telemetry` | `idx_hw_node` | Edge device telemetry snapshots |

### Migrations `002`–`005` & External JSON Fixtures

- `002_phase2_wms_tables.surql` — WMS 7-warehouse tables, Altium BOM revisions, pack PO drafts, paid RMA.
- `003_phase3_accounting_pricing.surql` — Accounting v2 wallets, Sayadi checks, fiscal locks, dynamic pricing proposals.
- `004_phase4_crm_vip_sla_cms.surql` — CRM v2 accounts/samples/quotes, VIP orders, SLA & CMS tables.
- `005_full_schema.surql` — Full enterprise schema DDL registered in `migrations.rs` (`schema_migrations` ledger) and including `warehouses`, `workstations`, `operations`, `suppliers`, and `quality_checklists` with `UNIQUE` `code` indexes. `seed.rs` (`8,427 B`) propagates every DB error with `.await?.check()?` (zero silent `let _ =`).
- **External Fixtures (`fixtures/*.json`):** 16 JSON files (`accounts`, `bom_items`, `bom_revisions`, `crm_accounts`, `historical_board_costs`, `kits`, `macro_indices`, `operations`, `quality_checklists`, `sops`, `stores_parts`, `suppliers`, `system_settings`, `users`, `warehouses`, `workstations`) loaded idempotently by `seed.rs` from `OXIDE_FIXTURES_DIR`, `./fixtures`, or `../../fixtures`.
- **Typed `SurrealValue` Row Models (`crates/oxide-db/src/models.rs`):** `CountRow`, `AuditLogRow`, `KitRow`, `PartRow`, `WorkorderRow` used directly by `oxide-ui/src/server_fns/` (`0` untyped `serde_json::Value`).

---

## 3. Verified SurrealDB 4.1.5 Gotchas

These rules come from real bugs caught and fixed in this repo:

1. **Always project `id` as string:** SurrealDB returns `RecordId` structs, not JSON strings.
   - Do: `SELECT type::string(id) AS id, ...`
   - Don't: `SELECT id, ...` + `.as_str().unwrap_or("")` (silently returns `""`!)
2. **Match string IDs with `type::string(id)`:**
   - Do: `WHERE type::string(id) = $uid`
   - Don't: `WHERE id = $uid` (matches 0 rows silently when `$uid` is a string!)
3. **Coerce JSON `null` to `NONE` for `Option<T>` deserialization:**
   - `SurrealValue` rejects explicit JSON `null` on `Option<Vec<String>>` fields such as `custom_permissions`.
   - Do: `(IF field IS NULL THEN NONE ELSE field END) AS field`
4. **Always confirm mutations with `RETURN VALUE`:**
   - Do: `UPDATE workorders SET ... WHERE type::string(id) = $wid RETURN VALUE type::string(id);`
   - Reject with `404` when returned `Vec` is empty — never assume success or log an audit entry on 0 matched rows.
5. **Never swallow `res.take(0)` errors with `.unwrap_or_default()`:** Always propagate deserialization errors explicitly.
6. **Table naming note:** Live `server_fns.rs` queries `workorders` and `production_orders` (created dynamically via schemaless writes/seeds) alongside the schema-defined tables above. Keep table names consistent when adding new migrations.
7. **SurrealKV memory defaults:** On startup, SurrealKV 4.1.5 logs large default memtable (`1 GB`) and block cache (`30.3 GB`) capacities. Configure container/cgroup memory caps explicitly in constrained VPS environments.
