import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AccountStatus, AuditLogEntry, UserAccount, UserRole } from '../src/types/auth.ts';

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

db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');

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
    PRAGMA user_version = 2;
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
    severity TEXT NOT NULL CHECK(severity IN ('info','warning','critical'))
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

  CREATE TABLE IF NOT EXISTS stores_parts (
    part_code TEXT PRIMARY KEY,
    comment TEXT NOT NULL,
    footprint TEXT NOT NULL,
    stock_qty INTEGER NOT NULL,
    safety_threshold INTEGER NOT NULL,
    recommended_pack_qty INTEGER NOT NULL CHECK(recommended_pack_qty BETWEEN 100 AND 500),
    unit_price_toman INTEGER NOT NULL,
    scrap_pct REAL NOT NULL DEFAULT 2.5,
    substitute_part_code TEXT,
    updated_at TEXT NOT NULL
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

  CREATE TABLE IF NOT EXISTS production_orders (
    id TEXT PRIMARY KEY,
    client_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    kit_id TEXT NOT NULL REFERENCES kits(id) ON DELETE CASCADE,
    qty INTEGER NOT NULL,
    is_custom_board INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL CHECK(mode IN ('MTS_BUFFER','MTO_CASCADE')),
    scrap_allowance_pct REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rma_repairs (
    id TEXT PRIMARY KEY,
    kit_name_fa TEXT NOT NULL,
    kit_name_en TEXT NOT NULL,
    client_name TEXT NOT NULL,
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
`);

export interface UserRow {
  id: string;
  full_name_fa: string;
  full_name_en: string;
  email: string;
  password_hash: string | null;
  role: UserRole;
  department_fa: string;
  department_en: string;
  employee_code: string;
  phone: string | null;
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

  return {
    id: row.id,
    fullNameFa: row.full_name_fa,
    fullNameEn: row.full_name_en,
    email: row.email,
    role: row.role,
    departmentFa: row.department_fa,
    departmentEn: row.department_en,
    employeeCode: row.employee_code,
    phone: row.phone ?? undefined,
    status: row.status,
    hasPassword: Boolean(row.password_hash),
    passkeyCount: credCount,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? undefined,
  };
}

export function insertAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
  const record: AuditLogEntry = {
    ...entry,
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, action_fa, action_en, target, severity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    record.id,
    record.timestamp,
    record.actorName,
    record.actorRole,
    record.actionFa,
    record.actionEn,
    record.target,
    record.severity
  );

  return record;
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
  const userCount = (db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }).count;
  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (
        id, full_name_fa, full_name_en, email, password_hash,
        role, department_fa, department_en, employee_code, phone, status, created_at, last_login_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 'active', ?, NULL)
    `);

    const seedUsers: Array<[string, string, string, string, UserRole, string, string, string, string | null, string]> = [
      ['usr-fateh-01', 'فاتح برق‌آسا', 'Fateh Barghasa', 'fateh@oxide-tech.com', 'super_admin', 'مدیریت کل و قیمت‌گذاری CRC', 'Executive Super Admin & Master Pricing', 'OX-000', '+98 912 0000 001', '2026-01-01T08:00:00Z'],
      ['usr-faez-01', 'فائز برق‌آسا', 'Faez Barghasa', 'faez@oxide-tech.com', 'operations', 'عملیات فنی، فریمور و BOM آلتیوم', 'CTO & Technical Operations', 'OX-OP1', '+98 935 5085 393', '2026-01-05T08:00:00Z'],
      ['usr-monib-01', 'منیب مختاری', 'Monib Mokhtari', 'monib@oxide-tech.com', 'operations', 'عملیات سخت‌افزار، انبار و خرید قطعات', 'Hardware Operations & Stores', 'OX-OP2', '+98 912 3069 848', '2026-01-05T08:15:00Z'],
      ['usr-karen-01', 'کارن', 'Karen', 'karen@oxide-tech.com', 'worker', 'خط مونتاژ و لحیم‌کاری بردها', 'Assembly & Soldering Line', 'OX-W01', '+98 919 1110 101', '2026-02-01T08:00:00Z'],
      ['usr-fatemeh-01', 'فاطمه', 'Fatemeh', 'fatemeh@oxide-tech.com', 'worker', 'خط SMT و بازرسی کیفیت', 'SMT Assembly & QA Inspection', 'OX-W02', '+98 919 2220 202', '2026-02-01T08:10:00Z'],
      ['usr-marjan-01', 'مرجان', 'Marjan', 'marjan@oxide-tech.com', 'worker', 'فلش فریمور Rust و تست پایداری', 'Firmware Flash & Burn-In QA', 'OX-W03', '+98 919 3330 303', '2026-02-01T08:20:00Z'],
      ['usr-maryam-01', 'مریم کاظمی', 'Maryam Kazemi', 'finance@oxide-tech.com', 'accountant', 'واحد مالی و صدور فاکتورهای OEM', 'Finance & Billing Ledger', 'OX-FIN', '+98 912 4401 218', '2026-02-04T09:00:00Z'],
      ['usr-client-01', 'دکتر سعید نوری (آزمایشگاه پارس‌مد)', 'Dr. Saeed Nouri (ParsMed VIP OEM)', 'client@parsmed-lab.ir', 'vip_client', 'مشتری ویژه تجهیزات پزشکی و آزمایشگاهی', 'VIP OEM Cleanroom & Medical', 'VIP-108', '+98 912 7105 662', '2026-05-11T11:00:00Z'],
      ['usr-visitor-01', 'کاربر مهمان', 'Guest Visitor', 'visitor@oxide-tech.com', 'visitor', 'بازدیدکننده ارزیابی عمومی', 'Public Evaluation Access', 'GS-000', null, '2026-06-01T00:00:00Z'],
    ];

    for (const u of seedUsers) {
      insertUser.run(...u);
    }

    const insertMetric = db.prepare(`
      INSERT INTO worker_metrics (worker_id, piecework_units, piecework_earned_toman, open_advance_toman, strikes, last_qa_note)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertMetric.run('usr-karen-01', 142, 28400000, 4500000, 0, 'Zero cold-solder defects in Batch #WO-408');
    insertMetric.run('usr-fatemeh-01', 168, 33600000, 2000000, 1, '1 strike: J3 orientation mark on Pilot-04');
    insertMetric.run('usr-marjan-01', 129, 25800000, 6200000, 0, '100% pass rate on PT1000 HIL calibration');
  }

  const now = new Date().toISOString();

  const kitCount = (db.prepare('SELECT COUNT(*) AS count FROM kits').get() as { count: number }).count;
  if (kitCount === 0) {
    const insertKit = db.prepare(`
      INSERT INTO kits (id, code, name_fa, name_en, category, sub_assembly_stock, monthly_buffer_target, bom_revision, base_cost_toman, crc_margin_pct, approved_price_toman, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 100, ?, ?, ?, ?, ?)
    `);
    insertKit.run('kit-laminar-01', 'OX-LAM-05', 'برد کنترل هود لامینار ISO-5', 'ISO-5 Laminar Hood Controller Kit', 'control', 74, 'Rev 3.2', 8200000, 32, 12450000, now);
    insertKit.run('kit-mpc-03', 'OX-MPC-03', 'کنترلر حرارتی State-Space MPC', 'State-Space MPC Thermal Kit', 'thermal', 58, 'Rev 2.8', 9400000, 35, 14600000, now);
    insertKit.run('kit-autoclave-06', 'OX-AUT-06', 'کنترلر ایمنی اتوکلاو پزشکی SIL-2', 'Medical Autoclave SIL-2 Safety Kit', 'control', 32, 'Rev 4.1', 11500000, 38, 18250000, now);
    insertKit.run('kit-vision-07', 'OX-VIS-07', 'گره بینایی ماشین Edge Vision 6 TOPS', 'Edge AI Vision 6 TOPS Node Kit', 'edge', 19, 'Rev 1.9', 24800000, 30, 37100000, now);
  }

  const partsCount = (db.prepare('SELECT COUNT(*) AS count FROM stores_parts').get() as { count: number }).count;
  if (partsCount === 0) {
    const insertPart = db.prepare(`
      INSERT INTO stores_parts (part_code, comment, footprint, stock_qty, safety_threshold, recommended_pack_qty, unit_price_toman, scrap_pct, substitute_part_code, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPart.run('STM32F407VGT6', 'MCU ARM Cortex-M4 168MHz 1MB Flash', 'LQFP-100', 85, 100, 100, 485000, 1.5, null, now);
    insertPart.run('BT139-800', 'Triac 16A 800V Heater Switch', 'TO-220', 42, 120, 200, 38000, 3.0, 'BTA16-600BW', now);
    insertPart.run('BTA16-600BW', 'Snubberless Triac 16A 600V (Approved Sub)', 'TO-220AB', 340, 100, 200, 44000, 2.0, 'BT139-800', now);
    insertPart.run('PT1000-CLASS-A', 'High-Precision RTD Temperature Sensor', 'TH-2PIN', 165, 100, 100, 195000, 2.0, null, now);
    insertPart.run('0805-10K-1%', 'Resistor 10k Ohm 1% Thick Film', '0805', 1450, 500, 500, 1200, 5.0, null, now);
    insertPart.run('0805-100N-50V', 'MLCC Capacitor 100nF 50V X7R', '0805', 920, 500, 500, 1800, 5.0, null, now);
    insertPart.run('PC817C-OPTO', 'Optocoupler Zero-Cross Isolation', 'DIP-4 / SOP-4', 110, 150, 300, 14500, 2.5, null, now);
    insertPart.run('LM2596S-5.0', '3A Step-Down Voltage Regulator', 'TO-263-5', 220, 100, 200, 52000, 2.0, null, now);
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
    insertBomItem.run('bi-01', 'bom-rev-lam-32', 'STM32F407VGT6', 'U1', 'LQFP-100', 1, 'STM32F407VGT6');
    insertBomItem.run('bi-02', 'bom-rev-lam-32', 'BT139-800', 'Q1, Q2', 'TO-220', 2, 'BT139-800');
    insertBomItem.run('bi-03', 'bom-rev-lam-32', 'PC817C-OPTO', 'U2, U3', 'DIP-4 / SOP-4', 2, 'PC817C-OPTO');
    insertBomItem.run('bi-04', 'bom-rev-lam-32', '0805-10K-1%', 'R1-R8', '0805', 8, '0805-10K-1%');
    insertBomItem.run('bi-05', 'bom-rev-lam-32', '0805-100N-50V', 'C1-C12', '0805', 12, '0805-100N-50V');
    insertBomItem.run('bi-06', 'bom-rev-lam-32', 'LM2596S-5.0', 'U4', 'TO-263-5', 1, 'LM2596S-5.0');
  }

  // Trigger initial threshold alerts for parts already under safety threshold (STM32F407, BT139-800, PC817C)
  runThresholdPurchaseWorker();

  const poCount = (db.prepare('SELECT COUNT(*) AS count FROM production_orders').get() as { count: number }).count;
  if (poCount === 0) {
    const insertPo = db.prepare(`
      INSERT INTO production_orders (id, client_user_id, client_name, kit_id, qty, is_custom_board, mode, scrap_allowance_pct, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPo.run('ORD-904', 'usr-client-01', 'ParsMed Lab (VIP OEM)', 'kit-laminar-01', 24, 0, 'MTS_BUFFER', 0, 'Final Assembly Scheduled', '2026-12-13T10:00:00Z');
    insertPo.run('ORD-905', null, 'Arya Zist Medical', 'kit-autoclave-06', 40, 1, 'MTO_CASCADE', 3.0, 'Raw BOM Cascaded to Stores', '2026-12-14T07:20:00Z');
  }

  const rmaCount = (db.prepare('SELECT COUNT(*) AS count FROM rma_repairs').get() as { count: number }).count;
  if (rmaCount === 0) {
    const insertRma = db.prepare(`
      INSERT INTO rma_repairs (id, kit_name_fa, kit_name_en, client_name, is_warranty, revenue_toman, rework_cost_toman, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertRma.run('RMA-218', 'برد کنترل هود لامینار ISO-5', 'ISO-5 Laminar Hood Kit', 'Iran LabSystems', 0, 4200000, 1150000, 'repaired', '2026-12-10T11:00:00Z');
    insertRma.run('RMA-221', 'کنترلر اتوکلاو پزشکی SIL-2', 'Autoclave SIL-2 Safety Kit', 'ParsMed Lab', 1, 0, 1850000, 'open', '2026-12-12T15:00:00Z');
    insertRma.run('RMA-224', 'کنترلر حرارتی MPC', 'State-Space MPC Thermal Kit', 'Kaveh Steel Lab', 0, 6800000, 1900000, 'closed', '2026-12-13T09:30:00Z');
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
    insertWo.run('WO-408', 'برد کنترل هود لامینار STM32F407 (مونتاژ SMT)', 'Laminar Hood STM32F407 PCB (SMT Assembly)', 'کارن', 'Karen', 'in_progress', '24 Units', now);
    insertWo.run('WO-409', 'کنترلر اتوکلاو پزشکی SIL-2 (تست فشار ۴.۵ بار)', 'Medical Autoclave SIL-2 (4.5 Bar Burn-In)', 'فاطمه', 'Fatemeh', 'queued', '10 Units', now);
    insertWo.run('WO-405', 'کنترلر حرارتی State-Space MPC (فلش Rust و کالیبراسیون)', 'State-Space MPC Thermal (Rust Flash & Calibration)', 'مرجان', 'Marjan', 'qa_passed', '15 Units', now);
  }

  const invCount = (db.prepare('SELECT COUNT(*) AS count FROM invoices').get() as { count: number }).count;
  if (invCount === 0) {
    const insertInv = db.prepare(`
      INSERT INTO invoices (id, client_user_id, client_fa, client_en, project_fa, project_en, amount_irr, amount_usd, status, date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertInv.run('INV-2026-094', 'usr-client-01', 'آزمایشگاه پارس‌مد (VIP OEM)', 'ParsMed Lab VIP OEM', '۲۴ کیت هود لامینار ISO-5', '24x ISO-5 Laminar Hood Kits', '۲,۹۸۸,۰۰۰,۰۰۰ ریال', '$5,200', 'pending', '2026-12-13');
    insertInv.run('INV-2026-089', null, 'تجهیزات پزشکی آریا زیست', 'Arya Zist Medical', '۴۰ کیت ایمنی اتوکلاو SIL-2', '40x Autoclave SIL-2 Kits', '۷,۳۰۰,۰۰۰,۰۰۰ ریال', '$12,700', 'paid', '2026-12-04');
  }

  const auditCount = (db.prepare('SELECT COUNT(*) AS count FROM audit_logs').get() as { count: number }).count;
  if (auditCount === 0) {
    const insertAudit = db.prepare(`
      INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, action_fa, action_en, target, severity)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertAudit.run('aud-01', '2026-12-14T08:30:00Z', 'Fateh Barghasa', 'super_admin', 'فعال‌سازی هسته SQLite، وب‌آتن بیومتریک و موتور قیمت CRC', 'Initialized SQLite core, WebAuthn biometrics & CRC engine', 'system/sqlite-core', 'info');
    insertAudit.run('aud-02', '2026-12-14T07:45:00Z', 'Faez Barghasa', 'operations', 'ایمپورت فایل BOM آلتیوم Rev 3.2 برای کیت لامینار', 'Imported Altium BOM Rev 3.2 for Laminar Hood Kit', 'bom/kit-laminar-01', 'info');
    insertAudit.run('aud-03', '2026-12-13T16:20:00Z', 'Monib Mokhtari', 'operations', 'فعال‌شدن هشدار خرید بسته ۱۰۰تایی STM32F407VGT6', 'Triggered 100-pack purchase alert for STM32F407VGT6', 'stores/STM32F407VGT6', 'warning');
  }
}

seedInitialData();
