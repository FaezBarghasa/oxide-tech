# Oxide-OS Master Coding Agent Context — Part 3 of 3
## Data Migration Map (`erpnext-configs` $\rightarrow$ `fixtures/`), 24-Phase Roadmap & Agent Execution Protocol

---

## 1. Domain Data Migration Map (`faezbarghasa/erpnext-configs` $\rightarrow$ `fixtures/`)

The user maintains an archive repository (`faezbarghasa/erpnext-configs`) containing months of real Oxide-Tech engineering and financial data. In **Phase 01**, transform these into normalized JSON files under `fixtures/` (never hardcode them in `seed.rs`):

| Source File in `faezbarghasa/erpnext-configs` | Target Fixture in `oxide-tech/fixtures/` | Target SurrealDB Table(s) | Migration Rules |
| :--- | :--- | :--- | :--- |
| `fixtures/warehouses.json` | `fixtures/warehouses.json` | `warehouse` | All 7 warehouses (`Stores - OX`, `Sub-Assembly - OX`, `WIP - OX`, `Finished Goods - OX`, `R&D - OX`, `Scrapped Items - OX`, `RMA Repairs - OX`) |
| `fixtures/items.json` & `datasets/items_master.json` | `fixtures/items.json` | `item`, `stock_bin`, `item_alternative` | Tier-0 raw parts, Tier-1 `BRD-*`, Tier-2 `KIT-*`, 100–500 pack MOQs, integer `Rial(i64)` costs, two-way substitutes |
| `fixtures/boms.json` & `datasets/boms_master.json` | `fixtures/boms.json` | `bom`, `bom_line` | 3-tier hierarchy, Altium designators/footprints, 1%–5% scrap inflation in basis points (`100`–`500`) |
| `fixtures/customers.json` & `datasets/customer_matrix.json` | `fixtures/customers.json` | `vip_client`, `item_variant` | 7 VIP OEMs (`Shakibaei`, `Tashakor`, `Monzavi`, `Kermani`, `Shimaz`, `Hastaran`, `Badraqnezhad`) + Option-B hardware specs |
| `fixtures/workstations.json` & `fixtures/operations.json` | `fixtures/workstations.json` | `workstation`, `operation_rate` | **Scrub Vahid & Zahra!** Map `WS-PICK-PLACE` & `WS-SENSOR-PREP` $\rightarrow$ **Fatemeh & Marjan**; `WS-BOARD-SOLDER` & `WS-FINAL-TEST` $\rightarrow$ **Karen** |
| `fixtures/quality_inspection_templates.json` | `fixtures/quality_checklists.json` | `quality_checklist` | 1500V Hipot, 500V insulation, $37^\circ\text{C}/100^\circ\text{C}$ calibration gates |
| `fixtures/suppliers.json` & `datasets/vendors_master.json` | `fixtures/suppliers.json` | `supplier` | RoboChip, Negari, Pol Electronic + contact/lead-time metadata |
| `datasets/sources/board_costs_1400.json` .. `1405.json` | `fixtures/historical_costs.json` | `historical_cost_snapshot` | 6-year (`1400–1405`) Jalali cost archive for Fateh's BI & Warehouse Prediction engine |

---

## 2. Complete 3-Year, 24-Phase Implementation Roadmap (Condensed Agent Reference)

*(Full task-by-task specs live in `oxide_os_master_project_plan.md`. Execute strictly in phase order without altering the 5-crate architecture.)*

