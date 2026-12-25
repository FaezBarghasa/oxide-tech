import express from 'express';
import { db, insertAuditLog } from '../db.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

const STANDARD_ROUTING_BLUEPRINT: Array<{
  seq: number;
  stationCode: string;
  nameFa: string;
  nameEn: string;
  defaultOperator: string;
  minsPerBoard: number;
}> = [
  { seq: 1, stationCode: 'WS-PICK-PLACE', nameFa: 'مونتاژ SMD و چیپ‌گذاری', nameEn: 'SMD Pick & Place', defaultOperator: 'Fatemeh', minsPerBoard: 7 },
  { seq: 2, stationCode: 'WS-SOLDER-POT', nameFa: 'وان قلع ۲۶۵°C و عایق میکا BT139', nameEn: '265°C Solder Pot & BT139 Mica', defaultOperator: 'Karen', minsPerBoard: 5 },
  { seq: 3, stationCode: 'WS-SENSOR-PREP', nameFa: 'ساخت و رزین‌ریزی پراب NTC / Hall', nameEn: 'NTC 75cm & Hall Sensor Potting', defaultOperator: 'Marjan', minsPerBoard: 6 },
  { seq: 4, stationCode: 'WS-HIPOT-CAL', nameFa: 'تست ۱۵۰۰ ولت Hipot و کالیبراسیون ۳۷°/۱۰۰°', nameEn: '1500V Hipot & 37°/100°C Calibration', defaultOperator: 'Karen', minsPerBoard: 6.5 },
  { seq: 5, stationCode: 'WS-FINAL-PACK', nameFa: 'بسته‌بندی ESD و الصاق برچسب بچ', nameEn: 'ESD Final Pack & Batch QA', defaultOperator: 'Monib Mokhtari', minsPerBoard: 2.5 },
];

