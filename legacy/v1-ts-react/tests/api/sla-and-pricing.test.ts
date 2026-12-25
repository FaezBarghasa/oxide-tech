import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Run integration suite against an isolated in-memory SurrealDB instance
process.env.SURREALDB_URL = 'mem://';

const {
  db,
  getSurrealEngineStatus,
  getSystemSettingBool,
  initSurrealPersistence,
  postBalancedJournalEntry,
  seedMasterEnterpriseData,
  shutdownDatabase,
  syncAllTablesToSurreal,
} = await import('../../server/db.ts');
const { runHourlyMaintenanceCycle } = await import('../../server/jobs/slaWorker.ts');

test.before(async () => {
  await initSurrealPersistence();
});

test.after(async () => {
  await shutdownDatabase();
});

test('SurrealDB Multi-Model Engine & Schema v8 with 7 VIP OEM clients, GL 4300, and Zero-Hardcode Settings (SMS OFF by default)', async () => {
  seedMasterEnterpriseData();
  await syncAllTablesToSurreal();
  const status = await getSurrealEngineStatus();
  assert.equal(status.engine, 'surrealdb');
  assert.equal(status.connected, true);
  assert.equal(status.liveQueryActive, true, 'SurrealDB Live Query Pub/Sub must be active');
  assert.ok(status.tableCount >= 20, `Expected >= 20 SurrealDB tables, got ${status.tableCount}`);

  const ver = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  assert.equal(ver, 8);

  const vipCount = (
    db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'vip_client'").get() as { c: number }
  ).c;
  assert.ok(vipCount >= 7, `Expected at least 7 VIP OEM clients, got ${vipCount}`);

  const gl4300 = db.prepare("SELECT code FROM accounts WHERE code = '4300'").get();
  assert.ok(gl4300, 'GL Account 4300 Procurement Profit Margin must exist');

  // Zero-Hardcode Policy: SMS OTP verification must default to false (non-blocking)
  assert.equal(getSystemSettingBool('require_sms_verification', true), false);
  assert.equal(getSystemSettingBool('allow_webauthn_biometrics', false), true);
});

test('Double-Entry Accounting enforces strict SUM(debit) === SUM(credit) and Fiscal Period Lock', () => {
  assert.throws(() => {
    postBalancedJournalEntry({
      voucherType: 'TEST',
      memo: 'Unbalanced voucher must reject',
      createdBy: 'QA Test',
      lines: [
        { accountCode: '1010', debitIrr: 1000000, creditIrr: 0 },
        { accountCode: '4010', debitIrr: 0, creditIrr: 900000 },
      ],
    });
  }, /UNBALANCED_JOURNAL/);

  const jeId = postBalancedJournalEntry({
    voucherType: 'PROCUREMENT_MARGIN',
    referenceNo: 'QA-4300',
    memo: 'Balanced Rule #1 Procurement Profit Margin',
    createdBy: 'QA Test',
    lines: [
      { accountCode: '1100', debitIrr: 5000000, creditIrr: 0 },
      { accountCode: '4300', debitIrr: 0, creditIrr: 5000000 },
    ],
  });
  assert.ok(jeId.startsWith('JE-'));

  // Lock fiscal period 2025-01 and verify backdated entries are blocked
  db.prepare(
    `INSERT OR REPLACE INTO fiscal_period_locks (period_key, label_fa, label_en, locked_by, locked_at)
     VALUES ('2025-01', 'دوره قفل‌شده', 'Locked Month', 'QA Admin', ?)`
  ).run(new Date().toISOString());

  assert.throws(() => {
    postBalancedJournalEntry({
      voucherType: 'BACKDATED_TEST',
      memo: 'Should be rejected inside locked fiscal period',
      createdBy: 'QA Test',
      postingDate: '2025-01-15T10:00:00.000Z',
      lines: [
        { accountCode: '1010', debitIrr: 100000, creditIrr: 0 },
        { accountCode: '4010', debitIrr: 0, creditIrr: 100000 },
      ],
    });
  }, /FISCAL_PERIOD_LOCKED/);

  const totals = db
    .prepare('SELECT SUM(debit_irr) AS d, SUM(credit_irr) AS c FROM journal_lines')
    .get() as { d: number; c: number };
  assert.equal(totals.d, totals.c, 'General ledger must remain strictly balanced');
});

