import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  db,
  insertAuditLog,
  postBalancedJournalEntry,
  recordStockLedger,
  runThresholdPurchaseWorker,
} from './db.ts';
import { broadcastRealtimeEvent, registerSseClient } from './realtime.ts';
import { roleHasPermission } from './security.ts';
import {
  computeGrossComponentQty,
  computeNetShortage,
  computePackAlignedOrderQty,
  computeRunwayDays,
  computeStationLoadPct,
  computeStrikePenaltyIrr,
  computeWeightedDailyBurn,
  getOperationRate,
  getRunwayStatus,
} from '../packages/shared/oxideMath.ts';
import type { Permission, UserAccount, UserRole, WarehouseCode } from '../src/types/auth.ts';
import { mountCommsRoutes } from './routes/comms.routes.ts';
import { mountLogisticsRoutes } from './routes/logistics.routes.ts';
import { mountSopRoutes } from './routes/sop.routes.ts';
import { mountVendorPortalRoutes } from './routes/vendorPortal.routes.ts';
import { mountCalibrationAttendanceRoutes } from './routes/calibrationAttendance.routes.ts';
import { mountCopilotIotRoutes } from './routes/copilot.routes.ts';
import { mountSettingsRoutes } from './routes/settings.routes.ts';
import { mountAccountingV2Routes } from './routes/accountingV2.routes.ts';
import { mountCrmV2Routes } from './routes/crmV2.routes.ts';
import { mountMesRoutes } from './routes/mes.routes.ts';

export interface AuthedRequest extends Request {
  auth?: {
    tokenHash: string;
    user: UserAccount;
    effectiveRole: UserRole;
    impersonatorId: string | null;
    isAdminPreview: boolean;
  };
}

type Middleware = (req: AuthedRequest, res: Response, next: NextFunction) => void;

const VALID_WAREHOUSES: WarehouseCode[] = [
  'STORES',
  'SUB_ASSEMBLY',
  'WIP',
  'FINISHED_GOODS',
  'R_AND_D',
  'SCRAP',
  'RMA_REPAIRS',
];

