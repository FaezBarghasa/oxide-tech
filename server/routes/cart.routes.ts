import type { Router } from 'express';
import { db, insertAuditLog, postBalancedJournalEntry } from '../db.ts';
import type { UserRole } from '../../src/types/auth.ts';
import type {
  AuthedRequest,
  RequireAuthMiddleware,
  RequirePermissionMiddleware,
} from './types.ts';

export type ScheduleOrderFn = (params: {
  clientUserId: string | null;
  clientName: string;
  kitId: string;
  qty: number;
  isCustomBoard: boolean;
  scrapPct: number;
  actorName: string;
  actorRole: UserRole;
}) => {
  orderId: string;
  mode: string;
  alertsCreated: number;
  statusText: string;
};

export function mountCartRoutes(
  router: Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware,
  scheduleHybridProductionOrder: ScheduleOrderFn
) {
  // ------------------------------------------------------------------
  // PHASE 9: PERSISTENT VIP B2B SHOPPING CART, 1-CLICK REORDER & STORE CREDIT
  // ------------------------------------------------------------------
  router.get('/vip/cart', requireAuth, requirePermission('vip:orders'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const items = db
      .prepare(
        `SELECT c.id, c.kit_id AS kitId, k.code AS kitCode,
                k.name_fa AS kitNameFa, k.name_en AS kitNameEn,
                k.approved_price_toman AS unitPriceToman,
                c.qty, c.is_custom_board AS isCustomBoard,
                c.variant_spec AS variantSpec, c.created_at AS createdAt
         FROM vip_cart_items c
         JOIN kits k ON k.id = c.kit_id
         WHERE c.user_id = ?
         ORDER BY c.created_at DESC`
      )
      .all(auth.user.id) as unknown as Array<Record<string, unknown>>;

    const creditRow = db
      .prepare(
        `SELECT COALESCE(SUM(store_credit_irr), 0) AS credit
         FROM production_orders
         WHERE client_user_id = ? AND store_credit_irr > 0`
      )
      .get(auth.user.id) as { credit: number };

    res.json({
      items: items.map((i) => ({ ...i, isCustomBoard: Boolean(i.isCustomBoard) })),
      availableStoreCreditIrr: creditRow?.credit ?? 0,
    });
  });

  router.post('/vip/cart', requireAuth, requirePermission('vip:orders'), (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const kitId = typeof req.body?.kitId === 'string' ? req.body.kitId : '';
    const qty = Math.max(1, Math.min(200, Math.round(Number(req.body?.qty) || 10)));
    const isCustomBoard = Boolean(req.body?.isCustomBoard);
    const variantSpec =
      typeof req.body?.variantSpec === 'string' && req.body.variantSpec.trim()
        ? req.body.variantSpec.trim().slice(0, 180)
        : 'Vertical Display · 2S NTC · BTA16 · 10mm Standoffs';

    const kit = db.prepare('SELECT id FROM kits WHERE id = ?').get(kitId);
    if (!kit) {
      res.status(404).json({ errorFa: 'کیت یافت نشد.', errorEn: 'Kit not found.' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT id, qty FROM vip_cart_items
         WHERE user_id = ? AND kit_id = ? AND is_custom_board = ? AND variant_spec = ?`
      )
      .get(auth.user.id, kitId, isCustomBoard ? 1 : 0, variantSpec) as
      | { id: string; qty: number }
      | undefined;

    if (existing) {
      const mergedQty = Math.min(200, existing.qty + qty);
      db.prepare('UPDATE vip_cart_items SET qty = ? WHERE id = ?').run(mergedQty, existing.id);
      res.json({ ok: true, id: existing.id, qty: mergedQty });
      return;
    }

    const id = `CRT-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
    db.prepare(
      `INSERT INTO vip_cart_items (id, user_id, kit_id, qty, is_custom_board, variant_spec, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, auth.user.id, kitId, qty, isCustomBoard ? 1 : 0, variantSpec, new Date().toISOString());

    res.status(201).json({ ok: true, id });
  });

  router.delete(
    '/vip/cart/:id',
    requireAuth,
    requirePermission('vip:orders'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      db.prepare('DELETE FROM vip_cart_items WHERE id = ? AND user_id = ?').run(id, auth.user.id);
      res.json({ ok: true });
    }
  );

  // 1-Click Reorder from previous OEM Order
  router.post(
    '/vip/orders/:id/reorder',
    requireAuth,
    requirePermission('vip:orders'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const orderId = String(req.params.id);
      const pastOrder = db
        .prepare(
          `SELECT id, kit_id, qty, is_custom_board, variant_spec
           FROM production_orders
           WHERE id = ? AND (client_user_id = ? OR ? = 'super_admin')`
        )
        .get(orderId, auth.user.id, auth.effectiveRole) as
        | {
            id: string;
            kit_id: string;
            qty: number;
            is_custom_board: number;
            variant_spec: string | null;
          }
        | undefined;

      if (!pastOrder) {
        res.status(404).json({ errorFa: 'سفارش قبلی یافت نشد.', errorEn: 'Previous order not found.' });
        return;
      }

      const id = `CRT-${Date.now().toString().slice(-6)}`;
      db.prepare(
        `INSERT INTO vip_cart_items (id, user_id, kit_id, qty, is_custom_board, variant_spec, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        auth.user.id,
        pastOrder.kit_id,
        pastOrder.qty,
        pastOrder.is_custom_board,
        pastOrder.variant_spec || 'Vertical Display · 2S NTC · BTA16 · 10mm Standoffs',
        new Date().toISOString()
      );

      res.status(201).json({ ok: true, cartItemId: id });
    }
  );

  // Checkout persistent cart -> spawns Non-VAT Production Orders + auto-applies Store Credit
  router.post(
    '/vip/cart/checkout',
    requireAuth,
    requirePermission('vip:orders'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const bankSlipRef =
        typeof req.body?.bankSlipRef === 'string' && req.body.bankSlipRef.trim()
          ? req.body.bankSlipRef.trim().slice(0, 64)
          : null;
      const applyStoreCredit = req.body?.applyStoreCredit !== false;

      const cartRows = db
        .prepare(
          `SELECT c.id, c.kit_id, c.qty, c.is_custom_board, c.variant_spec, k.approved_price_toman
           FROM vip_cart_items c
           JOIN kits k ON k.id = c.kit_id
           WHERE c.user_id = ?`
        )
        .all(auth.user.id) as unknown as Array<{
        id: string;
        kit_id: string;
        qty: number;
        is_custom_board: number;
        variant_spec: string;
        approved_price_toman: number;
      }>;

      if (cartRows.length === 0) {
        res.status(400).json({ errorFa: 'سبد خرید خالی است.', errorEn: 'Shopping cart is empty.' });
        return;
      }

      const creditOrders = applyStoreCredit
        ? (db
            .prepare(
              `SELECT id, store_credit_irr FROM production_orders
               WHERE client_user_id = ? AND store_credit_irr > 0`
            )
            .all(auth.user.id) as unknown as Array<{ id: string; store_credit_irr: number }>)
        : [];

      let remainingCreditIrr = creditOrders.reduce((s, r) => s + r.store_credit_irr, 0);
      let totalOrderIrr = 0;
      let totalCreditAppliedIrr = 0;
      const createdOrderIds: string[] = [];

      const depositDue = new Date(Date.now() + 5 * 86400000).toISOString();
      const deliveryDue = new Date(Date.now() + 14 * 86400000).toISOString();

      for (const item of cartRows) {
        const result = scheduleHybridProductionOrder({
          clientUserId: auth.user.id,
          clientName: auth.user.fullNameEn,
          kitId: item.kit_id,
          qty: item.qty,
          isCustomBoard: Boolean(item.is_custom_board),
          scrapPct: 2.5,
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
        });

        const lineTotalIrr = item.approved_price_toman * 10 * item.qty;
        totalOrderIrr += lineTotalIrr;

        const appliedHere = Math.min(remainingCreditIrr, lineTotalIrr);
        remainingCreditIrr -= appliedHere;
        totalCreditAppliedIrr += appliedHere;

        const netPayableIrr = Math.max(0, lineTotalIrr - appliedHere);
        const depositTargetIrr = Math.round(lineTotalIrr * 0.5);
        const depositCovered = appliedHere >= depositTargetIrr;

        const slaState = depositCovered ? 'IN_PRODUCTION' : 'AWAITING_DEPOSIT';
        const statusText = depositCovered
          ? `Store Credit Applied (${appliedHere.toLocaleString()} IRR) — In Production`
          : bankSlipRef
          ? `Bank Slip Submitted (${bankSlipRef}) — Awaiting Ops Verification`
          : `Checkout Created (Non-VAT · 5-Day 50% Deposit SLA)`;

        db.prepare(
          `UPDATE production_orders
           SET variant_spec = ?, total_irr = ?, prepayment_pct = 50,
               deposit_paid = ?, deposit_due_at = ?, delivery_due_at = ?,
               sla_state = ?, status = ?
           WHERE id = ?`
        ).run(
          item.variant_spec,
          netPayableIrr || lineTotalIrr,
          depositCovered ? 1 : 0,
          depositDue,
          deliveryDue,
          slaState,
          statusText,
          result.orderId
        );

        createdOrderIds.push(result.orderId);
      }

      // Consume applied store credit & book balanced GL entry
      if (totalCreditAppliedIrr > 0) {
        let toDeduct = totalCreditAppliedIrr;
        for (const co of creditOrders) {
          if (toDeduct <= 0) break;
          const used = Math.min(co.store_credit_irr, toDeduct);
          db.prepare('UPDATE production_orders SET store_credit_irr = store_credit_irr - ? WHERE id = ?').run(
            used,
            co.id
          );
          toDeduct -= used;
        }

        postBalancedJournalEntry({
          voucherType: 'STORE_CREDIT_APPLY',
          referenceNo: createdOrderIds[0] || 'CART-CREDIT',
          memo: `${auth.user.fullNameEn} — Applied Store Credit (${totalCreditAppliedIrr.toLocaleString()} IRR) on VIP Checkout`,
          createdBy: auth.user.fullNameEn,
          lines: [
            {
              accountCode: '2010',
              partyType: 'VIP_CLIENT',
              partyId: auth.user.fullNameEn,
              debitIrr: totalCreditAppliedIrr,
              creditIrr: 0,
            },
            {
              accountCode: '4010',
              partyType: 'VIP_CLIENT',
              partyId: auth.user.fullNameEn,
              debitIrr: 0,
              creditIrr: totalCreditAppliedIrr,
            },
          ],
        });
      }

      db.prepare('DELETE FROM vip_cart_items WHERE user_id = ?').run(auth.user.id);

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `تسویه سبد خرید VIP (${createdOrderIds.length} سفارش، اعتبار اعمال‌شده: ${totalCreditAppliedIrr.toLocaleString()} ریال)`,
        actionEn: `VIP Cart Checkout: ${createdOrderIds.length} orders created (Store credit applied: ${totalCreditAppliedIrr.toLocaleString()} IRR)`,
        target: `vip/checkout/${createdOrderIds[0] || 'batch'}`,
        severity: 'info',
        ipAddress: req.ip,
      });

      res.status(201).json({
        ok: true,
        orderIds: createdOrderIds,
        totalOrderIrr,
        creditAppliedIrr: totalCreditAppliedIrr,
        netDueIrr: Math.max(0, totalOrderIrr - totalCreditAppliedIrr),
      });
    }
  );
}
