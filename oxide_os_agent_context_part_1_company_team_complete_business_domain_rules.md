# Oxide-OS Master Coding Agent Context — Part 1 of 3
## Company Profile, Team Roster, & Complete Business Domain Specification

> **For the Coding Agent:** Read all three parts (`context-part1.md`, `context-part2.md`, `context-part3.md`) before modifying any file. This document is the **authoritative source of truth** for Oxide-Tech's business logic, legacy ERPNext PRD requirements, and follow-up upgrades. **ERPNext is completely ignored/replaced**—Oxide-OS is a 100% standalone Pure Rust (Dioxus Fullstack + SurrealDB) industrial platform.

---

## 1. Company Identity, Domains & Operating Environment

* **Company Name:** Oxide-Tech (`OX`)
* **Industry:** Industrial & laboratory electronics design, PCB assembly, and OEM controller manufacturing in Iran.
* **Core Products:** Electronic controller kits (boards + displays + sensors + power stages + hardware) for:
  * Industrial laboratory ovens & incubators (with/without coolers)
  * Medical/laboratory autoclaves
  * Laboratory centrifuges / rotators
  * Cleanroom laminar flow hoods
  * Thermocouple / NTC / PT100 temperature controllers
* **Network & Domains:**
  * **Local Workshop Staging:** `192.168.100.121` (Pop!\_OS 24.04 LTS, HTTPS via `mkcert` for mobile biometric testing)
  * **Public Showcase & Headless CMS:** `https://oxide-tech.com`
  * **Internal Team Mobile PWA (ERP/MES):** `https://erp.oxide-tech.com`
  * **Gated VIP OEM B2B Storefront:** `https://eshop.oxide-tech.com`
* **User Scale:** ~30 concurrent users (6 core workshop/admin staff + 7+ repeat VIP OEM factories + supplier magic links + future growth to 150+).
* **Primary Client Devices:** Personal smartphones (Android & iOS) running the installable PWA on Iranian Wi-Fi and 4G cellular networks, plus desktop browsers for Operations and Accounting.
* **Language & Calendar:**
  * Bilingual **Persian (`fa`, RTL, `Vazirmatn` self-hosted font)** and **English (`en`, LTR, `Outfit` & `JetBrains Mono` self-hosted fonts)**.
  * **Jalali (Persian) Calendar** with exact leap-year conversion, fiscal years (`1405/01/01`–`1405/12/29`), and DB-configurable Iranian public holidays (including the 13-day Nowruz holiday).
* **Currency & Taxation:**
  * Base accounting currency: **Iranian Rial (`IRR`)**, stored strictly as **64-bit signed integers (`Rial(i64)`)** — NEVER `f64`/`f32`.
  * Dual display toggle in UI: **IRR (`ریال`)** and **Toman (`تومان`, $1\text{ Toman} = 10\text{ IRR}$)**.
  * **Invoicing Style:** **Non-VAT Internal Billing** (Tax-Exempt OEM Factory Billing; configurable in `system_settings`).

---

## 2. Team Roster, Roles & Strict Task Assignments

> **CRITICAL ROSTER RULE:** Legacy personnel **Vahid** and **Zahra** have been **PERMANENTLY REMOVED**. Never reference, seed, or display Vahid or Zahra anywhere in code, fixtures, comments, or tests.

| Person | System Role | Primary Duties & Workstations | Default Post-Login Route |
| :--- | :--- | :--- | :--- |
| **Karen** | `Worker` | Solder pot dipping (flat rate), board soldering, back picking (through-hole parts), final testing & calibration, post-test triage | `/workbench` |
| **Fatemeh** | `Worker` | Hand pick-and-place (SMD component insertion) and sensor assembly/potting | `/workbench` |
| **Marjan** | `Worker` | Hand pick-and-place (SMD component insertion) and sensor assembly/potting | `/workbench` |
| **Faez** | `Operations` | Inventory intake, 5-day order/slip reviews, production scheduling, Altium CSV BOMs, 100–500 pack purchasing, paid RMA repairs, quality strike approval | `/operations` |
| **Monib** | `Operations` | Inventory intake, 5-day order/slip reviews, production scheduling, Altium CSV BOMs, 100–500 pack purchasing, paid RMA repairs, quality strike approval | `/operations` |
| **Fateh Barghasa** | `SuperAdmin` | Master pricing, Dynamic Price Management (Gold/USD/Custom + Reference Links), CRC +15% inflation buffer, Double-Entry Accounting, fiscal locks, executive mobile BI analytics | `/executive` |
| **VIP OEM Clients (7+)** | `VipClient` | Private catalog reorder, Option-B variant selection, bank-slip upload, store credit usage, waybill tracking, Non-VAT PDF invoices | `/vip` |