export function mountMesRoutes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // Full MES Factory Overview: Live OEE (A × P × Q), Lots + 5-stage Routing, Station Load, Andon Alerts, Yield Pareto
  router.get(
    '/mes/overview',
    requireAuth,
    requirePermission('workorders:execute'),
    (_req, res) => {
      const lots = db
        .prepare(
          `SELECT id, lot_code AS lotCode, kit_code AS kitCode, kit_name_fa AS kitNameFa, kit_name_en AS kitNameEn,
                  order_ref AS orderRef, client_name AS clientName, production_mode AS productionMode,
                  priority, target_qty AS targetQty, completed_qty AS completedQty, scrapped_qty AS scrappedQty,
                  planned_start_at AS plannedStartAt, planned_end_at AS plannedEndAt,
                  actual_start_at AS actualStartAt, actual_end_at AS actualEndAt,
                  status, bom_ready AS bomReady, notes, created_by AS createdBy, created_at AS createdAt
           FROM production_lots
           ORDER BY (status = 'IN_PROGRESS') DESC, (priority = 'VIP_URGENT') DESC, created_at DESC`
        )
        .all() as unknown as Array<{
        id: string;
        lotCode: string;
        kitCode: string;
        kitNameFa: string;
        kitNameEn: string;
        orderRef: string | null;
        clientName: string;
        productionMode: string;
        priority: string;
        targetQty: number;
        completedQty: number;
        scrappedQty: number;
        plannedStartAt: string;
        plannedEndAt: string;
        actualStartAt: string | null;
        actualEndAt: string | null;
        status: string;
        bomReady: number;
        notes: string | null;
        createdBy: string;
        createdAt: string;
      }>;

      const steps = db
        .prepare(
          `SELECT id, lot_id AS lotId, seq_order AS seqOrder, station_code AS stationCode,
                  station_name_fa AS stationNameFa, station_name_en AS stationNameEn,
                  assigned_operator AS assignedOperator, planned_minutes AS plannedMinutes,
                  actual_minutes AS actualMinutes, qty_in AS qtyIn, qty_good AS qtyGood,
                  qty_rework AS qtyRework, qty_scrap AS qtyScrap, status,
                  started_at AS startedAt, completed_at AS completedAt
           FROM production_routing_steps
           ORDER BY lot_id ASC, seq_order ASC`
        )
        .all() as unknown as Array<{
        id: string;
        lotId: string;
        seqOrder: number;
        stationCode: string;
        stationNameFa: string;
        stationNameEn: string;
        assignedOperator: string;
        plannedMinutes: number;
        actualMinutes: number;
        qtyIn: number;
        qtyGood: number;
        qtyRework: number;
        qtyScrap: number;
        status: string;
        startedAt: string | null;
        completedAt: string | null;
      }>;

      const andonAlerts = db
        .prepare(
          `SELECT id, station_code AS stationCode, lot_code AS lotCode, reason_category AS reasonCategory,
                  severity, duration_minutes AS durationMinutes, notes, resolved,
                  reported_by AS reportedBy, resolved_by AS resolvedBy,
                  created_at AS createdAt, resolved_at AS resolvedAt
           FROM production_downtime_logs
           ORDER BY resolved ASC, created_at DESC LIMIT 40`
        )
        .all() as unknown as Array<{
        id: string;
        stationCode: string;
        lotCode: string | null;
        reasonCategory: string;
        severity: string;
        durationMinutes: number;
        notes: string;
        resolved: number;
        reportedBy: string;
        resolvedBy: string | null;
        createdAt: string;
        resolvedAt: string | null;
      }>;

      const yieldLogs = db
        .prepare(
          `SELECT id, lot_id AS lotId, station_code AS stationCode, inspected_qty AS inspectedQty,
                  passed_first_pass_qty AS passedFirstPassQty, defect_category AS defectCategory,
                  logged_by AS loggedBy, logged_at AS loggedAt
           FROM production_yield_logs
           ORDER BY logged_at DESC LIMIT 50`
        )
        .all() as unknown as Array<{
        id: string;
        lotId: string;
        stationCode: string;
        inspectedQty: number;
        passedFirstPassQty: number;
        defectCategory: string | null;
        loggedBy: string;
        loggedAt: string;
      }>;

      const kits = db
        .prepare('SELECT id, code, name_fa AS nameFa, name_en AS nameEn, sub_assembly_stock AS subAssemblyStock FROM kits ORDER BY code ASC')
        .all();

      // Compute Factory OEE (Availability × Performance × Quality)
      const totalPlannedShiftMins = 480 * 5; // 5 stations × 8h shift
      const totalDowntimeMins = andonAlerts.reduce((s, a) => s + (a.durationMinutes || 0), 0);
      const availabilityPct = Math.max(
        50,
        Math.min(100, Number((((totalPlannedShiftMins - totalDowntimeMins) / totalPlannedShiftMins) * 100).toFixed(1)))
      );

      const completedSteps = steps.filter((s) => s.actualMinutes > 0 && s.plannedMinutes > 0);
      const totalPlannedExec = completedSteps.reduce((s, st) => s + st.plannedMinutes, 0);
      const totalActualExec = completedSteps.reduce((s, st) => s + st.actualMinutes, 0);
      const performancePct =
        totalActualExec > 0
          ? Math.min(100, Number(((totalPlannedExec / totalActualExec) * 100).toFixed(1)))
          : 94.0;

      const totalInspected = yieldLogs.reduce((s, y) => s + y.inspectedQty, 0);
      const totalFirstPass = yieldLogs.reduce((s, y) => s + y.passedFirstPassQty, 0);
      const fpyPct = totalInspected > 0 ? Number(((totalFirstPass / totalInspected) * 100).toFixed(1)) : 96.5;

      const totalGoodProduced = lots.reduce((s, l) => s + l.completedQty, 0);
      const totalScrapped = lots.reduce((s, l) => s + l.scrappedQty, 0);
      const qualityPct =
        totalGoodProduced + totalScrapped > 0
          ? Number(((totalGoodProduced / (totalGoodProduced + totalScrapped)) * 100).toFixed(1))
          : 97.5;

      const scrapRatePct =
        totalGoodProduced + totalScrapped > 0
          ? Number(((totalScrapped / (totalGoodProduced + totalScrapped)) * 100).toFixed(2))
          : 0;

      const oeePct = Number(((availabilityPct * performancePct * qualityPct) / 10000).toFixed(1));

      // Station Bottleneck & Load Aggregation
      const stationStats = STANDARD_ROUTING_BLUEPRINT.map((bp) => {
        const stSteps = steps.filter((s) => s.stationCode === bp.stationCode);
        const queuedMins = stSteps
          .filter((s) => s.status === 'PENDING' || s.status === 'ACTIVE')
          .reduce((acc, s) => acc + s.plannedMinutes, 0);
        const actualMins = stSteps.reduce((acc, s) => acc + s.actualMinutes, 0);
        const plannedMins = stSteps.reduce((acc, s) => acc + s.plannedMinutes, 0);
        const openAndons = andonAlerts.filter((a) => a.stationCode === bp.stationCode && !a.resolved).length;
        const activeSteps = stSteps.filter((s) => s.status === 'ACTIVE').length;
        const loadPct = Math.min(130, Math.round((queuedMins / 480) * 100));
        return {
          stationCode: bp.stationCode,
          nameFa: bp.nameFa,
          nameEn: bp.nameEn,
          defaultOperator: bp.defaultOperator,
          queuedMins,
          plannedMins,
          actualMins,
          loadPct,
          activeSteps,
          openAndons,
        };
      });

      // Defect Pareto from Yield Logs
      const defectCounts = new Map<string, number>();
      for (const y of yieldLogs) {
        const failed = Math.max(0, y.inspectedQty - y.passedFirstPassQty);
        if (failed > 0 && y.defectCategory) {
          defectCounts.set(y.defectCategory, (defectCounts.get(y.defectCategory) || 0) + failed);
        }
      }
      const defectPareto = Array.from(defectCounts.entries())
        .map(([cause, count]) => ({ cause, count }))
        .sort((a, b) => b.count - a.count);

      const wipBoards = lots
        .filter((l) => l.status === 'IN_PROGRESS' || l.status === 'QC_HOLD')
        .reduce((s, l) => s + Math.max(0, l.targetQty - l.completedQty - l.scrappedQty), 0);

      res.json({
        kpis: {
          oeePct,
          availabilityPct,
          performancePct,
          qualityPct,
          fpyPct,
          scrapRatePct,
          wipBoards,
          openAndonCount: andonAlerts.filter((a) => !a.resolved).length,
          activeLotsCount: lots.filter((l) => l.status === 'IN_PROGRESS').length,
        },
        lots: lots.map((l) => ({
          ...l,
          bomReady: Boolean(l.bomReady),
          steps: steps.filter((s) => s.lotId === l.id),
        })),
        stationStats,
        andonAlerts: andonAlerts.map((a) => ({ ...a, resolved: Boolean(a.resolved) })),
        defectPareto,
        kits,
      });
    }
  );

  // Release a new Production Lot with auto-generated 5-stage routing blueprint & live BOM readiness check
  router.post(
    '/mes/lots',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const kitCode = typeof req.body?.kitCode === 'string' ? req.body.kitCode.trim() : '';
      const targetQty = Math.max(1, Math.min(500, Math.round(Number(req.body?.targetQty) || 10)));
      const clientName =
        typeof req.body?.clientName === 'string' && req.body.clientName.trim()
          ? req.body.clientName.trim().slice(0, 120)
          : 'Internal 100-Board Buffer';
      const orderRef =
        typeof req.body?.orderRef === 'string' && req.body.orderRef.trim()
          ? req.body.orderRef.trim().slice(0, 40)
          : null;
      const rawMode = String(req.body?.productionMode || 'MTS_BUFFER').toUpperCase();
      const productionMode = ['MTS_BUFFER', 'MTO_VIP', 'R_AND_D_PILOT'].includes(rawMode)
        ? rawMode
        : 'MTS_BUFFER';
      const rawPriority = String(req.body?.priority || 'NORMAL').toUpperCase();
      const priority = ['NORMAL', 'RUSH', 'VIP_URGENT'].includes(rawPriority) ? rawPriority : 'NORMAL';
      const notes =
        typeof req.body?.notes === 'string' && req.body.notes.trim()
          ? req.body.notes.trim().slice(0, 260)
          : null;

      const kit = db
        .prepare('SELECT id, code, name_fa, name_en FROM kits WHERE code = ?')
        .get(kitCode) as { id: string; code: string; name_fa: string; name_en: string } | undefined;
      if (!kit) {
        res.status(404).json({ errorFa: 'کیت انتخاب‌شده یافت نشد.', errorEn: 'Selected kit not found.' });
        return;
      }

      // Check live BOM readiness against stores_parts
      const bomRows = db
        .prepare(
          `SELECT b.part_code AS partCode, b.qty_per_board AS qtyPerBoard, p.stock_qty AS stockQty
           FROM kit_bom b
           JOIN stores_parts p ON p.part_code = b.part_code
           WHERE b.kit_id = ?`
        )
        .all(kit.id) as unknown as Array<{ partCode: string; qtyPerBoard: number; stockQty: number }>;

      const shortages = bomRows
        .map((r) => ({
          partCode: r.partCode,
          required: Math.ceil(r.qtyPerBoard * targetQty * 1.03),
          available: r.stockQty,
        }))
        .filter((x) => x.available < x.required);

      const bomReady = shortages.length === 0 ? 1 : 0;
      const now = new Date().toISOString();
      const lotId = `LOT-${Date.now().toString().slice(-5)}`;
      const lotCode = `LOT-1405-${Math.floor(100 + Math.random() * 900)}`;
      const plannedEnd = new Date(Date.now() + Math.max(2, Math.ceil(targetQty / 10)) * 86400000).toISOString();

      db.prepare(
        `INSERT INTO production_lots (
          id, lot_code, kit_code, kit_name_fa, kit_name_en, order_ref, client_name,
          production_mode, priority, target_qty, completed_qty, scrapped_qty,
          planned_start_at, planned_end_at, status, bom_ready, notes, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'PLANNED', ?, ?, ?, ?)`
      ).run(
        lotId,
        lotCode,
        kit.code,
        kit.name_fa,
        kit.name_en,
        orderRef,
        clientName,
        productionMode,
        priority,
        targetQty,
        now,
        plannedEnd,
        bomReady,
        notes,
        auth.user.fullNameEn,
        now
      );

      const insStep = db.prepare(
        `INSERT INTO production_routing_steps (
          id, lot_id, seq_order, station_code, station_name_fa, station_name_en,
          assigned_operator, planned_minutes, actual_minutes, qty_in, qty_good, qty_rework, qty_scrap, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, 0, 'PENDING')`
      );
      for (const bp of STANDARD_ROUTING_BLUEPRINT) {
        insStep.run(
          `STP-${lotId.slice(-4)}-${bp.seq}`,
          lotId,
          bp.seq,
          bp.stationCode,
          bp.nameFa,
          bp.nameEn,
          bp.defaultOperator,
          Math.max(15, Math.round(bp.minsPerBoard * targetQty)),
          bp.seq === 1 ? targetQty : 0
        );
      }

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `صدور بچ تولید ${lotCode} (${targetQty} عدد ${kit.name_fa})`,
        actionEn: `Released Production Lot ${lotCode} (${targetQty}x ${kit.code}, bomReady=${Boolean(bomReady)})`,
        target: `mes/${lotCode}`,
        severity: bomReady ? 'info' : 'warning',
      });
      oxideEventBus.emit('mes:lot_created', {
        entityId: lotId,
        actor: auth.user.fullNameEn,
        summary: `${lotCode} (${targetQty}x ${kit.code})`,
      });

      res.status(201).json({ ok: true, lotId, lotCode, bomReady: Boolean(bomReady), shortages });
    }
  );

  // Live BOM / Material Kitting Readiness Check for an existing Lot
  router.post(
    '/mes/lots/:id/bom-check',
    requireAuth,
    requirePermission('workorders:execute'),
    (req, res) => {
      const lotId = String(req.params.id);
      const lot = db.prepare('SELECT id, kit_code, target_qty FROM production_lots WHERE id = ?').get(lotId) as
        | { id: string; kit_code: string; target_qty: number }
        | undefined;
      if (!lot) {
        res.status(404).json({ errorFa: 'بچ یافت نشد.', errorEn: 'Production lot not found.' });
        return;
      }

      const kit = db.prepare('SELECT id FROM kits WHERE code = ?').get(lot.kit_code) as { id: string } | undefined;
      if (!kit) {
        res.json({ ok: true, bomReady: true, items: [] });
        return;
      }

      const rows = db
        .prepare(
          `SELECT b.part_code AS partCode, p.comment, p.bin_location AS binLocation,
                  b.qty_per_board AS qtyPerBoard, p.stock_qty AS stockQty
           FROM kit_bom b
           JOIN stores_parts p ON p.part_code = b.part_code
           WHERE b.kit_id = ?
           ORDER BY b.part_code ASC`
        )
        .all(kit.id) as unknown as Array<{
        partCode: string;
        comment: string;
        binLocation: string;
        qtyPerBoard: number;
        stockQty: number;
      }>;

      const items = rows.map((r) => {
        const requiredQty = Math.ceil(r.qtyPerBoard * lot.target_qty * 1.03);
        return {
          partCode: r.partCode,
          comment: r.comment,
          binLocation: r.binLocation,
          requiredQty,
          availableQty: r.stockQty,
          shortageQty: Math.max(0, requiredQty - r.stockQty),
        };
      });

      const bomReady = items.every((i) => i.shortageQty === 0);
      db.prepare('UPDATE production_lots SET bom_ready = ? WHERE id = ?').run(bomReady ? 1 : 0, lot.id);

      res.json({ ok: true, lotId: lot.id, bomReady, items });
    }
  );

  // Advance / Complete a Shop-Floor Routing Step (Start -> Complete with Good/Rework/Scrap -> Auto-unlock next stage)
  router.patch(
    '/mes/routing/:stepId/advance',
    requireAuth,
    requirePermission('workorders:execute'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const stepId = String(req.params.stepId);
      const action = String(req.body?.action || 'START').toUpperCase();

      const step = db.prepare('SELECT * FROM production_routing_steps WHERE id = ?').get(stepId) as
        | {
            id: string;
            lot_id: string;
            seq_order: number;
            station_code: string;
            planned_minutes: number;
            qty_in: number;
            status: string;
          }
        | undefined;
      if (!step) {
        res.status(404).json({ errorFa: 'ایستگاه کاری یافت نشد.', errorEn: 'Routing step not found.' });
        return;
      }

      const lot = db.prepare('SELECT * FROM production_lots WHERE id = ?').get(step.lot_id) as
        | { id: string; lot_code: string; kit_code: string; target_qty: number; production_mode: string; actual_start_at: string | null }
        | undefined;
      if (!lot) {
        res.status(404).json({ errorFa: 'بچ مرتبط یافت نشد.', errorEn: 'Parent lot not found.' });
        return;
      }

      const now = new Date().toISOString();

      if (action === 'START') {
        db.prepare(
          `UPDATE production_routing_steps SET status = 'ACTIVE', started_at = COALESCE(started_at, ?) WHERE id = ?`
        ).run(now, step.id);
        db.prepare(
          `UPDATE production_lots SET status = 'IN_PROGRESS', actual_start_at = COALESCE(actual_start_at, ?) WHERE id = ?`
        ).run(now, lot.id);
        res.json({ ok: true, status: 'ACTIVE' });
        return;
      }

      if (action === 'COMPLETE') {
        const qtyGood = Math.max(0, Math.round(Number(req.body?.qtyGood ?? (step.qty_in || lot.target_qty))));
        const qtyRework = Math.max(0, Math.round(Number(req.body?.qtyRework) || 0));
        const qtyScrap = Math.max(0, Math.round(Number(req.body?.qtyScrap) || 0));
        const actualMinutes = Math.max(1, Math.round(Number(req.body?.actualMinutes ?? step.planned_minutes)));
        const defectCategory =
          typeof req.body?.defectCategory === 'string' && req.body.defectCategory.trim()
            ? req.body.defectCategory.trim().slice(0, 80)
            : qtyRework + qtyScrap > 0
            ? 'Process Rework / Scrap'
            : null;

        db.prepare(
          `UPDATE production_routing_steps
           SET status = 'DONE', qty_good = ?, qty_rework = ?, qty_scrap = ?,
               actual_minutes = ?, completed_at = ?
           WHERE id = ?`
        ).run(qtyGood, qtyRework, qtyScrap, actualMinutes, now, step.id);

        // Log First-Pass Yield metrics for OEE & Pareto
        const inspected = Math.max(qtyGood + qtyRework + qtyScrap, 1);
        db.prepare(
          `INSERT INTO production_yield_logs (id, lot_id, station_code, inspected_qty, passed_first_pass_qty, defect_category, logged_by, logged_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `YLD-${Date.now().toString().slice(-5)}`,
          lot.id,
          step.station_code,
          inspected,
          qtyGood,
          defectCategory,
          auth.user.fullNameEn,
          now
        );

        // Update next step's qty_in or finalize the Lot if this was the final routing stage
        const nextStep = db
          .prepare('SELECT id FROM production_routing_steps WHERE lot_id = ? AND seq_order = ?')
          .get(lot.id, step.seq_order + 1) as { id: string } | undefined;

        const scrapTotalRow = db
          .prepare('SELECT COALESCE(SUM(qty_scrap), 0) AS s FROM production_routing_steps WHERE lot_id = ?')
          .get(lot.id) as { s: number };

        if (nextStep) {
          db.prepare("UPDATE production_routing_steps SET qty_in = ?, status = 'ACTIVE', started_at = ? WHERE id = ?").run(
            qtyGood,
            now,
            nextStep.id
          );
          db.prepare('UPDATE production_lots SET scrapped_qty = ?, status = ? WHERE id = ?').run(
            scrapTotalRow.s,
            'IN_PROGRESS',
            lot.id
          );
        } else {
          // Final Pack done -> Mark Lot COMPLETED & credit MTS Sub-Assembly buffer if applicable
          db.prepare(
            `UPDATE production_lots
             SET completed_qty = ?, scrapped_qty = ?, status = 'COMPLETED', actual_end_at = ?
             WHERE id = ?`
          ).run(qtyGood, scrapTotalRow.s, now, lot.id);

          if (lot.production_mode === 'MTS_BUFFER' && qtyGood > 0) {
            db.prepare('UPDATE kits SET sub_assembly_stock = sub_assembly_stock + ?, updated_at = ? WHERE code = ?').run(
              qtyGood,
              now,
              lot.kit_code
            );
          }
        }

        oxideEventBus.emit('mes:step_advanced', {
          entityId: step.id,
          actor: auth.user.fullNameEn,
          summary: `${lot.lot_code} @ ${step.station_code}: ${qtyGood} good, ${qtyScrap} scrap`,
        });

        res.json({ ok: true, status: 'DONE', completedLot: !nextStep });
        return;
      }

      res.status(400).json({ errorFa: 'عملیات نامعتبر است.', errorEn: 'Unsupported routing action.' });
    }
  );

  // Trigger Shop-Floor Andon / Downtime Alert (Auto-injects URGENT To-Do for Operations on LINE_STOP)
  router.post(
    '/mes/andon',
    requireAuth,
    requirePermission('workorders:execute'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const stationCode = typeof req.body?.stationCode === 'string' ? req.body.stationCode.trim() : 'WS-SOLDER-POT';
      const lotCode = typeof req.body?.lotCode === 'string' && req.body.lotCode.trim() ? req.body.lotCode.trim() : null;
      const reasonCategory = String(req.body?.reasonCategory || 'JIG_FAILURE').toUpperCase();
      const severity = String(req.body?.severity || 'MAJOR').toUpperCase();
      const durationMinutes = Math.max(0, Math.round(Number(req.body?.durationMinutes) || 15));
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 260) : '';

      const validReasons = ['SOLDER_POT_TEMP', 'PART_SHORTAGE', 'JIG_FAILURE', 'POWER_OUTAGE', 'CHANGEOVER', 'QUALITY_HOLD'];
      const validSeverity = ['MINOR', 'MAJOR', 'LINE_STOP'];
      if (!validReasons.includes(reasonCategory) || !validSeverity.includes(severity) || notes.length < 3) {
        res.status(400).json({ errorFa: 'علت، شدت و شرح توقف الزامی است.', errorEn: 'Reason, severity, and notes are required.' });
        return;
      }

      const id = `AND-${Date.now().toString().slice(-5)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO production_downtime_logs (
          id, station_code, lot_code, reason_category, severity, duration_minutes, notes, resolved, reported_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      ).run(id, stationCode, lotCode, reasonCategory, severity, durationMinutes, notes, auth.user.fullNameEn, now);

      if (severity === 'LINE_STOP') {
        db.prepare(
          `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
           VALUES (?, 'usr-faez-01', ?, ?, 'SLA_ALERT', ?, 'URGENT', 'TODO', ?, ?)`
        ).run(
          `TD-AND-${Date.now().toString().slice(-5)}`,
          `ANDON LINE STOP: ${stationCode} (${reasonCategory})`,
          notes,
          id,
          now,
          now
        );
      }

      oxideEventBus.emit('mes:andon_triggered', {
        entityId: id,
        actor: auth.user.fullNameEn,
        summary: `${severity} at ${stationCode}: ${reasonCategory}`,
      });

      res.status(201).json({ ok: true, id });
    }
  );

  // Resolve Andon / Downtime Alert
  router.patch(
    '/mes/andon/:id/resolve',
    requireAuth,
    requirePermission('workorders:execute'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE production_downtime_logs SET resolved = 1, resolved_by = ?, resolved_at = ? WHERE id = ?`
      ).run(auth.user.fullNameEn, now, id);
      res.json({ ok: true });
    }
  );
}
