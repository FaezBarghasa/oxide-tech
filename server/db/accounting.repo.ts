import crypto from 'node:crypto';
import { db, runInTransaction } from './connection.ts';

export function isFiscalPeriodLocked(isoDate: string): boolean {
  const periodKey = isoDate.slice(0, 7); // YYYY-MM
  const found = db
    .prepare('SELECT period_key FROM fiscal_period_locks WHERE period_key = ?')
    .get(periodKey);
  return Boolean(found);
}

/**
 * Atomic Double-Entry Journal Helper (Enforces SUM(debit) === SUM(credit) + Fiscal Period Lock).
 * Wrapped in an atomic transaction so header and all lines commit or rollback together.
 */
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

  const jeId = `JE-${Date.now().toString().slice(-6)}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const postingDate = params.postingDate || new Date().toISOString();
  if (isFiscalPeriodLocked(postingDate)) {
    throw new Error(`FISCAL_PERIOD_LOCKED: ${postingDate.slice(0, 7)}`);
  }

  return runInTransaction(() => {
    db.prepare(
      `INSERT INTO journal_entries (id, posting_date, voucher_type, reference_no, memo, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      jeId,
      postingDate,
      params.voucherType,
      params.referenceNo ?? null,
      params.memo,
      params.createdBy
    );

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
  });
}