### 2.1 Zero-Hardcode & User Management Policy (MANDATORY)
* **Nothing Hardcoded:** Users, passwords, phone numbers, workstation piece rates, hourly rates, SLA durations (5d / 10d / 50%), strike limits (3), strike penalty rates, buffer targets (100), scrap inflation (1%–5%), inflation buffer (15%), and tax flags MUST live in SurrealDB (`system_settings` and domain tables), loaded from external `fixtures/*.json` or edited via the Admin UI (`SystemControlCenterView` / `pages/admin.rs`).
* **Admin User Creation:** Admins (`SuperAdmin`, and permission-gated `Operations`) MUST be able to create, edit, suspend, and assign roles/workstations to both internal staff and VIP OEM accounts directly in the UI.
* **SMS Verification is NOT Mandatory:** `require_sms_verification` MUST default to `false` in `system_settings`. Password login and WebAuthn phone fingerprint login MUST work smoothly without SMS OTP when disabled. When an admin explicitly enables it, SMS OTP uses Kavenegar/SMS.ir.

---

## 3. Warehouses, Product Variants & BOM Engineering Rules

### 3.1 The 7 Warehouses (`Oxide-Tech`)

| Warehouse Code / Name | Type | Operational Purpose |
| :--- | :--- | :--- |
| `Stores - OX` | Raw Material | Loose ICs, resistors, capacitors, Triacs, relays, brass standoffs, wires, connectors |
| `Sub-Assembly - OX` | Buffer Stock | Assembled boards (`BRD-*`) and potted sensors. **Target: maintain 100 boards/month buffer** |
| `WIP - OX` | Work In Progress | Active batches currently on benches (Fatemeh, Marjan, Karen) |
| `Finished Goods - OX` | Finished Stock | Tested, calibrated, boxed OEM kits ready for shipment |
| `R&D - OX` | Prototype Area | Experimental Altium boards, trial samples, engineering prototypes |
| `Scrapped Items - OX` | Scrap Area | Unfixable dead boards (tracked for scrap loss cost analytics) |
| `RMA Repairs - OX` | Customer Service | Customer-damaged boards returned for paid field repair |

* **Negative-Stock Lock (STRICT):** No Material Issue or Stock Transfer may ever push `actual_qty < 0` in any warehouse. Reject atomically inside a DB transaction and return the deficit + available approved substitute components.
* **Bin / Rack Locations:** Support optional physical rack/bin coordinates (e.g., `A-04-2`) and mobile physical cycle-count stock takes with variance reconciliation.

### 3.2 Option-B Product Variant Model (No SKU Explosion)
Instead of hundreds of disconnected SKUs, maintain master kit templates (e.g., `KIT-OVEN-CTRL`) combined with structured Variant Attributes:

1. **OEM Target (`ATTR-OEM-TARGET`):**
   * `Shakibaei` (`SHAK`), `Tashakor` (`TASH`), `Monzavi` (`MONZ`), `Kermani` (`KERM`), `Shimaz` (`SHIM`), `Hastaran` (`HAST`), `Badraqnezhad` (`BADR`), `Standard` (`STD`)
2. **Display Type (`ATTR-DISP-TYPE`):**
   * `Horizontal` (`HORIZ`), `Vertical` (`VERT`), `Keypad 2-Digit` (`KEY2D`), `16x2 LCD` (`LCD16X2`)
3. **Sensor Configuration (`ATTR-SENSOR-CONFIG`):**
   * `1 Sensor NTC 75cm` (`1SNTC75`), `2 Sensor NTC 75cm` (`2SNTC75`), `Waterproof 30cm` (`BM30WP`), `Hall Speed Sensor 40cm` (`HALL40`)
