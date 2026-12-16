import crypto from 'node:crypto';
import express from 'express';
import { db, postBalancedJournalEntry } from '../db.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import { evaluateAsymmetricPurchase } from '../../packages/shared/oxideMath.ts';
import { createRateLimiter } from '../securityMiddleware.ts';
import type { AuthedRequest, RequirePermissionMiddleware } from './types.ts';

const magicLinkLimiter = createRateLimiter({
  bucket: 'vendor_magic',
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
});

export function mountVendorPortalRoutes(
  router: express.Router,
  requirePermission: RequirePermissionMiddleware
) {
  // List all Supplier RFQs (Operations & Admin)
  router.get('/vendor/rfqs', requirePermission('ops:inventory'), (_req, res) => {
    const rfqs = db.prepare('SELECT * FROM supplier_rfqs ORDER BY created_at DESC LIMIT 80').all();
    res.json({ rfqs });
  });

  // Create cryptographic Magic-Link 100-500 pack RFQ for RoboChip, Negari, Pol Electronic, IC-Kala
  router.post('/vendor/rfqs', requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const { supplierName, partCode, packQty, validDays } = (req.body || {}) as {
      supplierName?: string;
      partCode?: string;
      packQty?: number;
      validDays?: number;
    };

    if (!supplierName?.trim() || !partCode?.trim()) {
      res.status(400).json({
        errorFa: 'نام تامین‌کننده و کد قطعه الزامی است.',
        errorEn: 'supplierName and partCode are required.',
      });
      return;
    }

    const part = db
      .prepare('SELECT part_code, unit_price_toman, reference_price_irr FROM stores_parts WHERE part_code = ?')
      .get(partCode.trim()) as
      | { part_code: string; unit_price_toman: number; reference_price_irr: number }
      | undefined;

    if (!part) {
      res.status(404).json({ errorFa: 'قطعه در انبار یافت نشد.', errorEn: 'Part not found in stores.' });
      return;
    }

    const qty = Math.max(100, Math.min(500, Math.round(Number(packQty) || 100)));
    const refUnitIrr = part.reference_price_irr || part.unit_price_toman * 10;
    const id = `RFQ-${Date.now().toString().slice(-6)}`;
    const magicToken = `rfq_${crypto.randomBytes(18).toString('hex')}`;
    const days = Math.max(1, Math.min(30, Math.round(Number(validDays) || 7)));
    const now = new Date();
    const expiresAt = new Date(now.getTime() + days * 86400000).toISOString();

    db.prepare(
      `INSERT INTO supplier_rfqs (
        id, magic_token, supplier_name, part_code, pack_qty, reference_unit_irr,
        status, is_below_reference, savings_irr, expires_at, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'SENT', 0, 0, ?, ?, ?)`
    ).run(
      id,
      magicToken,
      supplierName.trim(),
      part.part_code,
      qty,
      refUnitIrr,
      expiresAt,
      req.auth!.user.fullNameEn,
      now.toISOString()
    );

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `ایجاد لینک استعلام قیمت ${qty} عددی برای ${supplierName.trim()} (${part.part_code})`,
      actionEn: `Issued magic-link RFQ (${qty} pcs) to ${supplierName.trim()} for ${part.part_code}`,
      target: id,
    });

    res.status(201).json({
      id,
      magicToken,
      magicUrl: `/api/vendor/magic/${magicToken}`,
      expiresAt,
    });
  });

  // Publicly scoped supplier lookup (returns ONLY this single RFQ; never leaks internal margins or other vendors)
  router.get('/vendor/magic/:token', magicLinkLimiter, (req, res) => {
    const token = String(req.params.token || '').trim();
    if (token.length < 16 || token.length > 96) {
      res.status(404).json({ errorFa: 'لینک استعلام نامعتبر است.', errorEn: 'Invalid RFQ link.' });
      return;
    }

    const rfq = db
      .prepare(
        `SELECT id, supplier_name, part_code, pack_qty, status, quoted_unit_irr, lead_time_days, supplier_notes, expires_at
         FROM supplier_rfqs WHERE magic_token = ?`
      )
      .get(token) as
      | {
          id: string;
          supplier_name: string;
          part_code: string;
          pack_qty: number;
          status: string;
          quoted_unit_irr: number | null;
          lead_time_days: number | null;
          supplier_notes: string | null;
          expires_at: string;
        }
      | undefined;

    if (!rfq) {
      res.status(404).json({ errorFa: 'لینک استعلام یافت نشد.', errorEn: 'RFQ link not found.' });
      return;
    }

    const expired = new Date(rfq.expires_at).getTime() < Date.now();
    res.json({ rfq, expired });
  });

  // Supplier submits quote via magic link -> auto-compares against reference_price_irr and flags buying opportunities!
  router.post('/vendor/magic/:token/submit', magicLinkLimiter, (req, res) => {
    const token = String(req.params.token || '').trim();
    if (token.length < 16 || token.length > 96) {
      res.status(404).json({ errorFa: 'لینک استعلام نامعتبر است.', errorEn: 'Invalid RFQ link.' });
      return;
    }
    const rfq = db
      .prepare('SELECT * FROM supplier_rfqs WHERE magic_token = ?')
      .get(token) as
      | {
          id: string;
          supplier_name: string;
          part_code: string;
          pack_qty: number;
          reference_unit_irr: number;
          status: string;
          expires_at: string;
        }
      | undefined;

    if (!rfq) {
      res.status(404).json({ errorFa: 'لینک استعلام یافت نشد.', errorEn: 'RFQ link not found.' });
      return;
    }
    if (new Date(rfq.expires_at).getTime() < Date.now()) {
      res.status(410).json({ errorFa: 'مهلت لینک استعلام به پایان رسیده است.', errorEn: 'RFQ link has expired.' });
      return;
    }
    if (rfq.status !== 'SENT') {
      res.status(409).json({
        errorFa: 'پیشنهاد قیمت برای این لینک قبلاً ثبت شده است.',
        errorEn: 'A quote has already been submitted or finalized for this RFQ link.',
      });
      return;
    }

    const { quotedUnitIrr, leadTimeDays, supplierNotes } = (req.body || {}) as {
      quotedUnitIrr?: number;
      leadTimeDays?: number;
      supplierNotes?: string;
    };

    const quoteVal = Math.round(Number(quotedUnitIrr));
    if (!Number.isFinite(quoteVal) || quoteVal <= 0) {
      res.status(400).json({
        errorFa: 'قیمت پیشنهادی واحد (ریال) باید عددی مثبت باشد.',
        errorEn: 'quotedUnitIrr must be a positive number.',
      });
      return;
    }

    const leadDays = Math.max(1, Math.min(90, Math.round(Number(leadTimeDays) || 5)));
    const evaluation = evaluateAsymmetricPurchase({
      qty: rfq.pack_qty,
      refUnitIrr: rfq.reference_unit_irr,
      buyUnitIrr: quoteVal,
    });
    const isBelow = evaluation.rule === 'CHEAPER_BUY_MARGIN_CAPTURED' ? 1 : 0;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE supplier_rfqs
       SET quoted_unit_irr = ?, lead_time_days = ?, supplier_notes = ?,
           status = 'QUOTED', is_below_reference = ?, savings_irr = ?, submitted_at = ?
       WHERE id = ?`
    ).run(
      quoteVal,
      leadDays,
      supplierNotes?.trim() || null,
      isBelow,
      evaluation.procurementMarginIrr,
      now,
      rfq.id
    );

    // Notify Faez & Fateh via To-Do if buying opportunity (below reference)
    if (isBelow) {
      db.prepare(
        `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
         VALUES (?, 'usr-fateh-01', ?, ?, 'RFQ_OPPORTUNITY', ?, 'HIGH', 'TODO', ?, ?)`
      ).run(
        `TD-RFQ-${Date.now().toString().slice(-5)}`,
        `Buying Opportunity: ${rfq.supplier_name} quoted ${rfq.part_code} below reference`,
        `Pack ${rfq.pack_qty} pcs saves ${evaluation.procurementMarginIrr.toLocaleString()} IRR (GL 4300 candidate).`,
        rfq.id,
        now,
        now
      );
    }

    oxideEventBus.emit('rfq:submitted', {
      entityId: rfq.id,
      actor: rfq.supplier_name,
      summary: `${rfq.part_code} @ ${quoteVal.toLocaleString()} IRR (${evaluation.rule})`,
    });

    // Never leak internal reference prices, margin rules, or savings back to external unauthenticated suppliers
    res.json({
      ok: true,
      id: rfq.id,
      status: 'QUOTED',
    });
  });

  // Accept supplier quote into Oxide-OS Pricing Engine (books GL 4300 if below reference!)
  router.post('/vendor/rfqs/:id/accept', requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const rfq = db.prepare('SELECT * FROM supplier_rfqs WHERE id = ?').get(id) as
      | {
          id: string;
          supplier_name: string;
          part_code: string;
          pack_qty: number;
          reference_unit_irr: number;
          quoted_unit_irr: number | null;
          status: string;
        }
      | undefined;

    if (!rfq || !rfq.quoted_unit_irr) {
      res.status(404).json({ errorFa: 'استعلام قیمت‌گذاری‌شده یافت نشد.', errorEn: 'Quoted RFQ not found.' });
      return;
    }
    if (rfq.status === 'ACCEPTED') {
      res.status(409).json({
        errorFa: 'این پیشنهاد قیمت قبلاً تایید و در دفتر کل ثبت شده است.',
        errorEn: 'This RFQ quote has already been accepted and posted.',
      });
      return;
    }

    const evaluation = evaluateAsymmetricPurchase({
      qty: rfq.pack_qty,
      refUnitIrr: rfq.reference_unit_irr,
      buyUnitIrr: rfq.quoted_unit_irr,
    });
    const now = new Date().toISOString();

    db.prepare(`UPDATE supplier_rfqs SET status = 'ACCEPTED' WHERE id = ?`).run(id);

    if (evaluation.rule === 'CHEAPER_BUY_MARGIN_CAPTURED' && evaluation.procurementMarginIrr > 0) {
      db.prepare(
        `INSERT INTO procurement_margin_logs (id, part_code, qty, ref_unit_irr, buy_unit_irr, margin_captured_irr, rule_triggered, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `PMG-${Date.now().toString().slice(-6)}`,
        rfq.part_code,
        rfq.pack_qty,
        rfq.reference_unit_irr,
        rfq.quoted_unit_irr,
        evaluation.procurementMarginIrr,
        evaluation.rule,
        `Accepted Supplier RFQ ${rfq.id} (${rfq.supplier_name}) below reference — board prices preserved.`,
        req.auth!.user.fullNameEn,
        now
      );

      postBalancedJournalEntry({
        voucherType: 'PROCUREMENT_MARGIN',
        referenceNo: rfq.id,
        memo: `Rule #1 Procurement Profit Margin via RFQ ${rfq.id} (${rfq.supplier_name} / ${rfq.part_code})`,
        createdBy: req.auth!.user.fullNameEn,
        lines: [
          { accountCode: '1100', debitIrr: evaluation.procurementMarginIrr, creditIrr: 0 },
          { accountCode: '4300', debitIrr: 0, creditIrr: evaluation.procurementMarginIrr },
        ],
      });
    } else if (evaluation.shouldCascadeUp) {
      db.prepare(
        `UPDATE stores_parts SET reference_price_irr = ?, unit_price_toman = ?, updated_at = ? WHERE part_code = ?`
      ).run(rfq.quoted_unit_irr, Math.round(rfq.quoted_unit_irr / 10), now, rfq.part_code);
    }

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `تایید پیشنهاد تامین‌کننده ${rfq.supplier_name} (${rfq.id})`,
      actionEn: `Accepted supplier RFQ ${rfq.id} (${evaluation.rule})`,
      target: rfq.id,
      after: { rule: evaluation.rule, savingsIrr: evaluation.procurementMarginIrr },
    });

    res.json({ ok: true, rule: evaluation.rule, savingsIrr: evaluation.procurementMarginIrr });
  });
}
