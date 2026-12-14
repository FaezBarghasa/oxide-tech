import type { Router } from 'express';
import { db, insertAuditLog, mapUserRow } from '../db.ts';
import type { UserRow } from '../db.ts';
import {
  hashPassword,
  isValidPhoneNumber,
  normalizePhone,
  normalizeUsername,
  userHasPermission,
} from '../security.ts';
import type { CrmStage } from '../../src/types/auth.ts';
import type {
  AuthedRequest,
  RequireAuthMiddleware,
  RequirePermissionMiddleware,
} from './types.ts';

const VALID_STAGES: CrmStage[] = [
  'NEW_CALL',
  'CONSULTATION',
  'SAMPLE_SENT',
  'QUOTE_SENT',
  'WON_VIP',
];

const VALID_CHANNELS = ['CALL', 'WHATSAPP', 'EMAIL', 'MEETING'] as const;

export function mountCrmRoutes(
  router: Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // ------------------------------------------------------------------
  // PHASE 8: INDUSTRIAL OEM CRM & LEAD-TO-VIP PIPELINE
  // ------------------------------------------------------------------
  router.get(
    '/crm/leads',
    requireAuth,
    requirePermission('ops:inventory'),
    (_req, res) => {
      const leads = db
        .prepare(
          `SELECT id, company_fa AS companyFa, company_en AS companyEn,
                  contact_name AS contactName, phone, email, stage,
                  estimated_monthly_boards AS estimatedMonthlyBoards,
                  target_kit_code AS targetKitCode, notes,
                  next_followup_at AS nextFollowupAt,
                  graduated_user_id AS graduatedUserId,
                  created_by AS createdBy, created_at AS createdAt,
                  updated_at AS updatedAt
           FROM crm_leads
           ORDER BY updated_at DESC`
        )
        .all() as unknown as Array<Record<string, unknown> & { id: string; stage: CrmStage }>;

      const stmtAct = db.prepare(
        `SELECT id, lead_id AS leadId, channel, summary, actor_name AS actorName, created_at AS createdAt
         FROM crm_activities
         WHERE lead_id = ?
         ORDER BY created_at DESC LIMIT 20`
      );

      const enriched = leads.map((lead) => ({
        ...lead,
        activities: stmtAct.all(lead.id),
      }));

      const stageCounts = VALID_STAGES.reduce<Record<string, number>>((acc, st) => {
        acc[st] = enriched.filter((l) => l.stage === st).length;
        return acc;
      }, {});

      res.json({ leads: enriched, stageCounts });
    }
  );

  router.post(
    '/crm/leads',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const companyFa = typeof req.body?.companyFa === 'string' ? req.body.companyFa.trim() : '';
      const companyEn = typeof req.body?.companyEn === 'string' ? req.body.companyEn.trim() : '';
      const contactName = typeof req.body?.contactName === 'string' ? req.body.contactName.trim() : '';
      const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
      const estimatedMonthlyBoards = Math.max(
        1,
        Math.min(2000, Math.round(Number(req.body?.estimatedMonthlyBoards) || 25))
      );
      const targetKitCode =
        typeof req.body?.targetKitCode === 'string' && req.body.targetKitCode.trim()
          ? req.body.targetKitCode.trim()
          : 'KIT-LAMINAR-ISO5';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
      const createFollowupTodo = req.body?.createFollowupTodo !== false;

      if ((!companyFa && !companyEn) || !contactName || !rawPhone) {
        res.status(400).json({
          errorFa: 'نام شرکت، نام رابط و شماره تماس الزامی است.',
          errorEn: 'Company name, contact person, and phone number are required.',
        });
        return;
      }

      const normalizedPhone = normalizePhone(rawPhone) || rawPhone;
      const id = `LEAD-${Date.now().toString().slice(-5)}`;
      const now = new Date().toISOString();
      const followupAt = new Date(Date.now() + 2 * 86400000).toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO crm_leads (
            id, company_fa, company_en, contact_name, phone, email, stage,
            estimated_monthly_boards, target_kit_code, notes, next_followup_at,
            graduated_user_id, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'NEW_CALL', ?, ?, ?, ?, NULL, ?, ?, ?)`
        ).run(
          id,
          companyFa || companyEn,
          companyEn || companyFa,
          contactName,
          normalizedPhone,
          email || null,
          estimatedMonthlyBoards,
          targetKitCode,
          notes || null,
          followupAt,
          auth.user.fullNameEn,
          now,
          now
        );

        db.prepare(
          `INSERT INTO crm_activities (id, lead_id, channel, summary, actor_name, created_at)
           VALUES (?, ?, 'CALL', ?, ?, ?)`
        ).run(
          `ACT-${Date.now().toString().slice(-6)}`,
          id,
          `Initial OEM inquiry logged (${estimatedMonthlyBoards} boards/mo · ${targetKitCode})`,
          auth.user.fullNameEn,
          now
        );

        if (createFollowupTodo) {
          db.prepare(
            `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
             VALUES (?, ?, ?, ?, 'PROJECT_TASK', ?, 'HIGH', 'TODO', ?, ?)`
          ).run(
            `TD-CRM-${Date.now().toString().slice(-5)}`,
            auth.user.id,
            `[CRM Follow-up] Call ${contactName} (${companyEn || companyFa})`,
            `Target: ${targetKitCode} · Est. ${estimatedMonthlyBoards} boards/month · Phone: ${normalizedPhone}`,
            id,
            followupAt,
            now
          );
        }

        db.exec('COMMIT');

        insertAuditLog({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `ثبت سرنخ OEM جدید: ${companyFa || companyEn} (${id})`,
          actionEn: `Created OEM CRM lead ${id}: ${companyEn || companyFa}`,
          target: `crm/${id}`,
          severity: 'info',
          ipAddress: req.ip,
        });

        res.status(201).json({ ok: true, id });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در ثبت سرنخ CRM.', errorEn: 'Failed to create CRM lead.' });
      }
    }
  );

  router.patch(
    '/crm/leads/:id/stage',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const stage = req.body?.stage as CrmStage;
      if (!VALID_STAGES.includes(stage)) {
        res.status(400).json({ errorFa: 'مرحله کانبان نامعتبر است.', errorEn: 'Invalid Kanban stage.' });
        return;
      }

      const existing = db.prepare('SELECT id, company_en FROM crm_leads WHERE id = ?').get(id) as
        | { id: string; company_en: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ errorFa: 'سرنخ یافت نشد.', errorEn: 'Lead not found.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare('UPDATE crm_leads SET stage = ?, updated_at = ? WHERE id = ?').run(stage, now, id);
      db.prepare(
        `INSERT INTO crm_activities (id, lead_id, channel, summary, actor_name, created_at)
         VALUES (?, ?, 'MEETING', ?, ?, ?)`
      ).run(`ACT-${Date.now().toString().slice(-6)}`, id, `Stage moved to ${stage}`, auth.user.fullNameEn, now);

      res.json({ ok: true, stage });
    }
  );

  router.post(
    '/crm/leads/:id/activities',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const channel = typeof req.body?.channel === 'string' ? req.body.channel.toUpperCase() : 'CALL';
      const summary = typeof req.body?.summary === 'string' ? req.body.summary.trim() : '';
      const createFollowupTodo = Boolean(req.body?.createFollowupTodo);

      if (!VALID_CHANNELS.includes(channel as (typeof VALID_CHANNELS)[number]) || summary.length < 3) {
        res.status(400).json({
          errorFa: 'کانال تماس معتبر و شرح فعالیت الزامی است.',
          errorEn: 'Valid channel and activity summary (min 3 chars) required.',
        });
        return;
      }

      const lead = db
        .prepare('SELECT id, company_en, contact_name, phone FROM crm_leads WHERE id = ?')
        .get(id) as
        | { id: string; company_en: string; contact_name: string; phone: string }
        | undefined;
      if (!lead) {
        res.status(404).json({ errorFa: 'سرنخ یافت نشد.', errorEn: 'Lead not found.' });
        return;
      }

      const now = new Date().toISOString();
      const actId = `ACT-${Date.now().toString().slice(-6)}`;
      db.prepare(
        `INSERT INTO crm_activities (id, lead_id, channel, summary, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(actId, id, channel, summary, auth.user.fullNameEn, now);
      db.prepare('UPDATE crm_leads SET updated_at = ? WHERE id = ?').run(now, id);

      if (createFollowupTodo) {
        const due = new Date(Date.now() + 2 * 86400000).toISOString();
        db.prepare(
          `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
           VALUES (?, ?, ?, ?, 'PROJECT_TASK', ?, 'MEDIUM', 'TODO', ?, ?)`
        ).run(
          `TD-ACT-${Date.now().toString().slice(-5)}`,
          auth.user.id,
          `[CRM ${channel}] Follow-up: ${lead.company_en}`,
          `${summary} (${lead.contact_name} · ${lead.phone})`,
          id,
          due,
          now
        );
      }

      res.status(201).json({ ok: true, id: actId });
    }
  );

  // 1-Click Graduate OEM Lead -> VIP Client Portal Account
  // Strictly enforces Admin-only user creation:
  // - If super_admin (`users:manage`): immediately provisions a real `vip_client` user in SQLite!
  // - If operations: moves lead to WON_VIP and sends an URGENT provisioning To-Do to Admin!
  router.post(
    '/crm/leads/:id/graduate',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const lead = db.prepare('SELECT * FROM crm_leads WHERE id = ?').get(id) as
        | {
            id: string;
            company_fa: string;
            company_en: string;
            contact_name: string;
            phone: string;
            email: string | null;
            graduated_user_id: string | null;
          }
        | undefined;

      if (!lead) {
        res.status(404).json({ errorFa: 'سرنخ یافت نشد.', errorEn: 'Lead not found.' });
        return;
      }

      if (lead.graduated_user_id) {
        res.status(409).json({
          errorFa: 'این سرنخ قبلاً به حساب VIP تبدیل شده است.',
          errorEn: 'This lead has already graduated to a VIP account.',
        });
        return;
      }

      const canManageUsers = userHasPermission(
        auth.effectiveRole,
        auth.user.customPermissions,
        'users:manage'
      );
      const now = new Date().toISOString();

      if (!canManageUsers) {
        db.prepare("UPDATE crm_leads SET stage = 'WON_VIP', updated_at = ? WHERE id = ?").run(now, id);
        const admins = db
          .prepare("SELECT id FROM users WHERE role = 'super_admin' AND status = 'active'")
          .all() as unknown as Array<{ id: string }>;
        for (const admin of admins) {
          db.prepare(
            `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
             VALUES (?, ?, ?, ?, 'SLA_ALERT', ?, 'URGENT', 'TODO', ?, ?)`
          ).run(
            `TD-VIP-${Date.now().toString().slice(-5)}`,
            admin.id,
            `[VIP Provisioning Request] ${lead.company_en}`,
            `${auth.user.fullNameEn} marked ${lead.company_en} (${lead.contact_name} · ${lead.phone}) as WON_VIP. Open CRM or User Admin to create their private VIP account.`,
            id,
            new Date(Date.now() + 86400000).toISOString(),
            now
          );
        }
        res.json({
          ok: true,
          mode: 'REQUESTED_ADMIN_PROVISIONING',
          messageFa: 'سرنخ به WON_VIP منتقل شد و درخواست ساخت اکانت VIP به صندوق مدیر کل ارسال گردید.',
          messageEn: 'Lead moved to WON_VIP and urgent VIP account provisioning To-Do sent to Super Admin.',
        });
        return;
      }

      const rawUserInput = typeof req.body?.username === 'string' ? req.body.username : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const baseUsername =
        normalizeUsername(rawUserInput) ||
        normalizeUsername(lead.company_en.split(/\s+/)[0] || 'vip_oem') ||
        `vip_${id.slice(-4).toLowerCase()}`;

      let username = baseUsername.length >= 3 ? baseUsername : `vip_${baseUsername}`;
      if (db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(username)) {
        username = `${username}_${Date.now().toString().slice(-3)}`;
      }

      const tempPassword =
        rawPassword.length >= 6 ? rawPassword : `OxideVip#${Date.now().toString().slice(-4)}`;
      const normalizedPhone = normalizePhone(lead.phone);
      const safePhone = normalizedPhone && isValidPhoneNumber(normalizedPhone) ? normalizedPhone : null;
      const email =
        lead.email && !db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(lead.email.toLowerCase())
          ? lead.email.toLowerCase()
          : `${username}@vip.oxide-tech.local`;

      const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
      const userId = `usr-vip-${Date.now().toString().slice(-6)}`;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO users (
            id, username, full_name_fa, full_name_en, email, password_hash, role,
            department_fa, department_en, employee_code, phone, phone_verified,
            custom_permissions_json, status, created_at, last_login_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'vip_client', ?, ?, ?, ?, 0, NULL, 'active', ?, NULL)`
        ).run(
          userId,
          username,
          lead.company_fa,
          lead.company_en,
          email,
          hashPassword(tempPassword),
          'مشتری ویژه OEM (تبدیل‌شده از CRM)',
          'VIP OEM Partner (CRM Graduated)',
          `VIP-${countRow.count + 110}`,
          safePhone,
          now
        );

        db.prepare(
          "UPDATE crm_leads SET stage = 'WON_VIP', graduated_user_id = ?, updated_at = ? WHERE id = ?"
        ).run(userId, now, id);

        db.prepare(
          `INSERT INTO crm_activities (id, lead_id, channel, summary, actor_name, created_at)
           VALUES (?, ?, 'MEETING', ?, ?, ?)`
        ).run(
          `ACT-${Date.now().toString().slice(-6)}`,
          id,
          `Graduated to live VIP OEM Portal account (username: ${username})`,
          auth.user.fullNameEn,
          now
        );

        db.exec('COMMIT');

        insertAuditLog({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `تبدیل سرنخ ${lead.company_fa} به اکانت مشتری VIP (${username})`,
          actionEn: `Graduated CRM lead ${id} (${lead.company_en}) into live VIP Client user (${username})`,
          target: `users/${username}`,
          severity: 'warning',
          ipAddress: req.ip,
        });

        const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow;
        res.status(201).json({
          ok: true,
          mode: 'PROVISIONED_VIP_ACCOUNT',
          user: mapUserRow(row),
          credentials: {
            username,
            phone: safePhone,
            temporaryPassword: tempPassword,
          },
        });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در تبدیل سرنخ به اکانت VIP.', errorEn: 'VIP graduation failed.' });
      }
    }
  );
}