4. **Power Stage (`ATTR-TRIAC-STAGE`):**
   * `BT139 (16A)` (`BT139`), `BTA16 (16A Isolated)` (`BTA16`), `BTA41 (40A Isolated)` (`BTA41`), `Relay 12V 10A` (`REL10A`)
5. **Spacers (`ATTR-STANDOFF-INCL`):**
   * `10mm Standoffs Included` (`ST10MM`), `None` (`NOST`)

### 3.3 3-Tier BOM Hierarchy, Scrap Inflation & Altium CSV Importer
* **3-Tier Structure:**
  * **Tier-0:** Raw components (`Stores - OX`)
  * **Tier-1:** Assembled PCBAs (`BRD-*`) and potted sensors (`Sub-Assembly - OX`)
  * **Tier-2:** Complete OEM Kits (`KIT-*`) (`Finished Goods - OX`)
* **Scrap Inflation:** Every BOM component line supports a configurable `1%` to `5%` scrap/attrition factor (stored in integer basis points, e.g., `100` to `500` bps) applied during MRP and cost rollups.
* **Altium Designer CSV Importer:**
  1. Accepts Altium CSV (`Comment`, `Footprint`, `Designator`, `Quantity`; handles UTF-8 BOM, comma/semicolon, multi-designator expansion like `R1, R2, R3`).
  2. Matches every component against `Stores - OX`. Provides a **Dry-Run Diff** (added/removed/changed parts + exact IRR cost delta) and flags unmatched items before committing.
  3. **Text-Only Firmware Notes:** Stores MCU firmware/config notes as searchable plain text on the BOM revision (never store `.hex`/`.bin` binaries in the DB).
  4. **Immutable Read-Only ECO Archive:** Activating a new PCB revision (e.g., `Rev 2.4`) atomically marks all prior revisions (`Rev 2.3`) as `is_active = false, is_archived = true` with an archive note. Archived BOMs MUST be strictly read-only so historical job costs never mutate.

### 3.4 Purchasing in 100–500 Packs, Substitutes & Landed Cost
* **Iranian Domestic Shipping Constraint:** Shipping small quantities is too expensive. Whenever `Stores - OX` drops to or below `reorder_level`, automatically generate a deduplicated draft Purchase Request rounded to the item's **100–500 unit pack MOQ** (default floor `200` if unset).
* **Two-Way Approved Substitutes (`ItemAlternative`):** Every low-stock alert and purchase draft MUST list live `Stores - OX` quantities of pre-approved substitute components.
* **Key Domestic Suppliers:** RoboChip, Negari, Pol Electronic.
* **Freight Landed-Cost Allocation:** When receiving supplier shipments, distribute domestic freight/courier fees proportionally across received items so true landed unit cost flows into Accounting and Dynamic Pricing.

---

## 4. Workshop MES, Time Tracking & 3-Strike Quality Governance

### 4.1 Workstations & Default Seeded Rates (All Editable in DB/Settings)

| Station ID | Station Name | Assigned Staff | Default Hourly Rate (IRR) | Operations & Default Piece Rates (IRR) |
| :--- | :--- | :--- | :---: | :--- |
| `WS-PICK-PLACE` | Hand Pick & Place | **Fatemeh & Marjan** | `1,500,000` | `OP-PP-SMD` (`55,000`/board), `OP-PP-CENTRIFUGE` (`180,000`/board) |
| `WS-SENSOR-PREP` | Sensor Assembly | **Fatemeh & Marjan** | `1,400,000` | `OP-NTC-75CM` (`45,000`/pc), `OP-HALL-40CM` (`50,000`/pc) |
| `WS-BOARD-SOLDER` | Solder Pot & Back Pick | **Karen** | `2,000,000` | `OP-SOLDER-DIP` (**`25,000`/board flat rate on solder pot**), `OP-BACK-PICK` (`20,000`/board) |
| `WS-FINAL-TEST` | Test & Calibration | **Karen** | `2,500,000` | `OP-TEST-HIPOT` (`80,000`/board), `OP-MCU-CONFIG` (`20,000`/board) |

