import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Run integration suite against an isolated temporary SQLite WAL database
const TEST_DB_REL = `data/test-oxide-${Date.now()}.db`;
process.env.SQLITE_DB_PATH = TEST_DB_REL;

const { db, postBalancedJournalEntry, seedMasterEnterpriseData } = await import('../../server/db.ts');
const { runHourlyMaintenanceCycle } = await import('../../server/jobs/slaWorker.ts');

test.after(() => {
  try {
    db.close();
  } catch {
    // ignore
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const p = path.resolve(process.cwd(), `${TEST_DB_REL}${suffix}`);
    if (fs.existsSync(p)) {
      fs.rmSync(p, { force: true });
    }
  }
});

test('SQLite WAL mode & Schema v6 with 7 VIP OEM clients and GL 4300 seeded', () => {
  seedMasterEnterpriseData();
  const mode = (db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode;
  assert.equal(mode.toLowerCase(), 'wal');

  const ver = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  assert.equal(ver, 6);

  const vipCount = (
    db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'vip_client'").get() as { c: number }
  ).c;
  assert.ok(vipCount >= 7, `Expected at least 7 VIP OEM clients, got ${vipCount}`);

  const gl4300 = db.prepare("SELECT code FROM accounts WHERE code = '4300'").get();
  assert.ok(gl4300, 'GL Account 4300 Procurement Profit Margin must exist');
});

test('Double-Entry Accounting enforces strict SUM(debit) === SUM(credit)', () => {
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

  const totals = db
    .prepare('SELECT SUM(debit_irr) AS d, SUM(credit_irr) AS c FROM journal_lines')
    .get() as { d: number; c: number };
  assert.equal(totals.d, totals.c, 'General ledger must remain strictly balanced');
});

test('Hourly SLA Worker enforces 5-day Deposit Auto-Cancel, 10-day Store Credit & Calibration To-Dos', () => {
  const report = runHourlyMaintenanceCycle('QA Worker');
  // Seeded ORD-906 has expired 5-day deposit; ORD-905 has expired 10-day delivery hold; EQ-03 is OVERDUE
  assert.ok(report.cancelledUnpaidDeposits >= 1, 'ORD-906 should auto-cancel after 5d unpaid');
  assert.ok(report.convertedToStoreCredit >= 1, 'ORD-905 should convert deposit to VIP Store Credit');
  assert.ok(report.calibrationRemindersInjected >= 1, 'Overdue thermal bath should inject To-Do');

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
