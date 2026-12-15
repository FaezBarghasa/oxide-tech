import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AccountStatus,
  AuditLogEntry,
  Permission,
  UserAccount,
  UserRole,
  WarehouseCode,
} from '../src/types/auth.ts';
import { isValidPermission, normalizePhone, normalizeUsername } from './security.ts';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..');

function resolveDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (!configured) {
    return path.join(WORKSPACE_ROOT, 'data', 'oxide.db');
  }
  const resolved = path.resolve(WORKSPACE_ROOT, configured);
  if (!resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Invalid SQLITE_DB_PATH outside workspace root');
  }
  return resolved;
}

const DB_FILE = resolveDbPath();
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

export const db = new DatabaseSync(DB_FILE);

db.exec(
  'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA foreign_keys = OFF;'
);

function ensureColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

const versionRow = db.prepare('PRAGMA user_version').get() as { user_version: number };
if (versionRow.user_version < 2) {
  db.exec(`
    DROP TABLE IF EXISTS sessions;
    DROP TABLE IF EXISTS webauthn_challenges;
    DROP TABLE IF EXISTS webauthn_credentials;
    DROP TABLE IF EXISTS workshop_timers;
    DROP TABLE IF EXISTS worker_metrics;
    DROP TABLE IF EXISTS bom_items;
    DROP TABLE IF EXISTS bom_revisions;
    DROP TABLE IF EXISTS purchase_alerts;
    DROP TABLE IF EXISTS production_orders;
    DROP TABLE IF EXISTS price_proposals;
    DROP TABLE IF EXISTS stores_parts;
    DROP TABLE IF EXISTS kits;
    DROP TABLE IF EXISTS rma_repairs;
    DROP TABLE IF EXISTS historical_board_costs;
    DROP TABLE IF EXISTS monthly_scrap_metrics;
    DROP TABLE IF EXISTS invoices;
    DROP TABLE IF EXISTS quote_inquiries;
    DROP TABLE IF EXISTS projects;
    DROP TABLE IF EXISTS work_orders;
    DROP TABLE IF EXISTS audit_logs;
    DROP TABLE IF EXISTS users;
  `);
}

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    full_name_fa TEXT NOT NULL,
    full_name_en TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL CHECK(role IN ('super_admin','operations','accountant','worker','vip_client','visitor')),
    department_fa TEXT NOT NULL,
    department_en TEXT NOT NULL,
    employee_code TEXT NOT NULL UNIQUE,
    phone TEXT,
    pay_type TEXT NOT NULL DEFAULT 'PIECE_RATE',
    monthly_salary_irr INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','suspended')),
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    effective_role TEXT NOT NULL CHECK(effective_role IN ('super_admin','operations','accountant','worker','vip_client','visitor')),
    impersonator_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    device_type TEXT NOT NULL DEFAULT 'singleDevice',
    backed_up INTEGER NOT NULL DEFAULT 0,
    label TEXT NOT NULL DEFAULT 'Device Biometric',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS webauthn_challenges (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    challenge TEXT NOT NULL,
    flow TEXT NOT NULL CHECK(flow IN ('register','authenticate')),
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL CHECK(actor_role IN ('super_admin','operations','accountant','worker','vip_client','visitor')),
    action_fa TEXT NOT NULL,
    action_en TEXT NOT NULL,
    target TEXT NOT NULL,
    severity TEXT NOT NULL CHECK(severity IN ('info','warning','critical')),
    ip_address TEXT,
    diff_json TEXT
  );

  -- Phase 1: Smart Per-User To-Do Hub
  CREATE TABLE IF NOT EXISTS todos (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    source_type TEXT NOT NULL DEFAULT 'PERSONAL',
    source_ref_id TEXT,
    priority TEXT NOT NULL DEFAULT 'MEDIUM',
    status TEXT NOT NULL DEFAULT 'TODO',
    due_date TEXT,
    created_at TEXT NOT NULL
  );

  -- Phase 2: Unified Clockify-Grade Time Tracker & Quality Strikes
  CREATE TABLE IF NOT EXISTS time_entries (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_name TEXT NOT NULL,
    category TEXT NOT NULL,
    work_order_id TEXT,
    project_task_id TEXT,
    rma_ticket_id TEXT,
    todo_id TEXT,
    operation_code TEXT,
    label TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    completed_qty INTEGER NOT NULL DEFAULT 0,
    earned_wage_irr INTEGER NOT NULL DEFAULT 0,
    is_offline_sync INTEGER NOT NULL DEFAULT 0,
    client_event_id TEXT UNIQUE
  );

  CREATE TABLE IF NOT EXISTS quality_strikes (
    id TEXT PRIMARY KEY,
    worker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    worker_name TEXT NOT NULL,
    work_order_id TEXT NOT NULL,
    defect_cause TEXT NOT NULL,
    strike_number INTEGER NOT NULL,
    penalty_irr INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS work_orders (
    id TEXT PRIMARY KEY,
    board_fa TEXT NOT NULL,
    board_en TEXT NOT NULL,
    assignee_fa TEXT NOT NULL,
    assignee_en TEXT NOT NULL,
    stage TEXT NOT NULL CHECK(stage IN ('queued','in_progress','qa_passed')),
    batch TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workshop_timers (
    id TEXT PRIMARY KEY,
    worker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    worker_name TEXT NOT NULL,
    work_order_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('start','pause','complete','scrap')),
    duration_sec INTEGER NOT NULL DEFAULT 0,
    units_completed INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    client_event_id TEXT UNIQUE,
    synced_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS worker_metrics (
    worker_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    piecework_units INTEGER NOT NULL DEFAULT 0,
    piecework_earned_toman INTEGER NOT NULL DEFAULT 0,
    open_advance_toman INTEGER NOT NULL DEFAULT 0,
    strikes INTEGER NOT NULL DEFAULT 0,
    penalties_toman INTEGER NOT NULL DEFAULT 0,
    last_qa_note TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS kits (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    category TEXT NOT NULL,
    sub_assembly_stock INTEGER NOT NULL,
    monthly_buffer_target INTEGER NOT NULL DEFAULT 100,
    bom_revision TEXT NOT NULL,
    base_cost_toman INTEGER NOT NULL,
    crc_margin_pct REAL NOT NULL DEFAULT 28,
    approved_price_toman INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  );

  -- Phase 3 & 8: 7-Warehouse WMS Parts & Forecasting Signals
  CREATE TABLE IF NOT EXISTS stores_parts (
    part_code TEXT PRIMARY KEY,
    comment TEXT NOT NULL,
    footprint TEXT NOT NULL,
    warehouse TEXT NOT NULL DEFAULT 'STORES',
    bin_location TEXT NOT NULL DEFAULT 'CABINET-A / DRAWER-01',
    supplier_name TEXT NOT NULL DEFAULT 'RoboChip',
    stock_qty INTEGER NOT NULL,
    safety_threshold INTEGER NOT NULL,
    recommended_pack_qty INTEGER NOT NULL CHECK(recommended_pack_qty BETWEEN 100 AND 500),
    unit_price_toman INTEGER NOT NULL,
    mac_irr INTEGER NOT NULL DEFAULT 0,
    scrap_pct REAL NOT NULL DEFAULT 2.5,
    substitute_part_code TEXT,
    lead_time_days INTEGER NOT NULL DEFAULT 7,
    in_transit_qty INTEGER NOT NULL DEFAULT 0,
    daily_30 REAL NOT NULL DEFAULT 2.5,
    daily_60 REAL NOT NULL DEFAULT 2.0,
    daily_90 REAL NOT NULL DEFAULT 1.8,
    last_moved_days_ago INTEGER NOT NULL DEFAULT 4,
    monthly_price_growth_pct REAL NOT NULL DEFAULT 4.5,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stock_ledger_entries (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL,
    warehouse TEXT NOT NULL,
    bin_location TEXT,
    qty_change REAL NOT NULL,
    balance_after REAL NOT NULL,
    unit_cost_irr INTEGER NOT NULL,
    value_diff_irr INTEGER NOT NULL,
    ref_type TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bom_revisions (
    id TEXT PRIMARY KEY,
    kit_id TEXT NOT NULL REFERENCES kits(id) ON DELETE CASCADE,
    revision TEXT NOT NULL,
    firmware_notes TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    imported_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bom_items (
    id TEXT PRIMARY KEY,
    revision_id TEXT NOT NULL REFERENCES bom_revisions(id) ON DELETE CASCADE,
    comment TEXT NOT NULL,
    designator TEXT NOT NULL,
    footprint TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    matched_part_code TEXT REFERENCES stores_parts(part_code) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS purchase_alerts (
    id TEXT PRIMARY KEY,
    part_code TEXT NOT NULL REFERENCES stores_parts(part_code) ON DELETE CASCADE,
    current_stock INTEGER NOT NULL,
    threshold INTEGER NOT NULL,
    order_pack_qty INTEGER NOT NULL,
    estimated_cost_toman INTEGER NOT NULL,
    substitute_part_code TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','ordered','dismissed')),
    created_at TEXT NOT NULL
  );

  -- Phase 4: R&D Project Management & Engineering PLM
  CREATE TABLE IF NOT EXISTS rd_projects (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    client_name TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'SPEC_FREEZE',
    budget_irr INTEGER NOT NULL DEFAULT 0,
    parts_consumed_irr INTEGER NOT NULL DEFAULT 0,
    labor_logged_irr INTEGER NOT NULL DEFAULT 0,
    graduated_kit_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rd_tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES rd_projects(id) ON DELETE CASCADE,
    phase TEXT NOT NULL,
    title TEXT NOT NULL,
    assignee_id TEXT NOT NULL,
    assignee_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'TODO',
    estimated_hours REAL NOT NULL DEFAULT 8,
    logged_hours REAL NOT NULL DEFAULT 0,
    due_date TEXT NOT NULL
  );

  -- Phase 6: VIP OEM Orders + Payment SLA
  CREATE TABLE IF NOT EXISTS production_orders (
    id TEXT PRIMARY KEY,
    client_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    kit_id TEXT NOT NULL REFERENCES kits(id) ON DELETE CASCADE,
    qty INTEGER NOT NULL,
    is_custom_board INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL CHECK(mode IN ('MTS_BUFFER','MTO_CASCADE')),
    scrap_allowance_pct REAL NOT NULL DEFAULT 0,
    variant_spec TEXT,
    total_irr INTEGER NOT NULL DEFAULT 0,
    prepayment_pct INTEGER NOT NULL DEFAULT 50,
    deposit_paid INTEGER NOT NULL DEFAULT 0,
    balance_paid INTEGER NOT NULL DEFAULT 0,
    deposit_due_at TEXT,
    delivery_due_at TEXT,
    hold_expires_at TEXT,
    sla_state TEXT NOT NULL DEFAULT 'AWAITING_DEPOSIT',
    store_credit_irr INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rma_repairs (
    id TEXT PRIMARY KEY,
    kit_name_fa TEXT NOT NULL,
    kit_name_en TEXT NOT NULL,
    client_name TEXT NOT NULL,
    damage_reason TEXT DEFAULT 'Power Surge / Miswiring',
    repair_hours REAL DEFAULT 1.5,
    parts_used_json TEXT DEFAULT '[]',
    is_warranty INTEGER NOT NULL DEFAULT 0,
    revenue_toman INTEGER NOT NULL,
    rework_cost_toman INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('open','repaired','closed')),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS price_proposals (
    id TEXT PRIMARY KEY,
    kit_id TEXT NOT NULL REFERENCES kits(id) ON DELETE CASCADE,
    triggered_by_part TEXT NOT NULL,
    old_unit_cost_toman INTEGER NOT NULL,
    new_unit_cost_toman INTEGER NOT NULL,
    crc_cost_with_buffer_toman INTEGER NOT NULL,
    proposed_price_toman INTEGER NOT NULL,
    margin_pct REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
    created_at TEXT NOT NULL
  );

  -- Phase 7: Non-VAT Double-Entry Accounting (IRR)
  CREATE TABLE IF NOT EXISTS accounts (
    code TEXT PRIMARY KEY,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE'))
  );

  CREATE TABLE IF NOT EXISTS journal_entries (
    id TEXT PRIMARY KEY,
    posting_date TEXT NOT NULL,
    voucher_type TEXT NOT NULL,
    reference_no TEXT,
    memo TEXT NOT NULL,
    created_by TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS journal_lines (
    id TEXT PRIMARY KEY,
    journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_code TEXT NOT NULL REFERENCES accounts(code),
    party_type TEXT,
    party_id TEXT,
    debit_irr INTEGER NOT NULL DEFAULT 0,
    credit_irr INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS historical_board_costs (
    year TEXT PRIMARY KEY,
    pcb_bare_toman INTEGER NOT NULL,
    semiconductors_toman INTEGER NOT NULL,
    assembly_labor_toman INTEGER NOT NULL,
    total_board_cost_toman INTEGER NOT NULL,
    inflation_yoy_pct REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS monthly_scrap_metrics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    month_fa TEXT NOT NULL,
    month_en TEXT NOT NULL,
    scrapped_boards INTEGER NOT NULL,
    scrap_value_toman INTEGER NOT NULL,
    scrap_value_irr INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    client_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    client_fa TEXT NOT NULL,
    client_en TEXT NOT NULL,
    project_fa TEXT NOT NULL,
    project_en TEXT NOT NULL,
    amount_irr TEXT NOT NULL,
    amount_usd TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('paid','pending','proforma')),
    date TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS quote_inquiries (
    id TEXT PRIMARY KEY,
    submitted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    submitted_by_name TEXT NOT NULL,
    submitted_by_email TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewed','quoted')),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sms_verifications (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    phone TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT 'verify_phone',
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    verified_at TEXT,
    created_at TEXT NOT NULL
  );

  -- Phase 11: Dynamic Price Management & Macro-Index Engine
  CREATE TABLE IF NOT EXISTS macro_indices (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    label_fa TEXT NOT NULL,
    label_en TEXT NOT NULL,
    unit TEXT NOT NULL,
    base_value REAL NOT NULL,
    current_value REAL NOT NULL,
    crc_buffer_pct REAL NOT NULL DEFAULT 15,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS procurement_margin_logs (
    id TEXT PRIMARY KEY,
    part_code TEXT NOT NULL,
    qty INTEGER NOT NULL,
    ref_unit_irr INTEGER NOT NULL,
    buy_unit_irr INTEGER NOT NULL,
    margin_captured_irr INTEGER NOT NULL,
    rule_triggered TEXT NOT NULL,
    notes TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- Phase 8: Industrial OEM CRM & Lead-to-VIP Pipeline
  CREATE TABLE IF NOT EXISTS crm_leads (
    id TEXT PRIMARY KEY,
    company_fa TEXT NOT NULL,
    company_en TEXT NOT NULL,
    contact_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    stage TEXT NOT NULL DEFAULT 'NEW_CALL',
    estimated_monthly_boards INTEGER NOT NULL DEFAULT 25,
    target_kit_code TEXT,
    notes TEXT,
    next_followup_at TEXT,
    graduated_user_id TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS crm_activities (
    id TEXT PRIMARY KEY,
    lead_id TEXT NOT NULL REFERENCES crm_leads(id) ON DELETE CASCADE,
    channel TEXT NOT NULL,
    summary TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- Phase 7: Headless Bilingual CMS Studio (FA/EN Pages, Blog, 3D Showcase Specs & Auto-SEO)
  CREATE TABLE IF NOT EXISTS cms_entries (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    entry_type TEXT NOT NULL,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    excerpt_fa TEXT,
    excerpt_en TEXT,
    body_fa TEXT NOT NULL,
    body_en TEXT NOT NULL,
    seo_title TEXT,
    seo_description TEXT,
    media_url TEXT,
    status TEXT NOT NULL DEFAULT 'published',
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  -- Phase 9: Persistent VIP B2B Shopping Cart
  CREATE TABLE IF NOT EXISTS vip_cart_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kit_id TEXT NOT NULL REFERENCES kits(id) ON DELETE CASCADE,
    qty INTEGER NOT NULL DEFAULT 10,
    is_custom_board INTEGER NOT NULL DEFAULT 0,
    variant_spec TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- Phase 15: Omnichannel Comms (SMS/Bale/Telegram/WhatsApp) & Internal @mention Photo Threads
  CREATE TABLE IF NOT EXISTS comms_notifications (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL CHECK(channel IN ('SMS','BALE','TELEGRAM','WHATSAPP')),
    event_type TEXT NOT NULL,
    recipient TEXT NOT NULL,
    ref_entity_type TEXT,
    ref_entity_id TEXT,
    message_fa TEXT NOT NULL,
    message_en TEXT NOT NULL,
    delivery_status TEXT NOT NULL DEFAULT 'SANDBOX',
    provider_note TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS entity_threads (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL CHECK(entity_type IN ('SALES_ORDER','WORK_ORDER','RMA')),
    entity_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    mentions_json TEXT NOT NULL DEFAULT '[]',
    body TEXT NOT NULL,
    photo_url TEXT,
    created_at TEXT NOT NULL
  );

  -- Phase 15: Nationwide Iranian Logistics & Waybill Tracker
  CREATE TABLE IF NOT EXISTS shipments (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    client_name TEXT NOT NULL,
    carrier TEXT NOT NULL CHECK(carrier IN ('TIPAX','CHAPAR','BARBARI','TEHRAN_PEYK')),
    tracking_code TEXT NOT NULL,
    box_count INTEGER NOT NULL DEFAULT 1,
    destination_city TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DISPATCHED' CHECK(status IN ('PACKING','DISPATCHED','IN_TRANSIT','DELIVERED')),
    delivery_photo_url TEXT,
    notes TEXT,
    dispatched_at TEXT NOT NULL,
    delivered_at TEXT,
    created_by TEXT NOT NULL
  );

  -- Phase 15: Interactive Visual SOP & PCB Pinout Knowledge Base
  CREATE TABLE IF NOT EXISTS visual_sops (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    station TEXT NOT NULL,
    target_roles_json TEXT NOT NULL,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    summary_fa TEXT NOT NULL,
    summary_en TEXT NOT NULL,
    steps_json TEXT NOT NULL,
    pinouts_json TEXT NOT NULL,
    safety_params_json TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  -- Phase 16: Supplier Magic-Link RFQ Portal (100-500 Pack Quotes)
  CREATE TABLE IF NOT EXISTS supplier_rfqs (
    id TEXT PRIMARY KEY,
    magic_token TEXT NOT NULL UNIQUE,
    supplier_name TEXT NOT NULL,
    part_code TEXT NOT NULL,
    pack_qty INTEGER NOT NULL CHECK(pack_qty BETWEEN 100 AND 500),
    reference_unit_irr INTEGER NOT NULL,
    quoted_unit_irr INTEGER,
    lead_time_days INTEGER,
    supplier_notes TEXT,
    status TEXT NOT NULL DEFAULT 'SENT' CHECK(status IN ('SENT','QUOTED','ACCEPTED','REJECTED')),
    is_below_reference INTEGER NOT NULL DEFAULT 0,
    savings_irr INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    submitted_at TEXT
  );

  -- Phase 16: Workshop Equipment Calibration Log
  CREATE TABLE IF NOT EXISTS equipment_calibrations (
    id TEXT PRIMARY KEY,
    asset_code TEXT NOT NULL UNIQUE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    category TEXT NOT NULL,
    owner_user_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    interval_days INTEGER NOT NULL DEFAULT 90,
    last_calibrated_at TEXT NOT NULL,
    next_due_at TEXT NOT NULL,
    spec_target TEXT NOT NULL,
    last_reading TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'CERTIFIED' CHECK(status IN ('CERTIFIED','DUE_SOON','OVERDUE')),
    updated_at TEXT NOT NULL
  );

  -- Phase 16: Biometric Shift Attendance & Leave Management
  CREATE TABLE IF NOT EXISTS shift_attendance (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_name TEXT NOT NULL,
    shift_date TEXT NOT NULL,
    check_in_at TEXT NOT NULL,
    check_out_at TEXT,
    auth_method TEXT NOT NULL DEFAULT 'WEBAUTHN_BIOMETRIC',
    worked_minutes INTEGER NOT NULL DEFAULT 0,
    overtime_minutes INTEGER NOT NULL DEFAULT 0,
    notes TEXT
  );

  CREATE TABLE IF NOT EXISTS leave_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_name TEXT NOT NULL,
    leave_type TEXT NOT NULL CHECK(leave_type IN ('ANNUAL','SICK','UNPAID','HOURLY')),
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
    reviewed_by TEXT,
    created_at TEXT NOT NULL
  );

  -- Phase 17: USB/Serial Test-Jig Hardware Bridge Logs
  CREATE TABLE IF NOT EXISTS test_jig_logs (
    id TEXT PRIMARY KEY,
    work_order_id TEXT NOT NULL,
    operator_id TEXT NOT NULL,
    operator_name TEXT NOT NULL,
    station_port TEXT NOT NULL DEFAULT 'COM3 / USB-JIG-01',
    hipot_voltage_v INTEGER NOT NULL DEFAULT 1500,
    hipot_leakage_ma REAL NOT NULL,
    temp_37c_reading REAL NOT NULL,
    temp_100c_reading REAL NOT NULL,
    passed INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    logged_at TEXT NOT NULL
  );

  -- Phase 17: Smart Controller Cloud Telemetry (Opt-In Wi-Fi / RS485 Fleet)
  CREATE TABLE IF NOT EXISTS iot_telemetry (
    id TEXT PRIMARY KEY,
    device_uid TEXT NOT NULL,
    kit_code TEXT NOT NULL,
    client_name TEXT NOT NULL,
    protocol TEXT NOT NULL DEFAULT 'RS485_MODBUS',
    relay_cycles INTEGER NOT NULL DEFAULT 0,
    chamber_temp_c REAL NOT NULL,
    setpoint_temp_c REAL NOT NULL,
    heatsink_temp_c REAL NOT NULL,
    health_status TEXT NOT NULL DEFAULT 'HEALTHY' CHECK(health_status IN ('HEALTHY','WARNING','CRITICAL')),
    alert_message TEXT,
    recorded_at TEXT NOT NULL
  );
  -- Phase 18 / Zero-Hardcode Upgrade: Dynamic System Settings Control Center
  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    value_type TEXT NOT NULL CHECK(value_type IN ('boolean','number','string')),
    category TEXT NOT NULL CHECK(category IN ('AUTH','MANUFACTURING','SALES','PRICING')),
    label_fa TEXT NOT NULL,
    label_en TEXT NOT NULL,
    updated_by TEXT,
    updated_at TEXT NOT NULL
  );

  -- Accounting v2: Multi-Bank, Workshop Safe & Staff Petty Cash Wallets
  CREATE TABLE IF NOT EXISTS bank_petty_wallets (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    wallet_type TEXT NOT NULL CHECK(wallet_type IN ('BANK','SAFE','PETTY_CASH')),
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    bank_name TEXT,
    sheba_iban TEXT,
    card_number TEXT,
    custodian_name TEXT,
    gl_account_code TEXT NOT NULL,
    balance_irr INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  -- Accounting v2: Iranian Post-Dated Check (Sayadi / PDC) Register
  CREATE TABLE IF NOT EXISTS sayadi_checks (
    id TEXT PRIMARY KEY,
    direction TEXT NOT NULL CHECK(direction IN ('RECEIVABLE','PAYABLE')),
    sayadi_id TEXT NOT NULL UNIQUE,
    bank_name TEXT NOT NULL,
    party_name TEXT NOT NULL,
    amount_irr INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'IN_SAFE' CHECK(status IN ('IN_SAFE','DEPOSITED','CLEARED','BOUNCED','ENDORSED')),
    notes TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  -- Accounting v2: Fiscal Period Locks (prevents backdated journal mutations)
  CREATE TABLE IF NOT EXISTS fiscal_period_locks (
    period_key TEXT PRIMARY KEY,
    label_fa TEXT NOT NULL,
    label_en TEXT NOT NULL,
    locked_by TEXT NOT NULL,
    locked_at TEXT NOT NULL
  );

  -- CRM v2: 360° Factory Accounts, Contacts, Machine Fleet, Engineering Samples & Quotes
  CREATE TABLE IF NOT EXISTS crm_accounts (
    id TEXT PRIMARY KEY,
    company_fa TEXT NOT NULL,
    company_en TEXT NOT NULL,
    factory_city TEXT NOT NULL,
    billing_tax_pct REAL NOT NULL DEFAULT 0,
    custom_prepayment_pct INTEGER NOT NULL DEFAULT 50,
    normal_reorder_days INTEGER NOT NULL DEFAULT 35,
    last_order_at TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS crm_contacts (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES crm_accounts(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    role_title TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    is_primary INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS crm_machine_fleet (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES crm_accounts(id) ON DELETE CASCADE,
    machine_type TEXT NOT NULL,
    monthly_volume INTEGER NOT NULL DEFAULT 10,
    target_kit_code TEXT NOT NULL,
    custom_firmware_notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS crm_samples (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES crm_accounts(id) ON DELETE CASCADE,
    kit_code TEXT NOT NULL,
    sample_specs TEXT NOT NULL,
    dispatch_waybill TEXT,
    engineer_feedback TEXT,
    firmware_rev_request TEXT,
    followup_due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DISPATCHED' CHECK(status IN ('DISPATCHED','EVALUATING','FIRMWARE_TWEAK','APPROVED','REJECTED')),
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS crm_quotes (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES crm_accounts(id) ON DELETE CASCADE,
    kit_code TEXT NOT NULL,
    qty INTEGER NOT NULL,
    tier_label TEXT NOT NULL,
    unit_price_irr INTEGER NOT NULL,
    prepayment_pct INTEGER NOT NULL DEFAULT 50,
    tax_pct REAL NOT NULL DEFAULT 0,
    total_irr INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','SENT','ACCEPTED','CONVERTED')),
    converted_order_id TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- Phase 19: Advanced Industrial Production Management (MES)
  CREATE TABLE IF NOT EXISTS production_lots (
    id TEXT PRIMARY KEY,
    lot_code TEXT NOT NULL UNIQUE,
    kit_code TEXT NOT NULL,
    kit_name_fa TEXT NOT NULL,
    kit_name_en TEXT NOT NULL,
    order_ref TEXT,
    client_name TEXT NOT NULL,
    production_mode TEXT NOT NULL DEFAULT 'MTS_BUFFER' CHECK(production_mode IN ('MTS_BUFFER','MTO_VIP','R_AND_D_PILOT')),
    priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('NORMAL','RUSH','VIP_URGENT')),
    target_qty INTEGER NOT NULL,
    completed_qty INTEGER NOT NULL DEFAULT 0,
    scrapped_qty INTEGER NOT NULL DEFAULT 0,
    planned_start_at TEXT NOT NULL,
    planned_end_at TEXT NOT NULL,
    actual_start_at TEXT,
    actual_end_at TEXT,
    status TEXT NOT NULL DEFAULT 'PLANNED' CHECK(status IN ('PLANNED','IN_PROGRESS','QC_HOLD','COMPLETED')),
    bom_ready INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS production_routing_steps (
    id TEXT PRIMARY KEY,
    lot_id TEXT NOT NULL REFERENCES production_lots(id) ON DELETE CASCADE,
    seq_order INTEGER NOT NULL,
    station_code TEXT NOT NULL,
    station_name_fa TEXT NOT NULL,
    station_name_en TEXT NOT NULL,
    assigned_operator TEXT NOT NULL,
    planned_minutes INTEGER NOT NULL,
    actual_minutes INTEGER NOT NULL DEFAULT 0,
    qty_in INTEGER NOT NULL DEFAULT 0,
    qty_good INTEGER NOT NULL DEFAULT 0,
    qty_rework INTEGER NOT NULL DEFAULT 0,
    qty_scrap INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACTIVE','BLOCKED','DONE')),
    started_at TEXT,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS production_downtime_logs (
    id TEXT PRIMARY KEY,
    station_code TEXT NOT NULL,
    lot_code TEXT,
    reason_category TEXT NOT NULL CHECK(reason_category IN ('SOLDER_POT_TEMP','PART_SHORTAGE','JIG_FAILURE','POWER_OUTAGE','CHANGEOVER','QUALITY_HOLD')),
    severity TEXT NOT NULL DEFAULT 'MAJOR' CHECK(severity IN ('MINOR','MAJOR','LINE_STOP')),
    duration_minutes INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0,
    reported_by TEXT NOT NULL,
    resolved_by TEXT,
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );

  CREATE TABLE IF NOT EXISTS production_yield_logs (
    id TEXT PRIMARY KEY,
    lot_id TEXT NOT NULL REFERENCES production_lots(id) ON DELETE CASCADE,
    station_code TEXT NOT NULL,
    inspected_qty INTEGER NOT NULL,
    passed_first_pass_qty INTEGER NOT NULL,
    defect_category TEXT,
    logged_by TEXT NOT NULL,
    logged_at TEXT NOT NULL
  );
`);

// Smooth migration for existing v2/v3/v4/v6 SQLite databases without losing claimed admin credentials
ensureColumn('users', 'username', 'TEXT');
ensureColumn('users', 'phone_verified', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'custom_permissions_json', 'TEXT');
ensureColumn('users', 'pay_type', "TEXT NOT NULL DEFAULT 'PIECE_RATE'");
ensureColumn('users', 'monthly_salary_irr', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'assigned_workstations', "TEXT NOT NULL DEFAULT ''");
ensureColumn('accounts', 'parent_code', 'TEXT');
ensureColumn('accounts', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('audit_logs', 'ip_address', 'TEXT');
ensureColumn('audit_logs', 'diff_json', 'TEXT');
ensureColumn('worker_metrics', 'penalties_toman', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('stores_parts', 'warehouse', "TEXT NOT NULL DEFAULT 'STORES'");
ensureColumn('stores_parts', 'bin_location', "TEXT NOT NULL DEFAULT 'CABINET-A / DRAWER-01'");
ensureColumn('stores_parts', 'supplier_name', "TEXT NOT NULL DEFAULT 'RoboChip'");
ensureColumn('stores_parts', 'mac_irr', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('stores_parts', 'reference_price_irr', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('stores_parts', 'reference_url', 'TEXT');
ensureColumn('stores_parts', 'reference_index_type', "TEXT NOT NULL DEFAULT 'USD_IRR'");
ensureColumn('stores_parts', 'reference_index_value', 'REAL NOT NULL DEFAULT 640000');
ensureColumn('stores_parts', 'lead_time_days', 'INTEGER NOT NULL DEFAULT 7');
ensureColumn('stores_parts', 'in_transit_qty', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('stores_parts', 'daily_30', 'REAL NOT NULL DEFAULT 2.5');
ensureColumn('stores_parts', 'daily_60', 'REAL NOT NULL DEFAULT 2.0');
ensureColumn('stores_parts', 'daily_90', 'REAL NOT NULL DEFAULT 1.8');
ensureColumn('stores_parts', 'last_moved_days_ago', 'INTEGER NOT NULL DEFAULT 4');
ensureColumn('stores_parts', 'monthly_price_growth_pct', 'REAL NOT NULL DEFAULT 4.5');
ensureColumn('production_orders', 'variant_spec', 'TEXT');
ensureColumn('production_orders', 'total_irr', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('production_orders', 'prepayment_pct', 'INTEGER NOT NULL DEFAULT 50');
ensureColumn('production_orders', 'deposit_paid', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('production_orders', 'balance_paid', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('production_orders', 'deposit_due_at', 'TEXT');
ensureColumn('production_orders', 'delivery_due_at', 'TEXT');
ensureColumn('production_orders', 'hold_expires_at', 'TEXT');
ensureColumn('production_orders', 'sla_state', "TEXT NOT NULL DEFAULT 'AWAITING_DEPOSIT'");
ensureColumn('production_orders', 'store_credit_irr', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('rma_repairs', 'damage_reason', "TEXT DEFAULT 'Power Surge / Miswiring'");
ensureColumn('rma_repairs', 'repair_hours', 'REAL DEFAULT 1.5');
ensureColumn('rma_repairs', 'parts_used_json', "TEXT DEFAULT '[]'");

db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(lower(username));');
db.exec('PRAGMA user_version = 8;');

export interface UserRow {
  id: string;
  username: string | null;
  full_name_fa: string;
  full_name_en: string;
  email: string;
  password_hash: string | null;
  role: UserRole;
  department_fa: string;
  department_en: string;
  employee_code: string;
  phone: string | null;
  phone_verified: number | null;
  custom_permissions_json: string | null;
  pay_type?: string | null;
  monthly_salary_irr?: number | null;
  assigned_workstations?: string | null;
  status: AccountStatus;
  created_at: string;
  last_login_at: string | null;
}

export function mapUserRow(row: UserRow): UserAccount {
  const credCount = (
    db.prepare('SELECT COUNT(*) AS count FROM webauthn_credentials WHERE user_id = ?').get(row.id) as {
      count: number;
    }
  ).count;

  let customPermissions: Permission[] | null = null;
  if (row.custom_permissions_json) {
    try {
      const parsed = JSON.parse(row.custom_permissions_json);
      if (Array.isArray(parsed)) {
        customPermissions = parsed.filter(isValidPermission);
      }
    } catch {
      customPermissions = null;
    }
  }

  const derivedUsername =
    row.username || normalizeUsername(row.email.split('@')[0]) || row.employee_code.toLowerCase();

  const rawPayType = (row.pay_type || 'PIECE_RATE').toUpperCase();
  const payType: 'PIECE_RATE' | 'MONTHLY_SALARY' | 'HYBRID' =
    rawPayType === 'HYBRID'
      ? 'HYBRID'
      : rawPayType === 'MONTHLY' || rawPayType === 'MONTHLY_SALARY'
      ? 'MONTHLY_SALARY'
      : 'PIECE_RATE';

  return {
    id: row.id,
    username: derivedUsername,
    fullNameFa: row.full_name_fa,
    fullNameEn: row.full_name_en,
    email: row.email,
    role: row.role,
    departmentFa: row.department_fa,
    departmentEn: row.department_en,
    employeeCode: row.employee_code,
    phone: row.phone ?? undefined,
    phoneVerified: Boolean(row.phone_verified),
    customPermissions,
    payType,
    monthlySalaryIrr: Number(row.monthly_salary_irr ?? 0),
    assignedWorkstations: row.assigned_workstations
      ? row.assigned_workstations.split(',').map((s) => s.trim()).filter(Boolean)
      : [],
    status: row.status,
    hasPassword: Boolean(row.password_hash),
    passkeyCount: credCount,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? undefined,
  };
}

// Dynamic System Settings Helpers (Zero-Hardcode Policy)
export interface SystemSettingRow {
  key: string;
  value: string;
  value_type: 'boolean' | 'number' | 'string';
  category: 'AUTH' | 'MANUFACTURING' | 'SALES' | 'PRICING';
  label_fa: string;
  label_en: string;
  updated_by: string | null;
  updated_at: string;
}

export function getSystemSetting(key: string, fallback: string): string {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function getSystemSettingBool(key: string, fallback: boolean): boolean {
  const raw = getSystemSetting(key, fallback ? 'true' : 'false').toLowerCase();
  return raw === 'true' || raw === '1';
}

export function getSystemSettingNum(key: string, fallback: number): number {
  const raw = Number(getSystemSetting(key, String(fallback)));
  return Number.isFinite(raw) ? raw : fallback;
}

export function getAllSystemSettings(): SystemSettingRow[] {
  return db
    .prepare(
      `SELECT key, value, value_type, category, label_fa, label_en, updated_by, updated_at
       FROM system_settings ORDER BY category ASC, key ASC`
    )
    .all() as unknown as SystemSettingRow[];
}

export function isFiscalPeriodLocked(isoDate: string): boolean {
  const periodKey = isoDate.slice(0, 7); // YYYY-MM
  const found = db.prepare('SELECT period_key FROM fiscal_period_locks WHERE period_key = ?').get(periodKey);
  return Boolean(found);
}

export function insertAuditLog(
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
): AuditLogEntry {
  const record: AuditLogEntry = {
    ...entry,
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, action_fa, action_en, target, severity, ip_address, diff_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    record.id,
    record.timestamp,
    record.actorName,
    record.actorRole,
    record.actionFa,
    record.actionEn,
    record.target,
    record.severity,
    record.ipAddress ?? null,
    record.diffJson ?? null
  );

  return record;
}

// Phase 7 + Accounting v2: Balanced Double-Entry Journal Helper (Enforces SUM(debit) === SUM(credit) + Fiscal Period Lock)
export function postBalancedJournalEntry(params: {
  voucherType: string;
  referenceNo?: string | null;
  memo: string;
  createdBy: string;
  postingDate?: string;
  lines: Array<{
    accountCode: string;
    partyType?: string | null;
    partyId?: string | null;
    debitIrr: number;
    creditIrr: number;
  }>;
}): string {
  const sumDebit = params.lines.reduce((s, l) => s + Math.round(l.debitIrr), 0);
  const sumCredit = params.lines.reduce((s, l) => s + Math.round(l.creditIrr), 0);
  if (sumDebit <= 0 || sumDebit !== sumCredit) {
    throw new Error(`UNBALANCED_JOURNAL: debit=${sumDebit} credit=${sumCredit}`);
  }

  const jeId = `JE-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
  const postingDate = params.postingDate || new Date().toISOString();
  if (isFiscalPeriodLocked(postingDate)) {
    throw new Error(`FISCAL_PERIOD_LOCKED: ${postingDate.slice(0, 7)}`);
  }

  db.prepare(
    `INSERT INTO journal_entries (id, posting_date, voucher_type, reference_no, memo, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(jeId, postingDate, params.voucherType, params.referenceNo ?? null, params.memo, params.createdBy);

  const insertLine = db.prepare(
    `INSERT INTO journal_lines (id, journal_entry_id, account_code, party_type, party_id, debit_irr, credit_irr)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  params.lines.forEach((l, idx) => {
    insertLine.run(
      `${jeId}-L${idx + 1}`,
      jeId,
      l.accountCode,
      l.partyType ?? null,
      l.partyId ?? null,
      Math.round(l.debitIrr),
      Math.round(l.creditIrr)
    );
  });

  return jeId;
}

// Phase 3: Immutable Stock Ledger Helper
export function recordStockLedger(params: {
  itemId: string;
  warehouse: WarehouseCode;
  binLocation?: string | null;
  qtyChange: number;
  balanceAfter: number;
  unitCostIrr: number;
  refType: string;
  refId: string;
  createdBy: string;
}) {
  const id = `SL-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const valueDiffIrr = Math.round(params.qtyChange * params.unitCostIrr);
  db.prepare(
    `INSERT INTO stock_ledger_entries (
      id, item_id, warehouse, bin_location, qty_change, balance_after,
      unit_cost_irr, value_diff_irr, ref_type, ref_id, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.itemId,
    params.warehouse,
    params.binLocation ?? null,
    params.qtyChange,
    params.balanceAfter,
    Math.round(params.unitCostIrr),
    valueDiffIrr,
    params.refType,
    params.refId,
    params.createdBy,
    new Date().toISOString()
  );
  return id;
}

export function runThresholdPurchaseWorker(): number {
  const lowParts = db
    .prepare(
      `SELECT part_code, stock_qty, safety_threshold, recommended_pack_qty, unit_price_toman, substitute_part_code
       FROM stores_parts
       WHERE stock_qty < safety_threshold`
    )
    .all() as unknown as Array<{
    part_code: string;
    stock_qty: number;
    safety_threshold: number;
    recommended_pack_qty: number;
    unit_price_toman: number;
    substitute_part_code: string | null;
  }>;

  let created = 0;
  for (const part of lowParts) {
    const existing = db
      .prepare("SELECT id FROM purchase_alerts WHERE part_code = ? AND status = 'open'")
      .get(part.part_code);
    if (!existing) {
      const id = `PO-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
      db.prepare(
        `INSERT INTO purchase_alerts (
          id, part_code, current_stock, threshold, order_pack_qty,
          estimated_cost_toman, substitute_part_code, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`
      ).run(
        id,
        part.part_code,
        part.stock_qty,
        part.safety_threshold,
        part.recommended_pack_qty,
        part.recommended_pack_qty * part.unit_price_toman,
        part.substitute_part_code,
        new Date().toISOString()
      );
      created++;
    }
  }
  return created;
}

function seedInitialData() {
  const now = new Date().toISOString();
  const daysFromNow = (d: number) => new Date(Date.now() + d * 86400000).toISOString();

  const userCount = (db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }).count;
  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (
        id, full_name_fa, full_name_en, email, password_hash,
        role, department_fa, department_en, employee_code, phone, pay_type, monthly_salary_irr, status, created_at, last_login_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'active', ?, NULL)
    `);

    const seedUsers: Array<
      [string, string, string, string, UserRole, string, string, string, string | null, string, number, string]
    > = [
      ['usr-fateh-01', 'فاتح برق‌آسا', 'Fateh Barghasa', 'fateh@oxide-tech.com', 'super_admin', 'مدیریت کل، مالی و قیمت‌گذاری CRC', 'Executive Super Admin, Accounting & Master Pricing', 'OX-000', '+98 912 0000 001', 'MONTHLY', 0, '2026-01-01T08:00:00Z'],
      ['usr-faez-01', 'فائز برق‌آسا', 'Faez Barghasa', 'faez@oxide-tech.com', 'operations', 'عملیات فنی، فریمور و BOM آلتیوم', 'CTO & Technical Operations', 'OX-OP1', '+98 935 5085 393', 'MONTHLY', 450000000, '2026-01-05T08:00:00Z'],
      ['usr-monib-01', 'منیب مختاری', 'Monib Mokhtari', 'monib@oxide-tech.com', 'operations', 'عملیات سخت‌افزار، انبار و خرید قطعات', 'Hardware Operations & Stores', 'OX-OP2', '+98 912 3069 848', 'MONTHLY', 450000000, '2026-01-05T08:15:00Z'],
      ['usr-karen-01', 'کارن', 'Karen', 'karen@oxide-tech.com', 'worker', 'وان قلع، بک‌پیکینگ و تست نهایی Hipot', 'Solder Pot & Final Hipot Test', 'OX-W01', '+98 919 1110 101', 'PIECE_RATE', 0, '2026-02-01T08:00:00Z'],
      ['usr-fatemeh-01', 'فاطمه', 'Fatemeh', 'fatemeh@oxide-tech.com', 'worker', 'خط Pick & Place SMD و آماده‌سازی سنسور', 'SMD Pick & Place & Sensor Prep', 'OX-W02', '+98 919 2220 202', 'PIECE_RATE', 0, '2026-02-01T08:10:00Z'],
      ['usr-marjan-01', 'مرجان', 'Marjan', 'marjan@oxide-tech.com', 'worker', 'خط Pick & Place و پراب NTC / Hall', 'SMD Pick & Place & NTC/Hall Prep', 'OX-W03', '+98 919 3330 303', 'PIECE_RATE', 0, '2026-02-01T08:20:00Z'],
      ['usr-client-01', 'تجهیزات پزشکی تشکر (VIP OEM)', 'Tashakor Lab Systems (VIP OEM)', 'client@parsmed-lab.ir', 'vip_client', 'مشتری ویژه تجهیزات پزشکی و آزمایشگاهی', 'VIP OEM Partner (Tashakor)', 'VIP-108', '+98 912 7105 662', 'MONTHLY', 0, '2026-05-11T11:00:00Z'],
      ['usr-visitor-01', 'کاربر مهمان', 'Guest Visitor', 'visitor@oxide-tech.com', 'visitor', 'بازدیدکننده ارزیابی عمومی', 'Public Evaluation Access', 'GS-000', null, 'MONTHLY', 0, '2026-06-01T00:00:00Z'],
    ];

    for (const u of seedUsers) {
      insertUser.run(...u);
    }

    const insertMetric = db.prepare(`
      INSERT INTO worker_metrics (worker_id, piecework_units, piecework_earned_toman, open_advance_toman, strikes, penalties_toman, last_qa_note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertMetric.run('usr-karen-01', 142, 28400000, 4500000, 0, 0, 'Zero cold-solder defects in Batch #WO-408');
    insertMetric.run('usr-fatemeh-01', 168, 33600000, 2000000, 1, 0, 'Strike 1/3 (Warning only): J3 polarity orientation');
    insertMetric.run('usr-marjan-01', 129, 25800000, 6200000, 0, 0, '100% pass rate on NTC 75cm & Hall probes');
  }

  // Backfill unique usernames & normalized E.164 phone numbers for existing rows (schema v4)
  const allUsers = db
    .prepare('SELECT id, username, email, phone, employee_code FROM users')
    .all() as unknown as Array<{
    id: string;
    username: string | null;
    email: string;
    phone: string | null;
    employee_code: string;
  }>;

  const defaultUsernames: Record<string, string> = {
    'usr-fateh-01': 'fateh',
    'usr-faez-01': 'faez',
    'usr-monib-01': 'monib',
    'usr-karen-01': 'karen',
    'usr-fatemeh-01': 'fatemeh',
    'usr-marjan-01': 'marjan',
    'usr-maryam-01': 'maryam',
    'usr-client-01': 'vip_oem',
    'usr-visitor-01': 'guest',
  };

  for (const u of allUsers) {
    if (!u.username) {
      const candidate =
        defaultUsernames[u.id] ||
        normalizeUsername(u.email.split('@')[0]) ||
        normalizeUsername(u.employee_code) ||
        `user_${u.id.slice(-4)}`;
      const conflict = db
        .prepare('SELECT id FROM users WHERE lower(username) = ? AND id != ?')
        .get(candidate, u.id);
      const finalUsername = conflict ? `${candidate}_${u.id.slice(-3)}` : candidate;
      db.prepare('UPDATE users SET username = ? WHERE id = ?').run(finalUsername, u.id);
    }
    if (u.phone && /\s/.test(u.phone)) {
      const normalized = normalizePhone(u.phone);
      if (normalized) {
        db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(normalized, u.id);
      }
    }
  }

  const kitCount = (db.prepare('SELECT COUNT(*) AS count FROM kits').get() as { count: number }).count;
  if (kitCount === 0) {
    const insertKit = db.prepare(`
      INSERT INTO kits (id, code, name_fa, name_en, category, sub_assembly_stock, monthly_buffer_target, bom_revision, base_cost_toman, crc_margin_pct, approved_price_toman, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 100, ?, ?, ?, ?, ?)
    `);
    insertKit.run('kit-laminar-01', 'KIT-LAMINAR-ISO5', 'کیت کنترل هود لامینار ISO-5', 'ISO-5 Laminar Hood Controller Kit', 'control', 74, 'Rev 3.2', 8200000, 32, 12450000, now);
    insertKit.run('kit-mpc-03', 'KIT-FURNACE-40A', 'کیت کنترلر کوره و انکوباتور ۴۰ آمپر', 'Furnace & Incubator 40A PID/MPC Kit', 'thermal', 58, 'Rev 2.8', 9400000, 35, 14600000, now);
    insertKit.run('kit-autoclave-06', 'KIT-AUTOCLAVE-SIL2', 'کیت کنترلر اتوکلاو پزشکی SIL-2', 'Medical Autoclave SIL-2 Safety Kit', 'control', 32, 'Rev 4.1', 11500000, 38, 18250000, now);
    insertKit.run('kit-vision-07', 'KIT-CENTRIFUGE-PRO', 'کیت کنترلر سانتریفیوژ آزمایشگاهی Pro', 'Lab Centrifuge BLDC/AC Pro Kit', 'motor', 24, 'Rev 1.9', 14800000, 30, 22100000, now);
  }

  const partsCount = (db.prepare('SELECT COUNT(*) AS count FROM stores_parts').get() as { count: number }).count;
  if (partsCount === 0) {
    const insertPart = db.prepare(`
      INSERT INTO stores_parts (
        part_code, comment, footprint, warehouse, bin_location, supplier_name,
        stock_qty, safety_threshold, recommended_pack_qty, unit_price_toman, mac_irr,
        scrap_pct, substitute_part_code, lead_time_days, in_transit_qty,
        daily_30, daily_60, daily_90, last_moved_days_ago, monthly_price_growth_pct, updated_at
      ) VALUES (?, ?, ?, 'STORES', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPart.run('STM32F407VGT6', 'MCU ARM Cortex-M4 168MHz 1MB Flash', 'LQFP-100', 'CABINET-A / DRAWER-02', 'RoboChip', 85, 100, 100, 485000, 4650000, 1.5, null, 10, 0, 5.2, 4.4, 3.8, 1, 14.2, now);
    insertPart.run('BT139-600E', 'Triac 16A 600V Heater Switch', 'TO-220', 'CABINET-B / DRAWER-14', 'Negari', 42, 120, 250, 38000, 360000, 3.0, 'BTA16-600B', 5, 0, 9.5, 8.2, 7.4, 1, 11.8, now);
    insertPart.run('BTA16-600B', 'Snubberless Triac 16A 600V (Approved Sub)', 'TO-220AB', 'CABINET-B / DRAWER-15', 'Pol Electronic', 340, 100, 200, 44000, 430000, 2.0, 'BT139-600E', 5, 0, 4.0, 3.5, 3.0, 3, 6.2, now);
    insertPart.run('FR107-DIODE', 'Fast Recovery Diode 1A 1000V', 'DO-41', 'CABINET-C / DRAWER-03', 'IC-Kala', 640, 200, 500, 4500, 42000, 3.0, null, 4, 0, 14.0, 12.0, 11.0, 2, 3.5, now);
    insertPart.run('NTC-10K-75CM', 'NTC 10k B3950 Waterproof Probe 75cm', 'HARNESS-75', 'RACK-D / BIN-04', 'Negari', 115, 150, 200, 125000, 1200000, 2.0, null, 7, 100, 7.8, 6.9, 6.2, 1, 9.5, now);
    insertPart.run('0805-10K-1%', 'Resistor 10k Ohm 1% Thick Film', '0805', 'CABINET-E / REEL-08', 'Pol Electronic', 1450, 500, 500, 1200, 11500, 5.0, null, 3, 0, 42.0, 38.0, 35.0, 1, 2.1, now);
    insertPart.run('PC817C-OPTO', 'Optocoupler Zero-Cross Isolation', 'DIP-4 / SOP-4', 'CABINET-B / DRAWER-09', 'RoboChip', 110, 150, 300, 14500, 138000, 2.5, null, 6, 0, 8.6, 7.5, 6.8, 2, 12.4, now);
    insertPart.run('ULN2003A-LEGACY', 'Darlington Array (Slow Mover / Legacy)', 'DIP-16', 'CABINET-F / BIN-19', 'IC-Kala', 480, 50, 100, 29000, 285000, 1.5, null, 7, 0, 0.1, 0.1, 0.1, 162, 1.2, now);
  } else {
    // Backfill realistic bin locations & burn rates on upgraded v2 rows
    db.prepare(`UPDATE stores_parts SET mac_irr = unit_price_toman * 10 WHERE mac_irr = 0`).run();
    const hasLegacy = db.prepare("SELECT part_code FROM stores_parts WHERE part_code = 'ULN2003A-LEGACY'").get();
    if (!hasLegacy) {
      db.prepare(`
        INSERT INTO stores_parts (
          part_code, comment, footprint, warehouse, bin_location, supplier_name,
          stock_qty, safety_threshold, recommended_pack_qty, unit_price_toman, mac_irr,
          scrap_pct, substitute_part_code, lead_time_days, in_transit_qty,
          daily_30, daily_60, daily_90, last_moved_days_ago, monthly_price_growth_pct, updated_at
        ) VALUES ('ULN2003A-LEGACY', 'Darlington Array (Slow Mover)', 'DIP-16', 'STORES', 'CABINET-F / BIN-19', 'IC-Kala', 480, 50, 100, 29000, 285000, 1.5, NULL, 7, 0, 0.1, 0.1, 0.1, 162, 1.2, ?)
      `).run(now);
    }
  }

  const bomCount = (db.prepare('SELECT COUNT(*) AS count FROM bom_revisions').get() as { count: number }).count;
  if (bomCount === 0) {
    db.prepare(
      `INSERT INTO bom_revisions (id, kit_id, revision, firmware_notes, is_active, imported_by, created_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    ).run(
      'bom-rev-lam-32',
      'kit-laminar-01',
      'Rev 3.2',
      'Rust no_std RTIC v2 · DMA differential pressure PID @ 2kHz · BTA16/BT139 fan triac gate',
      'Faez Barghasa',
      now
    );

    const insertBomItem = db.prepare(`
      INSERT INTO bom_items (id, revision_id, comment, designator, footprint, quantity, matched_part_code)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const stmCode = (db.prepare("SELECT part_code FROM stores_parts WHERE part_code LIKE 'STM32%' LIMIT 1").get() as { part_code: string } | undefined)?.part_code || null;
    const triacCode = (db.prepare("SELECT part_code FROM stores_parts WHERE part_code LIKE 'BT139%' LIMIT 1").get() as { part_code: string } | undefined)?.part_code || null;
    const optoCode = (db.prepare("SELECT part_code FROM stores_parts WHERE part_code LIKE 'PC817%' LIMIT 1").get() as { part_code: string } | undefined)?.part_code || null;
    const resCode = (db.prepare("SELECT part_code FROM stores_parts WHERE part_code LIKE '0805-10K%' LIMIT 1").get() as { part_code: string } | undefined)?.part_code || null;

    insertBomItem.run('bi-01', 'bom-rev-lam-32', stmCode || 'STM32F407VGT6', 'U1', 'LQFP-100', 1, stmCode);
    insertBomItem.run('bi-02', 'bom-rev-lam-32', triacCode || 'BT139-600E', 'Q1, Q2', 'TO-220', 2, triacCode);
    insertBomItem.run('bi-03', 'bom-rev-lam-32', optoCode || 'PC817C-OPTO', 'U2, U3', 'DIP-4 / SOP-4', 2, optoCode);
    insertBomItem.run('bi-04', 'bom-rev-lam-32', resCode || '0805-10K-1%', 'R1-R8', '0805', 8, resCode);
  }

  runThresholdPurchaseWorker();

  // Seed Phase 1: Smart Per-User To-Dos (Auto-Injected System Tasks + Personal)
  const todoCount = (db.prepare('SELECT COUNT(*) AS count FROM todos').get() as { count: number }).count;
  if (todoCount === 0) {
    const insertTodo = db.prepare(`
      INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertTodo.run('TD-101', 'usr-karen-01', 'Dip-solder 30x BRD-GENERAL-AC ready from Pick & Place', 'Station WS-BOARD-SOLDER (Flat 25,000 IRR/board)', 'WORK_ORDER', 'WO-408', 'HIGH', 'TODO', daysFromNow(1), now);
    insertTodo.run('TD-102', 'usr-karen-01', 'Test & diagnose RMA repair #RMA-221 (ParsMed Autoclave)', 'Log bench spare parts (BT139 / FR107) if replaced', 'RMA', 'RMA-221', 'URGENT', 'TODO', daysFromNow(1), now);
    insertTodo.run('TD-103', 'usr-fatemeh-01', 'Assemble 40x NTC 75cm probes for Tashakor order', 'Station WS-SENSOR-PREP (45,000 IRR/pc)', 'WORK_ORDER', 'WO-409', 'HIGH', 'IN_PROGRESS', daysFromNow(2), now);
    insertTodo.run('TD-104', 'usr-marjan-01', 'Hand SMD Pick & Place 20x Centrifuge Pro controllers', 'Station WS-PICK-PLACE (180,000 IRR/board)', 'WORK_ORDER', 'WO-405', 'HIGH', 'TODO', daysFromNow(2), now);
    insertTodo.run('TD-105', 'usr-faez-01', 'Reorder BT139-600E (Stock below threshold — 250-pack draft ready)', 'Approved sub BTA16-600B has 340 pcs in CABINET-B/15', 'LOW_STOCK', 'BT139-600E', 'URGENT', 'TODO', daysFromNow(1), now);
    insertTodo.run('TD-106', 'usr-monib-01', 'Verify 50% bank deposit transfer for Monzavi order #ORD-906', '5-day prepayment SLA expires in 36 hours', 'SLA_ALERT', 'ORD-906', 'URGENT', 'TODO', daysFromNow(1), now);
    insertTodo.run('TD-107', 'usr-fateh-01', 'Approve +15% CRC price increase for KIT-LAMINAR-ISO5 (#CRC-412)', 'Triggered by STM32F407VGT6 supplier increase at RoboChip', 'SLA_ALERT', 'CRC-412', 'HIGH', 'TODO', daysFromNow(1), now);
  }

  // Seed Phase 2: Time Entries & Quality Strikes
  const teCount = (db.prepare('SELECT COUNT(*) AS count FROM time_entries').get() as { count: number }).count;
  if (teCount === 0) {
    const insertTe = db.prepare(`
      INSERT INTO time_entries (
        id, user_id, user_name, category, work_order_id, operation_code, label,
        started_at, ended_at, duration_sec, completed_qty, earned_wage_irr, is_offline_sync
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);
    insertTe.run('TE-01', 'usr-karen-01', 'Karen', 'PRODUCTION', 'WO-408', 'OP-TEST-HIPOT', 'Hipot & Calibration Batch #WO-408', '2026-12-14T06:00:00Z', '2026-12-14T08:15:00Z', 8100, 20, 1600000);
    insertTe.run('TE-02', 'usr-fatemeh-01', 'Fatemeh', 'PRODUCTION', 'WO-409', 'OP-SENSOR-NTC75', 'NTC 75cm Probe Assembly (Tashakor)', '2026-12-14T06:30:00Z', '2026-12-14T09:00:00Z', 9000, 35, 1575000);
    insertTe.run('TE-03', 'usr-marjan-01', 'Marjan', 'PRODUCTION', 'WO-405', 'OP-PP-SMD', 'Hand SMD Pick & Place Batch', '2026-12-14T07:00:00Z', '2026-12-14T09:30:00Z', 9000, 22, 1210000);
    insertTe.run('TE-04', 'usr-faez-01', 'Faez Barghasa', 'R_AND_D', null, null, 'IEC 61010-1 Creepage Audit — Furnace 40A Rev 3', '2026-12-13T10:00:00Z', '2026-12-13T13:30:00Z', 12600, 0, 0);
  }

  const strikeCount = (db.prepare('SELECT COUNT(*) AS count FROM quality_strikes').get() as { count: number }).count;
  if (strikeCount === 0) {
    const insertStrike = db.prepare(`
      INSERT INTO quality_strikes (id, worker_id, worker_name, work_order_id, defect_cause, strike_number, penalty_irr, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertStrike.run('STK-01', 'usr-fatemeh-01', 'Fatemeh', 'WO-405', 'Wrong Orientation', 1, 0, 'Strike 1/3 — Training notice only (zero pay deduction)', '2026-12-10T12:00:00Z');
  }

  // Seed Phase 3: Immutable Stock Ledger Entries
  const slCount = (db.prepare('SELECT COUNT(*) AS count FROM stock_ledger_entries').get() as { count: number }).count;
  if (slCount === 0) {
    recordStockLedger({ itemId: 'STM32F407VGT6', warehouse: 'STORES', binLocation: 'CABINET-A / DRAWER-02', qtyChange: 100, balanceAfter: 100, unitCostIrr: 4650000, refType: 'PURCHASE', refId: 'PO-1405-01', createdBy: 'Monib Mokhtari' });
    recordStockLedger({ itemId: 'STM32F407VGT6', warehouse: 'STORES', binLocation: 'CABINET-A / DRAWER-02', qtyChange: -15, balanceAfter: 85, unitCostIrr: 4650000, refType: 'WORK_ORDER', refId: 'WO-408', createdBy: 'Faez Barghasa' });
    recordStockLedger({ itemId: 'KIT-LAMINAR-ISO5', warehouse: 'SUB_ASSEMBLY', binLocation: 'SUB-RACK-01', qtyChange: 74, balanceAfter: 74, unitCostIrr: 82000000, refType: 'WORK_ORDER', refId: 'WO-402', createdBy: 'Karen' });
    recordStockLedger({ itemId: 'KIT-AUTOCLAVE-SIL2', warehouse: 'RMA_REPAIRS', binLocation: 'RMA-BENCH-02', qtyChange: 1, balanceAfter: 1, unitCostIrr: 115000000, refType: 'RMA', refId: 'RMA-221', createdBy: 'Monib Mokhtari' });
  }

  // Seed Phase 4: R&D Projects & PLM Tasks
  const rdCount = (db.prepare('SELECT COUNT(*) AS count FROM rd_projects').get() as { count: number }).count;
  if (rdCount === 0) {
    const insertProj = db.prepare(`
      INSERT INTO rd_projects (id, code, title_fa, title_en, client_name, stage, budget_irr, parts_consumed_irr, labor_logged_irr, graduated_kit_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    `);
    insertProj.run('RD-301', 'OX-RD-FURN40', 'طراحی کنترلر کوره ۴۰ آمپر SSR + PT1000', 'Furnace 40A Dual-SSR + PT1000 Controller', 'Shakibaei Industrial', 'PCB_IEC61010', 850000000, 145000000, 180000000, now);
    insertProj.run('RD-302', 'OX-RD-SHIMAZ', 'برد اینکوباتور شیکردار دو محوره شیماز', 'Dual-Axis Shaker Incubator BLDC Board', 'Shimaz Lab Co.', 'FIRMWARE_SIGN_OFF', 620000000, 198000000, 210000000, now);

    const insertTask = db.prepare(`
      INSERT INTO rd_tasks (id, project_id, phase, title, assignee_id, assignee_name, status, estimated_hours, logged_hours, due_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertTask.run('RDT-01', 'RD-301', 'Spec Freeze', 'Requirements & Spec Freeze (STM32 + 40A Triac/SSR + Enclosure)', 'usr-monib-01', 'Monib Mokhtari', 'DONE', 8, 7.5, daysFromNow(-4));
    insertTask.run('RDT-02', 'RD-301', 'Altium Schematic', 'Altium Schematic Capture & Isolation Review', 'usr-faez-01', 'Faez Barghasa', 'DONE', 14, 15, daysFromNow(-1));
    insertTask.run('RDT-03', 'RD-301', 'IEC 61010-1 Layout', 'PCB Layout & IEC 61010-1 Creepage/Clearance Audit (6.4mm)', 'usr-faez-01', 'Faez Barghasa', 'IN_PROGRESS', 16, 9, daysFromNow(3));
    insertTask.run('RDT-04', 'RD-301', 'Prototype Build', 'Prototype Fabrication & Hand Assembly', 'usr-karen-01', 'Karen', 'TODO', 10, 0, daysFromNow(7));
    insertTask.run('RDT-05', 'RD-302', 'Firmware Sign-Off', 'Thermal Bath Calibration & Shimaz Client Sign-Off', 'usr-faez-01', 'Faez Barghasa', 'REVIEW', 12, 11, daysFromNow(1));
  }

  // Seed Phase 6: VIP OEM Production Orders with Payment SLA
  const poCount = (db.prepare('SELECT COUNT(*) AS count FROM production_orders').get() as { count: number }).count;
  if (poCount === 0) {
    const insertPo = db.prepare(`
      INSERT INTO production_orders (
        id, client_user_id, client_name, kit_id, qty, is_custom_board, mode, scrap_allowance_pct,
        variant_spec, total_irr, prepayment_pct, deposit_paid, balance_paid,
        deposit_due_at, delivery_due_at, hold_expires_at, sla_state, store_credit_irr, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPo.run('ORD-904', 'usr-client-01', 'Tashakor Lab Systems', 'kit-laminar-01', 24, 0, 'MTS_BUFFER', 0, 'Vertical Display · 2S NTC · BTA16 · 10mm Standoffs', 2988000000, 50, 1, 0, daysFromNow(-2), daysFromNow(5), null, 'IN_PRODUCTION', 0, '50% Deposit Verified — Final Kit Assembly', '2026-12-10T10:00:00Z');
    insertPo.run('ORD-905', null, 'Shakibaei Industrial', 'kit-autoclave-06', 35, 1, 'MTO_CASCADE', 3.0, 'Horizontal Display · 2S PT1000 · Dual Triac', 6387500000, 50, 1, 0, daysFromNow(-16), daysFromNow(-11), daysFromNow(-1), 'DELIVERY_HOLD', 0, 'Balance Overdue (10-Day Hold Expired -> Ready for Store Credit)', '2026-11-26T07:20:00Z');
    insertPo.run('ORD-906', null, 'Monzavi Lab Equip', 'kit-mpc-03', 18, 0, 'MTS_BUFFER', 0, 'Vertical Display · 1S NTC · 40A Stage · 10mm Standoffs', 2628000000, 50, 0, 0, daysFromNow(-1), daysFromNow(8), null, 'AWAITING_DEPOSIT', 0, '5-Day Deposit Window Expired (Unpaid)', '2026-12-07T08:00:00Z');
    insertPo.run('ORD-907', null, 'Kermani Medical', 'kit-vision-07', 12, 0, 'MTS_BUFFER', 0, 'Horizontal Display · Hall Sensor · 10mm Standoffs', 2652000000, 50, 1, 1, daysFromNow(-14), daysFromNow(-4), null, 'SHIPPED', 0, 'Paid in Full & Delivered', '2026-12-01T09:00:00Z');
  } else {
    // Ensure existing v2 orders have valid total_irr & sla dates
    db.prepare(`
      UPDATE production_orders
      SET total_irr = CASE WHEN total_irr = 0 THEN qty * 124500000 ELSE total_irr END,
          deposit_due_at = COALESCE(deposit_due_at, ?),
          delivery_due_at = COALESCE(delivery_due_at, ?)
    `).run(daysFromNow(3), daysFromNow(10));
  }

  // Seed Phase 7: Non-VAT Chart of Accounts & Balanced Double-Entry Journals (IRR)
  const accCount = (db.prepare('SELECT COUNT(*) AS count FROM accounts').get() as { count: number }).count;
  if (accCount === 0) {
    const insertAcc = db.prepare(`INSERT INTO accounts (code, name_fa, name_en, type) VALUES (?, ?, ?, ?)`);
    // Assets
    insertAcc.run('1010', 'حساب بانکی ملت / سامان', 'Bank Accounts (Melli/Mellat/Saman)', 'ASSET');
    insertAcc.run('1020', 'تنخواه و صندوق کارگاه', 'Workshop Cashbox (Petty Cash)', 'ASSET');
    insertAcc.run('1100', 'دارایی موجودی انبار (قطعات و کیت)', 'Inventory Assets (Stores/Sub-Assembly/FG)', 'ASSET');
    insertAcc.run('1200', 'حساب‌های دریافتنی مشتریان VIP', 'Accounts Receivable (VIP Clients)', 'ASSET');
    insertAcc.run('1300', 'مساعده و بدهی پرسنل کارگاه', 'Worker Advances & Receivables', 'ASSET');
    // Liabilities
    insertAcc.run('2010', 'پیش‌دریافت و اعتبار فروشگاه مشتریان', 'Customer Prepayments & Store Credits', 'LIABILITY');
    insertAcc.run('2020', 'دستمزد پرداختنی پرسنل', 'Accrued Wages Payable', 'LIABILITY');
    insertAcc.run('2030', 'حساب‌های پرداختنی تامین‌کنندگان', 'Supplier Accounts Payable', 'LIABILITY');
    // Equity
    insertAcc.run('3010', 'سرمایه و سود انباشته اکساید تک', 'Owner Equity & Retained Earnings', 'EQUITY');
    // Revenue
    insertAcc.run('4010', 'فروش کیت‌های صنعتی (بدون ارزش‌افزوده)', 'Turnkey Kit Sales (Non-VAT)', 'REVENUE');
    insertAcc.run('4020', 'درآمد خدمات طراحی و R&D سفارشی', 'Custom R&D Engineering Fees', 'REVENUE');
    insertAcc.run('4030', 'درآمد تعمیرات خارج از گارانتی RMA', 'Paid RMA Repair Revenue', 'REVENUE');
    // Expenses
    insertAcc.run('5010', 'بهای تمام‌شده قطعات مصرفی (COGS)', 'Cost of Raw Materials Consumed (COGS)', 'EXPENSE');
    insertAcc.run('5020', 'هزینه دستمزد مستقیم کارگاه (Off-BOM)', 'Direct Labor Operating Expense (Off-BOM)', 'EXPENSE');
    insertAcc.run('5030', 'زیان ضایعات و بردهای معیوب', 'Scrap & Defect Loss Expense', 'EXPENSE');
    insertAcc.run('5040', 'هزینه حمل و لجستیک داخلی', 'Iranian Shipping & Logistics', 'EXPENSE');
    insertAcc.run('5050', 'اجاره کارگاه و انرژی', 'Workshop Rent & Utilities', 'EXPENSE');

    // Initial balanced opening & operational journal entries (in IRR)
    postBalancedJournalEntry({
      voucherType: 'OPENING',
      referenceNo: 'OPEN-1405',
      memo: 'Opening Bank, Workshop Cashbox & Inventory Capital (1405)',
      createdBy: 'Fateh Barghasa',
      lines: [
        { accountCode: '1010', debitIrr: 18500000000, creditIrr: 0 },
        { accountCode: '1020', debitIrr: 950000000, creditIrr: 0 },
        { accountCode: '1100', debitIrr: 14200000000, creditIrr: 0 },
        { accountCode: '3010', debitIrr: 0, creditIrr: 33650000000 },
      ],
    });

    postBalancedJournalEntry({
      voucherType: 'INVOICE',
      referenceNo: 'PAYA-982411',
      memo: 'Kermani Medical — 12x Centrifuge Pro Kits (Non-VAT Settlement)',
      createdBy: 'Maryam Kazemi',
      lines: [
        { accountCode: '1010', partyType: 'VIP_CLIENT', partyId: 'Kermani Medical', debitIrr: 2652000000, creditIrr: 0 },
        { accountCode: '4010', partyType: 'VIP_CLIENT', partyId: 'Kermani Medical', debitIrr: 0, creditIrr: 2652000000 },
        { accountCode: '5010', debitIrr: 1420000000, creditIrr: 0 },
        { accountCode: '1100', debitIrr: 0, creditIrr: 1420000000 },
      ],
    });

    postBalancedJournalEntry({
      voucherType: 'BANK_TRANSFER',
      referenceNo: 'SATNA-441092',
      memo: 'Tashakor Lab Systems — 50% Deposit for ORD-904',
      createdBy: 'Monib Mokhtari',
      lines: [
        { accountCode: '1010', partyType: 'VIP_CLIENT', partyId: 'Tashakor Lab Systems', debitIrr: 1494000000, creditIrr: 0 },
        { accountCode: '2010', partyType: 'VIP_CLIENT', partyId: 'Tashakor Lab Systems', debitIrr: 0, creditIrr: 1494000000 },
      ],
    });

    postBalancedJournalEntry({
      voucherType: 'WAGE_ACCRUAL',
      referenceNo: 'PAY-1405-09',
      memo: 'Off-BOM Piecework Wage Accrual (Karen, Fatemeh, Marjan)',
      createdBy: 'Fateh Barghasa',
      lines: [
        { accountCode: '5020', debitIrr: 878000000, creditIrr: 0 },
        { accountCode: '2020', partyType: 'WORKER', partyId: 'TEAM-SHOPFLOOR', debitIrr: 0, creditIrr: 878000000 },
      ],
    });

    postBalancedJournalEntry({
      voucherType: 'CASH_ADVANCE',
      referenceNo: 'ADV-1405-12',
      memo: 'Workshop Cash Advances Receivable (Karen, Fatemeh, Marjan)',
      createdBy: 'Fateh Barghasa',
      lines: [
        { accountCode: '1300', partyType: 'WORKER', partyId: 'TEAM-SHOPFLOOR', debitIrr: 127000000, creditIrr: 0 },
        { accountCode: '1020', debitIrr: 0, creditIrr: 127000000 },
      ],
    });

    postBalancedJournalEntry({
      voucherType: 'INVOICE',
      referenceNo: 'RMA-224-INV',
      memo: 'Paid Field RMA Repair Revenue — Kaveh Steel / Iran LabSystems',
      createdBy: 'Maryam Kazemi',
      lines: [
        { accountCode: '1010', debitIrr: 110000000, creditIrr: 0 },
        { accountCode: '4030', debitIrr: 0, creditIrr: 110000000 },
        { accountCode: '5030', debitIrr: 91000000, creditIrr: 0 },
        { accountCode: '1100', debitIrr: 0, creditIrr: 91000000 },
      ],
    });

    postBalancedJournalEntry({
      voucherType: 'EXPENSE',
      referenceNo: 'OPEX-1405-09',
      memo: 'Iranian Shipping (Tipax/Chapar) & Workshop Rent/Utilities',
      createdBy: 'Monib Mokhtari',
      lines: [
        { accountCode: '5040', debitIrr: 68000000, creditIrr: 0 },
        { accountCode: '5050', debitIrr: 195000000, creditIrr: 0 },
        { accountCode: '1010', debitIrr: 0, creditIrr: 263000000 },
      ],
    });
  }

  const rmaCount = (db.prepare('SELECT COUNT(*) AS count FROM rma_repairs').get() as { count: number }).count;
  if (rmaCount === 0) {
    const insertRma = db.prepare(`
      INSERT INTO rma_repairs (id, kit_name_fa, kit_name_en, client_name, damage_reason, repair_hours, parts_used_json, is_warranty, revenue_toman, rework_cost_toman, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertRma.run('RMA-218', 'برد کنترل هود لامینار ISO-5', 'ISO-5 Laminar Hood Kit', 'Hastaran Medical', 'Mains Surge (380V Miswiring)', 2.0, '["BT139-600E","FR107-DIODE"]', 0, 4200000, 1150000, 'repaired', '2026-12-10T11:00:00Z');
    insertRma.run('RMA-221', 'کنترلر اتوکلاو پزشکی SIL-2', 'Autoclave SIL-2 Safety Kit', 'Tashakor Lab Systems', 'Steam Ingress on Relay Bus', 2.5, '["PC817C-OPTO"]', 1, 0, 1850000, 'open', '2026-12-12T15:00:00Z');
    insertRma.run('RMA-224', 'کنترلر حرارتی کوره ۴۰ آمپر', 'Furnace 40A PID/MPC Kit', 'Badraqnezhad Equip', 'Shorted Heater Load', 1.5, '["BTA16-600B","FR107-DIODE"]', 0, 6800000, 1900000, 'closed', '2026-12-13T09:30:00Z');
  }

  const propCount = (db.prepare('SELECT COUNT(*) AS count FROM price_proposals').get() as { count: number }).count;
  if (propCount === 0) {
    db.prepare(
      `INSERT INTO price_proposals (id, kit_id, triggered_by_part, old_unit_cost_toman, new_unit_cost_toman, crc_cost_with_buffer_toman, proposed_price_toman, margin_pct, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run('CRC-412', 'kit-laminar-01', 'STM32F407VGT6', 8200000, 8850000, 10177500, 13434000, 32, now);
  }

  const histCount = (db.prepare('SELECT COUNT(*) AS count FROM historical_board_costs').get() as { count: number }).count;
  if (histCount === 0) {
    const insertHist = db.prepare(`
      INSERT INTO historical_board_costs (year, pcb_bare_toman, semiconductors_toman, assembly_labor_toman, total_board_cost_toman, inflation_yoy_pct)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertHist.run('1400', 420000, 1180000, 350000, 1950000, 0);
    insertHist.run('1401', 680000, 1890000, 520000, 3090000, 58.5);
    insertHist.run('1402', 990000, 2750000, 790000, 4530000, 46.6);
    insertHist.run('1403', 1350000, 3920000, 1150000, 6420000, 41.7);
    insertHist.run('1404', 1780000, 5140000, 1520000, 8440000, 31.5);
    insertHist.run('1405', 2210000, 6480000, 1910000, 10600000, 25.6);
  }

  const scrapCount = (db.prepare('SELECT COUNT(*) AS count FROM monthly_scrap_metrics').get() as { count: number }).count;
  if (scrapCount === 0) {
    const insertScrap = db.prepare(`
      INSERT INTO monthly_scrap_metrics (month_fa, month_en, scrapped_boards, scrap_value_toman, scrap_value_irr)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertScrap.run('مرداد', 'Mordad', 4, 16800000, 168000000);
    insertScrap.run('شهریور', 'Shahrivar', 2, 8400000, 84000000);
    insertScrap.run('مهر', 'Mehr', 3, 12900000, 129000000);
    insertScrap.run('آبان', 'Aban', 1, 4300000, 43000000);
    insertScrap.run('آذر', 'Azar', 2, 9100000, 91000000);
  }

  const woCount = (db.prepare('SELECT COUNT(*) AS count FROM work_orders').get() as { count: number }).count;
  if (woCount === 0) {
    const insertWo = db.prepare(`
      INSERT INTO work_orders (id, board_fa, board_en, assignee_fa, assignee_en, stage, batch, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertWo.run('WO-408', 'برد عمومی AC (وان قلع و بک‌پیکینگ)', 'BRD-GENERAL-AC (Solder Pot & Back-Pick)', 'کارن', 'Karen', 'in_progress', '30 Units', now);
    insertWo.run('WO-409', 'پراب NTC 75cm تشکر (آماده‌سازی سنسور)', 'NTC 75cm Sensor Prep (Tashakor)', 'فاطمه', 'Fatemeh', 'queued', '40 Units', now);
    insertWo.run('WO-405', 'برد کنترل سانتریفیوژ Pro (مونتاژ دستی SMD)', 'Centrifuge Pro PCB (Hand SMD Pick & Place)', 'مرجان', 'Marjan', 'in_progress', '20 Units', now);
  }

  const invCount = (db.prepare('SELECT COUNT(*) AS count FROM invoices').get() as { count: number }).count;
  if (invCount === 0) {
    const insertInv = db.prepare(`
      INSERT INTO invoices (id, client_user_id, client_fa, client_en, project_fa, project_en, amount_irr, amount_usd, status, date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertInv.run('INV-1405-094', 'usr-client-01', 'تجهیزات پزشکی تشکر (VIP OEM)', 'Tashakor Lab Systems', '۲۴ کیت هود لامینار ISO-5 (بدون ارزش‌افزوده)', '24x ISO-5 Laminar Hood Kits (Non-VAT)', '۲,۹۸۸,۰۰۰,۰۰۰ ریال', '$5,200', 'pending', '2026-12-10');
    insertInv.run('INV-1405-089', null, 'تجهیزات صنعتی شکیبایی', 'Shakibaei Industrial', '۳۵ کیت اتوکلاو SIL-2 (بدون ارزش‌افزوده)', '35x Autoclave SIL-2 Kits (Non-VAT)', '۶,۳۸۷,۵۰۰,۰۰۰ ریال', '$11,100', 'pending', '2026-11-26');
    insertInv.run('INV-1405-084', null, 'تجهیزات پزشکی کرمانی', 'Kermani Medical', '۱۲ کیت سانتریفیوژ Pro (تسویه‌شده)', '12x Centrifuge Pro Kits (Settled)', '۲,۶۵۲,۰۰۰,۰۰۰ ریال', '$4,600', 'paid', '2026-12-01');
  }

  // Ensure GL Account 4300 (Procurement Profit Margin) exists for Phase 11 Rule #1
  db.prepare(
    `INSERT OR IGNORE INTO accounts (code, name_fa, name_en, type)
     VALUES ('4300', 'درآمد سود خرید ارزان‌تر از مرجع (Procurement Margin)', 'Procurement Profit Margin (Below-Ref Buy)', 'REVENUE')`
  ).run();

  // Backfill Reference Price & Supplier Reference Links on stores_parts
  db.prepare(`UPDATE stores_parts SET reference_price_irr = unit_price_toman * 10 WHERE reference_price_irr = 0`).run();
  const refUrls: Record<string, string> = {
    STM32F407VGT6: 'https://robochip.ir/product/stm32f407vgt6',
    'BT139-600E': 'https://negari.ir/product/bt139-600e-triac',
    'BTA16-600B': 'https://polelectronic.ir/product/bta16-600b',
    'FR107-DIODE': 'https://ickala.com/product/fr107-fast-diode',
    'NTC-10K-75CM': 'https://negari.ir/product/ntc-10k-probe-75cm',
    '0805-10K-1%': 'https://polelectronic.ir/product/res-0805-10k-1pct',
    'PC817C-OPTO': 'https://robochip.ir/product/pc817c-optocoupler',
    'ULN2003A-LEGACY': 'https://ickala.com/product/uln2003a-dip16',
  };
  for (const [code, url] of Object.entries(refUrls)) {
    db.prepare(`UPDATE stores_parts SET reference_url = ? WHERE part_code = ? AND reference_url IS NULL`).run(
      url,
      code
    );
  }

  // Seed Phase 11: Macro Indices (Gold 18K, USD/IRR, Custom Factor)
  const macroCount = (db.prepare('SELECT COUNT(*) AS count FROM macro_indices').get() as { count: number }).count;
  if (macroCount === 0) {
    const insMacro = db.prepare(
      `INSERT INTO macro_indices (id, code, label_fa, label_en, unit, base_value, current_value, crc_buffer_pct, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insMacro.run('idx-gold-18k', 'GOLD_18K', 'طلای ۱۸ عیار (مرجع پوشش تورم)', 'Gold 18K Benchmark', 'IRR / gram', 44000000, 48500000, 15, now);
    insMacro.run('idx-usd-irr', 'USD_IRR', 'نرخ آزاد دلار (USD/IRR)', 'USD / IRR Spot Rate', 'IRR / USD', 640000, 695000, 15, now);
    insMacro.run('idx-custom', 'CUSTOM_FACTOR', 'ضریب سفارشی مدیر کل (۱۰۰ = پایه)', 'Custom Admin Index (100 = Base)', 'Index Pts', 100, 100, 15, now);
  }

  const marginLogCount = (db.prepare('SELECT COUNT(*) AS count FROM procurement_margin_logs').get() as { count: number }).count;
  if (marginLogCount === 0) {
    db.prepare(
      `INSERT INTO procurement_margin_logs (id, part_code, qty, ref_unit_irr, buy_unit_irr, margin_captured_irr, rule_triggered, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'PMG-101',
      'BTA16-600B',
      200,
      440000,
      395000,
      9000000,
      'CHEAPER_BUY_MARGIN_CAPTURED',
      'Bulk 200-pack negotiated with Pol Electronic below reference; board prices held steady.',
      'Monib Mokhtari',
      now
    );
  }

  // Seed Phase 8: Industrial OEM CRM Leads & Activity Logs
  const crmCount = (db.prepare('SELECT COUNT(*) AS count FROM crm_leads').get() as { count: number }).count;
  if (crmCount === 0) {
    const insLead = db.prepare(
      `INSERT INTO crm_leads (
        id, company_fa, company_en, contact_name, phone, email, stage,
        estimated_monthly_boards, target_kit_code, notes, next_followup_at,
        graduated_user_id, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
    );
    insLead.run(
      'LEAD-301',
      'تجهیزات آزمایشگاهی پارس‌تک',
      'ParsTech Lab Equipment',
      'Eng. Hossein Rezaei',
      '+989123401122',
      'h.rezaei@parstech-lab.ir',
      'SAMPLE_SENT',
      45,
      'KIT-LAMINAR-ISO5',
      'Requested 2 sample ISO-5 Laminar kits with vertical OLED & 75cm NTC probe.',
      daysFromNow(2),
      'Faez Barghasa',
      now,
      now
    );
    insLead.run(
      'LEAD-302',
      'صنایع گرمایشی البرز کوره',
      'Alborz Thermal Furnaces',
      'Dr. Bahram Karimi',
      '+989125508899',
      'procurement@alborz-furnace.ir',
      'QUOTE_SENT',
      60,
      'KIT-FURNACE-40A',
      'Evaluating 40A PID/MPC board for 1200°C ceramic kilns. Non-VAT proforma sent.',
      daysFromNow(1),
      'Monib Mokhtari',
      now,
      now
    );
    insLead.run(
      'LEAD-303',
      'آزمایشگاه طب‌سنج اصفهان',
      'TebSanj Isfahan Medical',
      'Mrs. Narges Moradi',
      '+989131124455',
      'orders@tebsanj.ir',
      'CONSULTATION',
      30,
      'KIT-AUTOCLAVE-SIL2',
      'Inbound WhatsApp inquiry regarding SIL-2 safety interlock & Class-B autoclave timers.',
      daysFromNow(3),
      'Faez Barghasa',
      now,
      now
    );
    insLead.run(
      'LEAD-304',
      'زیست‌فناوری آریا سانتریفیوژ',
      'Aria BioCentrifuge Co.',
      'Eng. Saeed Tavakoli',
      '+989127703311',
      's.tavakoli@ariabio.ir',
      'NEW_CALL',
      20,
      'KIT-CENTRIFUGE-PRO',
      'Called direct hotline requesting VIP OEM portal credentials and datasheets.',
      daysFromNow(1),
      'Monib Mokhtari',
      now,
      now
    );

    const insAct = db.prepare(
      `INSERT INTO crm_activities (id, lead_id, channel, summary, actor_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    insAct.run('ACT-901', 'LEAD-301', 'WHATSAPP', 'Sent Altium 3D mechanical cutout drawing & Option-B wiring guide.', 'Faez Barghasa', now);
    insAct.run('ACT-902', 'LEAD-302', 'CALL', 'Confirmed 50% deposit SLA (5-day window) and 100-board buffer lead time.', 'Monib Mokhtari', now);
  }

  // Seed Phase 7: Headless Bilingual CMS Entries (Pages, 3D Showcase Specs & Blog)
  const cmsCount = (db.prepare('SELECT COUNT(*) AS count FROM cms_entries').get() as { count: number }).count;
  if (cmsCount === 0) {
    const insCms = db.prepare(
      `INSERT INTO cms_entries (
        id, slug, entry_type, title_fa, title_en, excerpt_fa, excerpt_en,
        body_fa, body_en, seo_title, seo_description, media_url, status, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)`
    );
    insCms.run(
      'CMS-01',
      'iso-5-laminar-hood-controller',
      'product_spec',
      'کنترلر هود لامینار کلاس ISO-5 (هسته Rust no_std)',
      'ISO-5 Laminar Flow Hood Controller (Rust no_std)',
      'کنترل دقیق سرعت هوا، لامپ UV ایمن و پایش فشار دیفرانسیل با دقت ۲ کیلوهرتز.',
      'Deterministic airflow PID, UV interlock safety, and 2kHz DMA differential pressure sensing.',
      'طراحی‌شده مطابق استاندارد IEC 61010-1 با ایزولاسیون نوری کامل، ترایاک ۱۶ آمپر قابل جایگزینی BTA16/BT139 و قابلیت نصب عمودی/افقی.',
      'Engineered to IEC 61010-1 creepage/clearance with opto-isolated 16A Triac blower control, zero-copy DMA telemetry, and Option-B vertical/horizontal OLED variants.',
      'ISO-5 Laminar Hood Controller PCB | Oxide Tech',
      'Industrial Rust-powered laminar flow hood controller board with IEC 61010-1 isolation for Iranian & MENA OEMs.',
      '/pwa-512x512.png',
      'Faez Barghasa',
      now
    );
    insCms.run(
      'CMS-02',
      'why-rust-no-std-beats-legacy-plc-in-medical-autoclaves',
      'blog',
      'چرا هسته Rust no_std جایگزین ایمن‌تر PLCهای سنتی در اتوکلاو پزشکی است؟',
      'Why Rust no_std Outperforms Legacy PLCs in Medical Autoclaves',
      'بررسی حذف خطاهای حافظه، واچ‌داگ سخت‌افزاری و کنترلر حرارتی SIL-2.',
      'Eliminating memory corruption, deterministic RTIC interrupts, and SIL-2 thermal safety loops.',
      'در تجهیزات استریلیزاسیون بیمارستانی، کوچک‌ترین نشت حافظه یا تاخیر وقفه می‌تواند کل سیکل استریل را مختل کند. معماری اکساید تک با Rust RTIC v2 تضمین زمان‌پاسخ زیر ۵۰ میکروثانیه ارائه می‌دهد.',
      'In hospital sterilization equipment, non-deterministic interrupts jeopardize sterility cycles. Oxide Tech builds bare-metal Rust RTIC v2 firmware with sub-50us watchdog guarantees.',
      'Rust no_std Medical Autoclave Controllers | Oxide Tech Blog',
      'Deep engineering guide on replacing legacy medical PLCs with deterministic Rust no_std embedded boards.',
      '/pwa-512x512.png',
      'Faez Barghasa',
      now
    );
    insCms.run(
      'CMS-03',
      'vip-oem-manufacturing-sla',
      'page',
      'شرایط تولید قراردادی OEM و بافر ۱۰۰ بردی ماهانه',
      'VIP OEM Contract Manufacturing & 100-Board Monthly Buffer SLA',
      'تحویل فوری از بافر Sub-Assembly، قیمت‌گذاری شفاف بدون ارزش‌افزوده و تعمیرات RMA.',
      'Immediate dispatch from our 100-board Sub-Assembly buffer, Non-VAT billing, and 48h paid RMA bench.',
      'شرکای تجاری VIP اکساید تک می‌توانند بدون نگرانی از نوسان تامین قطعه، کیت‌های استاندارد خود را از بافر ۱۰۰ بردی ماهانه سفارش دهند و وضعیت پرداخت و ارسال را لحظه‌ای رصد کنند.',
      'Oxide Tech VIP OEM partners order turnkey tested kits directly from our rolling 100-board Sub-Assembly buffer with live SLA tracking and Altium revision control.',
      'VIP OEM Hardware Manufacturing | Oxide Tech',
      'Contract PCB design, assembly, and rolling 100-board buffer fulfillment for laboratory & industrial OEMs.',
      '/pwa-512x512.png',
      'Monib Mokhtari',
      now
    );
  }

  // Ensure all 7 locked VIP OEM Partners exist idempotently (Shakibaei, Tashakor, Monzavi, Kermani, Shimaz, Hastaran, Badraqnezhad)
  const additionalVips: Array<[string, string, string, string, string, string, string, string, string]> = [
    ['usr-vip-shakibaei', 'vip_shakibaei', 'تجهیزات صنعتی شکیبایی (VIP OEM)', 'Shakibaei Industrial (VIP OEM)', 'shakibaei@oem.oxide-tech.com', 'شریک VIP تجهیزات حرارتی و اتوکلاو', 'VIP OEM Partner (Shakibaei)', 'VIP-101', '+989121010101'],
    ['usr-vip-monzavi', 'vip_monzavi', 'تجهیزات آزمایشگاهی منزوی (VIP OEM)', 'Monzavi Lab Equip (VIP OEM)', 'monzavi@oem.oxide-tech.com', 'شریک VIP کوره و انکوباتور', 'VIP OEM Partner (Monzavi)', 'VIP-102', '+989121020202'],
    ['usr-vip-kermani', 'vip_kermani', 'تجهیزات پزشکی کرمانی (VIP OEM)', 'Kermani Medical (VIP OEM)', 'kermani@oem.oxide-tech.com', 'شریک VIP سانتریفیوژ و آزمایشگاهی', 'VIP OEM Partner (Kermani)', 'VIP-103', '+989121030303'],
    ['usr-vip-shimaz', 'vip_shimaz', 'آزمایشگاهی شیماز (VIP OEM)', 'Shimaz Lab Co. (VIP OEM)', 'shimaz@oem.oxide-tech.com', 'شریک VIP شیکر انکوباتور', 'VIP OEM Partner (Shimaz)', 'VIP-104', '+989121040404'],
    ['usr-vip-hastaran', 'vip_hastaran', 'پزشکی هستاران (VIP OEM)', 'Hastaran Medical (VIP OEM)', 'hastaran@oem.oxide-tech.com', 'شریک VIP هود لامینار و استریل', 'VIP OEM Partner (Hastaran)', 'VIP-105', '+989121050505'],
    ['usr-vip-badraqnezhad', 'vip_badraqnezhad', 'تجهیزات بدرق‌نژاد (VIP OEM)', 'Badraqnezhad Equip (VIP OEM)', 'badraqnezhad@oem.oxide-tech.com', 'شریک VIP کوره‌های صنعتی', 'VIP OEM Partner (Badraqnezhad)', 'VIP-106', '+989121060606'],
  ];
  const insVip = db.prepare(`
    INSERT OR IGNORE INTO users (
      id, username, full_name_fa, full_name_en, email, password_hash, role,
      department_fa, department_en, employee_code, phone, pay_type, monthly_salary_irr, status, created_at
    ) VALUES (?, ?, ?, ?, ?, NULL, 'vip_client', ?, ?, ?, ?, 'MONTHLY', 0, 'active', ?)
  `);
  for (const v of additionalVips) {
    insVip.run(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], now);
  }

  // Seed Phase 15: Omnichannel Comms Notifications & @mention Threads
  const commsCount = (db.prepare('SELECT COUNT(*) AS count FROM comms_notifications').get() as { count: number }).count;
  if (commsCount === 0) {
    const insComm = db.prepare(`
      INSERT INTO comms_notifications (
        id, channel, event_type, recipient, ref_entity_type, ref_entity_id,
        message_fa, message_en, delivery_status, provider_note, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insComm.run(
      'MSG-501', 'SMS', 'ORDER_ACCEPTED', '+989127105662', 'SALES_ORDER', 'ORD-904',
      'سفارش ORD-904 (۲۴ کیت هود لامینار ISO-5) تایید و وارد خط مونتاژ شد.',
      'Order ORD-904 (24x ISO-5 Laminar Kits) accepted and scheduled on Sub-Assembly line.',
      'DELIVERED', 'Kavenegar / SMS.ir Template #order-accepted', 'Monib Mokhtari', now
    );
    insComm.run(
      'MSG-502', 'BALE', 'DAY4_DEPOSIT_WARNING', '+989121020202', 'SALES_ORDER', 'ORD-906',
      'یادآوری روز چهارم: مهلت واریز ۵۰٪ پیش‌پرداخت سفارش ORD-906 تا ۲۴ ساعت آینده به پایان می‌رسد.',
      'Day-4 Deposit Warning: 50% prepayment window for ORD-906 closes in 24h before auto-cancel.',
      'SANDBOX', 'Bale Webhook ready (configure BALE_WEBHOOK_URL)', 'Oxide SLA Worker', now
    );
    insComm.run(
      'MSG-503', 'WHATSAPP', 'DISPATCHED_WAYBILL', '+989121030303', 'SALES_ORDER', 'ORD-907',
      'مرسوله ORD-907 با تیپاکس ارسال شد. کد رهگیری: TPX-1405-884210 (۲ کارتن)',
      'Order ORD-907 dispatched via Tipax. Tracking: TPX-1405-884210 (2 boxes).',
      'DELIVERED', 'WhatsApp Business Dispatch Alert', 'Faez Barghasa', now
    );
  }

  const threadCount = (db.prepare('SELECT COUNT(*) AS count FROM entity_threads').get() as { count: number }).count;
  if (threadCount === 0) {
    const insThread = db.prepare(`
      INSERT INTO entity_threads (id, entity_type, entity_id, author_id, author_name, mentions_json, body, photo_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insThread.run(
      'THR-101', 'RMA', 'RMA-221', 'usr-karen-01', 'Karen', '["@faez","@monib"]',
      '@faez @monib Steam ingress corroded PC817 optocoupler leg 3 on ParsMed autoclave board. Replaced U2 + re-varnished HV trace; passed 1500V Hipot.',
      '/pwa-512x512.png', now
    );
    insThread.run(
      'THR-102', 'SALES_ORDER', 'ORD-904', 'usr-faez-01', 'Faez Barghasa', '["@fatemeh","@karen"]',
      '@fatemeh @karen Tashakor confirmed 75cm waterproof NTC probes + vertical OLED mount for all 24 kits.',
      null, now
    );
  }

  // Seed Phase 15: Nationwide Iranian Logistics & Waybill Tracker
  const shipCount = (db.prepare('SELECT COUNT(*) AS count FROM shipments').get() as { count: number }).count;
  if (shipCount === 0) {
    const insShip = db.prepare(`
      INSERT INTO shipments (
        id, order_id, client_name, carrier, tracking_code, box_count, destination_city,
        status, delivery_photo_url, notes, dispatched_at, delivered_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insShip.run(
      'SHP-701', 'ORD-907', 'Kermani Medical', 'TIPAX', 'TPX-1405-884210', 2, 'Isfahan',
      'DELIVERED', '/pwa-512x512.png', 'ESD foam + 10mm brass standoffs verified on weighbill',
      daysFromNow(-4), daysFromNow(-2), 'Monib Mokhtari'
    );
    insShip.run(
      'SHP-702', 'ORD-904', 'Tashakor Lab Systems', 'TEHRAN_PEYK', 'PEYK-TEH-4409', 3, 'Tehran (Azadi Industrial Zone)',
      'PACKING', null, 'Waiting final 6 boards from Karen Hipot bench',
      now, null, 'Faez Barghasa'
    );
    insShip.run(
      'SHP-703', 'RMA-218', 'Hastaran Medical', 'CHAPAR', 'CHP-9930124', 1, 'Mashhad',
      'IN_TRANSIT', null, 'Paid RMA repaired ISO-5 board returning to client',
      daysFromNow(-1), null, 'Monib Mokhtari'
    );
  }

  // Seed Phase 15: Interactive Visual SOP & PCB Pinout Knowledge Base
  const sopCount = (db.prepare('SELECT COUNT(*) AS count FROM visual_sops').get() as { count: number }).count;
  if (sopCount === 0) {
    const insSop = db.prepare(`
      INSERT INTO visual_sops (
        id, code, station, target_roles_json, title_fa, title_en, summary_fa, summary_en,
        steps_json, pinouts_json, safety_params_json, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insSop.run(
      'SOP-01', 'SOP-SMD-NTC-01', 'WS-PICK-PLACE', '["Fatemeh","Marjan"]',
      'مونتاژ دستی SMD (قطبیت دیود/آی‌سی) و گل‌ریزی پراب NTC 75cm',
      'Hand SMD Polarity Placement & 75cm Waterproof NTC Potting',
      'چک‌لیست تصویری جهت صحیح STM32، دیود FR107، اپتوکوپلر PC817 و آب‌بندی رزینی پراب NTC 10k.',
      'Visual polarity guide for STM32F407 pin-1 chamfer, FR107 cathode band, PC817 dot, and epoxy NTC probe potting.',
      JSON.stringify([
        { step: 1, titleFa: 'تطبیق نقطه پین ۱ میکروکنترلر STM32 با مثلث سیلک‌اسکرین U1', titleEn: 'Align STM32F407 Pin-1 dot with PCB silkscreen chamfer at U1', critical: true },
        { step: 2, titleFa: 'جهت کاتد دیودهای FR107 (نوار نقره‌ای) به سمت خط سفید برد', titleEn: 'Orient FR107 silver cathode band toward PCB silkscreen bar', critical: true },
        { step: 3, titleFa: 'تست مقاومت پراب NTC پیش از رزین‌ریزی (9.8k–10.2k Ω در ۲۵ درجه)', titleEn: 'Verify NTC probe resistance before epoxy potting (9.8k–10.2k Ω @ 25°C)', critical: true },
        { step: 4, titleFa: 'پخت رزین اپوکسی حرارتی به مدت ۲۰ دقیقه بدون حباب هوا', titleEn: 'Cure thermal epoxy sleeve 20 min with zero air pockets around stainless tip', critical: false },
      ]),
      JSON.stringify([
        { pin: 'J1-1', signal: 'NTC_IN+', color: '#ff7f41', note: '3.3V Pull-up 10k 1% (Red Wire)' },
        { pin: 'J1-2', signal: 'NTC_GND', color: '#38bdf8', note: 'Analog Ground Shield (Black Wire)' },
        { pin: 'J2-1', signal: 'OLED_VCC', color: '#f59e0b', note: '3.3V Regulated' },
        { pin: 'J2-2', signal: 'OLED_SCL', color: '#a855f7', note: 'I2C1 Clock (PB6)' },
        { pin: 'J2-3', signal: 'OLED_SDA', color: '#10b981', note: 'I2C1 Data (PB7)' },
        { pin: 'J2-4', signal: 'OLED_GND', color: '#94a3b8', note: 'Digital GND' },
      ]),
      JSON.stringify({ esdWristStrap: 'Required (<10MΩ)', epoxyMixRatio: '2:1 by weight', ntcTolerance: '±1% @ 25°C' }),
      'Faez Barghasa', now
    );
    insSop.run(
      'SOP-02', 'SOP-POT-HIPOT-02', 'WS-FINAL-TEST', '["Karen"]',
      'استاندارد وان قلع ۲۶۵ درجه، گشتاور عایق میکا BT139 و تست ۱۵۰۰ ولت Hipot',
      '265°C Solder Pot Dip, BT139 Mica Insulator Torque & 1500V Hipot Checklist',
      'الزامات ایمنی IEC 61010-1 برای وان قلع فلت، نصب واشر میکا و بوش عایق ترایاک و تست نشتی ۱۵۰۰ ولت AC.',
      'IEC 61010-1 solder pot thermal dwell, BT139/BTA16 mica washer torque, and 1500V AC Hipot leakage verification.',
      JSON.stringify([
        { step: 1, titleFa: 'تنظیم دمای وان قلع روی ۲۶۵±۵ درجه سانتی‌گراد و زمان غوطه‌وری ۳.۵ ثانیه', titleEn: 'Verify Solder Pot bath at 265±5°C; flat dip dwell 3.5 seconds max', critical: true },
        { step: 2, titleFa: 'نصب ورق میکا + خمیر سیلیکون + بوش تفلون روی پیچ M3 ترایاک BT139 (گشتاور 0.6 N·m)', titleEn: 'Mount mica sheet + thermal paste + nylon bushing on BT139 M3 screw (0.6 N·m torque)', critical: true },
        { step: 3, titleFa: 'اجرای تست Hipot 1500V AC بین فاز ۲۲۰ ولت و زمین منطقی (جریان نشتی زیر 0.5mA)', titleEn: 'Run 1500V AC Hipot between AC Mains & Logic GND (I_leak must be < 0.50 mA)', critical: true },
        { step: 4, titleFa: 'کالیبراسیون دو نقطه‌ای حمام حرارتی در ۳۷.۰°C و ۱۰۰.۰°C و ثبت در Test-Jig', titleEn: 'Two-point thermal bath calibration at 37.0°C and 100.0°C; log via USB Test-Jig', critical: true },
      ]),
      JSON.stringify([
        { pin: 'TB1-1', signal: 'AC_LINE_IN', color: '#ef4444', note: '220VAC Live (6.4mm Creepage Slot)' },
        { pin: 'TB1-2', signal: 'AC_NEUTRAL', color: '#3b82f6', note: '220VAC Neutral Return' },
        { pin: 'TB1-3', signal: 'HEATER_OUT', color: '#f97316', note: 'Switched Triac MT2 (16A Max)' },
        { pin: 'TB1-4', signal: 'EARTH_PE', color: '#22c55e', note: 'Chassis Safety Earth' },
        { pin: 'J4-SWD', signal: 'SWDIO/CLK', color: '#eab308', note: 'STM32 Flash + MCU Menu Serial' },
      ]),
      JSON.stringify({ solderPotTempC: '265°C ± 5°C', micaScrewTorqueNm: '0.6 N·m', hipotSpec: '1500V AC / I_leak < 0.50 mA' }),
      'Faez Barghasa', now
    );
  }

  // Seed Phase 16: Supplier Magic-Link RFQs
  const rfqCount = (db.prepare('SELECT COUNT(*) AS count FROM supplier_rfqs').get() as { count: number }).count;
  if (rfqCount === 0) {
    const insRfq = db.prepare(`
      INSERT INTO supplier_rfqs (
        id, magic_token, supplier_name, part_code, pack_qty, reference_unit_irr,
        quoted_unit_irr, lead_time_days, supplier_notes, status, is_below_reference,
        savings_irr, expires_at, created_by, created_at, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insRfq.run(
      'RFQ-801', 'rfq_tok_robochip_stm32_801', 'RoboChip', 'STM32F407VGT6', 100, 4850000,
      null, null, null, 'SENT', 0, 0, daysFromNow(7), 'Monib Mokhtari', now, null
    );
    insRfq.run(
      'RFQ-802', 'rfq_tok_negari_bt139_802', 'Negari', 'BT139-600E', 250, 380000,
      345000, 3, 'In-stock Tehran Lalehzar warehouse — original NXP tube pack', 'QUOTED', 1, 8750000,
      daysFromNow(5), 'Monib Mokhtari', now, now
    );
    insRfq.run(
      'RFQ-803', 'rfq_tok_pol_ntc_803', 'Pol Electronic', 'NTC-10K-75CM', 200, 1250000,
      1290000, 6, 'Updated brass probe batch price', 'QUOTED', 0, 0,
      daysFromNow(5), 'Faez Barghasa', now, now
    );
  }

  // Seed Phase 16: Workshop Equipment Calibration Log
  const calCount = (db.prepare('SELECT COUNT(*) AS count FROM equipment_calibrations').get() as { count: number }).count;
  if (calCount === 0) {
    const insCal = db.prepare(`
      INSERT INTO equipment_calibrations (
        id, asset_code, name_fa, name_en, category, owner_user_id, owner_name,
        interval_days, last_calibrated_at, next_due_at, spec_target, last_reading, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insCal.run(
      'EQ-01', 'LAB-HIPOT-1500', 'تستر عایق ولتاژ بالا ۱۵۰۰ ولت Hipot', '1500V AC Hipot Dielectric Tester',
      'SAFETY_TEST', 'usr-karen-01', 'Karen', 90, daysFromNow(-85), daysFromNow(5),
      '1500V ± 2% / Trip 0.50 mA', '1502V / 0.49 mA trip', 'DUE_SOON', now
    );
    insCal.run(
      'EQ-02', 'LAB-SP-265', 'وان قلع صنعتی کنترل PID (۲۶۵ درجه)', 'PID Industrial Solder Pot (265°C)',
      'SOLDERING', 'usr-karen-01', 'Karen', 60, daysFromNow(-22), daysFromNow(38),
      '265°C ± 3°C (Type-K Verified)', '264.6°C', 'CERTIFIED', now
    );
    insCal.run(
      'EQ-03', 'LAB-BATH-100', 'حمام حرارتی کالیبراسیون ۳۷°C / ۱۰۰°C', 'Precision Thermal Bath (37°C / 100°C)',
      'THERMAL', 'usr-faez-01', 'Faez Barghasa', 90, daysFromNow(-96), daysFromNow(-6),
      '±0.05°C vs PT1000 Master Reference', '+0.08°C drift detected', 'OVERDUE', now
    );
    insCal.run(
      'EQ-04', 'LAB-DMM-87V', 'مولتی‌متر صنعتی Fluke 87V True-RMS', 'Fluke 87V Industrial True-RMS Multimeter',
      'METERING', 'usr-faez-01', 'Faez Barghasa', 180, daysFromNow(-40), daysFromNow(140),
      '0.05% DCV Accuracy', '10.000V Ref -> 10.001V', 'CERTIFIED', now
    );
  }

  // Seed Phase 16: Biometric Shift Attendance & Leave Requests
  const attCount = (db.prepare('SELECT COUNT(*) AS count FROM shift_attendance').get() as { count: number }).count;
  if (attCount === 0) {
    const today = now.slice(0, 10);
    const insAtt = db.prepare(`
      INSERT INTO shift_attendance (id, user_id, user_name, shift_date, check_in_at, check_out_at, auth_method, worked_minutes, overtime_minutes, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insAtt.run('ATT-01', 'usr-faez-01', 'Faez Barghasa', today, `${today}T07:55:00Z`, null, 'WEBAUTHN_BIOMETRIC', 0, 0, 'Morning fingerprint check-in');
    insAtt.run('ATT-02', 'usr-monib-01', 'Monib Mokhtari', today, `${today}T08:05:00Z`, null, 'WEBAUTHN_BIOMETRIC', 0, 0, 'Warehouse & supplier dispatch shift');
    insAtt.run('ATT-03', 'usr-faez-01', 'Faez Barghasa', daysFromNow(-1).slice(0, 10), `${daysFromNow(-1).slice(0, 10)}T08:00:00Z`, `${daysFromNow(-1).slice(0, 10)}T17:45:00Z`, 'WEBAUTHN_BIOMETRIC', 585, 45, 'Completed IEC 61010-1 review');
  }

  const leaveCount = (db.prepare('SELECT COUNT(*) AS count FROM leave_requests').get() as { count: number }).count;
  if (leaveCount === 0) {
    db.prepare(`
      INSERT INTO leave_requests (id, user_id, user_name, leave_type, start_date, end_date, reason, status, reviewed_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('LV-01', 'usr-monib-01', 'Monib Mokhtari', 'ANNUAL', daysFromNow(6).slice(0, 10), daysFromNow(7).slice(0, 10), 'Personal family appointment', 'PENDING', null, now);
  }

  // Seed Phase 17: USB/Serial Test-Jig Bridge Logs
  const jigCount = (db.prepare('SELECT COUNT(*) AS count FROM test_jig_logs').get() as { count: number }).count;
  if (jigCount === 0) {
    const insJig = db.prepare(`
      INSERT INTO test_jig_logs (id, work_order_id, operator_id, operator_name, station_port, hipot_voltage_v, hipot_leakage_ma, temp_37c_reading, temp_100c_reading, passed, notes, logged_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insJig.run('JIG-901', 'WO-408', 'usr-karen-01', 'Karen', 'COM3 / USB-JIG-01', 1500, 0.14, 37.02, 99.98, 1, 'Auto-captured via serial bridge — within IEC 61010-1 spec', now);
    insJig.run('JIG-902', 'WO-408', 'usr-karen-01', 'Karen', 'COM3 / USB-JIG-01', 1500, 0.18, 36.97, 100.04, 1, 'Batch #WO-408 board pass', now);
    insJig.run('JIG-903', 'RMA-221', 'usr-karen-01', 'Karen', 'COM3 / USB-JIG-01', 1500, 0.72, 37.11, 100.12, 0, 'Pre-repair leakage failure (moisture on U2 optocoupler)', daysFromNow(-1));
  }

  // Seed Phase 17: Smart Controller Cloud Telemetry (Opt-In Wi-Fi / RS485 Fleet)
  const iotCount = (db.prepare('SELECT COUNT(*) AS count FROM iot_telemetry').get() as { count: number }).count;
  if (iotCount === 0) {
    const insIot = db.prepare(`
      INSERT INTO iot_telemetry (id, device_uid, kit_code, client_name, protocol, relay_cycles, chamber_temp_c, setpoint_temp_c, heatsink_temp_c, health_status, alert_message, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insIot.run('IOT-01', 'OX-LAM-407-018', 'KIT-LAMINAR-ISO5', 'Tashakor Lab Systems', 'WIFI_TLS', 14820, 24.4, 24.5, 38.2, 'HEALTHY', null, now);
    insIot.run('IOT-02', 'OX-AUT-SIL2-004', 'KIT-AUTOCLAVE-SIL2', 'Shakibaei Industrial', 'RS485_MODBUS', 89410, 121.1, 121.0, 64.5, 'WARNING', 'SSR heatsink nearing 65°C — schedule fan filter clean', now);
    insIot.run('IOT-03', 'OX-FRN-40A-011', 'KIT-FURNACE-40A', 'Monzavi Lab Equip', 'RS485_MODBUS', 142300, 180.2, 180.0, 71.8, 'CRITICAL', 'Relay cycle threshold >140k cycles — recommend preventative BT139/SSR check', now);
  }

  // Seed v7: Zero-Hardcode Dynamic System Settings (SMS Verification OFF by default)
  const insSetting = db.prepare(`
    INSERT OR IGNORE INTO system_settings (key, value, value_type, category, label_fa, label_en, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'System Seed', ?)
  `);
  const defaultSettings: Array<[string, string, string, string, string, string]> = [
    ['require_sms_verification', 'false', 'boolean', 'AUTH', 'اجباری‌سازی تایید پیامکی (SMS OTP) در ورود', 'Require SMS OTP Verification on Login'],
    ['allow_webauthn_biometrics', 'true', 'boolean', 'AUTH', 'فعال‌سازی ورود اثرانگشت / Passkey (WebAuthn)', 'Allow WebAuthn Biometric Passkey Login'],
    ['session_ttl_hours', '12', 'number', 'AUTH', 'مدت اعتبار نشست کاربری (ساعت)', 'User Session TTL (Hours)'],
    ['max_login_attempts', '5', 'number', 'AUTH', 'حداکثر تلاش ناموفق ورود پیش از محدودسازی', 'Max Failed Login Attempts'],
    ['monthly_mts_buffer_target', '100', 'number', 'MANUFACTURING', 'هدف بافر ماهانه Sub-Assembly (تعداد برد)', 'Monthly MTS Sub-Assembly Buffer Target (Boards)'],
    ['quality_strike_limit', '3', 'number', 'MANUFACTURING', 'آستانه جریمه کیفیت (قانون ۳ اخطار)', 'Quality Strike Penalty Threshold (3-Strike Rule)'],
    ['strike_penalty_rate_irr', '150000', 'number', 'MANUFACTURING', 'نرخ جریمه اخطار سوم (ریال)', '3rd-Strike Quality Penalty Rate (IRR)'],
    ['enable_lot_qr_stickers', 'false', 'boolean', 'MANUFACTURING', 'فعال‌سازی برچسب QR بچ و سریال‌دهی اختیاری', 'Enable Optional Lot QR Sticker Generation'],
    ['default_prepayment_pct', '50', 'number', 'SALES', 'درصد پیش‌پرداخت استاندارد سفارش OEM (%)', 'Default OEM Order Prepayment (%)'],
    ['prepayment_deadline_days', '5', 'number', 'SALES', 'مهلت واریز پیش‌پرداخت پیش از لغو خودکار (روز)', 'Prepayment Deadline Before Auto-Cancel (Days)'],
    ['delivery_grace_hold_days', '10', 'number', 'SALES', 'مهلت تسویه و تحویل پیش از تبدیل به اعتبار (روز)', 'Delivery Hold Grace Window (Days)'],
    ['default_tax_pct', '0', 'number', 'SALES', 'نرخ مالیات ارزش‌افزوده پیش‌فرض (٪ - غیرمشمول ۰٪)', 'Default Invoice Tax / VAT Rate (% — 0% Non-VAT)'],
    ['default_inflation_buffer_pct', '15', 'number', 'PRICING', 'حاشیه اطمینان تورم و نوسان ارز/طلا (%)', 'Default Macro Inflation & Scrap Buffer (%)'],
    ['default_currency_display', 'TOMAN', 'string', 'PRICING', 'واحد نمایش پیش‌فرض مبالغ (TOMAN / IRR)', 'Default Currency Display (TOMAN / IRR)'],
  ];
  for (const s of defaultSettings) {
    insSetting.run(s[0], s[1], s[2], s[3], s[4], s[5], now);
  }

  // Backfill Accounting v2 parent codes & extra petty cash / check GL accounts
  const insAccV2 = db.prepare(`
    INSERT OR IGNORE INTO accounts (code, name_fa, name_en, type, parent_code, is_active)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  insAccV2.run('1020', 'صندوق نقدی کارگاه', 'Workshop Cash Safe', 'ASSET', '1000');
  insAccV2.run('1030', 'تنخواه گردان خرید قطعات (فائز / منیب)', 'Staff Petty Cash (Parts Purchasing)', 'ASSET', '1000');
  insAccV2.run('1150', 'اسناد دریافتنی (چک‌های صیادی نزد صندوق)', 'Post-Dated Checks Receivable (Sayadi)', 'ASSET', '1100');
  insAccV2.run('2050', 'اسناد پرداختنی (چک‌های صیادی صادره)', 'Post-Dated Checks Payable (Sayadi)', 'LIABILITY', '2000');
  db.prepare("UPDATE accounts SET parent_code = '1000' WHERE code IN ('1010','1020','1030') AND parent_code IS NULL").run();
  db.prepare("UPDATE accounts SET parent_code = '1100' WHERE code IN ('1110','1120','1130','1150') AND parent_code IS NULL").run();
  db.prepare("UPDATE accounts SET parent_code = '1200' WHERE code IN ('1210','1220') AND parent_code IS NULL").run();
  db.prepare("UPDATE accounts SET parent_code = '2000' WHERE code IN ('2010','2020','2050') AND parent_code IS NULL").run();

  // Seed Accounting v2: Multi-Bank, Safe & Staff Petty Cash Wallets
  const walletCount = (db.prepare('SELECT COUNT(*) AS count FROM bank_petty_wallets').get() as { count: number }).count;
  if (walletCount === 0) {
    const insWallet = db.prepare(`
      INSERT INTO bank_petty_wallets (
        id, code, wallet_type, title_fa, title_en, bank_name, sheba_iban, card_number,
        custodian_name, gl_account_code, balance_irr, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insWallet.run('WAL-01', 'BNK-MELLAT-01', 'BANK', 'حساب اصلی شرکت — بانک ملت', 'Primary Factory Account — Bank Mellat', 'Bank Mellat', 'IR420120000000008841290112', '6104-3379-****-4412', 'Fateh Barghasa', '1010', 1840000000, now);
    insWallet.run('WAL-02', 'BNK-SAMAN-02', 'BANK', 'حساب تسویه مشتریان VIP — بانک سامان', 'VIP OEM Settlement — Bank Saman', 'Bank Saman', 'IR880560081180004412098701', '6219-8619-****-8820', 'Fateh Barghasa', '1010', 960000000, now);
    insWallet.run('WAL-03', 'SAFE-WS-01', 'SAFE', 'صندوق نقدی کارگاه مرکزی', 'Central Workshop Cash Safe', 'Cash Safe', null, null, 'Fateh Barghasa', '1020', 215000000, now);
    insWallet.run('WAL-04', 'PETTY-MONIB', 'PETTY_CASH', 'تنخواه گردان خرید جمهوری — منیب', 'Joomhoori Parts Petty Cash — Monib', 'Petty Cash Card', 'IR190570022180010922340011', '5022-2910-****-7301', 'Monib Mokhtari', '1030', 85000000, now);
    insWallet.run('WAL-05', 'PETTY-FAEZ', 'PETTY_CASH', 'تنخواه گردان نمونه‌سازی و پیک — فائز', 'R&D & Courier Petty Cash — Faez', 'Petty Cash Card', 'IR610570022180010988120044', '5022-2910-****-1944', 'Faez Barghasa', '1030', 62000000, now);
  }

  // Seed Accounting v2: Iranian Sayadi Post-Dated Checks (1 maturing in 2 days -> triggers SLA To-Do!)
  const checkCount = (db.prepare('SELECT COUNT(*) AS count FROM sayadi_checks').get() as { count: number }).count;
  if (checkCount === 0) {
    const insCheck = db.prepare(`
      INSERT INTO sayadi_checks (
        id, direction, sayadi_id, bank_name, party_name, amount_irr, due_date, status, notes, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insCheck.run('CHK-401', 'RECEIVABLE', '4819023411882901', 'Bank Mellat', 'Tashakor Lab Systems', 420000000, daysFromNow(2), 'IN_SAFE', '50% balance check for ORD-904 Laminar ISO-5 batch', 'Fateh Barghasa', now, now);
    insCheck.run('CHK-402', 'RECEIVABLE', '5920118477293014', 'Bank Saman', 'Shakibaei Industrial', 310000000, daysFromNow(14), 'DEPOSITED', 'Autoclave SIL-2 kit batch settlement', 'Fateh Barghasa', now, now);
    insCheck.run('CHK-403', 'PAYABLE', '6710229384710293', 'Bank Mellat', 'RoboChip Electronics', 185000000, daysFromNow(9), 'IN_SAFE', '100-pack STM32F407VGT6 procurement check', 'Fateh Barghasa', now, now);
  }

  // Seed CRM v2: 360° Factory Accounts, Contacts, Machine Fleets, Engineering Samples & Quotes
  const crmAccCount = (db.prepare('SELECT COUNT(*) AS count FROM crm_accounts').get() as { count: number }).count;
  if (crmAccCount === 0) {
    const insAcc = db.prepare(`
      INSERT INTO crm_accounts (
        id, company_fa, company_en, factory_city, billing_tax_pct, custom_prepayment_pct,
        normal_reorder_days, last_order_at, status, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
    `);
    insAcc.run('ACC-TASHAKOR', 'تجهیزات پزشکی و آزمایشگاهی تشکر', 'Tashakor Lab Systems', 'Tehran (Azadi Industrial Zone)', 0, 50, 30, daysFromNow(-12), 'Flagship VIP OEM — 75cm waterproof NTC + vertical OLED Option-B standard.', now);
    insAcc.run('ACC-SHAKIBAEI', 'صنایع حرارتی و اتوکلاو شکیبایی', 'Shakibaei Industrial', 'Karaj (Simindasht)', 0, 50, 35, daysFromNow(-48), 'High-volume Class-B autoclave builder; overdue reorder window — follow up!', now);
    insAcc.run('ACC-KERMANI', 'تجهیزات پزشکی کرمانی', 'Kermani Medical', 'Isfahan (Jay Industrial Park)', 0, 50, 40, daysFromNow(-18), 'Centrifuge & blood-bank cold chain OEM; 100% on-time payment record.', now);
    insAcc.run('ACC-MONZAVI', 'تجهیزات آزمایشگاهی منزوی', 'Monzavi Lab Equip', 'Tehran (Shamsabad)', 0, 50, 30, daysFromNow(-44), 'Furnace & incubator line; occasional balance delay, monitor 10-day hold.', now);
    insAcc.run('ACC-SHIMAZ', 'آزمایشگاهی شیماز', 'Shimaz Lab Co.', 'Shiraz', 0, 50, 45, daysFromNow(-21), 'Shaker incubator OEM requesting Brushless RPM Hall upgrade.', now);
    insAcc.run('ACC-HASTARAN', 'پزشکی هستاران', 'Hastaran Medical', 'Mashhad', 0, 50, 40, daysFromNow(-15), 'Sterile ISO-5 laminar flow hood manufacturer.', now);
    insAcc.run('ACC-BADRAQ', 'صنایع حرارتی بدرق‌نژاد', 'Badraqnezhad Equip', 'Tabriz', 0, 50, 45, daysFromNow(-55), 'Heavy 40A industrial ovens; overdue reorder radar flagged.', now);

    const insContact = db.prepare(`
      INSERT INTO crm_contacts (id, account_id, full_name, role_title, phone, email, is_primary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insContact.run('CNT-01', 'ACC-TASHAKOR', 'Eng. Hamid Tashakor', 'Owner / CEO', '+989127105662', 'ceo@tashakor-lab.ir', 1, now);
    insContact.run('CNT-02', 'ACC-TASHAKOR', 'Eng. Reza Sadeghi', 'R&D & Firmware Lead', '+989127105699', 'rnd@tashakor-lab.ir', 0, now);
    insContact.run('CNT-03', 'ACC-SHAKIBAEI', 'Mr. Majid Shakibaei', 'Managing Director', '+989121010101', 'm.shakibaei@shakibaei-ind.ir', 1, now);
    insContact.run('CNT-04', 'ACC-SHAKIBAEI', 'Mrs. Leila Karimi', 'Purchasing Manager', '+989121010188', 'buy@shakibaei-ind.ir', 0, now);
    insContact.run('CNT-05', 'ACC-KERMANI', 'Dr. Ali Kermani', 'Technical Director', '+989121030303', 'kermani@kermanimed.ir', 1, now);
    insContact.run('CNT-06', 'ACC-MONZAVI', 'Mr. Behzad Monzavi', 'Owner / Factory Lead', '+989121020202', 'monzavi@monzavilab.ir', 1, now);

    const insFleet = db.prepare(`
      INSERT INTO crm_machine_fleet (id, account_id, machine_type, monthly_volume, target_kit_code, custom_firmware_notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insFleet.run('FLT-01', 'ACC-TASHAKOR', 'ISO-5 Laminar Flow Hood (Class II)', 28, 'KIT-LAMINAR-ISO5', 'UV timer auto-cutoff on sash open + 75cm waterproof NTC', now);
    insFleet.run('FLT-02', 'ACC-TASHAKOR', 'Precision Lab Oven 120L', 20, 'KIT-FURNACE-40A', 'Dual-stage PID ramp-soak profile (up to 250°C)', now);
    insFleet.run('FLT-03', 'ACC-SHAKIBAEI', 'Class-B Medical Autoclave 45L', 24, 'KIT-AUTOCLAVE-SIL2', 'SIL-2 door pressure interlock + vacuum pulse counter', now);
    insFleet.run('FLT-04', 'ACC-KERMANI', 'High-Speed PRP Centrifuge 6000 RPM', 18, 'KIT-CENTRIFUGE-PRO', 'Hall-effect imbalance trip + soft-brake ramp', now);
    insFleet.run('FLT-05', 'ACC-MONZAVI', 'CO2 Incubator & Drying Furnace', 16, 'KIT-FURNACE-40A', '37.0°C ±0.1°C precision PID calibration lock', now);

    const insSample = db.prepare(`
      INSERT INTO crm_samples (
        id, account_id, kit_code, sample_specs, dispatch_waybill, engineer_feedback,
        firmware_rev_request, followup_due_at, status, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insSample.run(
      'SMP-101', 'ACC-TASHAKOR', 'KIT-LAMINAR-ISO5', 'Rev 3.2 board + Vertical OLED + 75cm epoxy NTC probe',
      'PEYK-TEH-3911', 'Tested 48h continuous UV + blower duty — passed acoustic noise spec.',
      'Add buzzer mute shortcut on long-press DOWN key', daysFromNow(2), 'FIRMWARE_TWEAK', 'Faez Barghasa', now
    );
    insSample.run(
      'SMP-102', 'ACC-SHIMAZ', 'KIT-CENTRIFUGE-PRO', '6000 RPM Hall sensor prototype with 4-digit LED panel',
      'TPX-1405-771204', 'Awaiting vibration chamber trial in Shiraz R&D lab.',
      null, daysFromNow(-1), 'EVALUATING', 'Faez Barghasa', now
    );

    const insQuote = db.prepare(`
      INSERT INTO crm_quotes (
        id, account_id, kit_code, qty, tier_label, unit_price_irr, prepayment_pct, tax_pct, total_irr, status, converted_order_id, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insQuote.run('QT-501', 'ACC-SHAKIBAEI', 'KIT-AUTOCLAVE-SIL2', 30, '20–49 pcs (-4% Volume Tier)', 69120000, 50, 0, 2073600000, 'SENT', null, 'Monib Mokhtari', now);
    insQuote.run('QT-502', 'ACC-TASHAKOR', 'KIT-LAMINAR-ISO5', 50, '50+ pcs (-8% Factory Tier)', 47840000, 50, 0, 2392000000, 'ACCEPTED', null, 'Faez Barghasa', now);
  }

  // Seed Phase 19: Advanced Industrial Production Management (MES Lots, Routing Steps, Andon Downtime & Yield Logs)
  const lotCount = (db.prepare('SELECT COUNT(*) AS count FROM production_lots').get() as { count: number }).count;
  if (lotCount === 0) {
    const insLot = db.prepare(`
      INSERT INTO production_lots (
        id, lot_code, kit_code, kit_name_fa, kit_name_en, order_ref, client_name,
        production_mode, priority, target_qty, completed_qty, scrapped_qty,
        planned_start_at, planned_end_at, actual_start_at, actual_end_at,
        status, bom_ready, notes, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insLot.run(
      'LOT-01', 'LOT-1405-001', 'KIT-LAMINAR-ISO5', 'کیت کنترلر هود لامینار ISO-5', 'ISO-5 Laminar Flow Hood Controller',
      'ORD-904', 'Tashakor Lab Systems', 'MTO_VIP', 'VIP_URGENT', 24, 18, 1,
      daysFromNow(-2), daysFromNow(1), daysFromNow(-2), null,
      'IN_PROGRESS', 1, 'Option-B Vertical OLED + 75cm waterproof NTC probes', 'Faez Barghasa', now
    );
    insLot.run(
      'LOT-02', 'LOT-1405-002', 'KIT-FURNACE-40A', 'کیت کوره و آون صنعتی ۴۰ آمپر', '40A Industrial Oven & Furnace Controller',
      'BUF-MTS-100', 'Internal 100-Board Buffer', 'MTS_BUFFER', 'NORMAL', 40, 28, 1,
      daysFromNow(-3), daysFromNow(2), daysFromNow(-3), null,
      'IN_PROGRESS', 1, 'Monthly rolling sub-assembly buffer replenishment', 'Monib Mokhtari', now
    );
    insLot.run(
      'LOT-03', 'LOT-1405-003', 'KIT-AUTOCLAVE-SIL2', 'کیت کنترلر اتوکلاو پزشکی SIL-2', 'SIL-2 Medical Autoclave Controller',
      'ORD-905', 'Shakibaei Industrial', 'MTO_VIP', 'RUSH', 18, 0, 0,
      now, daysFromNow(4), null, null,
      'PLANNED', 1, 'Requires SIL-2 pressure interlock verification on Karen bench', 'Faez Barghasa', now
    );
    insLot.run(
      'LOT-04', 'LOT-1405-004', 'KIT-CENTRIFUGE-PRO', 'کیت کنترلر سانتریفیوژ آزمایشگاهی Pro', 'Lab Centrifuge Pro Controller',
      'ORD-907', 'Kermani Medical', 'MTO_VIP', 'NORMAL', 15, 15, 0,
      daysFromNow(-6), daysFromNow(-2), daysFromNow(-6), daysFromNow(-2),
      'COMPLETED', 1, '100% first-pass yield; dispatched via Tipax', 'Monib Mokhtari', now
    );

    const insStep = db.prepare(`
      INSERT INTO production_routing_steps (
        id, lot_id, seq_order, station_code, station_name_fa, station_name_en,
        assigned_operator, planned_minutes, actual_minutes, qty_in, qty_good, qty_rework, qty_scrap,
        status, started_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // LOT-01 (Tashakor 24 boards — currently at 1500V Hipot & Calibration)
    insStep.run('STP-01-1', 'LOT-01', 1, 'WS-PICK-PLACE', 'مونتاژ SMD و چیپ‌گذاری', 'SMD Pick & Place', 'Fatemeh', 180, 165, 24, 24, 0, 0, 'DONE', daysFromNow(-2), daysFromNow(-2));
    insStep.run('STP-01-2', 'LOT-01', 2, 'WS-SOLDER-POT', 'وان قلع ۲۶۵°C و عایق میکا BT139', '265°C Solder Pot & BT139 Mica', 'Karen', 120, 130, 24, 23, 1, 0, 'DONE', daysFromNow(-1), daysFromNow(-1));
    insStep.run('STP-01-3', 'LOT-01', 3, 'WS-SENSOR-PREP', 'ساخت و رزین‌ریزی پراب NTC / Hall', 'NTC 75cm & Hall Sensor Potting', 'Marjan', 150, 142, 24, 24, 0, 0, 'DONE', daysFromNow(-1), daysFromNow(-1));
    insStep.run('STP-01-4', 'LOT-01', 4, 'WS-HIPOT-CAL', 'تست ۱۵۰۰ ولت Hipot و کالیبراسیون ۳۷°/۱۰۰°', '1500V Hipot & 37°/100°C Calibration', 'Karen', 160, 118, 24, 18, 1, 1, 'ACTIVE', now, null);
    insStep.run('STP-01-5', 'LOT-01', 5, 'WS-FINAL-PACK', 'بسته‌بندی ESD و الصاق برچسب بچ', 'ESD Final Pack & Batch QA', 'Monib Mokhtari', 60, 0, 18, 0, 0, 0, 'PENDING', null, null);

    // LOT-02 (MTS Buffer 40 boards — currently at Solder Pot)
    insStep.run('STP-02-1', 'LOT-02', 1, 'WS-PICK-PLACE', 'مونتاژ SMD و چیپ‌گذاری', 'SMD Pick & Place', 'Fatemeh', 260, 245, 40, 40, 0, 0, 'DONE', daysFromNow(-3), daysFromNow(-2));
    insStep.run('STP-02-2', 'LOT-02', 2, 'WS-SOLDER-POT', 'وان قلع ۲۶۵°C و عایق میکا BT139', '265°C Solder Pot & BT139 Mica', 'Karen', 200, 155, 40, 28, 1, 1, 'ACTIVE', daysFromNow(-1), null);
    insStep.run('STP-02-3', 'LOT-02', 3, 'WS-SENSOR-PREP', 'ساخت و رزین‌ریزی پراب NTC / Hall', 'NTC 75cm & Hall Sensor Potting', 'Marjan', 220, 0, 0, 0, 0, 0, 'PENDING', null, null);
    insStep.run('STP-02-4', 'LOT-02', 4, 'WS-HIPOT-CAL', 'تست ۱۵۰۰ ولت Hipot و کالیبراسیون ۳۷°/۱۰۰°', '1500V Hipot & 37°/100°C Calibration', 'Karen', 240, 0, 0, 0, 0, 0, 'PENDING', null, null);
    insStep.run('STP-02-5', 'LOT-02', 5, 'WS-FINAL-PACK', 'بسته‌بندی ESD و الصاق برچسب بچ', 'ESD Final Pack & Batch QA', 'Monib Mokhtari', 90, 0, 0, 0, 0, 0, 'PENDING', null, null);

    // LOT-03 (Shakibaei 18 boards — PLANNED)
    insStep.run('STP-03-1', 'LOT-03', 1, 'WS-PICK-PLACE', 'مونتاژ SMD و چیپ‌گذاری', 'SMD Pick & Place', 'Fatemeh', 140, 0, 18, 0, 0, 0, 'PENDING', null, null);
    insStep.run('STP-03-2', 'LOT-03', 2, 'WS-SOLDER-POT', 'وان قلع ۲۶۵°C و عایق میکا BT139', '265°C Solder Pot & BT139 Mica', 'Karen', 110, 0, 0, 0, 0, 0, 'PENDING', null, null);
    insStep.run('STP-03-3', 'LOT-03', 3, 'WS-SENSOR-PREP', 'ساخت و رزین‌ریزی پراب NTC / Hall', 'NTC 75cm & Hall Sensor Potting', 'Marjan', 120, 0, 0, 0, 0, 0, 'PENDING', null, null);
    insStep.run('STP-03-4', 'LOT-03', 4, 'WS-HIPOT-CAL', 'تست ۱۵۰۰ ولت Hipot و کالیبراسیون ۳۷°/۱۰۰°', '1500V Hipot & 37°/100°C Calibration', 'Karen', 150, 0, 0, 0, 0, 0, 'PENDING', null, null);
    insStep.run('STP-03-5', 'LOT-03', 5, 'WS-FINAL-PACK', 'بسته‌بندی ESD و الصاق برچسب بچ', 'ESD Final Pack & Batch QA', 'Monib Mokhtari', 50, 0, 0, 0, 0, 0, 'PENDING', null, null);

    // LOT-04 (Completed Kermani 15 boards)
    insStep.run('STP-04-1', 'LOT-04', 1, 'WS-PICK-PLACE', 'مونتاژ SMD و چیپ‌گذاری', 'SMD Pick & Place', 'Fatemeh', 110, 102, 15, 15, 0, 0, 'DONE', daysFromNow(-6), daysFromNow(-5));
    insStep.run('STP-04-2', 'LOT-04', 2, 'WS-SOLDER-POT', 'وان قلع ۲۶۵°C و عایق میکا BT139', '265°C Solder Pot & BT139 Mica', 'Karen', 85, 80, 15, 15, 0, 0, 'DONE', daysFromNow(-5), daysFromNow(-4));
    insStep.run('STP-04-3', 'LOT-04', 3, 'WS-SENSOR-PREP', 'ساخت و رزین‌ریزی پراب NTC / Hall', 'NTC 75cm & Hall Sensor Potting', 'Marjan', 90, 88, 15, 15, 0, 0, 'DONE', daysFromNow(-4), daysFromNow(-3));
    insStep.run('STP-04-4', 'LOT-04', 4, 'WS-HIPOT-CAL', 'تست ۱۵۰۰ ولت Hipot و کالیبراسیون ۳۷°/۱۰۰°', '1500V Hipot & 37°/100°C Calibration', 'Karen', 100, 96, 15, 15, 0, 0, 'DONE', daysFromNow(-3), daysFromNow(-2));
    insStep.run('STP-04-5', 'LOT-04', 5, 'WS-FINAL-PACK', 'بسته‌بندی ESD و الصاق برچسب بچ', 'ESD Final Pack & Batch QA', 'Monib Mokhtari', 40, 35, 15, 15, 0, 0, 'DONE', daysFromNow(-2), daysFromNow(-2));

    const insDown = db.prepare(`
      INSERT INTO production_downtime_logs (
        id, station_code, lot_code, reason_category, severity, duration_minutes,
        notes, resolved, reported_by, resolved_by, created_at, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insDown.run(
      'AND-101', 'WS-SOLDER-POT', 'LOT-1405-002', 'SOLDER_POT_TEMP', 'MAJOR', 25,
      'Solder bath drifted to 256°C after dross skim — PID re-stabilized to 265°C.', 1,
      'Karen', 'Faez Barghasa', daysFromNow(-1), daysFromNow(-1)
    );
    insDown.run(
      'AND-102', 'WS-HIPOT-CAL', 'LOT-1405-001', 'JIG_FAILURE', 'MAJOR', 18,
      'Pogo-pin #4 on USB Test-Jig fixture showing intermittent 100°C reference contact — needs replacement pin.', 0,
      'Karen', null, now, null
    );

    const insYield = db.prepare(`
      INSERT INTO production_yield_logs (id, lot_id, station_code, inspected_qty, passed_first_pass_qty, defect_category, logged_by, logged_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insYield.run('YLD-01', 'LOT-01', 'WS-SOLDER-POT', 24, 23, 'Cold Solder', 'Karen', daysFromNow(-1));
    insYield.run('YLD-02', 'LOT-01', 'WS-HIPOT-CAL', 20, 18, 'BT139 Mica Leakage', 'Karen', now);
    insYield.run('YLD-03', 'LOT-02', 'WS-SOLDER-POT', 30, 28, 'Solder Bridge', 'Karen', daysFromNow(-1));
    insYield.run('YLD-04', 'LOT-04', 'WS-HIPOT-CAL', 15, 15, null, 'Karen', daysFromNow(-2));
  }
}

export function seedMasterEnterpriseData() {
  seedInitialData();
}

seedInitialData();