### 4.2 Quality Gates, Post-Test Triage & 3-Strike Rule
* **Test Gates at `WS-FINAL-TEST`:** 1500V Hipot test, 500V insulation check, $37^\circ\text{C} / 100^\circ\text{C}$ temperature calibration, MCU configuration.
* **No Internal Serial Numbers:** Track boards strictly by **Batch / Work Order quantity**.
* **Dormant Lot QR Switch:** Code supports Lot QR batch stickers, but `enable_lot_qr_sticker` defaults to `false` in `system_settings` to avoid slowing down the workshop until Phase 22.
* **Post-Test Triage (Karen on Mobile PWA):** Splits a completed test batch atomically into:
  1. **Good Boards:** Transfer `WIP - OX` $\rightarrow$ `Sub-Assembly - OX` or `Finished Goods - OX`.
  2. **Fixable Boards:** Consume spare components (e.g., Triac, capacitor) from `Stores - OX` via atomic Material Issue and mark repaired.
  3. **Dead Boards:** Transfer immediately `WIP - OX` $\rightarrow$ `Scrapped Items - OX` with fault note and optional bench photo.
* **Immediate Piecework Pay + 3-Strike Governance:**
  * Fatemeh, Marjan, and Karen earn piecework pay immediately upon completing verified tasks (accrued to `Accrued Wages Payable - OX`, tracked **off-BOM** as direct operating labor).
  * If a defect is attributed to an operator's mistake, log an `OperatorQualityStrike` with fault note & optional photo:
    * **Strikes 1 to 3:** Advisory warning notice ONLY — **zero wage deduction**.
    * **Strike $> 3$:** Calculates penalty ($\text{defective\_units} \times \text{strike\_penalty\_rate\_irr}$, default `30,000` IRR/unit).
    * **Conflict-of-Interest Lock:** Karen CANNOT unilaterally finalize a wage deduction against herself or peers. Strike $> 3$ creates a `PendingApproval` record injected into **Faez & Monib's To-Do Hub**. Only after Faez or Monib approves does the ledger post:
      * Debit `Accrued Wages Payable - OX`
      * Credit `Direct Labor Operating Expense - OX`

### 4.3 Unified Time Tracker & Per-User Smart To-Do Hub
* **Clockify-Style Persistent Stopwatch:** Available to all internal staff; links time logs to Work Orders, R&D Projects, Paid RMA tickets, or personal To-Dos.
* **Offline-First Queue:** Active timer state and Start/Pause/Stop events persist in `IndexedDB`/`localStorage` with a UUID `client_event_id` so Wi-Fi drops never lose logged minutes and server reconciliation is strictly idempotent.
* **Per-User Smart To-Do Hub:** Each user sees their personal checklist merged with auto-injected factory tasks (e.g., Faez: pending strike approvals & 5-day bank slips; Monib: low-stock 100–500 packs; Fateh: reference price hikes & Sayadi checks due in 48h).

---

## 5. Paid Customer Field Repairs (RMA)

When an OEM customer damages boards in their own factory (e.g., miswiring AC mains, water ingress):
1. Receive damaged units into `RMA Repairs - OX` with diagnostic notes and optional photos.
2. Consume replacement components from `Stores - OX` (atomic Material Issue).
3. Record repair labor hours $\times$ configurable `hourly_rate_irr`.
4. Atomically generate a **Non-VAT Customer Repair Invoice** (`is_rma_repair_invoice = true`) combining parts + labor (`SRV-REPAIR-LABOR`) and post the corresponding balanced GL entries.
5. Track total RMA Repair Income separately in Fateh's mobile BI dashboard.

---

## 6. VIP OEM E-Shop, Two-Step Payment SLA & CRM v2

### 6.1 Gated VIP Storefront (`eshop.oxide-tech.com`)
* **Public Wall:** Unauthenticated visitors see Oxide-Tech's hardware showcase with **prices hidden** and a **"Call Us / Request OEM Account"** lead-capture form that feeds directly into CRM.
* **Authenticated VIP View:** Each of the 7+ VIP OEMs sees *only* their authorized kits/variants, live IRR/Toman prices, persistent cart, 1-click "Reorder Last Batch", available Store Credit auto-apply, bank-slip upload, waybill tracking, and Non-VAT PDF invoice downloads.

### 6.2 Two-Step Payment SLA State Machine (Background Worker)
All thresholds (`prepayment_pct = 50%`, `prepayment_sla_days = 5`, `delivery_hold_days = 10`) are read from `system_settings` (with per-customer `prepayment_pct` override).

