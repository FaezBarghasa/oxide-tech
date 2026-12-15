import express from 'express';
import {
  db,
  getSystemSettingNum,
  insertAuditLog,
} from '../db.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

function computeVolumeTier(qty: number): { discountPct: number; label: string } {
  if (qty >= 50) return { discountPct: 8, label: '50+ pcs (-8% Factory Tier)' };
  if (qty >= 20) return { discountPct: 4, label: '20–49 pcs (-4% Volume Tier)' };
  return { discountPct: 0, label: '1–19 pcs (Standard OEM Tier)' };
}

export function mountCrmV2Routes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // 360° Factory Accounts, Contacts, Machine Fleets, Health Score (0-100), Reorder Radar, Field RMAs, Samples & Quotes
  router.get(
    '/crm/v2/overview',
    requireAuth,
    requirePermission('ops:inventory'),
    (_req, res) => {
      const accounts = db
        .prepare(
          `SELECT id, company_fa AS companyFa, company_en AS companyEn, factory_city AS factoryCity,
                  billing_tax_pct AS billingTaxPct, custom_prepayment_pct AS customPrepaymentPct,
                  normal_reorder_days AS normalReorderDays, last_order_at AS lastOrderAt,
                  status, notes, created_at AS createdAt
           FROM crm_accounts ORDER BY company_en ASC`
        )
        .all() as unknown as Array<{
        id: string;
        companyFa: string;
        companyEn: string;
        factoryCity: string;
        billingTaxPct: number;
        customPrepaymentPct: number;
        normalReorderDays: number;
        lastOrderAt: string | null;
        status: string;
        notes: string | null;
        createdAt: string;
      }>;

      const contacts = db
        .prepare(
          `SELECT id, account_id AS accountId, full_name AS fullName, role_title AS roleTitle,
                  phone, email, is_primary AS isPrimary, created_at AS createdAt
           FROM crm_contacts ORDER BY is_primary DESC, created_at ASC`
        )
        .all() as unknown as Array<{
        id: string;
        accountId: string;
        fullName: string;
        roleTitle: string;
        phone: string | null;
        email: string | null;
        isPrimary: number;
        createdAt: string;
      }>;

      const fleets = db
        .prepare(
          `SELECT id, account_id AS accountId, machine_type AS machineType,
                  monthly_volume AS monthlyVolume, target_kit_code AS targetKitCode,
                  custom_firmware_notes AS customFirmwareNotes, created_at AS createdAt
           FROM crm_machine_fleet ORDER BY monthly_volume DESC`
        )
        .all() as unknown as Array<{
        id: string;
        accountId: string;
        machineType: string;
        monthlyVolume: number;
        targetKitCode: string;
        customFirmwareNotes: string | null;
        createdAt: string;
      }>;

      const rmas = db
        .prepare(
          `SELECT id, client_name AS clientName, kit_name_en AS kitNameEn,
                  damage_reason AS damageReason, status, revenue_toman AS revenueToman, created_at AS createdAt
           FROM rma_repairs ORDER BY created_at DESC`
        )
        .all() as unknown as Array<{
        id: string;
        clientName: string;
        kitNameEn: string;
        damageReason: string | null;
        status: string;
        revenueToman: number;
        createdAt: string;
      }>;

      const orders = db
        .prepare(
          `SELECT id, client_name AS clientName, qty, total_irr AS totalIrr,
                  sla_state AS slaState, created_at AS createdAt
           FROM production_orders ORDER BY created_at DESC`
        )
        .all() as unknown as Array<{
        id: string;
        clientName: string;
        qty: number;
        totalIrr: number;
        slaState: string;
        createdAt: string;
      }>;

      const samples = db
        .prepare(
          `SELECT s.id, s.account_id AS accountId, a.company_fa AS companyFa, a.company_en AS companyEn,
                  s.kit_code AS kitCode, s.sample_specs AS sampleSpecs,
                  s.dispatch_waybill AS dispatchWaybill, s.engineer_feedback AS engineerFeedback,
                  s.firmware_rev_request AS firmwareRevRequest, s.followup_due_at AS followupDueAt,
                  s.status, s.created_by AS createdBy, s.created_at AS createdAt
           FROM crm_samples s
           JOIN crm_accounts a ON a.id = s.account_id
           ORDER BY s.followup_due_at ASC`
        )
        .all();

      const quotes = db
        .prepare(
          `SELECT q.id, q.account_id AS accountId, a.company_fa AS companyFa, a.company_en AS companyEn,
                  q.kit_code AS kitCode, q.qty, q.tier_label AS tierLabel,
                  q.unit_price_irr AS unitPriceIrr, q.prepayment_pct AS prepaymentPct,
                  q.tax_pct AS taxPct, q.total_irr AS totalIrr, q.status,
                  q.converted_order_id AS convertedOrderId, q.created_by AS createdBy,
                  q.created_at AS createdAt
           FROM crm_quotes q
           JOIN crm_accounts a ON a.id = q.account_id
           ORDER BY q.created_at DESC`
        )
        .all();

      const kits = db
        .prepare(
          `SELECT id, code, name_fa AS nameFa, name_en AS nameEn,
                  approved_price_toman AS approvedPriceToman
           FROM kits ORDER BY code ASC`
        )
        .all();

      const nowMs = Date.now();
      const enrichedAccounts = accounts.map((acc) => {
        const keyWord = acc.companyEn.split(' ')[0].toLowerCase();
        const accContacts = contacts
          .filter((c) => c.accountId === acc.id)
          .map((c) => ({ ...c, isPrimary: Boolean(c.isPrimary) }));
        const accFleet = fleets.filter((f) => f.accountId === acc.id);
        const accRmas = rmas.filter((r) => r.clientName.toLowerCase().includes(keyWord));
        const accOrders = orders.filter((o) => o.clientName.toLowerCase().includes(keyWord));

        const daysSinceLastOrder = acc.lastOrderAt
          ? Math.max(0, Math.floor((nowMs - new Date(acc.lastOrderAt).getTime()) / 86400000))
          : acc.normalReorderDays + 15;
        const overdueDays = Math.max(0, daysSinceLastOrder - acc.normalReorderDays);
        const reorderStatus =
          overdueDays > 10 ? 'OVERDUE' : overdueDays > 0 ? 'DUE_SOON' : 'ON_TRACK';

        // Weighted OEM Health Score (0-100): Cadence (45) + Payment SLA (35) + Low RMA Rate (20)
        const cadencePenalty = Math.min(40, overdueDays * 1.5);
        const slaFailures = accOrders.filter(
          (o) => o.slaState === 'CANCELLED_UNPAID' || o.slaState === 'CANCELLED_TO_CREDIT'
        ).length;
        const paymentPenalty = Math.min(35, slaFailures * 15);
        const openRmas = accRmas.filter((r) => r.status === 'open').length;
        const rmaPenalty = Math.min(20, openRmas * 8);
        const healthScore = Math.max(15, Math.min(100, Math.round(100 - cadencePenalty - paymentPenalty - rmaPenalty)));

        const monthlyPotentialBoards = accFleet.reduce((s, f) => s + f.monthlyVolume, 0);

        return {
          ...acc,
          contacts: accContacts,
          fleet: accFleet,
          fieldRmas: accRmas,
          daysSinceLastOrder,
          overdueDays,
          reorderStatus,
          healthScore,
          monthlyPotentialBoards,
        };
      });

      res.json({
        accounts: enrichedAccounts,
        samples,
        quotes,
        kits,
        defaultTaxPct: getSystemSettingNum('default_tax_pct', 0),
        defaultPrepaymentPct: getSystemSettingNum('default_prepayment_pct', 50),
      });
    }
  );

  // Create 360° Factory Account
  router.post(
    '/crm/v2/accounts',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const companyFa = typeof req.body?.companyFa === 'string' ? req.body.companyFa.trim() : '';
      const companyEn = typeof req.body?.companyEn === 'string' ? req.body.companyEn.trim() : '';
      const factoryCity = typeof req.body?.factoryCity === 'string' ? req.body.factoryCity.trim() : 'Tehran';
      const billingTaxPct = Math.max(0, Math.min(30, Number(req.body?.billingTaxPct ?? getSystemSettingNum('default_tax_pct', 0))));
      const customPrepaymentPct = Math.max(10, Math.min(100, Math.round(Number(req.body?.customPrepaymentPct ?? getSystemSettingNum('default_prepayment_pct', 50)))));
      const normalReorderDays = Math.max(7, Math.min(180, Math.round(Number(req.body?.normalReorderDays) || 35)));
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 300) : null;

      if (!companyFa || !companyEn) {
        res.status(400).json({ errorFa: 'نام فارسی و انگلیسی کارخانه الزامی است.', errorEn: 'Factory bilingual name is required.' });
        return;
      }

      const id = `ACC-${Date.now().toString().slice(-5)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO crm_accounts (
          id, company_fa, company_en, factory_city, billing_tax_pct, custom_prepayment_pct,
          normal_reorder_days, last_order_at, status, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
      ).run(id, companyFa, companyEn, factoryCity, billingTaxPct, customPrepaymentPct, normalReorderDays, now, notes, now);

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `ایجاد پرونده ۳۶۰ درجه کارخانه OEM: ${companyFa}`,
        actionEn: `Created 360° OEM Factory Account: ${companyEn}`,
        target: `crm/${id}`,
        severity: 'info',
      });

      res.status(201).json({ ok: true, id });
    }
  );

  // Add Contact to Factory Account
  router.post(
    '/crm/v2/accounts/:id/contacts',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const accountId = String(req.params.id);
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const roleTitle = typeof req.body?.roleTitle === 'string' ? req.body.roleTitle.trim() : 'R&D Engineer';
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : null;
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : null;
      if (!fullName) {
        res.status(400).json({ errorFa: 'نام مخاطب الزامی است.', errorEn: 'Contact name is required.' });
        return;
      }
      const id = `CNT-${Date.now().toString().slice(-5)}`;
      db.prepare(
        `INSERT INTO crm_contacts (id, account_id, full_name, role_title, phone, email, is_primary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(id, accountId, fullName, roleTitle, phone, email, new Date().toISOString());
      res.status(201).json({ ok: true, id });
    }
  );

  // Add OEM Machine Fleet Line
  router.post(
    '/crm/v2/accounts/:id/fleet',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const accountId = String(req.params.id);
      const machineType = typeof req.body?.machineType === 'string' ? req.body.machineType.trim() : '';
      const monthlyVolume = Math.max(1, Math.round(Number(req.body?.monthlyVolume) || 10));
      const targetKitCode = typeof req.body?.targetKitCode === 'string' ? req.body.targetKitCode.trim() : 'KIT-LAMINAR-ISO5';
      const customFirmwareNotes = typeof req.body?.customFirmwareNotes === 'string' ? req.body.customFirmwareNotes.trim().slice(0, 240) : null;
      if (!machineType) {
        res.status(400).json({ errorFa: 'نوع دستگاه OEM الزامی است.', errorEn: 'Machine type is required.' });
        return;
      }
      const id = `FLT-${Date.now().toString().slice(-5)}`;
      db.prepare(
        `INSERT INTO crm_machine_fleet (id, account_id, machine_type, monthly_volume, target_kit_code, custom_firmware_notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, accountId, machineType, monthlyVolume, targetKitCode, customFirmwareNotes, new Date().toISOString());
      res.status(201).json({ ok: true, id });
    }
  );

  // Create Engineering Sample & Auto-inject To-Do follow-up reminder
  router.post(
    '/crm/v2/samples',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
      const kitCode = typeof req.body?.kitCode === 'string' ? req.body.kitCode.trim() : 'KIT-LAMINAR-ISO5';
      const sampleSpecs = typeof req.body?.sampleSpecs === 'string' ? req.body.sampleSpecs.trim() : '';
      const dispatchWaybill = typeof req.body?.dispatchWaybill === 'string' ? req.body.dispatchWaybill.trim() : null;
      const followupDays = Math.max(1, Math.min(30, Math.round(Number(req.body?.followupDays) || 5)));

      if (!accountId || !sampleSpecs) {
        res.status(400).json({ errorFa: 'انتخاب کارخانه و مشخصات نمونه اولیه الزامی است.', errorEn: 'Account and sample specs are required.' });
        return;
      }

      const id = `SMP-${Date.now().toString().slice(-5)}`;
      const now = new Date().toISOString();
      const followupDueAt = new Date(Date.now() + followupDays * 86400000).toISOString();

      db.prepare(
        `INSERT INTO crm_samples (
          id, account_id, kit_code, sample_specs, dispatch_waybill, followup_due_at, status, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'DISPATCHED', ?, ?)`
      ).run(id, accountId, kitCode, sampleSpecs, dispatchWaybill, followupDueAt, auth.user.fullNameEn, now);

      // Sync to To-Do list for operator follow-up
      db.prepare(
        `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
         VALUES (?, ?, ?, ?, 'CRM_SAMPLE', ?, 'HIGH', 'TODO', ?, ?)`
      ).run(
        `TD-SMP-${Date.now().toString().slice(-5)}`,
        auth.user.id,
        `Sample Follow-Up ${id} (${kitCode})`,
        `Collect OEM R&D feedback for ${sampleSpecs}`,
        id,
        followupDueAt,
        now
      );

      res.status(201).json({ ok: true, id });
    }
  );

  // Update Engineering Sample status / engineer feedback / firmware revision request
  router.patch(
    '/crm/v2/samples/:id',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const id = String(req.params.id);
      const existing = db.prepare('SELECT * FROM crm_samples WHERE id = ?').get(id) as
        | { status: string; engineer_feedback: string | null; firmware_rev_request: string | null }
        | undefined;
      if (!existing) {
        res.status(404).json({ errorFa: 'نمونه یافت نشد.', errorEn: 'Sample not found.' });
        return;
      }

      const validStatuses = ['DISPATCHED', 'EVALUATING', 'FIRMWARE_TWEAK', 'APPROVED', 'REJECTED'];
      const nextStatus =
        typeof req.body?.status === 'string' && validStatuses.includes(req.body.status)
          ? req.body.status
          : existing.status;
      const nextFeedback =
        typeof req.body?.engineerFeedback === 'string'
          ? req.body.engineerFeedback.trim()
          : existing.engineer_feedback;
      const nextFirmware =
        typeof req.body?.firmwareRevRequest === 'string'
          ? req.body.firmwareRevRequest.trim()
          : existing.firmware_rev_request;

      db.prepare(
        `UPDATE crm_samples SET status = ?, engineer_feedback = ?, firmware_rev_request = ? WHERE id = ?`
      ).run(nextStatus, nextFeedback, nextFirmware, id);

      res.json({ ok: true, status: nextStatus });
    }
  );

  // Create Volume-Tiered Commercial Quote / Proforma (pulls live price from kits table)
  router.post(
    '/crm/v2/quotes',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
      const kitCode = typeof req.body?.kitCode === 'string' ? req.body.kitCode.trim() : '';
      const qty = Math.max(1, Math.min(500, Math.round(Number(req.body?.qty) || 10)));

      const account = db.prepare('SELECT * FROM crm_accounts WHERE id = ?').get(accountId) as
        | { id: string; billing_tax_pct: number; custom_prepayment_pct: number }
        | undefined;
      const kit = db.prepare('SELECT id, code, approved_price_toman FROM kits WHERE code = ?').get(kitCode) as
        | { id: string; code: string; approved_price_toman: number }
        | undefined;

      if (!account || !kit) {
        res.status(400).json({ errorFa: 'کارخانه یا کیت انتخاب‌شده معتبر نیست.', errorEn: 'Valid factory account and kit are required.' });
        return;
      }

      const prepaymentPct = Math.max(
        10,
        Math.min(100, Math.round(Number(req.body?.prepaymentPct ?? account.custom_prepayment_pct)))
      );
      const taxPct = Math.max(
        0,
        Math.min(30, Number(req.body?.taxPct ?? account.billing_tax_pct))
      );

      const tier = computeVolumeTier(qty);
      const baseUnitIrr = kit.approved_price_toman * 10;
      const unitPriceIrr = Math.round(baseUnitIrr * (1 - tier.discountPct / 100));
      const subtotalIrr = unitPriceIrr * qty;
      const totalIrr = Math.round(subtotalIrr * (1 + taxPct / 100));

      const id = `QT-${Date.now().toString().slice(-5)}`;
      db.prepare(
        `INSERT INTO crm_quotes (
          id, account_id, kit_code, qty, tier_label, unit_price_irr, prepayment_pct, tax_pct, total_irr,
          status, converted_order_id, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SENT', NULL, ?, ?)`
      ).run(
        id,
        accountId,
        kit.code,
        qty,
        tier.label,
        unitPriceIrr,
        prepaymentPct,
        taxPct,
        totalIrr,
        auth.user.fullNameEn,
        new Date().toISOString()
      );

      res.status(201).json({ ok: true, id, unitPriceIrr, totalIrr, tierLabel: tier.label });
    }
  );

  // 1-Click Convert Quote to Live VIP Production Order (reads SLA days dynamically from system_settings!)
  router.post(
    '/crm/v2/quotes/:id/convert-order',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const quoteId = String(req.params.id);

      const quote = db
        .prepare(
          `SELECT q.*, a.company_en AS companyEn
           FROM crm_quotes q
           JOIN crm_accounts a ON a.id = q.account_id
           WHERE q.id = ?`
        )
        .get(quoteId) as
        | {
            id: string;
            account_id: string;
            companyEn: string;
            kit_code: string;
            qty: number;
            prepayment_pct: number;
            tax_pct: number;
            total_irr: number;
            status: string;
            converted_order_id: string | null;
          }
        | undefined;

      if (!quote) {
        res.status(404).json({ errorFa: 'پیش‌فاکتور یافت نشد.', errorEn: 'Quote not found.' });
        return;
      }
      if (quote.status === 'CONVERTED' && quote.converted_order_id) {
        res.status(409).json({
          errorFa: `این پیش‌فاکتور قبلاً به سفارش ${quote.converted_order_id} تبدیل شده است.`,
          errorEn: `Quote already converted to order ${quote.converted_order_id}.`,
        });
        return;
      }

      const kit = db.prepare('SELECT id, sub_assembly_stock FROM kits WHERE code = ?').get(quote.kit_code) as
        | { id: string; sub_assembly_stock: number }
        | undefined;
      if (!kit) {
        res.status(404).json({ errorFa: 'کیت مرتبط یافت نشد.', errorEn: 'Kit not found.' });
        return;
      }

      const depositDays = getSystemSettingNum('prepayment_deadline_days', 5);
      const now = new Date().toISOString();
      const depositDue = new Date(Date.now() + depositDays * 86400000).toISOString();
      const deliveryDue = new Date(Date.now() + 14 * 86400000).toISOString();
      const orderId = `ORD-${Date.now().toString().slice(-5)}`;
      const mode = kit.sub_assembly_stock >= quote.qty ? 'MTS_BUFFER' : 'MTO_CASCADE';

      db.prepare(
        `INSERT INTO production_orders (
          id, client_user_id, client_name, kit_id, qty, is_custom_board, mode, scrap_allowance_pct,
          status, variant_spec, total_irr, prepayment_pct, deposit_paid, balance_paid,
          deposit_due_at, delivery_due_at, sla_state, created_at
        ) VALUES (?, NULL, ?, ?, ?, 0, ?, 2.5, ?, ?, ?, ?, 0, 0, ?, ?, 'AWAITING_DEPOSIT', ?)`
      ).run(
        orderId,
        quote.companyEn,
        kit.id,
        quote.qty,
        mode,
        `Converted from Proforma ${quote.id} (Tax ${quote.tax_pct}%)`,
        `Proforma ${quote.id} · ${quote.tax_pct}% Tax`,
        quote.total_irr,
        quote.prepayment_pct,
        depositDue,
        deliveryDue,
        now
      );

      db.prepare("UPDATE crm_quotes SET status = 'CONVERTED', converted_order_id = ? WHERE id = ?").run(
        orderId,
        quote.id
      );
      db.prepare('UPDATE crm_accounts SET last_order_at = ? WHERE id = ?').run(now, quote.account_id);

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `تبدیل پیش‌فاکتور ${quote.id} به سفارش تولید ${orderId} (${quote.companyEn})`,
        actionEn: `Converted Proforma ${quote.id} -> Live VIP Order ${orderId} (${quote.companyEn})`,
        target: `orders/${orderId}`,
        severity: 'info',
      });
      oxideEventBus.emit('crm:quote_converted', {
        entityId: orderId,
        actor: auth.user.fullNameEn,
        summary: `${quote.id} -> ${orderId}`,
      });

      res.status(201).json({ ok: true, orderId });
    }
  );

  // 1-Click Reorder Gap Outreach To-Do
  router.post(
    '/crm/v2/accounts/:id/outreach-todo',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const accountId = String(req.params.id);
      const acc = db.prepare('SELECT id, company_en AS companyEn, normal_reorder_days AS days FROM crm_accounts WHERE id = ?').get(accountId) as
        | { id: string; companyEn: string; days: number }
        | undefined;
      if (!acc) {
        res.status(404).json({ errorFa: 'کارخانه یافت نشد.', errorEn: 'Account not found.' });
        return;
      }

      const todoId = `TD-OUT-${Date.now().toString().slice(-5)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
         VALUES (?, ?, ?, ?, 'CRM_REORDER', ?, 'HIGH', 'TODO', ?, ?)`
      ).run(
        todoId,
        auth.user.id,
        `Reorder Outreach: ${acc.companyEn}`,
        `Factory passed normal ${acc.days}-day reorder cadence. Call purchasing & offer live tiered quote.`,
        acc.id,
        new Date(Date.now() + 86400000).toISOString(),
        now
      );

      res.status(201).json({ ok: true, todoId });
    }
  );
}
