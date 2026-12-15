import { db, insertAuditLog, postBalancedJournalEntry, runThresholdPurchaseWorker } from '../db.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';

export interface MaintenanceCycleReport {
  cancelledUnpaidDeposits: number;
  convertedToStoreCredit: number;
  day4DepositWarnings: number;
  day8BalanceWarnings: number;
  lowStockAlertsCreated: number;
  calibrationRemindersInjected: number;
  sayadiCheckRemindersInjected: number;
  crmSampleRemindersInjected: number;
}

export function runHourlyMaintenanceCycle(actorName = 'Oxide SLA Worker'): MaintenanceCycleReport {
  const now = new Date();
  const nowIso = now.toISOString();
  const oneDayAheadIso = new Date(now.getTime() + 24 * 3600 * 1000).toISOString();
  const twoDaysAheadIso = new Date(now.getTime() + 48 * 3600 * 1000).toISOString();
  const threeDaysAheadIso = new Date(now.getTime() + 72 * 3600 * 1000).toISOString();

  let cancelledUnpaidDeposits = 0;
  let convertedToStoreCredit = 0;
  let day4DepositWarnings = 0;
  let day8BalanceWarnings = 0;

  // 1. Prepayment SLA enforcement -> Auto-cancel unpaid orders past deposit_due_at
  const expiredDeposits = db
    .prepare(
      `SELECT id, client_name, deposit_due_at FROM production_orders
       WHERE sla_state = 'AWAITING_DEPOSIT' AND deposit_paid = 0
         AND deposit_due_at IS NOT NULL AND deposit_due_at < ?`
    )
    .all(nowIso) as unknown as Array<{ id: string; client_name: string; deposit_due_at: string }>;

  for (const ord of expiredDeposits) {
    db.prepare(
      `UPDATE production_orders
       SET sla_state = 'CANCELLED_UNPAID', status = 'Auto-Cancelled: Prepayment SLA Expired'
       WHERE id = ?`
    ).run(ord.id);
    insertAuditLog({
      actorName,
      actorRole: 'operations',
      actionFa: `لغو خودکار سفارش ${ord.id} (عدم واریز پیش‌پرداخت در مهلت مقرر)`,
      actionEn: `Auto-cancelled ${ord.id} (prepayment SLA expired)`,
      target: ord.id,
      severity: 'warning',
    });
    oxideEventBus.emit('order:sla_enforced', { entityId: ord.id, actor: actorName, summary: 'CANCELLED_UNPAID' });
    cancelledUnpaidDeposits++;
  }

  // 2. Day-4 Deposit Warning (within 24h of expiry) -> Queue Omnichannel Alert once
  const soonDeposits = db
    .prepare(
      `SELECT id, client_name, deposit_due_at FROM production_orders
       WHERE sla_state = 'AWAITING_DEPOSIT' AND deposit_paid = 0
         AND deposit_due_at IS NOT NULL AND deposit_due_at >= ? AND deposit_due_at <= ?`
    )
    .all(nowIso, oneDayAheadIso) as unknown as Array<{ id: string; client_name: string }>;

  for (const ord of soonDeposits) {
    const alreadySent = db
      .prepare(
        `SELECT id FROM comms_notifications WHERE ref_entity_id = ? AND event_type = 'DAY4_DEPOSIT_WARNING' LIMIT 1`
      )
      .get(ord.id);
    if (!alreadySent) {
      db.prepare(
        `INSERT INTO comms_notifications (
          id, channel, event_type, recipient, ref_entity_type, ref_entity_id,
          message_fa, message_en, delivery_status, provider_note, created_by, created_at
        ) VALUES (?, 'SMS', 'DAY4_DEPOSIT_WARNING', ?, 'SALES_ORDER', ?, ?, ?, 'SANDBOX', 'Auto-queued by hourly SLA worker', ?, ?)`
      ).run(
        `MSG-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
        ord.client_name,
        ord.id,
        `یادآوری پیش‌پرداخت: مهلت واریز پیش‌پرداخت سفارش ${ord.id} کمتر از ۲۴ ساعت دیگر به پایان می‌رسد.`,
        `Deposit Warning: Prepayment deadline for order ${ord.id} expires in <24h.`,
        actorName,
        nowIso
      );
      day4DepositWarnings++;
    }
  }

  // 3. Delivery Hold SLA -> Auto-cancel & convert deposit into VIP Store Credit (GL 2010)
  const expiredHolds = db
    .prepare(
      `SELECT id, client_name, total_irr, prepayment_pct FROM production_orders
       WHERE sla_state = 'DELIVERY_HOLD' AND balance_paid = 0
         AND hold_expires_at IS NOT NULL AND hold_expires_at < ?`
    )
    .all(nowIso) as unknown as Array<{
    id: string;
    client_name: string;
    total_irr: number;
    prepayment_pct: number;
  }>;

  for (const ord of expiredHolds) {
    const depositCredit = Math.round((ord.total_irr * ord.prepayment_pct) / 100);
    db.prepare(
      `UPDATE production_orders
       SET sla_state = 'CANCELLED_TO_CREDIT', store_credit_irr = ?,
           status = 'Cancelled after Delivery Hold — Deposit converted to VIP Store Credit'
       WHERE id = ?`
    ).run(depositCredit, ord.id);

    if (depositCredit > 0) {
      postBalancedJournalEntry({
        voucherType: 'STORE_CREDIT',
        referenceNo: ord.id,
        memo: `Delivery Hold Expired -> Deposit converted to VIP Store Credit (${ord.client_name})`,
        createdBy: actorName,
        lines: [
          { accountCode: '2010', partyType: 'VIP_CLIENT', partyId: ord.client_name, debitIrr: depositCredit, creditIrr: 0 },
          { accountCode: '2010', partyType: 'VIP_CLIENT', partyId: `${ord.client_name} (CREDIT)`, debitIrr: 0, creditIrr: depositCredit },
        ],
      });
    }
    oxideEventBus.emit('order:sla_enforced', { entityId: ord.id, actor: actorName, summary: 'CANCELLED_TO_CREDIT' });
    convertedToStoreCredit++;
  }

  // 4. Day-8 Balance Reminder (within 48h of delivery hold expiry)
  const soonHolds = db
    .prepare(
      `SELECT id, client_name FROM production_orders
       WHERE sla_state = 'DELIVERY_HOLD' AND balance_paid = 0
         AND hold_expires_at IS NOT NULL AND hold_expires_at >= ? AND hold_expires_at <= ?`
    )
    .all(nowIso, twoDaysAheadIso) as unknown as Array<{ id: string; client_name: string }>;

  for (const ord of soonHolds) {
    const alreadySent = db
      .prepare(
        `SELECT id FROM comms_notifications WHERE ref_entity_id = ? AND event_type = 'DAY8_BALANCE_REMINDER' LIMIT 1`
      )
      .get(ord.id);
    if (!alreadySent) {
      db.prepare(
        `INSERT INTO comms_notifications (
          id, channel, event_type, recipient, ref_entity_type, ref_entity_id,
          message_fa, message_en, delivery_status, provider_note, created_by, created_at
        ) VALUES (?, 'SMS', 'DAY8_BALANCE_REMINDER', ?, 'SALES_ORDER', ?, ?, ?, 'SANDBOX', 'Auto-queued by hourly SLA worker', ?, ?)`
      ).run(
        `MSG-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
        ord.client_name,
        ord.id,
        `یادآوری تسویه: جهت آزادسازی ارسال سفارش ${ord.id} لطفاً مانده فاکتور را تسویه فرمایید.`,
        `Balance Reminder: Settle final balance for order ${ord.id} within 48h before store-credit conversion.`,
        actorName,
        nowIso
      );
      day8BalanceWarnings++;
    }
  }

  // 5. Low-Stock 100-500 Pack Purchase Alert Sweep
  const lowStockAlertsCreated = runThresholdPurchaseWorker();

  // 6. Equipment Calibration Due/Overdue -> Auto-inject To-Do for owner (Karen / Faez)
  const dueEquip = db
    .prepare(
      `SELECT id, asset_code, name_en, owner_user_id, next_due_at FROM equipment_calibrations
       WHERE next_due_at <= ?`
    )
    .all(new Date(now.getTime() + 7 * 86400000).toISOString()) as unknown as Array<{
    id: string;
    asset_code: string;
    name_en: string;
    owner_user_id: string;
    next_due_at: string;
  }>;

  let calibrationRemindersInjected = 0;
  for (const eq of dueEquip) {
    const nextStatus = eq.next_due_at < nowIso ? 'OVERDUE' : 'DUE_SOON';
    db.prepare('UPDATE equipment_calibrations SET status = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      nowIso,
      eq.id
    );
    const existingTodo = db
      .prepare(
        `SELECT id FROM todos WHERE source_type = 'CALIBRATION' AND source_ref_id = ? AND status != 'DONE' LIMIT 1`
      )
      .get(eq.asset_code);
    if (!existingTodo) {
      db.prepare(
        `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
         VALUES (?, ?, ?, ?, 'CALIBRATION', ?, ?, 'TODO', ?, ?)`
      ).run(
        `TD-CAL-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
        eq.owner_user_id,
        `Calibrate ${eq.asset_code}: ${eq.name_en}`,
        `Equipment calibration ${nextStatus} (due ${eq.next_due_at.slice(0, 10)})`,
        eq.asset_code,
        nextStatus === 'OVERDUE' ? 'URGENT' : 'HIGH',
        eq.next_due_at,
        nowIso
      );
      calibrationRemindersInjected++;
    }
  }

  // 7. Accounting v2: Sayadi Post-Dated Check 3-Day Maturity Alert -> Auto-inject To-Do for Fateh
  const maturingChecks = db
    .prepare(
      `SELECT id, direction, sayadi_id, bank_name, party_name, amount_irr, due_date
       FROM sayadi_checks
       WHERE status IN ('IN_SAFE', 'DEPOSITED') AND due_date <= ?`
    )
    .all(threeDaysAheadIso) as unknown as Array<{
    id: string;
    direction: string;
    sayadi_id: string;
    bank_name: string;
    party_name: string;
    amount_irr: number;
    due_date: string;
  }>;

  let sayadiCheckRemindersInjected = 0;
  for (const chk of maturingChecks) {
    const existing = db
      .prepare(
        `SELECT id FROM todos WHERE source_type = 'SAYADI_CHECK' AND source_ref_id = ? AND status != 'DONE' LIMIT 1`
      )
      .get(chk.id);
    if (!existing) {
      const isOverdue = chk.due_date < nowIso;
      db.prepare(
        `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
         VALUES (?, 'usr-fateh-01', ?, ?, 'SAYADI_CHECK', ?, ?, 'TODO', ?, ?)`
      ).run(
        `TD-CHK-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
        `Sayadi Check ${chk.direction === 'RECEIVABLE' ? 'Deposit/Clear' : 'Fund Account'}: ${chk.party_name} (${chk.sayadi_id.slice(-6)})`,
        `${chk.bank_name} · ${Math.round(chk.amount_irr / 10).toLocaleString()} Toman due ${chk.due_date.slice(0, 10)}`,
        chk.id,
        isOverdue ? 'URGENT' : 'HIGH',
        chk.due_date,
        nowIso
      );
      sayadiCheckRemindersInjected++;
    }
  }

  // 8. CRM v2: Engineering Sample Follow-up SLA Sweep -> Auto-inject To-Do for Operations (Faez)
  const dueSamples = db
    .prepare(
      `SELECT s.id, s.kit_code, s.followup_due_at, a.company_en
       FROM crm_samples s
       JOIN crm_accounts a ON a.id = s.account_id
       WHERE s.status IN ('DISPATCHED', 'EVALUATING', 'FIRMWARE_TWEAK') AND s.followup_due_at <= ?`
    )
    .all(oneDayAheadIso) as unknown as Array<{
    id: string;
    kit_code: string;
    followup_due_at: string;
    company_en: string;
  }>;

  let crmSampleRemindersInjected = 0;
  for (const smp of dueSamples) {
    const existing = db
      .prepare(
        `SELECT id FROM todos WHERE source_type = 'CRM_SAMPLE' AND source_ref_id = ? AND status != 'DONE' LIMIT 1`
      )
      .get(smp.id);
    if (!existing) {
      db.prepare(
        `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
         VALUES (?, 'usr-faez-01', ?, ?, 'CRM_SAMPLE', ?, 'HIGH', 'TODO', ?, ?)`
      ).run(
        `TD-SMP-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
        `Follow up Engineering Sample ${smp.id} (${smp.company_en})`,
        `Kit ${smp.kit_code} sample evaluation follow-up SLA reached (${smp.followup_due_at.slice(0, 10)})`,
        smp.id,
        smp.followup_due_at,
        nowIso
      );
      crmSampleRemindersInjected++;
    }
  }

  return {
    cancelledUnpaidDeposits,
    convertedToStoreCredit,
    day4DepositWarnings,
    day8BalanceWarnings,
    lowStockAlertsCreated,
    calibrationRemindersInjected,
    sayadiCheckRemindersInjected,
    crmSampleRemindersInjected,
  };
}

let workerHandle: ReturnType<typeof setInterval> | null = null;

export function startSlaWorker(intervalMs = 60 * 60 * 1000) {
  if (workerHandle) return;
  workerHandle = setInterval(() => {
    try {
      runHourlyMaintenanceCycle();
    } catch (err) {
      console.error('[Oxide SLA Worker] Maintenance cycle error:', err);
    }
  }, intervalMs);
  // Allow test runners & CLI scripts to exit cleanly without waiting for the hourly timer
  workerHandle.unref?.();
}