* **Step 1 — Prepayment Window (Default 5 Business Days):**
  * Countdown **skips Jalali/Nowruz holidays** configured in `system_settings`.
  * **Bank-Slip Pause Rule:** If the VIP uploads a bank transfer receipt, set `payment_review_pending = true`, immediately **pausing** the auto-cancel timer until Faez/Fateh confirms or rejects the receipt.
  * If unpaid after 5 business days with no pending slip: **Auto-Cancel Order**, release reserved stock, log reason.
* **Step 2 — Delivery Balance Window (10-Day Hold $\rightarrow$ Store Credit Rollover):**
  * Once $\ge 50\%$ deposit is verified, order enters production with Delivery Date $D$.
  * If full $100\%$ balance is unpaid on Day $D$: hold shipment for Days $D$ through $D+10$ with daily status countdown (`Holding shipment: Day X of 10`).
  * On Day $D+11$ (still unpaid): **Auto-Cancel Order**, release finished goods back to stock, and **atomically move the paid 50% deposit into `VIP Customer Store Credit - OX`** (unallocated customer credit usable on future orders).

### 6.3 Industrial OEM CRM v2
* **360° Factory Accounts & Multi-Contacts:** Store Owner, Purchasing Manager, and Chief Electrical Engineer per factory.
* **OEM Machine Fleet Mapping:** Track which machines each factory builds (ovens, autoclaves, centrifuges, hoods) and estimated annual board volume.
* **Engineering Sample (`نمونه اولیه`) Pipeline:** Track prototype boards sent for factory testing, technical feedback, and conversion to mass production.
* **Kanban Deal Pipeline & Volume-Tiered Quotes:** Build tiered quotes (`10` / `50` / `100+` kits), log calls/WhatsApp/meetings, auto-sync follow-up reminders to personal To-Do lists, and **1-Click Graduate Lead $\rightarrow$ VIP Account**.
* **OEM Health Score & Reorder Gap Radar:** Automatically flag VIP clients whose days-since-last-order exceed their historical reorder cadence by $> 25\%$.

---

## 7. Double-Entry Accounting v2, Payroll & Cash Advances

* **Strict Ledger Invariant:** Every posted Journal Entry MUST satisfy:
  $$\sum \text{Debit} = \sum \text{Credit}$$
  in exact integer `Rial(i64)`. Posted vouchers are immutable (corrections require reversal journals). Posting into a locked fiscal period is rejected.
* **Dynamic Chart of Accounts (COA):** Editable tree including:
  * `Workshop Cash / Safe - OX`, Multi-Bank Accounts (Sheba/Card), Petty Cash (`تنخواه گردان`)
  * `Accrued Wages Payable - OX`
  * `Worker Advances and Receivables - OX`
  * `VIP Customer Store Credit - OX`
  * `Procurement Profit Margin - OX`
  * `Direct Labor Operating Expense - OX`
* **Iranian Sayadi Check (`چک صیادی`) Lifecycle:**
  * Track received & issued checks with 16-digit Sayadi ID, Jalali maturity date, bank, party, and state transitions: `Registered` $\rightarrow$ `InBank` $\rightarrow$ `Cleared` | `Bounced` | `Endorsed`.
  * Auto-inject To-Do alerts 48 hours before maturity.
  * On `Bounced`: atomically reverse bank clearing, restore party receivable/payable, and flag the customer account.
* **Payroll & Cash-Advance Debt Rollover:**
  * Supports piecework payouts (Karen, Fatemeh, Marjan) and monthly salaries.
  * When giving a cash advance $A$ to a worker with earned balance $E$ in `Accrued Wages Payable - OX`:
    * If $E \ge A$: Debit `Accrued Wages Payable - OX` ($A$), Credit `Workshop Cash / Safe - OX` ($A$).
    * If $A > E$: Debit `Accrued Wages Payable - OX` ($E$), Debit `Worker Advances and Receivables - OX` ($A - E$), Credit `Workshop Cash / Safe - OX` ($A$).
    * Future piecework earnings automatically offset `Worker Advances and Receivables - OX` before accumulating payable balance.