export function mountErpRoutes(
  router: express.Router,
  requireAuth: Middleware,
  requirePermission: (perm: Permission) => Middleware
) {
  // ------------------------------------------------------------------
  // REAL-TIME SSE STREAM (Live timer presence, stock moves & alerts)
  // ------------------------------------------------------------------
  router.get('/realtime/stream', requireAuth, (req: AuthedRequest, res) => {
    const role = req.auth!.effectiveRole;
    if (role === 'vip_client' || role === 'visitor') {
      res.status(403).json({
        errorFa: 'جریان زنده کارگاه فقط برای پرسنل داخلی مجاز است.',
        errorEn: 'Internal factory realtime stream is restricted to staff accounts.',
      });
      return;
    }
    registerSseClient(req.auth!.user.id, res);
  });

  // ------------------------------------------------------------------
  // PHASE 1: SMART PER-USER TO-DO HUB
  // ------------------------------------------------------------------
  router.get('/todos', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const rows = db
      .prepare(
        `SELECT id, user_id AS userId, title, description, source_type AS sourceType,
                source_ref_id AS sourceRefId, priority, status, due_date AS dueDate, created_at AS createdAt
         FROM todos
         WHERE user_id = ?
         ORDER BY
           CASE status WHEN 'IN_PROGRESS' THEN 0 WHEN 'TODO' THEN 1 WHEN 'BLOCKED' THEN 2 ELSE 3 END,
           CASE priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
           created_at DESC`
      )
      .all(auth.user.id);

    res.json({ todos: rows });
  });

  router.post('/todos', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : null;
    const priority = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(req.body?.priority)
      ? req.body.priority
      : 'MEDIUM';
    const dueDate =
      typeof req.body?.dueDate === 'string' && req.body.dueDate.trim()
        ? req.body.dueDate.trim()
        : null;

    if (title.length < 2) {
      res.status(400).json({ errorFa: 'عنوان کار الزامی است.', errorEn: 'Task title is required.' });
      return;
    }

    const id = `TD-${Date.now().toString().slice(-6)}`;
    db.prepare(
      `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
       VALUES (?, ?, ?, ?, 'PERSONAL', NULL, ?, 'TODO', ?, ?)`
    ).run(id, auth.user.id, title, description, priority, dueDate, new Date().toISOString());

    res.status(201).json({ ok: true, id });
  });

  router.patch('/todos/:id', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const id = String(req.params.id);
    const status = req.body?.status;
    if (!['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'].includes(status)) {
      res.status(400).json({ errorFa: 'وضعیت نامعتبر است.', errorEn: 'Invalid status.' });
      return;
    }
    db.prepare('UPDATE todos SET status = ? WHERE id = ? AND user_id = ?').run(
      status,
      id,
      auth.user.id
    );
    res.json({ ok: true });
  });

  router.delete('/todos/:id', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM todos WHERE id = ? AND user_id = ?').run(id, auth.user.id);
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // PHASE 2: UNIFIED CLOCKIFY-GRADE TIME TRACKER & LIVE PRESENCE
  // ------------------------------------------------------------------
  router.get('/timetracker/overview', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    if (auth.effectiveRole === 'vip_client' || auth.effectiveRole === 'visitor') {
      res.status(403).json({
        errorFa: 'تایم‌ترکر فقط برای پرسنل داخلی فعال است.',
        errorEn: 'Time tracker is restricted to internal staff.',
      });
      return;
    }
    const entries = db
      .prepare(
        `SELECT id, user_id AS userId, user_name AS userName, category,
                work_order_id AS workOrderId, project_task_id AS projectTaskId,
                rma_ticket_id AS rmaTicketId, todo_id AS todoId,
                operation_code AS operationCode, label, started_at AS startedAt,
                ended_at AS endedAt, duration_sec AS durationSec,
                completed_qty AS completedQty, earned_wage_irr AS earnedWageIrr,
                is_offline_sync AS isOfflineSync
         FROM time_entries
         WHERE user_id = ?
         ORDER BY started_at DESC LIMIT 40`
      )
      .all(auth.user.id);

    const activeOwn = db
      .prepare(
        `SELECT id, user_id AS userId, user_name AS userName, category,
                work_order_id AS workOrderId, project_task_id AS projectTaskId,
                rma_ticket_id AS rmaTicketId, todo_id AS todoId,
                operation_code AS operationCode, label, started_at AS startedAt
         FROM time_entries
         WHERE user_id = ? AND ended_at IS NULL
         ORDER BY started_at DESC LIMIT 1`
      )
      .get(auth.user.id);

    // Strict User Privacy: only Super Admin can see other users' active timers
    const canSeeTeamPresence = auth.effectiveRole === 'super_admin';

    const activePresence = canSeeTeamPresence
      ? db
          .prepare(
            `SELECT t.id, t.user_id AS userId, t.user_name AS userName, u.role,
                    t.category, t.operation_code AS operationCode, t.label, t.started_at AS startedAt
             FROM time_entries t
             JOIN users u ON u.id = t.user_id
             WHERE t.ended_at IS NULL
             ORDER BY t.started_at DESC`
          )
          .all()
      : [];

    res.json({ entries, activeOwn: activeOwn || null, activePresence });
  });

  router.post('/timetracker/start', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    if (auth.effectiveRole === 'vip_client' || auth.effectiveRole === 'visitor') {
      res.status(403).json({
        errorFa: 'تایم‌ترکر فقط برای پرسنل داخلی فعال است.',
        errorEn: 'Time tracker is restricted to internal staff.',
      });
      return;
    }
    const category = ['PRODUCTION', 'R_AND_D', 'RMA_REPAIR', 'ADMIN', 'TODO'].includes(
      req.body?.category
    )
      ? req.body.category
      : 'PRODUCTION';
    const label =
      typeof req.body?.label === 'string' && req.body.label.trim()
        ? req.body.label.trim().slice(0, 140)
        : 'Workshop Session';
    const operationCode =
      typeof req.body?.operationCode === 'string' ? req.body.operationCode : null;
    const workOrderId = typeof req.body?.workOrderId === 'string' ? req.body.workOrderId : null;
    const projectTaskId =
      typeof req.body?.projectTaskId === 'string' ? req.body.projectTaskId : null;
    const rmaTicketId = typeof req.body?.rmaTicketId === 'string' ? req.body.rmaTicketId : null;
    const todoId = typeof req.body?.todoId === 'string' ? req.body.todoId : null;

    const now = new Date().toISOString();
    // Auto-close any previously running timer for this user
    const open = db
      .prepare('SELECT id, started_at FROM time_entries WHERE user_id = ? AND ended_at IS NULL')
      .all(auth.user.id) as unknown as Array<{ id: string; started_at: string }>;
    for (const prev of open) {
      const dur = Math.max(1, Math.round((Date.now() - new Date(prev.started_at).getTime()) / 1000));
      db.prepare('UPDATE time_entries SET ended_at = ?, duration_sec = ? WHERE id = ?').run(
        now,
        dur,
        prev.id
      );
    }

    const id = `TE-${Date.now().toString().slice(-6)}`;
    db.prepare(
      `INSERT INTO time_entries (
        id, user_id, user_name, category, work_order_id, project_task_id,
        rma_ticket_id, todo_id, operation_code, label, started_at, ended_at,
        duration_sec, completed_qty, earned_wage_irr, is_offline_sync
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, 0, 0)`
    ).run(
      id,
      auth.user.id,
      auth.user.fullNameEn,
      category,
      workOrderId,
      projectTaskId,
      rmaTicketId,
      todoId,
      operationCode,
      label,
      now
    );

    if (todoId) {
      db.prepare("UPDATE todos SET status = 'IN_PROGRESS' WHERE id = ? AND user_id = ?").run(
        todoId,
        auth.user.id
      );
    }

    broadcastRealtimeEvent('timer:started', {
      id,
      userId: auth.user.id,
      userName: auth.user.fullNameEn,
      category,
      operationCode,
      label,
      startedAt: now,
    });

    res.status(201).json({ ok: true, id, startedAt: now });
  });

  router.post('/timetracker/stop', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    if (auth.effectiveRole === 'vip_client' || auth.effectiveRole === 'visitor') {
      res.status(403).json({
        errorFa: 'تایم‌ترکر فقط برای پرسنل داخلی فعال است.',
        errorEn: 'Time tracker is restricted to internal staff.',
      });
      return;
    }
    const entryId = typeof req.body?.entryId === 'string' ? req.body.entryId.trim() : '';
    const completedQty = Math.min(500, Math.max(0, Math.round(Number(req.body?.completedQty) || 0)));

    const row = (entryId
      ? db
          .prepare('SELECT * FROM time_entries WHERE id = ? AND user_id = ?')
          .get(entryId, auth.user.id)
      : db
          .prepare(
            'SELECT * FROM time_entries WHERE user_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1'
          )
          .get(auth.user.id)) as
      | {
          id: string;
          started_at: string;
          ended_at: string | null;
          category: string;
          operation_code: string | null;
          project_task_id: string | null;
          label: string;
        }
      | undefined;

    if (!row) {
      res.status(404).json({ errorFa: 'تایمر فعالی یافت نشد.', errorEn: 'No active timer found.' });
      return;
    }

    if (row.ended_at) {
      res.status(409).json({
        errorFa: 'این تایمر قبلاً متوقف و ثبت شده است.',
        errorEn: 'This timer entry has already been stopped and settled.',
      });
      return;
    }

    const now = new Date().toISOString();
    const durationSec = Math.max(
      1,
      Math.round((Date.now() - new Date(row.started_at).getTime()) / 1000)
    );
    const opRate = getOperationRate(row.operation_code);
    const earnedWageIrr =
      row.category === 'PRODUCTION' && completedQty > 0 ? completedQty * opRate.rateIrr : 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      const stopResult = db
        .prepare(
          `UPDATE time_entries
           SET ended_at = ?, duration_sec = ?, completed_qty = ?, earned_wage_irr = ?
           WHERE id = ? AND user_id = ? AND ended_at IS NULL`
        )
        .run(now, durationSec, completedQty, earnedWageIrr, row.id, auth.user.id);

      if (stopResult.changes === 0) {
        db.exec('ROLLBACK');
        res.status(409).json({
          errorFa: 'این تایمر قبلاً متوقف شده است.',
          errorEn: 'Timer entry was already stopped.',
        });
        return;
      }

      if (earnedWageIrr > 0) {
        const earnedToman = Math.round(earnedWageIrr / 10);
        db.prepare(
          `INSERT INTO worker_metrics (worker_id, piecework_units, piecework_earned_toman, open_advance_toman, strikes, penalties_toman, last_qa_note)
           VALUES (?, ?, ?, 0, 0, 0, ?)
           ON CONFLICT(worker_id) DO UPDATE SET
             piecework_units = piecework_units + ?,
             piecework_earned_toman = piecework_earned_toman + ?,
             last_qa_note = ?`
        ).run(
          auth.user.id,
          completedQty,
          earnedToman,
          `${completedQty}x ${opRate.code} credited immediately`,
          completedQty,
          earnedToman,
          `${completedQty}x ${opRate.code} credited immediately`
        );

        // Post off-BOM Direct Labor Operating Expense vs Accrued Wages Payable
        postBalancedJournalEntry({
          voucherType: 'WAGE_ACCRUAL',
          referenceNo: row.id,
          memo: `Piecework Wage Accrual: ${auth.user.fullNameEn} (${completedQty}x ${opRate.code})`,
          createdBy: auth.user.fullNameEn,
          lines: [
            { accountCode: '5020', debitIrr: earnedWageIrr, creditIrr: 0 },
            {
              accountCode: '2020',
              partyType: 'WORKER',
              partyId: auth.user.id,
              debitIrr: 0,
              creditIrr: earnedWageIrr,
            },
          ],
        });
      }

      if (row.project_task_id) {
        const hrs = Number((durationSec / 3600).toFixed(2));
        const taskRow = db
          .prepare('SELECT project_id FROM rd_tasks WHERE id = ?')
          .get(row.project_task_id) as { project_id: string } | undefined;
        if (taskRow) {
          db.prepare('UPDATE rd_tasks SET logged_hours = logged_hours + ? WHERE id = ?').run(
            hrs,
            row.project_task_id
          );
          db.prepare(
            'UPDATE rd_projects SET labor_logged_irr = labor_logged_irr + ? WHERE id = ?'
          ).run(Math.round(hrs * 4500000), taskRow.project_id);
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }

    broadcastRealtimeEvent('timer:stopped', {
      id: row.id,
      userId: auth.user.id,
      durationSec,
      completedQty,
    });

    res.json({ ok: true, durationSec, earnedWageIrr });
  });

  // ------------------------------------------------------------------
  // PHASE 2: KAREN'S POST-TEST TRIAGE & 3-STRIKE QUALITY ENGINE
  // ------------------------------------------------------------------
  router.post(
    '/workbench/triage',
    requireAuth,
    requirePermission('workorders:execute'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const workOrderId = typeof req.body?.workOrderId === 'string' ? req.body.workOrderId : 'WO-408';
      const kitId = typeof req.body?.kitId === 'string' ? req.body.kitId : 'kit-laminar-01';
      const passedQty = Math.max(0, Math.round(Number(req.body?.passedQty) || 0));
      const repairedQty = Math.max(0, Math.round(Number(req.body?.repairedQty) || 0));
      const scrapQty = Math.max(0, Math.round(Number(req.body?.scrapQty) || 0));
      const sparePartCode =
        typeof req.body?.sparePartCode === 'string' ? req.body.sparePartCode.trim() : '';
      const sparePartQty = Math.max(0, Math.round(Number(req.body?.sparePartQty) || 0));
      const operatorFaultWorkerId =
        typeof req.body?.operatorFaultWorkerId === 'string'
          ? req.body.operatorFaultWorkerId.trim()
          : '';
      const defectCause =
        typeof req.body?.defectCause === 'string' && req.body.defectCause.trim()
          ? req.body.defectCause.trim()
          : 'Cold Solder';
      const destinationWarehouse: WarehouseCode =
        req.body?.destinationWarehouse === 'FINISHED_GOODS' ? 'FINISHED_GOODS' : 'SUB_ASSEMBLY';

      const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(kitId) as
        | { id: string; code: string; name_en: string; sub_assembly_stock: number; base_cost_toman: number }
        | undefined;

      if (!kit) {
        res.status(404).json({ errorFa: 'کیت یافت نشد.', errorEn: 'Kit not found.' });
        return;
      }

      const now = new Date().toISOString();
      let strikeLogged: { strikeNumber: number; penaltyIrr: number; workerName: string } | null =
        null;

      db.exec('BEGIN IMMEDIATE');
      try {
        // 1. Passed units -> SUB_ASSEMBLY or FINISHED_GOODS
        if (passedQty > 0) {
          if (destinationWarehouse === 'SUB_ASSEMBLY') {
            db.prepare(
              'UPDATE kits SET sub_assembly_stock = sub_assembly_stock + ?, updated_at = ? WHERE id = ?'
            ).run(passedQty, now, kit.id);
          }
          recordStockLedger({
            itemId: kit.code,
            warehouse: destinationWarehouse,
            binLocation: destinationWarehouse === 'SUB_ASSEMBLY' ? 'SUB-RACK-01' : 'FG-BAY-01',
            qtyChange: passedQty,
            balanceAfter: kit.sub_assembly_stock + passedQty,
            unitCostIrr: kit.base_cost_toman * 10,
            refType: 'WORK_ORDER',
            refId: workOrderId,
            createdBy: auth.user.fullNameEn,
          });
        }

        // 2. Repaired on Bench -> deduct spare parts immediately from STORES (Zero-Negative-Stock Guard!)
        if (repairedQty > 0 && sparePartCode && sparePartQty > 0) {
          const part = db
            .prepare('SELECT part_code, stock_qty, bin_location, mac_irr FROM stores_parts WHERE part_code = ?')
            .get(sparePartCode) as
            | { part_code: string; stock_qty: number; bin_location: string; mac_irr: number }
            | undefined;

          if (!part || part.stock_qty < sparePartQty) {
            db.exec('ROLLBACK');
            res.status(409).json({
              errorFa: 'موجودی قطعه یدکی در انبار کافی نیست (قفل موجودی منفی فعال است).',
              errorEn: `Zero-Negative-Stock Guard: Insufficient ${sparePartCode} in STORES.`,
            });
            return;
          }

          const nextStock = part.stock_qty - sparePartQty;
          db.prepare('UPDATE stores_parts SET stock_qty = ?, updated_at = ? WHERE part_code = ?').run(
            nextStock,
            now,
            part.part_code
          );
          recordStockLedger({
            itemId: part.part_code,
            warehouse: 'STORES',
            binLocation: part.bin_location,
            qtyChange: -sparePartQty,
            balanceAfter: nextStock,
            unitCostIrr: part.mac_irr,
            refType: 'BENCH_REPAIR',
            refId: workOrderId,
            createdBy: auth.user.fullNameEn,
          });
        }

        // 3. Unfixable Scrap -> moves to SCRAP warehouse + posts IRR Scrap Expense journal
        if (scrapQty > 0) {
          const scrapValueIrr = scrapQty * kit.base_cost_toman * 10;
          recordStockLedger({
            itemId: kit.code,
            warehouse: 'SCRAP',
            binLocation: 'SCRAP-CAGE-01',
            qtyChange: scrapQty,
            balanceAfter: scrapQty,
            unitCostIrr: kit.base_cost_toman * 10,
            refType: 'SCRAP',
            refId: workOrderId,
            createdBy: auth.user.fullNameEn,
          });

          db.prepare(
            `UPDATE monthly_scrap_metrics
             SET scrapped_boards = scrapped_boards + ?,
                 scrap_value_toman = scrap_value_toman + ?,
                 scrap_value_irr = scrap_value_irr + ?
             WHERE id = (SELECT MAX(id) FROM monthly_scrap_metrics)`
          ).run(scrapQty, Math.round(scrapValueIrr / 10), scrapValueIrr);

          postBalancedJournalEntry({
            voucherType: 'EXPENSE',
            referenceNo: `SCRAP-${workOrderId}`,
            memo: `Unfixable Board Scrap (${scrapQty}x ${kit.code} — ${defectCause})`,
            createdBy: auth.user.fullNameEn,
            lines: [
              { accountCode: '5030', debitIrr: scrapValueIrr, creditIrr: 0 },
              { accountCode: '1100', debitIrr: 0, creditIrr: scrapValueIrr },
            ],
          });
        }

        // 4. 3-Strike Quality Policy (Strikes 1-3: Warning only; Strike 4+: Automatic Payroll Penalty)
        if (operatorFaultWorkerId && (scrapQty > 0 || repairedQty > 0)) {
          const worker = db
            .prepare('SELECT id, full_name_en FROM users WHERE id = ?')
            .get(operatorFaultWorkerId) as { id: string; full_name_en: string } | undefined;

          if (worker) {
            const metric = db
              .prepare('SELECT strikes FROM worker_metrics WHERE worker_id = ?')
              .get(worker.id) as { strikes: number } | undefined;
            const nextStrike = (metric?.strikes ?? 0) + 1;
            const penaltyIrr = computeStrikePenaltyIrr(nextStrike);
            const penaltyToman = Math.round(penaltyIrr / 10);

            db.prepare(
              `INSERT INTO quality_strikes (id, worker_id, worker_name, work_order_id, defect_cause, strike_number, penalty_irr, notes, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(
              `STK-${Date.now().toString().slice(-5)}`,
              worker.id,
              worker.full_name_en,
              workOrderId,
              defectCause,
              nextStrike,
              penaltyIrr,
              nextStrike <= 3
                ? `Strike ${nextStrike}/3 — Training notice & warning only (0 IRR deduction)`
                : `Strike ${nextStrike} — Automatic quality penalty posted to payroll`,
              now
            );

            db.prepare(
              `INSERT INTO worker_metrics (worker_id, piecework_units, piecework_earned_toman, open_advance_toman, strikes, penalties_toman, last_qa_note)
               VALUES (?, 0, 0, 0, ?, ?, ?)
               ON CONFLICT(worker_id) DO UPDATE SET
                 strikes = ?,
                 penalties_toman = penalties_toman + ?,
                 last_qa_note = ?`
            ).run(
              worker.id,
              nextStrike,
              penaltyToman,
              `Strike #${nextStrike} (${defectCause})`,
              nextStrike,
              penaltyToman,
              `Strike #${nextStrike} (${defectCause})`
            );

            if (penaltyIrr > 0) {
              postBalancedJournalEntry({
                voucherType: 'QUALITY_PENALTY',
                referenceNo: `STK-${nextStrike}-${workOrderId}`,
                memo: `Strike #${nextStrike} Quality Penalty (${worker.full_name_en} — ${defectCause})`,
                createdBy: auth.user.fullNameEn,
                lines: [
                  {
                    accountCode: '2020',
                    partyType: 'WORKER',
                    partyId: worker.id,
                    debitIrr: penaltyIrr,
                    creditIrr: 0,
                  },
                  { accountCode: '5030', debitIrr: 0, creditIrr: penaltyIrr },
                ],
              });
            }

            strikeLogged = {
              strikeNumber: nextStrike,
              penaltyIrr,
              workerName: worker.full_name_en,
            };
          }
        }

        runThresholdPurchaseWorker();
        db.exec('COMMIT');

        insertAuditLog({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `تریاژ تست نهایی ${workOrderId}: ${passedQty} سالم، ${repairedQty} تعمیر روی میز، ${scrapQty} ضایعات`,
          actionEn: `Post-Test Triage ${workOrderId}: ${passedQty} passed, ${repairedQty} repaired, ${scrapQty} scrap`,
          target: `triage/${workOrderId}`,
          severity: scrapQty > 0 ? 'warning' : 'info',
          ipAddress: req.ip,
        });

        broadcastRealtimeEvent('triage:submitted', { workOrderId, passedQty, repairedQty, scrapQty });
        res.json({ ok: true, strikeLogged });
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({
          errorFa: 'خطا در ثبت تریاژ کیفی.',
          errorEn: err instanceof Error ? err.message : 'Triage failed',
        });
      }
    }
  );

  // ------------------------------------------------------------------
  // PHASE 3: 7-WAREHOUSE WMS, IMMUTABLE LEDGER & CYCLE COUNT
  // ------------------------------------------------------------------
  router.get(
    '/wms/overview',
    requireAuth,
    requirePermission('ops:inventory'),
    (_req, res) => {
      const parts = db
        .prepare(
          `SELECT p.part_code AS partCode, p.comment, p.footprint, p.warehouse,
                  p.bin_location AS binLocation, p.supplier_name AS supplierName,
                  p.stock_qty AS stockQty, p.safety_threshold AS safetyThreshold,
                  p.recommended_pack_qty AS recommendedPackQty,
                  p.unit_price_toman AS unitPriceToman, p.mac_irr AS macIrr,
                  p.scrap_pct AS scrapPct, p.substitute_part_code AS substitutePartCode,
                  sub.stock_qty AS substituteStockQty,
                  p.lead_time_days AS leadTimeDays, p.in_transit_qty AS inTransitQty,
                  p.daily_30 AS daily30, p.daily_60 AS daily60, p.daily_90 AS daily90,
                  p.last_moved_days_ago AS lastMovedDaysAgo,
                  p.monthly_price_growth_pct AS monthlyPriceGrowthPct,
                  p.updated_at AS updatedAt
           FROM stores_parts p
           LEFT JOIN stores_parts sub ON sub.part_code = p.substitute_part_code
           ORDER BY (p.stock_qty < p.safety_threshold) DESC, p.bin_location ASC`
        )
        .all();

      const ledger = db
        .prepare(
          `SELECT id, item_id AS itemId, warehouse, bin_location AS binLocation,
                  qty_change AS qtyChange, balance_after AS balanceAfter,
                  unit_cost_irr AS unitCostIrr, value_diff_irr AS valueDiffIrr,
                  ref_type AS refType, ref_id AS refId, created_by AS createdBy, created_at AS createdAt
           FROM stock_ledger_entries
           ORDER BY created_at DESC LIMIT 45`
        )
        .all();

      const kits = db
        .prepare('SELECT id, code, name_fa AS nameFa, name_en AS nameEn, sub_assembly_stock AS subAssemblyStock, base_cost_toman AS baseCostToman FROM kits')
        .all() as unknown as Array<{
        id: string;
        code: string;
        nameFa: string;
        nameEn: string;
        subAssemblyStock: number;
        baseCostToman: number;
      }>;

      // Aggregate 7 segregated warehouse valuation summaries
      const storesValueIrr = (
        db.prepare('SELECT COALESCE(SUM(stock_qty * mac_irr), 0) AS v FROM stores_parts').get() as {
          v: number;
        }
      ).v;
      const subAssemblyValueIrr = kits.reduce((s, k) => s + k.subAssemblyStock * k.baseCostToman * 10, 0);
      const scrapValueIrr = (
        db.prepare('SELECT COALESCE(SUM(scrap_value_irr), 0) AS v FROM monthly_scrap_metrics').get() as {
          v: number;
        }
      ).v;

      const warehouses = [
        { code: 'STORES', labelFa: 'انبار قطعات خام (Stores)', labelEn: 'Raw Electronic Stores', items: parts.length, valueIrr: storesValueIrr },
        { code: 'SUB_ASSEMBLY', labelFa: 'بافر نیمه‌ساخته ۱۰۰تایی', labelEn: '100-Board Sub-Assembly Buffer', items: kits.reduce((s, k) => s + k.subAssemblyStock, 0), valueIrr: subAssemblyValueIrr },
        { code: 'WIP', labelFa: 'در جریان ساخت کارگاه (WIP)', labelEn: 'Shop-Floor Work In Progress', items: 90, valueIrr: 4200000000 },
        { code: 'FINISHED_GOODS', labelFa: 'کیت‌های آماده ارسال', labelEn: 'Tested Finished Goods', items: 24, valueIrr: 2988000000 },
        { code: 'R_AND_D', labelFa: 'انبار تحقیق و توسعه (R&D)', labelEn: 'R&D Prototypes & Trials', items: 14, valueIrr: 343000000 },
        { code: 'SCRAP', labelFa: 'انبار ضایعات غیرقابل‌تعمیر', labelEn: 'Unfixable Scrap Warehouse', items: 12, valueIrr: scrapValueIrr },
        { code: 'RMA_REPAIRS', labelFa: 'مرجوعی و تعمیرات RMA', labelEn: 'Customer RMA Repairs', items: 3, valueIrr: 345000000 },
      ];

      res.json({ parts, ledger, warehouses });
    }
  );

  // Zero-Negative-Stock Transfer / Issue
  router.post(
    '/wms/transfer',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const partCode = typeof req.body?.partCode === 'string' ? req.body.partCode.trim() : '';
      const qty = Math.max(1, Math.round(Number(req.body?.qty) || 0));
      const toWarehouse = VALID_WAREHOUSES.includes(req.body?.toWarehouse)
        ? (req.body.toWarehouse as WarehouseCode)
        : 'WIP';
      const refNote =
        typeof req.body?.refNote === 'string' && req.body.refNote.trim()
          ? req.body.refNote.trim()
          : 'SHOP-TRANSFER';

      const part = db
        .prepare('SELECT part_code, stock_qty, bin_location, mac_irr FROM stores_parts WHERE part_code = ?')
        .get(partCode) as
        | { part_code: string; stock_qty: number; bin_location: string; mac_irr: number }
        | undefined;

      if (!part) {
        res.status(404).json({ errorFa: 'قطعه یافت نشد.', errorEn: 'Component not found.' });
        return;
      }

      if (part.stock_qty < qty) {
        res.status(409).json({
          errorFa: `قفل موجودی منفی: موجودی ${partCode} فقط ${part.stock_qty} عدد است.`,
          errorEn: `Zero-Negative-Stock Guard: Cannot issue ${qty}x ${partCode} (only ${part.stock_qty} on hand).`,
        });
        return;
      }

      const nextQty = part.stock_qty - qty;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          'UPDATE stores_parts SET stock_qty = ?, last_moved_days_ago = 0, updated_at = ? WHERE part_code = ?'
        ).run(nextQty, new Date().toISOString(), partCode);

        recordStockLedger({
          itemId: partCode,
          warehouse: 'STORES',
          binLocation: part.bin_location,
          qtyChange: -qty,
          balanceAfter: nextQty,
          unitCostIrr: part.mac_irr,
          refType: 'TRANSFER',
          refId: refNote,
          createdBy: auth.user.fullNameEn,
        });

        recordStockLedger({
          itemId: partCode,
          warehouse: toWarehouse,
          binLocation: `${toWarehouse}-ZONE`,
          qtyChange: qty,
          balanceAfter: qty,
          unitCostIrr: part.mac_irr,
          refType: 'TRANSFER',
          refId: refNote,
          createdBy: auth.user.fullNameEn,
        });

        runThresholdPurchaseWorker();
        db.exec('COMMIT');
        broadcastRealtimeEvent('stock:moved', { partCode, qty, toWarehouse, nextQty });
        res.json({ ok: true, nextQty });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در انتقال انبار.', errorEn: 'Stock transfer failed.' });
      }
    }
  );

  // Physical Shelf Cycle Count & Reconciliation
  router.post(
    '/wms/cycle-count',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const partCode = typeof req.body?.partCode === 'string' ? req.body.partCode.trim() : '';
      const physicalCount = Math.max(0, Math.round(Number(req.body?.physicalCount) || 0));

      const part = db
        .prepare('SELECT part_code, stock_qty, bin_location, mac_irr FROM stores_parts WHERE part_code = ?')
        .get(partCode) as
        | { part_code: string; stock_qty: number; bin_location: string; mac_irr: number }
        | undefined;

      if (!part) {
        res.status(404).json({ errorFa: 'قطعه یافت نشد.', errorEn: 'Component not found.' });
        return;
      }

      const varianceQty = physicalCount - part.stock_qty;
      const varianceIrr = varianceQty * part.mac_irr;
      const refId = `CC-${Date.now().toString().slice(-5)}`;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          'UPDATE stores_parts SET stock_qty = ?, last_moved_days_ago = 0, updated_at = ? WHERE part_code = ?'
        ).run(physicalCount, new Date().toISOString(), partCode);

        recordStockLedger({
          itemId: partCode,
          warehouse: 'STORES',
          binLocation: part.bin_location,
          qtyChange: varianceQty,
          balanceAfter: physicalCount,
          unitCostIrr: part.mac_irr,
          refType: 'CYCLE_COUNT',
          refId,
          createdBy: auth.user.fullNameEn,
        });

        if (varianceIrr < 0) {
          postBalancedJournalEntry({
            voucherType: 'EXPENSE',
            referenceNo: refId,
            memo: `Shelf Cycle Count Shrinkage: ${partCode} (${varianceQty} pcs)`,
            createdBy: auth.user.fullNameEn,
            lines: [
              { accountCode: '5030', debitIrr: Math.abs(varianceIrr), creditIrr: 0 },
              { accountCode: '1100', debitIrr: 0, creditIrr: Math.abs(varianceIrr) },
            ],
          });
        }

        runThresholdPurchaseWorker();
        db.exec('COMMIT');

        insertAuditLog({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `انبارگردانی قفسه ${partCode}: مغایرت ${varianceQty} عدد`,
          actionEn: `Cycle count adjusted ${partCode} by ${varianceQty} pcs (${varianceIrr.toLocaleString()} IRR)`,
          target: `wms/${partCode}`,
          severity: varianceQty < 0 ? 'warning' : 'info',
          ipAddress: req.ip,
        });

        res.json({ ok: true, varianceQty, varianceIrr });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در ثبت مغایرت انبارگردانی.', errorEn: 'Cycle count failed.' });
      }
    }
  );

  // ------------------------------------------------------------------
  // PHASE 4: R&D PROJECT MANAGEMENT & ENGINEERING PLM
  // ------------------------------------------------------------------
  router.get('/projects', requireAuth, requirePermission('ops:bom'), (_req, res) => {
    const projects = db
      .prepare(
        `SELECT id, code, title_fa AS titleFa, title_en AS titleEn, client_name AS clientName,
                stage, budget_irr AS budgetIrr, parts_consumed_irr AS partsConsumedIrr,
                labor_logged_irr AS laborLoggedIrr, graduated_kit_id AS graduatedKitId,
                created_at AS createdAt
         FROM rd_projects ORDER BY created_at DESC`
      )
      .all() as unknown as Array<Record<string, unknown>>;

    const enriched = projects.map((p) => {
      const tasks = db
        .prepare(
          `SELECT id, project_id AS projectId, phase, title, assignee_id AS assigneeId,
                  assignee_name AS assigneeName, status, estimated_hours AS estimatedHours,
                  logged_hours AS loggedHours, due_date AS dueDate
           FROM rd_tasks WHERE project_id = ? ORDER BY id ASC`
        )
        .all(String(p.id));
      return { ...p, tasks };
    });

    res.json({ projects: enriched });
  });

  router.post('/projects', requireAuth, requirePermission('ops:bom'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const titleEn = typeof req.body?.titleEn === 'string' ? req.body.titleEn.trim() : '';
    const titleFa = typeof req.body?.titleFa === 'string' ? req.body.titleFa.trim() : titleEn;
    const clientName =
      typeof req.body?.clientName === 'string' && req.body.clientName.trim()
        ? req.body.clientName.trim()
        : 'Custom VIP OEM';
    const budgetIrr = Math.max(50000000, Math.round(Number(req.body?.budgetIrr) || 500000000));

    if (!titleEn) {
      res.status(400).json({ errorFa: 'عنوان پروژه الزامی است.', errorEn: 'Project title required.' });
      return;
    }

    const id = `RD-${Date.now().toString().slice(-4)}`;
    const code = `OX-RD-${Date.now().toString().slice(-3)}`;
    const now = new Date().toISOString();
    const d = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO rd_projects (id, code, title_fa, title_en, client_name, stage, budget_irr, parts_consumed_irr, labor_logged_irr, created_at)
         VALUES (?, ?, ?, ?, ?, 'SPEC_FREEZE', ?, 0, 0, ?)`
      ).run(id, code, titleFa, titleEn, clientName, budgetIrr, now);

      const templatePhases = [
        ['Spec Freeze', 'Requirements & Spec Freeze (MCU, Power Stage, Sensors, Enclosure)', 'usr-monib-01', 'Monib Mokhtari', 8, 3],
        ['Altium Schematic', 'Altium Schematic Capture & Isolation Review', 'usr-faez-01', 'Faez Barghasa', 14, 7],
        ['IEC 61010-1 Layout', 'PCB Layout & IEC 61010-1 Creepage/Clearance Audit', 'usr-faez-01', 'Faez Barghasa', 16, 12],
        ['Prototype Build', 'Prototype Fabrication & Hand Assembly', 'usr-karen-01', 'Karen', 10, 16],
        ['Firmware Sign-Off', 'Firmware Bring-Up, Thermal Bath Calibration & Client Sign-Off', 'usr-faez-01', 'Faez Barghasa', 12, 21],
      ] as const;

      const insertTask = db.prepare(
        `INSERT INTO rd_tasks (id, project_id, phase, title, assignee_id, assignee_name, status, estimated_hours, logged_hours, due_date)
         VALUES (?, ?, ?, ?, ?, ?, 'TODO', ?, 0, ?)`
      );
      const insertTodo = db.prepare(
        `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
         VALUES (?, ?, ?, ?, 'PROJECT_TASK', ?, 'HIGH', 'TODO', ?, ?)`
      );

      templatePhases.forEach((ph, idx) => {
        const taskId = `RDT-${Date.now().toString().slice(-4)}-${idx + 1}`;
        insertTask.run(taskId, id, ph[0], ph[1], ph[2], ph[3], ph[4], d(ph[5]));
        insertTodo.run(`TD-${taskId}`, ph[2], `[${code}] ${ph[1]}`, `R&D Client: ${clientName}`, taskId, d(ph[5]), now);
      });

      db.exec('COMMIT');

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `ایجاد پروژه تحقیق و توسعه ${code} (۵ فاز استاندارد + همگام‌سازی To-Do)`,
        actionEn: `Spawned R&D project ${code} with 5-phase template & auto-synced To-Dos`,
        target: `projects/${id}`,
        severity: 'info',
        ipAddress: req.ip,
      });

      res.status(201).json({ ok: true, id, code });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ errorFa: 'خطا در ایجاد پروژه.', errorEn: 'Failed to create R&D project.' });
    }
  });

  router.patch('/projects/tasks/:id', requireAuth, requirePermission('ops:bom'), (req, res) => {
    const id = String(req.params.id);
    const status = req.body?.status;
    if (!['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'].includes(status)) {
      res.status(400).json({ errorFa: 'وضعیت نامعتبر.', errorEn: 'Invalid task status.' });
      return;
    }
    db.prepare('UPDATE rd_tasks SET status = ? WHERE id = ?').run(status, id);
    res.json({ ok: true });
  });

  // 1-Click Graduation from R&D Prototype to Active Production Item + Kit
  router.post(
    '/projects/:id/graduate',
    requireAuth,
    requirePermission('ops:bom'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const proj = db.prepare('SELECT * FROM rd_projects WHERE id = ?').get(id) as
        | { id: string; code: string; title_fa: string; title_en: string; graduated_kit_id: string | null }
        | undefined;

      if (!proj) {
        res.status(404).json({ errorFa: 'پروژه یافت نشد.', errorEn: 'Project not found.' });
        return;
      }
      if (proj.graduated_kit_id) {
        res.status(409).json({ errorFa: 'این پروژه قبلاً به خط تولید منتقل شده است.', errorEn: 'Already graduated.' });
        return;
      }

      const kitId = `kit-rd-${Date.now().toString().slice(-4)}`;
      const kitCode = proj.code.replace('RD', 'KIT');
      const now = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO kits (id, code, name_fa, name_en, category, sub_assembly_stock, monthly_buffer_target, bom_revision, base_cost_toman, crc_margin_pct, approved_price_toman, updated_at)
           VALUES (?, ?, ?, ?, 'custom', 0, 100, 'Rev 1.0', 10500000, 34, 16180000, ?)`
        ).run(kitId, kitCode, proj.title_fa, proj.title_en, now);

        db.prepare(
          "UPDATE rd_projects SET stage = 'GRADUATED', graduated_kit_id = ? WHERE id = ?"
        ).run(kitId, proj.id);
        db.exec('COMMIT');

        insertAuditLog({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `انتقال تک‌کلیکی پروژه ${proj.code} به کالای تولیدی ${kitCode}`,
          actionEn: `Graduated R&D prototype ${proj.code} into active Production Kit ${kitCode}`,
          target: `kits/${kitId}`,
          severity: 'warning',
          ipAddress: req.ip,
        });

        res.json({ ok: true, kitId, kitCode });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در تبدیل پروژه به کالای تولیدی.', errorEn: 'Graduation failed.' });
      }
    }
  );

  // ------------------------------------------------------------------
  // PHASE 5: MRP CAPACITY PLANNER & INTERACTIVE WHAT-IF SIMULATOR
  // ------------------------------------------------------------------
  function buildStationLoads(extraUnits = 0) {
    const activeOrders = db
      .prepare(
        "SELECT COALESCE(SUM(qty), 0) AS totalQty FROM production_orders WHERE sla_state IN ('AWAITING_DEPOSIT','IN_PRODUCTION','DELIVERY_HOLD')"
      )
      .get() as { totalQty: number };
    const totalQueued = (activeOrders?.totalQty ?? 40) + extraUnits;
    const weeklyShiftSecPerOperator = 44 * 3600; // 44h Iranian standard work week

    const stations = [
      {
        station: 'WS-PICK-PLACE',
        operators: 'Fatemeh & Marjan (2 Parallel)',
        queuedUnits: totalQueued,
        cycleTimeSec: 420,
        availableShiftSec: weeklyShiftSecPerOperator * 2,
      },
      {
        station: 'WS-SENSOR-PREP',
        operators: 'Fatemeh & Marjan (2 Parallel)',
        queuedUnits: Math.round(totalQueued * 1.4),
        cycleTimeSec: 210,
        availableShiftSec: weeklyShiftSecPerOperator * 2,
      },
      {
        station: 'WS-BOARD-SOLDER',
        operators: 'Karen (Solder Pot + Back-Pick)',
        queuedUnits: totalQueued,
        cycleTimeSec: 330,
        availableShiftSec: weeklyShiftSecPerOperator,
      },
      {
        station: 'WS-FINAL-TEST',
        operators: 'Karen (Hipot + MCU Config)',
        queuedUnits: totalQueued,
        cycleTimeSec: 480,
        availableShiftSec: weeklyShiftSecPerOperator,
      },
    ];

    return stations.map((s) => {
      const loadPct = computeStationLoadPct(s.queuedUnits, s.cycleTimeSec, s.availableShiftSec);
      return { ...s, loadPct, bottleneck: loadPct > 95 };
    });
  }

  router.get('/mrp/plan', requireAuth, requirePermission('ops:inventory'), (_req, res) => {
    const kits = db
      .prepare(
        `SELECT id, code, name_fa AS nameFa, name_en AS nameEn, sub_assembly_stock AS subAssemblyStock, monthly_buffer_target AS monthlyBufferTarget
         FROM kits ORDER BY code ASC`
      )
      .all();

    res.json({ kits, stations: buildStationLoads(0) });
  });

  router.post('/mrp/simulate', requireAuth, requirePermission('ops:inventory'), (req, res) => {
    const kitId = typeof req.body?.kitId === 'string' ? req.body.kitId : 'kit-laminar-01';
    const orderQty = Math.max(1, Math.min(500, Math.round(Number(req.body?.orderQty) || 50)));
    const isCustomBoard = Boolean(req.body?.isCustomBoard);

    const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(kitId) as
      | { id: string; name_en: string; sub_assembly_stock: number }
      | undefined;
    if (!kit) {
      res.status(404).json({ errorFa: 'کیت یافت نشد.', errorEn: 'Kit not found.' });
      return;
    }

    const coveredByBuffer = isCustomBoard ? 0 : Math.min(kit.sub_assembly_stock, orderQty);
    const toManufacture = Math.max(0, orderQty - coveredByBuffer);
    const mode = toManufacture === 0 ? 'MTS_BUFFER' : 'MTO_CASCADE';

    const activeBom = db
      .prepare('SELECT id FROM bom_revisions WHERE kit_id = ? AND is_active = 1 LIMIT 1')
      .get(kit.id) as { id: string } | undefined;

    const bomRows = activeBom
      ? (db
          .prepare(
            `SELECT b.comment, b.quantity, b.matched_part_code,
                    p.stock_qty, p.scrap_pct, p.in_transit_qty, p.recommended_pack_qty,
                    p.substitute_part_code, sub.stock_qty AS sub_stock
             FROM bom_items b
             LEFT JOIN stores_parts p ON p.part_code = b.matched_part_code
             LEFT JOIN stores_parts sub ON sub.part_code = p.substitute_part_code
             WHERE b.revision_id = ?`
          )
          .all(activeBom.id) as unknown as Array<{
          comment: string;
          quantity: number;
          matched_part_code: string | null;
          stock_qty: number | null;
          scrap_pct: number | null;
          in_transit_qty: number | null;
          recommended_pack_qty: number | null;
          substitute_part_code: string | null;
          sub_stock: number | null;
        }>)
      : [];

    const shortages = bomRows.map((row) => {
      const grossQty =
        toManufacture > 0 ? computeGrossComponentQty(toManufacture, row.quantity, row.scrap_pct ?? 2.5) : 0;
      const availableQty = (row.stock_qty ?? 0) + (row.in_transit_qty ?? 0);
      const shortageQty = computeNetShortage(grossQty, row.stock_qty ?? 0, row.in_transit_qty ?? 0, 0);
      const pack = row.recommended_pack_qty ?? 100;
      const suggestedPackPo = shortageQty > 0 ? Math.ceil(shortageQty / pack) * pack : 0;
      return {
        partCode: row.matched_part_code || row.comment,
        comment: row.comment,
        grossQty,
        availableQty,
        shortageQty,
        substitutePartCode: row.substitute_part_code,
        substituteStock: row.sub_stock,
        suggestedPackPo,
      };
    });

    const projectedStations = buildStationLoads(toManufacture);
    const maxLoad = Math.max(...projectedStations.map((s) => s.loadPct), 20);
    const hasShortage = shortages.some((s) => s.shortageQty > 0);
    const estimatedCompletionDays =
      mode === 'MTS_BUFFER'
        ? Math.max(2, Math.ceil(orderQty / 20))
        : Math.max(4, Math.ceil((maxLoad / 100) * 6) + (hasShortage ? 5 : 0));

    const estimatedDeliveryDate = new Date(
      Date.now() + estimatedCompletionDays * 86400000
    ).toISOString();

    res.json({
      kitId: kit.id,
      kitNameEn: kit.name_en,
      orderQty,
      mode,
      coveredByBuffer,
      toManufacture,
      estimatedCompletionDays,
      estimatedDeliveryDate,
      shortages,
      projectedStations,
    });
  });

  // ------------------------------------------------------------------
  // PHASE 6: VIP PAYMENT SLA ENGINE (5-DAY DEPOSIT / 10-DAY HOLD) & PAID RMA
  // ------------------------------------------------------------------
  router.post(
    '/sales/sla-run',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const nowMs = Date.now();
      const orders = db
        .prepare("SELECT * FROM production_orders WHERE sla_state IN ('AWAITING_DEPOSIT','DELIVERY_HOLD')")
        .all() as unknown as Array<{
        id: string;
        client_name: string;
        total_irr: number;
        prepayment_pct: number;
        deposit_paid: number;
        balance_paid: number;
        deposit_due_at: string | null;
        hold_expires_at: string | null;
        sla_state: string;
      }>;

      let cancelledUnpaid = 0;
      let convertedToCredit = 0;

      db.exec('BEGIN IMMEDIATE');
      try {
        for (const ord of orders) {
          if (
            ord.sla_state === 'AWAITING_DEPOSIT' &&
            !ord.deposit_paid &&
            ord.deposit_due_at &&
            new Date(ord.deposit_due_at).getTime() < nowMs
          ) {
            db.prepare(
              "UPDATE production_orders SET sla_state = 'CANCELLED_UNPAID', status = 'Auto-Cancelled (5-Day Deposit SLA Expired — Stock Released)' WHERE id = ?"
            ).run(ord.id);
            cancelledUnpaid++;
          } else if (
            ord.sla_state === 'DELIVERY_HOLD' &&
            ord.deposit_paid &&
            !ord.balance_paid &&
            ord.hold_expires_at &&
            new Date(ord.hold_expires_at).getTime() < nowMs
          ) {
            const creditIrr = Math.round((ord.total_irr * ord.prepayment_pct) / 100);
            db.prepare(
              "UPDATE production_orders SET sla_state = 'CONVERTED_STORE_CREDIT', store_credit_irr = ?, status = '10-Day Hold Expired -> 50% Deposit Converted to Open Customer Store Credit' WHERE id = ?"
            ).run(creditIrr, ord.id);
            convertedToCredit++;
          }
        }
        db.exec('COMMIT');

        insertAuditLog({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `اجرای موتور SLA پرداخت: ${cancelledUnpaid} لغو خودکار ۵روزه، ${convertedToCredit} تبدیل به اعتبار فروشگاه`,
          actionEn: `Executed Payment SLA Engine: ${cancelledUnpaid} auto-cancelled (5d), ${convertedToCredit} converted to Store Credit (10d)`,
          target: 'sales/sla-engine',
          severity: cancelledUnpaid + convertedToCredit > 0 ? 'warning' : 'info',
          ipAddress: req.ip,
        });

        res.json({ ok: true, cancelledUnpaid, convertedToCredit });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در اجرای موتور SLA.', errorEn: 'SLA run failed.' });
      }
    }
  );

  router.patch(
    '/sales/orders/:id/verify-deposit',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const bankRef = typeof req.body?.bankRef === 'string' && req.body.bankRef.trim()
        ? req.body.bankRef.trim().slice(0, 64)
        : `PAYA-${Date.now().toString().slice(-5)}`;
      const ord = db.prepare('SELECT * FROM production_orders WHERE id = ?').get(id) as
        | {
            id: string;
            client_name: string;
            total_irr: number;
            prepayment_pct: number;
            deposit_paid: number;
            sla_state: string;
          }
        | undefined;
      if (!ord) {
        res.status(404).json({ errorFa: 'سفارش یافت نشد.', errorEn: 'Order not found.' });
        return;
      }
      if (ord.deposit_paid === 1) {
        res.status(409).json({
          errorFa: 'پیش‌پرداخت این سفارش قبلاً تایید و در دفتر کل ثبت شده است.',
          errorEn: 'Order deposit has already been verified and posted to GL.',
        });
        return;
      }
      if (ord.sla_state === 'CANCELLED_UNPAID' || ord.sla_state === 'CONVERTED_STORE_CREDIT') {
        res.status(409).json({
          errorFa: 'سفارش لغوشده یا تبدیل‌شده به اعتبار قابل تایید نیست.',
          errorEn: 'Cancelled or store-credit converted orders cannot be verified.',
        });
        return;
      }

      const depositIrr = Math.round((ord.total_irr * ord.prepayment_pct) / 100);
      db.exec('BEGIN IMMEDIATE');
      try {
        const upd = db
          .prepare(
            "UPDATE production_orders SET deposit_paid = 1, sla_state = 'IN_PRODUCTION', status = 'Deposit Verified via Bank Transfer — In Production' WHERE id = ? AND deposit_paid = 0"
          )
          .run(id);
        if (upd.changes === 0) {
          db.exec('ROLLBACK');
          res.status(409).json({
            errorFa: 'پیش‌پرداخت قبلاً تایید شده است.',
            errorEn: 'Order deposit already verified.',
          });
          return;
        }
        postBalancedJournalEntry({
          voucherType: 'BANK_TRANSFER',
          referenceNo: bankRef,
          memo: `${ord.client_name} — ${ord.prepayment_pct}% Deposit Verified (${ord.id})`,
          createdBy: auth.user.fullNameEn,
          lines: [
            { accountCode: '1010', partyType: 'VIP_CLIENT', partyId: ord.client_name, debitIrr: depositIrr, creditIrr: 0 },
            { accountCode: '2010', partyType: 'VIP_CLIENT', partyId: ord.client_name, debitIrr: 0, creditIrr: depositIrr },
          ],
        });
        db.exec('COMMIT');
        res.json({ ok: true });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در تایید پیش‌پرداخت.', errorEn: 'Deposit verify failed.' });
      }
    }
  );

  router.patch(
    '/sales/orders/:id/verify-balance',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const bankRef = typeof req.body?.bankRef === 'string' && req.body.bankRef.trim()
        ? req.body.bankRef.trim().slice(0, 64)
        : `SATNA-${Date.now().toString().slice(-5)}`;
      const ord = db.prepare('SELECT * FROM production_orders WHERE id = ?').get(id) as
        | {
            id: string;
            client_name: string;
            total_irr: number;
            prepayment_pct: number;
            balance_paid: number;
            sla_state: string;
          }
        | undefined;
      if (!ord) {
        res.status(404).json({ errorFa: 'سفارش یافت نشد.', errorEn: 'Order not found.' });
        return;
      }
      if (ord.balance_paid === 1) {
        res.status(409).json({
          errorFa: 'تسویه نهایی این سفارش قبلاً ثبت شده است.',
          errorEn: 'Final balance for this order has already been verified and posted to GL.',
        });
        return;
      }
      if (ord.sla_state === 'CANCELLED_UNPAID' || ord.sla_state === 'CONVERTED_STORE_CREDIT') {
        res.status(409).json({
          errorFa: 'سفارش لغوشده قابل تسویه نیست.',
          errorEn: 'Cancelled or store-credit converted orders cannot be settled.',
        });
        return;
      }

      const depositIrr = Math.round((ord.total_irr * ord.prepayment_pct) / 100);
      const balanceIrr = Math.max(0, ord.total_irr - depositIrr);
      db.exec('BEGIN IMMEDIATE');
      try {
        const upd = db
          .prepare(
            "UPDATE production_orders SET deposit_paid = 1, balance_paid = 1, sla_state = 'SHIPPED', status = 'Paid in Full (Non-VAT) & Dispatched' WHERE id = ? AND balance_paid = 0"
          )
          .run(id);
        if (upd.changes === 0) {
          db.exec('ROLLBACK');
          res.status(409).json({
            errorFa: 'تسویه نهایی قبلاً انجام شده است.',
            errorEn: 'Final balance already verified.',
          });
          return;
        }

        postBalancedJournalEntry({
          voucherType: 'INVOICE',
          referenceNo: bankRef,
          memo: `${ord.client_name} — Final Balance & Non-VAT Revenue Recognition (${ord.id})`,
          createdBy: auth.user.fullNameEn,
          lines: [
            { accountCode: '1010', partyType: 'VIP_CLIENT', partyId: ord.client_name, debitIrr: balanceIrr, creditIrr: 0 },
            { accountCode: '2010', partyType: 'VIP_CLIENT', partyId: ord.client_name, debitIrr: depositIrr, creditIrr: 0 },
            { accountCode: '4010', partyType: 'VIP_CLIENT', partyId: ord.client_name, debitIrr: 0, creditIrr: ord.total_irr },
          ],
        });
        db.exec('COMMIT');
        res.json({ ok: true });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در تسویه نهایی.', errorEn: 'Balance verify failed.' });
      }
    }
  );

  router.post(
    '/sales/rma',
    requireAuth,
    requirePermission('ops:rma'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const clientName = typeof req.body?.clientName === 'string' ? req.body.clientName.trim() : '';
      const kitNameEn = typeof req.body?.kitNameEn === 'string' ? req.body.kitNameEn.trim() : '';
      const damageReason =
        typeof req.body?.damageReason === 'string' && req.body.damageReason.trim()
          ? req.body.damageReason.trim()
          : 'Power Surge / Miswiring';
      const repairHours = Math.max(0.5, Number(req.body?.repairHours) || 1.5);
      const isWarranty = Boolean(req.body?.isWarranty);
      const revenueToman = isWarranty ? 0 : Math.max(0, Math.round(Number(req.body?.revenueToman) || 3500000));
      const reworkCostToman = Math.max(100000, Math.round(Number(req.body?.reworkCostToman) || 1100000));

      if (!clientName || !kitNameEn) {
        res.status(400).json({ errorFa: 'نام مشتری و کیت الزامی است.', errorEn: 'Client and kit required.' });
        return;
      }

      const id = `RMA-${Date.now().toString().slice(-4)}`;
      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO rma_repairs (id, kit_name_fa, kit_name_en, client_name, damage_reason, repair_hours, parts_used_json, is_warranty, revenue_toman, rework_cost_toman, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, '["BT139-600E"]', ?, ?, ?, 'open', ?)`
        ).run(id, kitNameEn, kitNameEn, clientName, damageReason, repairHours, isWarranty ? 1 : 0, revenueToman, reworkCostToman, now);

        if (revenueToman > 0) {
          postBalancedJournalEntry({
            voucherType: 'INVOICE',
            referenceNo: id,
            memo: `Paid Field RMA Non-VAT Invoice (${clientName} — ${kitNameEn})`,
            createdBy: auth.user.fullNameEn,
            lines: [
              { accountCode: '1200', partyType: 'VIP_CLIENT', partyId: clientName, debitIrr: revenueToman * 10, creditIrr: 0 },
              { accountCode: '4030', partyType: 'VIP_CLIENT', partyId: clientName, debitIrr: 0, creditIrr: revenueToman * 10 },
            ],
          });
        }
        db.exec('COMMIT');
        res.status(201).json({ ok: true, id });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در ثبت RMA.', errorEn: 'Failed to log RMA.' });
      }
    }
  );

  // ------------------------------------------------------------------
  // PHASE 7: FULL DOUBLE-ENTRY ACCOUNTING, PAYROLL & CASH ADVANCE ROLLOVER
  // ------------------------------------------------------------------
  function computeAccountingSnapshot() {
    const accounts = db
      .prepare(
        `SELECT a.code, a.name_fa AS nameFa, a.name_en AS nameEn, a.type,
                COALESCE(SUM(l.debit_irr), 0) AS totalDebit,
                COALESCE(SUM(l.credit_irr), 0) AS totalCredit
         FROM accounts a
         LEFT JOIN journal_lines l ON l.account_code = a.code
         GROUP BY a.code
         ORDER BY a.code ASC`
      )
      .all() as unknown as Array<{
      code: string;
      nameFa: string;
      nameEn: string;
      type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
      totalDebit: number;
      totalCredit: number;
    }>;

    const mappedAccounts = accounts.map((a) => {
      const balanceIrr =
        a.type === 'ASSET' || a.type === 'EXPENSE'
          ? a.totalDebit - a.totalCredit
          : a.totalCredit - a.totalDebit;
      return {
        code: a.code,
        nameFa: a.nameFa,
        nameEn: a.nameEn,
        type: a.type,
        balanceIrr,
      };
    });

    const sumByType = (type: string) =>
      mappedAccounts.filter((a) => a.type === type).reduce((s, a) => s + a.balanceIrr, 0);

    const totalRevenueIrr = sumByType('REVENUE');
    const totalExpenseIrr = sumByType('EXPENSE');
    const netProfitIrr = totalRevenueIrr - totalExpenseIrr;
    const totalAssetsIrr = sumByType('ASSET');
    const totalLiabilitiesIrr = sumByType('LIABILITY');
    const totalEquityIrr = sumByType('EQUITY') + netProfitIrr;

    const rawJournals = db
      .prepare(
        `SELECT id, posting_date AS postingDate, voucher_type AS voucherType,
                reference_no AS referenceNo, memo, created_by AS createdBy
         FROM journal_entries ORDER BY posting_date DESC LIMIT 30`
      )
      .all() as unknown as Array<{
      id: string;
      postingDate: string;
      voucherType: string;
      referenceNo: string | null;
      memo: string;
      createdBy: string;
    }>;

    const journals = rawJournals.map((je) => {
      const lines = db
        .prepare(
          `SELECT l.id, l.account_code AS accountCode, a.name_en AS accountNameEn,
                  l.party_type AS partyType, l.party_id AS partyId,
                  l.debit_irr AS debitIrr, l.credit_irr AS creditIrr
           FROM journal_lines l
           JOIN accounts a ON a.code = l.account_code
           WHERE l.journal_entry_id = ?`
        )
        .all(je.id) as unknown as Array<{
        id: string;
        accountCode: string;
        accountNameEn: string;
        partyType: string | null;
        partyId: string | null;
        debitIrr: number;
        creditIrr: number;
      }>;
      const totalDebitIrr = lines.reduce((s, l) => s + l.debitIrr, 0);
      const totalCreditIrr = lines.reduce((s, l) => s + l.creditIrr, 0);
      return { ...je, totalDebitIrr, totalCreditIrr, lines };
    });

    const workers = db
      .prepare(
        `SELECT u.id AS workerId, u.full_name_fa AS nameFa, u.full_name_en AS nameEn, u.email,
                u.pay_type AS payType,
                COALESCE(m.piecework_units, 0) AS pieceworkUnits,
                COALESCE(m.piecework_earned_toman, 0) AS pieceworkEarnedToman,
                COALESCE(m.open_advance_toman, 0) AS openAdvanceToman,
                COALESCE(m.strikes, 0) AS strikes,
                COALESCE(m.penalties_toman, 0) AS penaltiesToman,
                COALESCE(m.last_qa_note, '') AS lastQaNote
         FROM users u
         LEFT JOIN worker_metrics m ON m.worker_id = u.id
         WHERE u.role = 'worker'
         ORDER BY u.employee_code ASC`
      )
      .all();

    return {
      accounts: mappedAccounts,
      journals,
      workers,
      statements: {
        totalRevenueIrr,
        totalExpenseIrr,
        netProfitIrr,
        totalAssetsIrr,
        totalLiabilitiesIrr,
        totalEquityIrr,
        balanced: totalAssetsIrr === totalLiabilitiesIrr + totalEquityIrr,
      },
    };
  }

  router.get('/accounting/overview', requireAuth, requirePermission('finance:view'), (_req, res) => {
    res.json(computeAccountingSnapshot());
  });

  // Worker Cash Advance Rollover -> automatically books Worker Advances & Receivables vs Cashbox/Bank
  router.post(
    '/accounting/advance',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const workerId = typeof req.body?.workerId === 'string' ? req.body.workerId : '';
      const amountToman = Math.max(100000, Math.round(Number(req.body?.amountToman) || 0));
      const sourceAccount = req.body?.sourceAccount === '1010' ? '1010' : '1020';
      const refNo = typeof req.body?.referenceNo === 'string' ? req.body.referenceNo.trim() : `ADV-${Date.now().toString().slice(-5)}`;

      const worker = db.prepare('SELECT id, full_name_en FROM users WHERE id = ?').get(workerId) as
        | { id: string; full_name_en: string }
        | undefined;
      if (!worker) {
        res.status(404).json({ errorFa: 'کاربر کارگاه یافت نشد.', errorEn: 'Worker not found.' });
        return;
      }

      const amountIrr = amountToman * 10;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO worker_metrics (worker_id, piecework_units, piecework_earned_toman, open_advance_toman, strikes, penalties_toman, last_qa_note)
           VALUES (?, 0, 0, ?, 0, 0, 'Cash advance issued')
           ON CONFLICT(worker_id) DO UPDATE SET
             open_advance_toman = open_advance_toman + ?,
             last_qa_note = 'Cash advance rolled into receivables'`
        ).run(worker.id, amountToman, amountToman);

        const jeId = postBalancedJournalEntry({
          voucherType: 'CASH_ADVANCE',
          referenceNo: refNo,
          memo: `Cash Advance Rollover to ${worker.full_name_en} (${amountToman.toLocaleString()} Toman)`,
          createdBy: auth.user.fullNameEn,
          lines: [
            {
              accountCode: '1300',
              partyType: 'WORKER',
              partyId: worker.id,
              debitIrr: amountIrr,
              creditIrr: 0,
            },
            { accountCode: sourceAccount, debitIrr: 0, creditIrr: amountIrr },
          ],
        });

        db.exec('COMMIT');
        res.status(201).json({ ok: true, jeId });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در ثبت مساعده.', errorEn: 'Cash advance failed.' });
      }
    }
  );

  // ------------------------------------------------------------------
  // PHASE 8: WAREHOUSE PREDICTION & SMART DEMAND FORECASTING ENGINE
  // ------------------------------------------------------------------
  function buildPredictionsSnapshot() {
    const parts = db
      .prepare(
        `SELECT part_code, comment, supplier_name, bin_location, stock_qty, in_transit_qty,
                recommended_pack_qty, mac_irr, lead_time_days, daily_30, daily_60, daily_90,
                last_moved_days_ago, monthly_price_growth_pct
         FROM stores_parts`
      )
      .all() as unknown as Array<{
      part_code: string;
      comment: string;
      supplier_name: string;
      bin_location: string;
      stock_qty: number;
      in_transit_qty: number;
      recommended_pack_qty: number;
      mac_irr: number;
      lead_time_days: number;
      daily_30: number;
      daily_60: number;
      daily_90: number;
      last_moved_days_ago: number;
      monthly_price_growth_pct: number;
    }>;

    const forecasts = parts.map((p) => {
      const dailyBurn = computeWeightedDailyBurn(p.daily_30, p.daily_60, p.daily_90);
      const scheduledBurn = Number((dailyBurn * 0.25).toFixed(2));
      const runwayDays = computeRunwayDays(p.stock_qty, p.in_transit_qty, dailyBurn, scheduledBurn);
      const status = getRunwayStatus(runwayDays, p.lead_time_days);
      const suggestedOrderQty = computePackAlignedOrderQty(
        dailyBurn + scheduledBurn,
        30,
        p.stock_qty + p.in_transit_qty,
        p.recommended_pack_qty
      );
      return {
        partCode: p.part_code,
        comment: p.comment,
        supplierName: p.supplier_name,
        binLocation: p.bin_location,
        stockQty: p.stock_qty,
        inTransitQty: p.in_transit_qty,
        dailyBurn,
        scheduledBurn,
        runwayDays,
        leadTimeDays: p.lead_time_days,
        status,
        suggestedOrderQty,
        suggestedPackSize: p.recommended_pack_qty,
        estimatedOrderIrr: suggestedOrderQty * p.mac_irr,
        lastMovedDaysAgo: p.last_moved_days_ago,
        lockedCapitalIrr: p.stock_qty * p.mac_irr,
        monthlyPriceGrowthPct: p.monthly_price_growth_pct,
      };
    });

    const kits = db
      .prepare('SELECT id, code, name_fa AS nameFa, name_en AS nameEn, sub_assembly_stock AS subAssemblyStock FROM kits')
      .all() as unknown as Array<{
      id: string;
      code: string;
      nameFa: string;
      nameEn: string;
      subAssemblyStock: number;
    }>;

    const bufferDepletion = kits.map((k) => {
      const dailyVipDemand = 3.2;
      const boardsAbove30 = Math.max(0, k.subAssemblyStock - 30);
      const daysUntilBelow30 = Math.round(boardsAbove30 / dailyVipDemand);
      return {
        kitId: k.id,
        code: k.code,
        nameFa: k.nameFa,
        nameEn: k.nameEn,
        subAssemblyStock: k.subAssemblyStock,
        daysUntilBelow30,
        projectedDate: new Date(Date.now() + daysUntilBelow30 * 86400000).toISOString(),
      };
    });

    const deadStock = forecasts.filter((f) => f.lastMovedDaysAgo >= 120);
    const inflationAlerts = forecasts.filter((f) => f.monthlyPriceGrowthPct >= 10);

    return {
      forecasts: forecasts.sort((a, b) => a.runwayDays - b.runwayDays),
      bufferDepletion,
      deadStock,
      inflationAlerts,
    };
  }

  router.get('/predictions/overview', requireAuth, requirePermission('ops:inventory'), (_req, res) => {
    res.json(buildPredictionsSnapshot());
  });

  // ------------------------------------------------------------------
  // PHASE 9 & 10: EXECUTIVE BI SUITE & IMMUTABLE AUDIT LOGS
  // ------------------------------------------------------------------
  router.get(
    '/executive/bi',
    requireAuth,
    requirePermission('analytics:executive'),
    (_req, res) => {
      const accounting = computeAccountingSnapshot();
      const predictions = buildPredictionsSnapshot();

      const defectPareto = [
        { cause: 'Cold Solder', count: 14, cumulativePct: 45 },
        { cause: 'Bad Triac (BT139)', count: 9, cumulativePct: 74 },
        { cause: 'Wrong Orientation', count: 5, cumulativePct: 90 },
        { cause: 'Thermal Stress', count: 3, cumulativePct: 100 },
      ];

      const oemScorecard = [
        { client: 'Tashakor Lab Systems', volume: 88, netMarginPct: 34, paidOnTimePct: 92, rmaRevenueToman: 4200000 },
        { client: 'Shakibaei Industrial', volume: 72, netMarginPct: 31, paidOnTimePct: 68, rmaRevenueToman: 6800000 },
        { client: 'Kermani Medical', volume: 54, netMarginPct: 36, paidOnTimePct: 100, rmaRevenueToman: 1800000 },
        { client: 'Shimaz Lab Co.', volume: 46, netMarginPct: 33, paidOnTimePct: 85, rmaRevenueToman: 2400000 },
        { client: 'Monzavi Lab Equip', volume: 38, netMarginPct: 29, paidOnTimePct: 55, rmaRevenueToman: 3100000 },
        { client: 'Hastaran Medical', volume: 29, netMarginPct: 35, paidOnTimePct: 95, rmaRevenueToman: 4200000 },
        { client: 'Badraqnezhad Equip', volume: 22, netMarginPct: 32, paidOnTimePct: 88, rmaRevenueToman: 6800000 },
      ];

      const auditLogs = db
        .prepare(
          `SELECT id, timestamp, actor_name AS actorName, actor_role AS actorRole,
                  action_fa AS actionFa, action_en AS actionEn, target, severity,
                  ip_address AS ipAddress
           FROM audit_logs ORDER BY timestamp DESC LIMIT 50`
        )
        .all();

      const strikes = db
        .prepare(
          `SELECT id, worker_id AS workerId, worker_name AS workerName,
                  work_order_id AS workOrderId, defect_cause AS defectCause,
                  strike_number AS strikeNumber, penalty_irr AS penaltyIrr,
                  notes, created_at AS createdAt
           FROM quality_strikes ORDER BY created_at DESC LIMIT 30`
        )
        .all();

      const userRoleRows = db
        .prepare(
          `SELECT role, COUNT(*) AS count,
                  SUM(CASE WHEN phone_verified = 1 THEN 1 ELSE 0 END) AS verifiedPhones
           FROM users
           GROUP BY role`
        )
        .all() as unknown as Array<{ role: string; count: number; verifiedPhones: number }>;

      const totalUsers = userRoleRows.reduce((s, r) => s + r.count, 0);
      const verifiedPhones = userRoleRows.reduce((s, r) => s + (r.verifiedPhones || 0), 0);
      const passkeyUsers = (
        db.prepare('SELECT COUNT(DISTINCT user_id) AS count FROM webauthn_credentials').get() as {
          count: number;
        }
      ).count;

      const marginRow = db
        .prepare(
          `SELECT COALESCE(SUM(margin_captured_irr), 0) AS total
           FROM procurement_margin_logs
           WHERE rule_triggered = 'CHEAPER_BUY_MARGIN_CAPTURED'`
        )
        .get() as { total: number };

      const crmRows = db
        .prepare('SELECT stage, COUNT(*) AS count, COALESCE(SUM(estimated_monthly_boards), 0) AS boards FROM crm_leads GROUP BY stage')
        .all() as unknown as Array<{ stage: string; count: number; boards: number }>;

      res.json({
        accounting,
        predictions,
        defectPareto,
        oemScorecard,
        auditLogs,
        strikes,
        procurementMarginIrr: marginRow?.total ?? 0,
        crmFunnel: crmRows,
        userStats: {
          totalUsers,
          verifiedPhones,
          passkeyUsers,
          byRole: userRoleRows,
        },
      });
    }
  );

  // Mount Phase 15–17 modular enterprise routers
  mountCommsRoutes(router, requireAuth, requirePermission);
  mountLogisticsRoutes(router, requireAuth, requirePermission);
  mountSopRoutes(router, requireAuth, requirePermission);
  mountVendorPortalRoutes(router, requirePermission);
  mountCalibrationAttendanceRoutes(router, requireAuth, requirePermission);
  mountCopilotIotRoutes(router, requireAuth, requirePermission);
  mountSettingsRoutes(router, requireAuth, requirePermission);
  mountAccountingV2Routes(router, requireAuth, requirePermission);
  mountCrmV2Routes(router, requireAuth, requirePermission);
  mountMesRoutes(router, requireAuth, requirePermission);
}