### YEAR 1 — Production Foundation, 100% ERPNext PRD Parity & Live Cutover (Phases 01–12)
* **Phase 01 (Repo Hygiene & Zero-Hardcode) [DONE]:** `16` external JSON fixtures (`140 KB` populated from `erpnext-configs` + `1400–1405` historical board costs), zero `Vahid`/`Zahra`/`password123`, `seed.rs` (`8.4 KB` idempotent loader), `.env` `BOOTSTRAP_ADMIN_*` fail-closed startup guard, forward-only `000..006` migrations (`005` frozen at `5123b73`), pinned `surrealdb = "=4.1.5"` (`--locked`).
* **Phase 02 (Typed Contracts & Integer Money):** Eliminate all `f64`/`f32` in money paths (`Rial(i64)` + `BasisPoints(i32)`), IRR/Toman formatter, strict typed DTOs in `oxide-core/src/dto.rs`, Jalali + Nowruz holiday engine, exhaustive `rbac.rs`, Iranian phone/Sayadi validation, golden math parity lock.
* **Phase 03 (`oxide-ui` Modular Split):** Split `lib.rs` (`98.7 KB` $\rightarrow$ `< 12 KB`) into `pages/*` & `components/*`; split `server_fns.rs` (`49.8 KB`) into `server_fns/*.rs` with typed DTOs and uniform `require_permission(...)` guard; enforce `clippy -D warnings` & `< 25 KB` file budget.
* **Phase 04 (Auth v2, Admin Users, Optional SMS & WebAuthn):** Admin UI user creation (staff + VIP) with no mandatory SMS (`require_sms_verification = false` default), real `webauthn-rs` phone biometrics with sign-counter replay protection, Argon2id + secure HttpOnly cookies, rate limiting, role-based post-login dispatcher.
* **Phase 05 (Mobile PWA, Offline Stopwatch & Persian RTL):** Production `sw.js` (immutable static cache, `no-store` API), IndexedDB/localStorage offline stopwatch queue with UUID `client_event_id` idempotent sync, WASM `< 1.2 MB` Brotli optimization, `390x844` RTL/IME QA (Persian digit normalization), Per-User Smart To-Do Hub.
* **Phase 06 (MES Workbenches & 3-Strike Quality):** Role-filtered benches for Fatemeh/Marjan & Karen, immediate off-BOM piecework accrual, atomic post-test triage (Good / Fixable with spare parts / Dead to Scrap), 3-strike governance with **Faez/Monib approval gate on Strike $> 3$**, zero internal serials + dormant Lot QR flag.
* **Phase 07 (PLM, Altium CSV & Read-Only ECOs):** Robust Altium CSV parser + dry-run cost diff + missing-part wizard, 3-tier BOM + 1%–5% scrap inflation, text-only firmware notes, immutable read-only archived BOMs, lightweight `R&D - OX` prototype Kanban.
* **Phase 08 (7-Warehouse WMS, 100–500 Packs & Paid RMA):** 7 warehouses + bin/rack codes, atomic negative-stock lock, automatic 100–500 pack draft POs + two-way substitute stock display, freight landed-cost allocation, mobile cycle counts, Paid Customer Field Repair (RMA) atomic parts + labor + Non-VAT invoice + GL.
* **Phase 09 (Accounting v2, Sayadi & Cash Advances):** Dynamic COA tree, balanced double-entry journals ($\sum \text{Debit} = \sum \text{Credit}$) with immutable reversals & fiscal period locks, Multi-Bank & Petty Cash (`تنخواه گردان`), Iranian Sayadi checks (`چک صیادی`, 48h maturity To-Do, `Bounced` auto-reversal), off-BOM payroll + cash-advance debt rollover (`Worker Advances and Receivables - OX`), CRC Real Margin vs. Historical Profit, bilingual Party Statements (`گردش حساب`).
* **Phase 10 (Dynamic Price Management):** Gold / USD/IRR / custom admin macro snapshots (bidirectional up/down suggestions), Part Reference Price ($P_{\text{ref}}$) + clickable Reference URL, **3-way purchase engine**: (1) $P_{\text{buy}} < P_{\text{ref}}$ $\rightarrow$ keep kit price & credit `Procurement Profit Margin - OX`; (2) Ref price hike $\rightarrow$ instant alert + Fateh To-Do; (3) $P_{\text{buy}} > P_{\text{ref}}$ $\rightarrow$ upgrade $P_{\text{ref}}$, walk 3-tier BOMs upward, recalc kit prices (scrap + CRC +15%), 1-click Fateh publish to `eshop.oxide-tech.com`.
* **Phase 11 (VIP E-Shop, SLA Daemon & CRM v2):** Public wall + zero-price OEM lead form; gated VIP Option-B configurator, cart, 1-click reorder, store credit auto-apply, Non-VAT PDF invoices; `sla_worker.rs` spawned in `src/main.rs` (5-day prepayment auto-cancel with Jalali/Nowruz skip + bank-slip pause; 10-day delivery hold $\rightarrow$ VIP store credit rollover); CRM v2 (360° accounts, multi-contacts, OEM machine fleet, engineering samples `نمونه اولیه`, tiered quotes, 1-click Graduate to VIP, OEM Health Score & Reorder Gap Radar).
* **Phase 12 (QA Pyramid, Staging, VPS Cutover & Legacy Retirement):** Full Playwright desktop + `390x844` mobile E2E, deploy/CI path audit, 30-user 2-hour load test (`p95 < 20 ms`, RAM `< 2.5 GB`), encrypted `surreal export` bare-metal restore drill, 5-day Pop!\_OS HTTPS team staging, Iranian NVMe VPS cutover, tag & delete `legacy/v1-ts-react/`, 30-day live stability freeze.