* **Dual-Profit Financial Statements:**
  * Trial Balance, P&L, Balance Sheet, Cash Flow, and printable bilingual Party Statements (`گردش حساب`).
  * Report both **Historical Cost Profit** and **CRC (Current Replacement Cost) Real Economic Margin** so Fateh never mistakes inflation for real profit.

---

## 8. Dynamic Price Management & Macro-Index Engine (CRITICAL MODULE)

Oxide-Tech operates in a high-inflation economy where component prices shift with Gold and USD/IRR. This module handles **both upward and downward** price adjustments:

1. **Macro-Index Snapshots (`MarketIndexSnapshot`):**
   * Tracks **Gold (18K / Coin)**, **USD/IRR**, and **any custom admin index input**.
   * Suggests catalog-wide price **increases or decreases** whenever macro indices move beyond a configurable threshold (e.g., $\pm 3\%$).
2. **Part Reference Price & Link (`PartReferencePrice`):**
   * When admin sets up or buys a part on Day $T$, they save:
     * Baseline Reference Price $P_{\text{ref}}$ (`Rial(i64)`)
     * Clickable supplier **Reference Price URL** (e.g., RoboChip / Pol Electronic page)
     * Macro-index snapshot on Day $T$
3. **Three Mandatory Price-Change Rules:**
   * **Rule A — Buying Cheaper ($P_{\text{buy}} < P_{\text{ref}}$):**
     * **DO NOT lower board/kit selling prices.**
     * Book the buying savings $(P_{\text{ref}} - P_{\text{buy}}) \times Q$ into `ProcurementMarginLog` and credit `Procurement Profit Margin - OX`.
   * **Rule B — Reference Price Increases (Market Quote Higher):**
     * Send an instant real-time notification to Fateh & Faez and auto-inject a high-priority review task into Fateh's To-Do Hub.
   * **Rule C — Buying Higher ($P_{\text{buy}} > P_{\text{ref}}$):**
     * Upgrade the part's $P_{\text{ref}} \leftarrow P_{\text{buy}}$.
     * Traverse all active 3-tier BOMs upward to find every affected board (`BRD-*`) and OEM kit (`KIT-*`).
     * Recalculate suggested selling prices using exact integer math (1%–5% scrap inflation + CRC + configurable inflation buffer, default `+15%`).
     * Generate a `PriceChangeProposal` for Fateh's 1-click approval & atomic publish to `eshop.oxide-tech.com`.

---

## 9. Additional Enterprise Modules (Years 2–3 Scope)

* **Headless Bilingual CMS (`oxide-tech.com`):** Draft/Published studio for Hero, Manifesto, Products, Engineering Blog, WebP media uploader, dynamic BOM spec binding, auto `sitemap.xml` & JSON-LD SEO.
* **MRP v2 & Warehouse Prediction:** Net-requirements explosion (open orders + 100-board buffer + 1%–5% scrap), Karen/Fatemeh/Marjan bench capacity balance, 30/60/90-day burn-rate & days-to-stockout countdown, Jalali seasonal curves, dead-stock detector.
* **Executive Mobile BI (Fateh):** Pure-Rust SVG charts (Scrap Loss, RMA Income, 100-Board Buffer Gauge, 3-Strike Chart, CRC vs. Historical Margin, Procurement Profit Margin, Gold/USD overlay), native bilingual PDF/Excel exports.
* **Iranian Omnichannel Comms & Logistics:** Pluggable Kavenegar / SMS.ir adapter, Bale / Telegram / WhatsApp alerts, internal `@mention` photo threads on orders/RMAs, Tipax / Chapar / Barbari / Peyk waybill tracking.
* **Supplier RFQ, Visual SOPs, Calibration & Shift Attendance:** Single-use magic-link quote bidding for RoboChip/Negari/Pol Electronic, mobile illustrated SOPs/pinouts, solder pot & 1500V Hipot calibration tracker, 1-tap fingerprint shift check-in for monthly staff.
* **Year 3 Frontier:** WebSerial / local Rust USB test-jig bridge for Karen's `WS-FINAL-TEST` + auto calibration PDFs; RBAC-enforced bilingual FA/EN AI Operations Copilot (read-only deterministic tool-calling); connected controller IoT telemetry; dormant Lot QR activation & tamper-evident SHA-256 audit chain; blue-green HA & OEM Partner API.