test('Hourly SLA Worker enforces Deposit Auto-Cancel, Store Credit, Calibration, Sayadi Check 3-Day & CRM Sample To-Dos', () => {
  const report = runHourlyMaintenanceCycle('QA Worker');
  // Seeded ORD-906 expired deposit; ORD-905 expired delivery hold; EQ-03 overdue; CHK-401 due in 2d; SMP-102 overdue
  assert.ok(report.cancelledUnpaidDeposits >= 1, 'ORD-906 should auto-cancel after unpaid deposit SLA');
  assert.ok(report.convertedToStoreCredit >= 1, 'ORD-905 should convert deposit to VIP Store Credit');
  assert.ok(report.calibrationRemindersInjected >= 1, 'Overdue thermal bath should inject To-Do');
  assert.ok(report.sayadiCheckRemindersInjected >= 1, 'Sayadi check maturing within 3 days should inject To-Do');
  assert.ok(report.crmSampleRemindersInjected >= 1, 'Overdue engineering sample should inject To-Do');

  const ord906 = db.prepare("SELECT sla_state FROM production_orders WHERE id = 'ORD-906'").get() as {
    sla_state: string;
  };
  assert.equal(ord906.sla_state, 'CANCELLED_UNPAID');

  const ord905 = db
    .prepare("SELECT sla_state, store_credit_irr FROM production_orders WHERE id = 'ORD-905'")
    .get() as { sla_state: string; store_credit_irr: number };
  assert.equal(ord905.sla_state, 'CANCELLED_TO_CREDIT');
  assert.ok(ord905.store_credit_irr > 0, 'Store credit must equal converted deposit');
});

test('Schema v8 Production MES seeds 5-stage routing lots, Andon downtime alerts, and First-Pass Yield logs', () => {
  const lotCount = (
    db.prepare('SELECT COUNT(*) AS c FROM production_lots').get() as { c: number }
  ).c;
  assert.ok(lotCount >= 4, `Expected at least 4 seeded MES production lots, got ${lotCount}`);

  const routingCount = (
    db.prepare('SELECT COUNT(*) AS c FROM production_routing_steps').get() as { c: number }
  ).c;
  assert.ok(
    routingCount >= 20,
    `Expected at least 20 5-stage routing steps across seeded lots, got ${routingCount}`
  );

  const openAndon = (
    db.prepare('SELECT COUNT(*) AS c FROM production_downtime_logs WHERE resolved = 0').get() as {
      c: number;
    }
  ).c;
  assert.ok(openAndon >= 1, 'Expected at least 1 open seeded Andon alert');

  const yieldCount = (
    db.prepare('SELECT COUNT(*) AS c FROM production_yield_logs').get() as { c: number }
  ).c;
  assert.ok(yieldCount >= 4, `Expected at least 4 First-Pass Yield logs, got ${yieldCount}`);
});

test('Real-time Hardware Power & Thermal Telemetry hydrates SQLite nodes and responds to load-step commands', async () => {
  const { getHardwareTelemetrySnapshot, applyHardwareLoadStep, syncIotPingIntoTelemetry } =
    await import('../../server/hardwareTelemetry.ts');

  const snap = getHardwareTelemetrySnapshot();
  assert.ok(snap.nodes.length >= 4, 'Expected at least 4 hardware telemetry controllers');
  assert.ok(snap.history.length >= 20, 'Expected rolling history ring buffer to be pre-seeded');

  const lastSeq = snap.history[snap.history.length - 1].seq;
  const step = applyHardwareLoadStep({
    nodeId: 'autoclave',
    setpointTempC: 134.0,
    pulseDutyBoostPct: 16,
  });
  assert.equal(step.ok, true);
  assert.ok(step.frame && step.frame.seq > lastSeq, 'Load step must emit a newer monotonic seq frame');
  assert.equal(step.frame?.nodes.autoclave.setpointTempC, 134.0);
  assert.ok(step.frame!.totalPowerW > 0, 'Total aggregate bus power draw must be positive');

  // Verify IoT ping exceeding thermal ceiling flags CRITICAL status
  syncIotPingIntoTelemetry({
    deviceUid: 'OX-FRN-40A-011',
    chamberTempC: 181.2,
    setpointTempC: 180.0,
    heatsinkTempC: 74.5,
  });
  const afterPing = getHardwareTelemetrySnapshot();
  const latestFurnace = afterPing.history[afterPing.history.length - 1].nodes.furnace;
  assert.equal(latestFurnace.status, 'CRITICAL');
});

