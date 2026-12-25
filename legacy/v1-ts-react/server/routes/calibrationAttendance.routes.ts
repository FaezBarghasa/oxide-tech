import express from 'express';
import { db } from '../db.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import { runHourlyMaintenanceCycle } from '../jobs/slaWorker.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

export function mountCalibrationAttendanceRoutes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // ------------------------------------------------------------------
  // PHASE 16A: WORKSHOP EQUIPMENT CALIBRATION LOG
  // ------------------------------------------------------------------
  router.get('/equipment/calibrations', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.effectiveRole === 'vip_client' || req.auth!.effectiveRole === 'visitor') {
      res.status(403).json({ errorFa: 'دسترسی محدود به پرسنل کارگاه.', errorEn: 'Workshop staff access required.' });
      return;
    }

    const equipment = db
      .prepare('SELECT * FROM equipment_calibrations ORDER BY next_due_at ASC')
      .all();
    res.json({ equipment });
  });

  router.post('/equipment/calibrations/:id/certify', requireAuth, (req: AuthedRequest, res) => {
    if (!['super_admin', 'operations', 'worker'].includes(req.auth!.effectiveRole)) {
      res.status(403).json({ errorFa: 'مجاز نیست.', errorEn: 'Forbidden.' });
      return;
    }

    const id = String(req.params.id);
    const eq = db.prepare('SELECT * FROM equipment_calibrations WHERE id = ?').get(id) as
      | { id: string; asset_code: string; interval_days: number; last_reading: string }
      | undefined;

    if (!eq) {
      res.status(404).json({ errorFa: 'تجهیز آزمایشگاهی یافت نشد.', errorEn: 'Equipment record not found.' });
      return;
    }

    const { reading } = (req.body || {}) as { reading?: string };
    const now = new Date();
    const nextDue = new Date(now.getTime() + eq.interval_days * 86400000).toISOString();

    db.prepare(
      `UPDATE equipment_calibrations
       SET last_calibrated_at = ?, next_due_at = ?, last_reading = ?, status = 'CERTIFIED', updated_at = ?
       WHERE id = ?`
    ).run(now.toISOString(), nextDue, reading?.trim() || 'Passed reference check', now.toISOString(), id);

    // Mark matching calibration To-Do as DONE
    db.prepare(
      `UPDATE todos SET status = 'DONE' WHERE source_type = 'CALIBRATION' AND source_ref_id = ?`
    ).run(eq.asset_code);

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `ثبت کالیبراسیون مجدد تجهیز ${eq.asset_code}`,
      actionEn: `Recertified calibration for ${eq.asset_code}`,
      target: eq.asset_code,
      before: { lastReading: eq.last_reading },
      after: { reading: reading?.trim() || 'Passed reference check', nextDue },
    });

    res.json({ ok: true, id, nextDueAt: nextDue, status: 'CERTIFIED' });
  });

  router.post('/equipment/calibrations/sync-reminders', requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const report = runHourlyMaintenanceCycle(req.auth!.user.fullNameEn);
    res.json({ ok: true, report });
  });

  // ------------------------------------------------------------------
  // PHASE 16B: BIOMETRIC SHIFT ATTENDANCE & LEAVE MANAGEMENT
  // ------------------------------------------------------------------
  router.get('/attendance/overview', requireAuth, (req: AuthedRequest, res) => {
    const role = req.auth!.effectiveRole;
    if (role === 'vip_client' || role === 'visitor') {
      res.status(403).json({ errorFa: 'دسترسی محدود به پرسنل.', errorEn: 'Staff access required.' });
      return;
    }

    const isManager = role === 'super_admin' || role === 'operations';
    const shifts = isManager
      ? db.prepare('SELECT * FROM shift_attendance ORDER BY check_in_at DESC LIMIT 80').all()
      : db
          .prepare('SELECT * FROM shift_attendance WHERE user_id = ? ORDER BY check_in_at DESC LIMIT 40')
          .all(req.auth!.user.id);

    const leaves = isManager
      ? db.prepare('SELECT * FROM leave_requests ORDER BY created_at DESC LIMIT 60').all()
      : db
          .prepare('SELECT * FROM leave_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
          .all(req.auth!.user.id);

    const activeShift = db
      .prepare('SELECT * FROM shift_attendance WHERE user_id = ? AND check_out_at IS NULL ORDER BY check_in_at DESC LIMIT 1')
      .get(req.auth!.user.id);

    res.json({ shifts, leaves, activeShift: activeShift || null });
  });

  router.post('/attendance/check-in', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.effectiveRole === 'vip_client' || req.auth!.effectiveRole === 'visitor') {
      res.status(403).json({ errorFa: 'مجاز نیست.', errorEn: 'Staff only.' });
      return;
    }

    const open = db
      .prepare('SELECT id FROM shift_attendance WHERE user_id = ? AND check_out_at IS NULL')
      .get(req.auth!.user.id);
    if (open) {
      res.status(409).json({
        errorFa: 'شیفت کاری فعال هم‌اکنون در حال ثبت است.',
        errorEn: 'An active shift is already clocked in.',
      });
      return;
    }

    const { authMethod, notes } = (req.body || {}) as { authMethod?: string; notes?: string };
    const now = new Date().toISOString();
    const id = `ATT-${Date.now().toString().slice(-6)}`;

    db.prepare(
      `INSERT INTO shift_attendance (id, user_id, user_name, shift_date, check_in_at, check_out_at, auth_method, worked_minutes, overtime_minutes, notes)
       VALUES (?, ?, ?, ?, ?, NULL, ?, 0, 0, ?)`
    ).run(
      id,
      req.auth!.user.id,
      req.auth!.user.fullNameEn,
      now.slice(0, 10),
      now,
      authMethod === 'PASSWORD_FALLBACK' ? 'PASSWORD_FALLBACK' : 'WEBAUTHN_BIOMETRIC',
      notes?.trim() || '1-tap mobile shift start'
    );

    res.status(201).json({ ok: true, id, checkInAt: now });
  });

  router.post('/attendance/check-out', requireAuth, (req: AuthedRequest, res) => {
    const active = db
      .prepare(
        'SELECT id, check_in_at FROM shift_attendance WHERE user_id = ? AND check_out_at IS NULL ORDER BY check_in_at DESC LIMIT 1'
      )
      .get(req.auth!.user.id) as { id: string; check_in_at: string } | undefined;

    if (!active) {
      res.status(404).json({ errorFa: 'شیفت فعالی برای پایان یافت نشد.', errorEn: 'No active shift found.' });
      return;
    }

    const now = new Date();
    const diffMin = Math.max(1, Math.round((now.getTime() - new Date(active.check_in_at).getTime()) / 60000));
    const overtimeMin = Math.max(0, diffMin - 480); // 8h standard shift = 480 min

    db.prepare(
      `UPDATE shift_attendance SET check_out_at = ?, worked_minutes = ?, overtime_minutes = ? WHERE id = ?`
    ).run(now.toISOString(), diffMin, overtimeMin, active.id);

    res.json({ ok: true, id: active.id, workedMinutes: diffMin, overtimeMinutes: overtimeMin });
  });

  router.post('/attendance/leave', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.effectiveRole === 'vip_client' || req.auth!.effectiveRole === 'visitor') {
      res.status(403).json({ errorFa: 'مجاز نیست.', errorEn: 'Staff only.' });
      return;
    }

    const { leaveType, startDate, endDate, reason } = (req.body || {}) as {
      leaveType?: 'ANNUAL' | 'SICK' | 'UNPAID' | 'HOURLY';
      startDate?: string;
      endDate?: string;
      reason?: string;
    };

    const validTypes = ['ANNUAL', 'SICK', 'UNPAID', 'HOURLY'];
    if (!leaveType || !validTypes.includes(leaveType) || !startDate?.trim() || !endDate?.trim() || !reason?.trim()) {
      res.status(400).json({
        errorFa: 'نوع مرخصی، تاریخ شروع/پایان و دلیل الزامی است.',
        errorEn: 'leaveType, startDate, endDate, and reason are required.',
      });
      return;
    }

    const id = `LV-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO leave_requests (id, user_id, user_name, leave_type, start_date, end_date, reason, status, reviewed_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', NULL, ?)`
    ).run(id, req.auth!.user.id, req.auth!.user.fullNameEn, leaveType, startDate.trim(), endDate.trim(), reason.trim(), now);

    res.status(201).json({ ok: true, id, status: 'PENDING' });
  });

  router.patch('/attendance/leave/:id', requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const { status } = (req.body || {}) as { status?: 'APPROVED' | 'REJECTED' };
    if (status !== 'APPROVED' && status !== 'REJECTED') {
      res.status(400).json({ errorFa: 'وضعیت باید تایید یا رد باشد.', errorEn: 'Status must be APPROVED or REJECTED.' });
      return;
    }

    const existing = db.prepare('SELECT id, user_name FROM leave_requests WHERE id = ?').get(id) as
      | { id: string; user_name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ errorFa: 'درخواست مرخصی یافت نشد.', errorEn: 'Leave request not found.' });
      return;
    }

    db.prepare('UPDATE leave_requests SET status = ?, reviewed_by = ? WHERE id = ?').run(
      status,
      req.auth!.user.fullNameEn,
      id
    );

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `بررسی مرخصی ${existing.user_name}: ${status}`,
      actionEn: `Reviewed leave request ${id} for ${existing.user_name}: ${status}`,
      target: id,
    });

    res.json({ ok: true, id, status });
  });
}
