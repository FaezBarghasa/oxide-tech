import { db, runInTransaction } from './connection.ts';
import type { WarehouseCode } from '../../src/types/auth.ts';

export function recordStockLedger(params: {
  itemId: string;
  warehouse: WarehouseCode;
  binLocation?: string | null;
  qtyChange: number;
  balanceAfter: number;
  unitCostIrr: number;
  refType: string;
  refId: string;
  createdBy: string;
}): string {
  const id = `SL-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const valueDiffIrr = Math.round(params.qtyChange * params.unitCostIrr);
  db.prepare(
    `INSERT INTO stock_ledger_entries (
      id, item_id, warehouse, bin_location, qty_change, balance_after,
      unit_cost_irr, value_diff_irr, ref_type, ref_id, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.itemId,
    params.warehouse,
    params.binLocation ?? null,
    params.qtyChange,
    params.balanceAfter,
    Math.round(params.unitCostIrr),
    valueDiffIrr,
    params.refType,
    params.refId,
    params.createdBy,
    new Date().toISOString()
  );
  return id;
}

export function runThresholdPurchaseWorker(): number {
  return runInTransaction(() => {
    const lowParts = db
      .prepare(
        `SELECT part_code, stock_qty, safety_threshold, recommended_pack_qty, unit_price_toman, substitute_part_code
         FROM stores_parts
         WHERE stock_qty < safety_threshold`
      )
      .all() as unknown as Array<{
      part_code: string;
      stock_qty: number;
      safety_threshold: number;
      recommended_pack_qty: number;
      unit_price_toman: number;
      substitute_part_code: string | null;
    }>;

    let created = 0;
    for (const part of lowParts) {
      const existing = db
        .prepare("SELECT id FROM purchase_alerts WHERE part_code = ? AND status = 'open'")
        .get(part.part_code);
      if (!existing) {
        const id = `PO-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
        db.prepare(
          `INSERT INTO purchase_alerts (
            id, part_code, current_stock, threshold, order_pack_qty,
            estimated_cost_toman, substitute_part_code, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`
        ).run(
          id,
          part.part_code,
          part.stock_qty,
          part.safety_threshold,
          part.recommended_pack_qty,
          part.recommended_pack_qty * part.unit_price_toman,
          part.substitute_part_code,
          new Date().toISOString()
        );
        created++;
      }
    }
    return created;
  });
}
