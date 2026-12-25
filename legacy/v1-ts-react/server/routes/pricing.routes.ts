import type { Router } from 'express';
import {
  db,
  insertAuditLog,
  postBalancedJournalEntry,
  recordStockLedger,
} from '../db.ts';
import { userHasPermission } from '../security.ts';
import type {
  AuthedRequest,
  RequireAuthMiddleware,
  RequirePermissionMiddleware,
} from './types.ts';

function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getSuperAdminIds(): string[] {
  const rows = db
    .prepare("SELECT id FROM users WHERE role = 'super_admin' AND status = 'active'")
    .all() as unknown as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

function notifySuperAdminsTodo(title: string, description: string, refId: string) {
  const adminIds = getSuperAdminIds();
  const now = new Date().toISOString();
  const due = new Date(Date.now() + 86400000).toISOString();
  const insertTodo = db.prepare(
    `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
     VALUES (?, ?, ?, ?, 'SLA_ALERT', ?, 'URGENT', 'TODO', ?, ?)`
  );
  for (const adminId of adminIds) {
    const tdId = `TD-PRC-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
    insertTodo.run(tdId, adminId, title, description, refId, due, now);
  }
}

export function mountPricingRoutes(
  router: Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // ------------------------------------------------------------------
  // PHASE 11: DYNAMIC PRICE MANAGEMENT & MACRO-INDEX ENGINE
  // ------------------------------------------------------------------
  router.get(
    '/pricing/overview',
    requireAuth,
    requirePermission('pricing:master'),
    (_req, res) => {
      const macroIndices = db
        .prepare(
          `SELECT id, code, label_fa AS labelFa, label_en AS labelEn, unit,
                  base_value AS baseValue, current_value AS currentValue,
                  crc_buffer_pct AS crcBufferPct, updated_at AS updatedAt
           FROM macro_indices ORDER BY code ASC`
        )
        .all();

      const parts = db
        .prepare(
          `SELECT part_code AS partCode, comment, supplier_name AS supplierName,
                  stock_qty AS stockQty, unit_price_toman AS unitPriceToman,
                  reference_price_irr AS referencePriceIrr, reference_url AS referenceUrl,
                  reference_index_type AS referenceIndexType,
                  reference_index_value AS referenceIndexValue,
                  scrap_pct AS scrapPct, updated_at AS updatedAt
           FROM stores_parts ORDER BY part_code ASC`
        )
        .all();

      const kits = db
        .prepare(
          `SELECT id, code, name_fa AS nameFa, name_en AS nameEn, category,
                  sub_assembly_stock AS subAssemblyStock, monthly_buffer_target AS monthlyBufferTarget,
                  bom_revision AS bomRevision, base_cost_toman AS baseCostToman,
                  crc_margin_pct AS crcMarginPct, approved_price_toman AS approvedPriceToman,
                  updated_at AS updatedAt
           FROM kits ORDER BY code ASC`
        )
        .all();

      const marginLogs = db
        .prepare(
          `SELECT id, part_code AS partCode, qty, ref_unit_irr AS refUnitIrr,
                  buy_unit_irr AS buyUnitIrr, margin_captured_irr AS marginCapturedIrr,
                  rule_triggered AS ruleTriggered, notes, created_by AS createdBy,
                  created_at AS createdAt
           FROM procurement_margin_logs ORDER BY created_at DESC LIMIT 40`
        )
        .all();

      const totalCapturedRow = db
        .prepare(
          `SELECT COALESCE(SUM(margin_captured_irr), 0) AS total
           FROM procurement_margin_logs
           WHERE rule_triggered = 'CHEAPER_BUY_MARGIN_CAPTURED'`
        )
        .get() as { total: number };

      const glMarginRow = db
        .prepare(
          `SELECT COALESCE(SUM(credit_irr - debit_irr), 0) AS balance
           FROM journal_lines WHERE account_code = '4300'`
        )
        .get() as { balance: number };

      const priceProposals = db
        .prepare(
          `SELECT p.id, p.kit_id AS kitId, k.name_fa AS kitNameFa, k.name_en AS kitNameEn,
                  p.triggered_by_part AS triggeredByPart,
                  p.old_unit_cost_toman AS oldUnitCostToman,
                  p.new_unit_cost_toman AS newUnitCostToman,
                  p.crc_cost_with_buffer_toman AS crcCostWithBufferToman,
                  p.proposed_price_toman AS proposedPriceToman,
                  p.margin_pct AS marginPct, p.status, p.created_at AS createdAt
           FROM price_proposals p
           JOIN kits k ON k.id = p.kit_id
           ORDER BY (p.status = 'pending') DESC, p.created_at DESC LIMIT 20`
        )
        .all();

      res.json({
        macroIndices,
        parts,
        kits,
        marginLogs,
        totalCapturedMarginIrr: Math.max(totalCapturedRow.total, glMarginRow.balance),
        priceProposals,
      });
    }
  );

  // Bidirectional Macro-Index Update (Gold 18K / USD / Custom Factor — Up OR Down)
  router.patch(
    '/pricing/indices/:code',
    requireAuth,
    requirePermission('pricing:master'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const code = String(req.params.code).trim().toUpperCase();
      const currentValue = Number(req.body?.currentValue);
      const crcBufferPct = Number(req.body?.crcBufferPct);
      const applyToCatalog = Boolean(req.body?.applyToCatalog);

      const idx = db
        .prepare('SELECT * FROM macro_indices WHERE code = ?')
        .get(code) as
        | {
            id: string;
            code: string;
            label_en: string;
            base_value: number;
            current_value: number;
            crc_buffer_pct: number;
          }
        | undefined;

      if (!idx) {
        res.status(404).json({ errorFa: 'شاخص کلان یافت نشد.', errorEn: 'Macro index not found.' });
        return;
      }

      if (!Number.isFinite(currentValue) || currentValue <= 0) {
        res.status(400).json({ errorFa: 'مقدار شاخص باید مثبت باشد.', errorEn: 'Index value must be positive.' });
        return;
      }

      const safeBuffer = Number.isFinite(crcBufferPct)
        ? Math.max(0, Math.min(60, crcBufferPct))
        : idx.crc_buffer_pct;
      const now = new Date().toISOString();
      const ratio = currentValue / idx.base_value;

      let kitsUpdated = 0;

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `UPDATE macro_indices SET current_value = ?, crc_buffer_pct = ?, updated_at = ? WHERE code = ?`
        ).run(currentValue, safeBuffer, now, code);

        if (applyToCatalog) {
          const kits = db
            .prepare('SELECT id, base_cost_toman, crc_margin_pct FROM kits')
            .all() as unknown as Array<{
            id: string;
            base_cost_toman: number;
            crc_margin_pct: number;
          }>;

          const updateKit = db.prepare(
            `UPDATE kits SET approved_price_toman = ?, updated_at = ? WHERE id = ?`
          );

          for (const k of kits) {
            // Bidirectional formula: P_suggested = P_base * (I_current / I_base) * (1 + CRC_Buffer/100) * (1 + Margin/100)
            const indexedCost = k.base_cost_toman * ratio * (1 + safeBuffer / 100);
            const newApprovedPrice = Math.max(
              500000,
              Math.round((indexedCost * (1 + k.crc_margin_pct / 100)) / 10000) * 10000
            );
            updateKit.run(newApprovedPrice, now, k.id);
            kitsUpdated++;
          }
        }

        db.exec('COMMIT');

        const pctChange = ((ratio - 1) * 100).toFixed(1);
        insertAuditLog({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `بروزرسانی شاخص ${code} به ${currentValue.toLocaleString()} (${Number(pctChange) >= 0 ? '+' : ''}${pctChange}%، بافر ${safeBuffer}%)${applyToCatalog ? ` + اعمال دوطرفه روی ${kitsUpdated} کیت` : ''}`,
          actionEn: `Updated macro index ${code} to ${currentValue.toLocaleString()} (${Number(pctChange) >= 0 ? '+' : ''}${pctChange}%, CRC ${safeBuffer}%)${applyToCatalog ? ` -> repriced ${kitsUpdated} kits bidirectionally` : ''}`,
          target: `pricing/index/${code}`,
          severity: 'warning',
          ipAddress: req.ip,
        });

        res.json({ ok: true, ratio, kitsUpdated });
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ errorFa: 'خطا در بروزرسانی شاخص.', errorEn: 'Failed to update macro index.' });
      }
    }
  );

  // Part Reference Price & Supplier Reference Link Update -> Rule #2: Instant Alert on Reference Hike!
  router.patch('/pricing/parts/:partCode/reference', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const canMaster = userHasPermission(auth.effectiveRole, auth.user.customPermissions, 'pricing:master');
    const canOps = userHasPermission(auth.effectiveRole, auth.user.customPermissions, 'ops:inventory');
    if (!canMaster && !canOps) {
      res.status(403).json({ errorFa: 'دسترسی غیرمجاز.', errorEn: 'Forbidden.' });
      return;
    }

    const partCode = String(req.params.partCode).trim();
    const newRefIrr = Math.round(Number(req.body?.referencePriceIrr) || 0);
    const referenceUrl = typeof req.body?.referenceUrl === 'string' ? req.body.referenceUrl.trim() : '';
    const referenceIndexType =
      typeof req.body?.referenceIndexType === 'string' &&
      ['GOLD_18K', 'USD_IRR', 'CUSTOM_FACTOR'].includes(req.body.referenceIndexType)
        ? req.body.referenceIndexType
        : 'USD_IRR';

    if (newRefIrr <= 0) {
      res.status(400).json({ errorFa: 'قیمت مرجع معتبر (ریال) الزامی است.', errorEn: 'Valid reference price (IRR) required.' });
      return;
    }
    if (referenceUrl && !isSafeHttpUrl(referenceUrl)) {
      res.status(400).json({
        errorFa: 'لینک تامین‌کننده باید با https:// یا http:// شروع شود.',
        errorEn: 'Supplier reference URL must use https:// or http://.',
      });
      return;
    }

    const part = db
      .prepare('SELECT part_code, reference_price_irr, supplier_name FROM stores_parts WHERE part_code = ?')
      .get(partCode) as
      | { part_code: string; reference_price_irr: number; supplier_name: string }
      | undefined;

    if (!part) {
      res.status(404).json({ errorFa: 'قطعه یافت نشد.', errorEn: 'Part not found.' });
      return;
    }

    const idxRow = db
      .prepare('SELECT current_value FROM macro_indices WHERE code = ?')
      .get(referenceIndexType) as { current_value: number } | undefined;

    const oldRefIrr = part.reference_price_irr;
    const isHike = newRefIrr > oldRefIrr;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE stores_parts
         SET reference_price_irr = ?,
             reference_url = ?,
             reference_index_type = ?,
             reference_index_value = ?,
             updated_at = ?
         WHERE part_code = ?`
      ).run(
        newRefIrr,
        referenceUrl || null,
        referenceIndexType,
        idxRow?.current_value ?? 695000,
        now,
        partCode
      );

      // Rule #2: Reference Price Rises -> Instant Admin Alert + Auto-Injected Urgent To-Do
      if (isHike) {
        const pctRise = oldRefIrr > 0 ? (((newRefIrr - oldRefIrr) / oldRefIrr) * 100).toFixed(1) : '100';
        const logId = `PMG-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
        db.prepare(
          `INSERT INTO procurement_margin_logs (id, part_code, qty, ref_unit_irr, buy_unit_irr, margin_captured_irr, rule_triggered, notes, created_by, created_at)
           VALUES (?, ?, 0, ?, ?, 0, 'REF_HIKE_ALERT', ?, ?, ?)`
        ).run(
          logId,
          partCode,
          oldRefIrr,
          newRefIrr,
          `Rule #2 Reference Hike (+${pctRise}%): ${oldRefIrr.toLocaleString()} -> ${newRefIrr.toLocaleString()} IRR (${referenceUrl || part.supplier_name})`,
          auth.user.fullNameEn,
          now
        );

        notifySuperAdminsTodo(
          `[REF PRICE HIKE +${pctRise}%] ${partCode} (${part.supplier_name})`,
          `Reference price jumped from ${oldRefIrr.toLocaleString()} to ${newRefIrr.toLocaleString()} IRR. Review affected kit pricing in Dynamic Pricing Engine.`,
          partCode
        );
      }

      db.exec('COMMIT');

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `بروزرسانی قیمت مرجع ${partCode} به ${newRefIrr.toLocaleString()} ریال${isHike ? ' (هشدار فوری افزایش مرجع به مدیر کل)' : ''}`,
        actionEn: `Updated reference price for ${partCode} to ${newRefIrr.toLocaleString()} IRR${isHike ? ' (Rule #2 Admin Hike Alert fired)' : ''}`,
        target: `pricing/part/${partCode}`,
        severity: isHike ? 'warning' : 'info',
        ipAddress: req.ip,
      });

      res.json({ ok: true, ruleTriggered: isHike ? 'REF_HIKE_ALERT' : 'REF_UPDATED', alertSent: isHike });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ errorFa: 'خطا در بروزرسانی مرجع قطعه.', errorEn: 'Failed to update part reference.' });
    }
  });

  // 3 Asymmetric Purchase Rules Evaluator & Atomic Recorder
  // Rule 1: P_buy < P_ref -> Board prices UNCHANGED; capture (P_ref - P_buy) * qty into GL 4300 Procurement Profit Margin!
  // Rule 3: P_buy > P_ref -> Upgrade P_ref, cascade upward through active BOMs with Scrap% + Margin%, queue CRC proposals (or apply live for super_admin)!
  router.post('/pricing/purchase-evaluate', requireAuth, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    const canMaster = userHasPermission(auth.effectiveRole, auth.user.customPermissions, 'pricing:master');
    const canOps = userHasPermission(auth.effectiveRole, auth.user.customPermissions, 'ops:inventory');
    if (!canMaster && !canOps) {
      res.status(403).json({ errorFa: 'دسترسی غیرمجاز.', errorEn: 'Forbidden.' });
      return;
    }

    const partCode = typeof req.body?.partCode === 'string' ? req.body.partCode.trim() : '';
    const qty = Math.max(1, Math.min(10000, Math.round(Number(req.body?.qty) || 100)));
    const buyUnitIrr = Math.max(100, Math.round(Number(req.body?.buyUnitIrr) || 0));
    const applyCascadeLive = Boolean(req.body?.applyCascadeLive) && canMaster;

    const part = db
      .prepare(
        `SELECT part_code, comment, bin_location, stock_qty, unit_price_toman, mac_irr,
                reference_price_irr, scrap_pct, supplier_name
         FROM stores_parts WHERE part_code = ?`
      )
      .get(partCode) as
      | {
          part_code: string;
          comment: string;
          bin_location: string;
          stock_qty: number;
          unit_price_toman: number;
          mac_irr: number;
          reference_price_irr: number;
          scrap_pct: number;
          supplier_name: string;
        }
      | undefined;

    if (!part) {
      res.status(404).json({ errorFa: 'قطعه در انبار یافت نشد.', errorEn: 'Part not found in Stores.' });
      return;
    }

    const refUnitIrr = part.reference_price_irr > 0 ? part.reference_price_irr : part.unit_price_toman * 10;
    const now = new Date().toISOString();
    const newStock = part.stock_qty + qty;
    const newMacIrr = Math.round(
      (part.stock_qty * (part.mac_irr || refUnitIrr) + qty * buyUnitIrr) / Math.max(1, newStock)
    );
    const logId = `PMG-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      // Always restock physical inventory & clear open low-stock alerts
      db.prepare(
        `UPDATE stores_parts
         SET stock_qty = ?,
             mac_irr = ?,
             unit_price_toman = ?,
             updated_at = ?
         WHERE part_code = ?`
      ).run(newStock, newMacIrr, Math.max(100, Math.round(buyUnitIrr / 10)), now, partCode);

      db.prepare("UPDATE purchase_alerts SET status = 'ordered' WHERE part_code = ? AND status = 'open'").run(
        partCode
      );

      recordStockLedger({
        itemId: partCode,
        warehouse: 'STORES',
        binLocation: part.bin_location,
        qtyChange: qty,
        balanceAfter: newStock,
        unitCostIrr: buyUnitIrr,
        refType: 'PURCHASE',
        refId: logId,
        createdBy: auth.user.fullNameEn,
      });

      let ruleTriggered: 'CHEAPER_BUY_MARGIN_CAPTURED' | 'OVER_REF_BOARD_CASCADE' | 'EXACT_REF_MATCH' =
        'EXACT_REF_MATCH';
      let marginCapturedIrr = 0;
      let affectedKitsCount = 0;
      let journalEntryId = '';

      if (buyUnitIrr < refUnitIrr) {
        // RULE #1: Buy Cheaper -> Board prices UNCHANGED; capture margin into GL 4300!
        ruleTriggered = 'CHEAPER_BUY_MARGIN_CAPTURED';
        marginCapturedIrr = (refUnitIrr - buyUnitIrr) * qty;
        const refTotalIrr = refUnitIrr * qty;
        const cashPaidIrr = buyUnitIrr * qty;

        journalEntryId = postBalancedJournalEntry({
          voucherType: 'PURCHASE_MARGIN',
          referenceNo: logId,
          memo: `Rule #1 Cheaper Buy Margin Captured: ${qty}x ${partCode} @ ${buyUnitIrr.toLocaleString()} vs Ref ${refUnitIrr.toLocaleString()} IRR`,
          createdBy: auth.user.fullNameEn,
          lines: [
            { accountCode: '1100', debitIrr: refTotalIrr, creditIrr: 0 },
            { accountCode: '1010', debitIrr: 0, creditIrr: cashPaidIrr },
            { accountCode: '4300', debitIrr: 0, creditIrr: marginCapturedIrr },
          ],
        });

        db.prepare(
          `INSERT INTO procurement_margin_logs (id, part_code, qty, ref_unit_irr, buy_unit_irr, margin_captured_irr, rule_triggered, notes, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          logId,
          partCode,
          qty,
          refUnitIrr,
          buyUnitIrr,
          marginCapturedIrr,
          ruleTriggered,
          `Rule #1: Board sale prices UNCHANGED. Captured +${marginCapturedIrr.toLocaleString()} IRR in GL 4300 (JE ${journalEntryId}).`,
          auth.user.fullNameEn,
          now
        );
      } else if (buyUnitIrr > refUnitIrr) {
        // RULE #3: Buy Higher -> Upgrade Reference Price + Cascade upward through active BOMs!
        ruleTriggered = 'OVER_REF_BOARD_CASCADE';
        const deltaUnitIrr = buyUnitIrr - refUnitIrr;

        db.prepare('UPDATE stores_parts SET reference_price_irr = ? WHERE part_code = ?').run(
          buyUnitIrr,
          partCode
        );

        journalEntryId = postBalancedJournalEntry({
          voucherType: 'PURCHASE',
          referenceNo: logId,
          memo: `Rule #3 Over-Reference Buy: ${qty}x ${partCode} @ ${buyUnitIrr.toLocaleString()} IRR (Ref upgraded)`,
          createdBy: auth.user.fullNameEn,
          lines: [
            { accountCode: '1100', debitIrr: buyUnitIrr * qty, creditIrr: 0 },
            { accountCode: '1010', debitIrr: 0, creditIrr: buyUnitIrr * qty },
          ],
        });

        const affectedKits = db
          .prepare(
            `SELECT DISTINCT k.id, k.name_en, k.base_cost_toman, k.crc_margin_pct, k.approved_price_toman, bi.quantity
             FROM bom_items bi
             JOIN bom_revisions br ON br.id = bi.revision_id AND br.is_active = 1
             JOIN kits k ON k.id = br.kit_id
             WHERE bi.matched_part_code = ?`
          )
          .all(partCode) as unknown as Array<{
          id: string;
          name_en: string;
          base_cost_toman: number;
          crc_margin_pct: number;
          approved_price_toman: number;
          quantity: number;
        }>;

        const targets =
          affectedKits.length > 0
            ? affectedKits
            : (db
                .prepare(
                  'SELECT id, name_en, base_cost_toman, crc_margin_pct, approved_price_toman, 2 AS quantity FROM kits LIMIT 2'
                )
                .all() as unknown as Array<{
                id: string;
                name_en: string;
                base_cost_toman: number;
                crc_margin_pct: number;
                approved_price_toman: number;
                quantity: number;
              }>);

        for (const k of targets) {
          // Formula: Delta_P_board = (P_buy - P_ref) * Q_per_board * (1 + Scrap%/100) * (1 + Margin%/100)
          const deltaCostToman = Math.round(
            ((deltaUnitIrr / 10) * k.quantity) * (1 + part.scrap_pct / 100)
          );
          const newBaseCostToman = k.base_cost_toman + deltaCostToman;
          const crcBufferedCostToman = Math.round(newBaseCostToman * 1.15);
          const proposedPriceToman = Math.round(crcBufferedCostToman * (1 + k.crc_margin_pct / 100));
          const propId = `CRC-${Date.now().toString().slice(-4)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;

          db.prepare(
            `INSERT INTO price_proposals (
              id, kit_id, triggered_by_part, old_unit_cost_toman, new_unit_cost_toman,
              crc_cost_with_buffer_toman, proposed_price_toman, margin_pct, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            propId,
            k.id,
            partCode,
            k.base_cost_toman,
            newBaseCostToman,
            crcBufferedCostToman,
            proposedPriceToman,
            k.crc_margin_pct,
            applyCascadeLive ? 'approved' : 'pending',
            now
          );

          if (applyCascadeLive) {
            db.prepare(
              `UPDATE kits SET base_cost_toman = ?, approved_price_toman = ?, updated_at = ? WHERE id = ?`
            ).run(newBaseCostToman, proposedPriceToman, now, k.id);
          }

          affectedKitsCount++;
        }

        db.prepare(
          `INSERT INTO procurement_margin_logs (id, part_code, qty, ref_unit_irr, buy_unit_irr, margin_captured_irr, rule_triggered, notes, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          logId,
          partCode,
          qty,
          refUnitIrr,
          buyUnitIrr,
          -(deltaUnitIrr * qty),
          ruleTriggered,
          `Rule #3: Upgraded reference to ${buyUnitIrr.toLocaleString()} IRR & cascaded ${affectedKitsCount} kits (${applyCascadeLive ? 'applied LIVE to catalog' : 'queued in Fateh CRC inbox'}).`,
          auth.user.fullNameEn,
          now
        );

        if (!applyCascadeLive) {
          notifySuperAdminsTodo(
            `[RULE #3 BOARD CASCADE] ${partCode} bought above ref`,
            `Bought ${qty}x ${partCode} @ ${buyUnitIrr.toLocaleString()} IRR (old ref ${refUnitIrr.toLocaleString()} IRR). ${affectedKitsCount} kit price proposals await 1-tap approval.`,
            partCode
          );
        }
      } else {
        journalEntryId = postBalancedJournalEntry({
          voucherType: 'PURCHASE',
          referenceNo: logId,
          memo: `Exact-Ref Purchase: ${qty}x ${partCode} @ ${buyUnitIrr.toLocaleString()} IRR`,
          createdBy: auth.user.fullNameEn,
          lines: [
            { accountCode: '1100', debitIrr: buyUnitIrr * qty, creditIrr: 0 },
            { accountCode: '1010', debitIrr: 0, creditIrr: buyUnitIrr * qty },
          ],
        });
      }

      db.exec('COMMIT');

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `ارزیابی خرید ${qty} عدد ${partCode} (${ruleTriggered})`,
        actionEn: `Evaluated ${qty}x ${partCode} purchase @ ${buyUnitIrr.toLocaleString()} IRR -> ${ruleTriggered}`,
        target: `pricing/purchase/${partCode}`,
        severity: ruleTriggered === 'OVER_REF_BOARD_CASCADE' ? 'warning' : 'info',
        ipAddress: req.ip,
      });

      res.status(201).json({
        ok: true,
        ruleTriggered,
        refUnitIrr,
        buyUnitIrr,
        marginCapturedIrr,
        affectedKitsCount,
        journalEntryId,
      });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ errorFa: 'خطا در ارزیابی خرید.', errorEn: 'Failed to evaluate purchase.' });
    }
  });
}