### YEAR 2 — Predictive Intelligence, Omnichannel Automation & Supply Chain Scale (Phases 13–18)
* **Phase 13 (MRP v2 & Capacity Scheduling):** Multi-level net-requirements explosion (orders + 100-board buffer + 1%–5% scrap), Fatemeh/Marjan vs. Karen weekly capacity load balancing, 1-click supplier-grouped POs, What-If order simulator.
* **Phase 14 (Warehouse Prediction & Dead-Stock Radar):** 30/60/90-day weighted burn rates, days-to-stockout countdowns, Jalali seasonal OEM curves, $> 180$-day dead-stock detector, 30/60/90-day CRC cash-flow forecast.
* **Phase 15 (Fateh Mobile BI & Exports):** Pure-Rust responsive SVG charts (Scrap, RMA, 100-Board Buffer, 3-Strike, CRC vs. Historical, Procurement Profit Margin, Gold/USD overlay), native bilingual PDF/XLSX exports, Sunday executive digest.
* **Phase 16 (Headless Bilingual CMS):** FA/EN content studio (`oxide-tech.com`), dynamic BOM spec binding, WebP media library, automated `sitemap.xml`/JSON-LD SEO, lightweight mobile interactive hardware explorer.
* **Phase 17 (Iranian Comms & Domestic Logistics):** Opt-in Kavenegar/SMS.ir adapter, Bale/Telegram/WhatsApp webhook alerts, internal `@mention` photo threads on orders/RMAs, Tipax/Chapar/Barbari/Peyk waybill tracking.
* **Phase 18 (Supplier RFQ, Visual SOPs, Calibration & Attendance):** Scoped single-use magic links for RoboChip/Negari/Pol Electronic feeding Reference Prices, illustrated mobile bench SOPs/pinouts, solder pot & 1500V Hipot calibration tracker, 1-tap fingerprint shift attendance for monthly staff.

### YEAR 3 — Hardware Integration, AI Copilot, IoT & Enterprise Governance (Phases 19–24)
* **Phase 19 (Hardware Test-Jig USB Bridge):** WebSerial / local Rust UART daemon streaming Karen's `WS-FINAL-TEST` Hipot/calibration results directly into triage + signed batch Calibration Certificates.
* **Phase 20 (Bilingual AI Operations Copilot):** Strict RBAC read-only deterministic tool-calling assistant (local Ollama/vLLM or optional API) answering Persian/English financial & MRP questions with zero hallucinated numbers + statistical anomaly detection.
* **Phase 21 (Connected Controller IoT Telemetry):** Token/mTLS HTTP & MQTT bridge for future smart Oxide-Tech controllers, 90-day downsampled retention, OEM fleet health dashboard, predictive RMA alerts.
* **Phase 22 (Dormant Lot QR & ISO 9001/CE Compliance):** Flip `enable_lot_qr_sticker = true` for ZPL/PDF thermal QR stickers, bidirectional supplier-to-OEM lot genealogy, CAPA vault, SHA-256 tamper-evident audit hash chain.
* **Phase 23 (Multi-Site HA & Zero-Downtime Scale):** Multi-facility transfers, blue-green Nginx deployment (`8080`/`8081`), `oxide-db` trait benchmark for clustered storage, OpenTelemetry + Prometheus `/metrics`, quarterly chaos/DR drills (`RTO < 15 min`).
* **Phase 24 (Security Certification & Partner API):** OWASP ASVS Level 2 & pentest remediation, strict Nginx CSP/SRI headers, scoped OEM Partner API keys/webhooks, locked CI compliance gate, bilingual onboarding playbooks.

---

## 3. Coding Agent Execution Protocol (Rules of Engagement)

When executing any task on `faezbarghasa/oxide-tech`:

1. **Preserve the 5-Crate Structure:** Never merge, rename, or replace `crates/{oxide-core,oxide-calculators,oxide-db,oxide-services,oxide-ui}` or `src/main.rs`. Keep all changes strictly within this workspace.
2. **Work in Small, Verifiable Slices:** Complete one sub-task or phase at a time. Never leave half-wired stubs or `todo!()` macros in production paths.
3. **Never Break Financial or Stock Invariants:**
   * Trial Balance must always equal `Rial(0)` ($\sum \text{Debit} - \sum \text{Credit} = 0$).
   * Warehouse stock must never go negative.
   * Archived BOM revisions must never be mutated.
   * Golden math parity (`cargo test -p oxide-calculators`) must pass 100%.
4. **Never Hardcode Business Data:** Put defaults in `fixtures/*.json` or `system_settings`, and secrets strictly in `.env`.
5. **Mandatory Verification Before Reporting Done:**
   * Run `cargo test --workspace` (all unit + integration tests green).
   * Run `cargo clippy --workspace --all-targets -- -D warnings` (zero warnings).
   * For UI/PWA changes, verify `dx build` / Playwright mobile RTL (`390x844`) and confirm zero `serde_json::Value` regressions in `server_fns`.
   * Never report a feature as "complete" unless both the `oxide-services` backend logic **and** the `oxide-ui` frontend + integration test are wired and passing.