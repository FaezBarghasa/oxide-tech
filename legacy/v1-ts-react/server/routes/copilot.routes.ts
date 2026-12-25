import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { db, getSurrealEngineStatus } from '../db.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import {
  applyHardwareLoadStep,
  getHardwareTelemetrySnapshot,
  subscribeHardwareTelemetrySse,
  syncIotPingIntoTelemetry,
} from '../hardwareTelemetry.ts';
import { calculateDynamicSuggestedPrice, computeRunwayDays, computeWeightedDailyBurn } from '../../packages/shared/oxideMath.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

function buildReadOnlyFactorySnapshot(simulatedUsdToman?: number) {
  const macroRows = db.prepare('SELECT code, base_value, current_value, crc_buffer_pct FROM macro_indices').all() as unknown as Array<{
    code: string;
    base_value: number;
    current_value: number;
    crc_buffer_pct: number;
  }>;
  const usdIndex = macroRows.find((m) => m.code === 'USD_IRR');
  const goldIndex = macroRows.find((m) => m.code === 'GOLD_18K');

  const kits = db
    .prepare('SELECT id, code, name_en, sub_assembly_stock, monthly_buffer_target, base_cost_toman, crc_margin_pct, approved_price_toman FROM kits')
    .all() as unknown as Array<{
    id: string;
    code: string;
    name_en: string;
    sub_assembly_stock: number;
    monthly_buffer_target: number;
    base_cost_toman: number;
    crc_margin_pct: number;
    approved_price_toman: number;
  }>;

  const usdCurrentIrr = simulatedUsdToman ? simulatedUsdToman * 10 : usdIndex?.current_value || 695000;
  const usdBaseIrr = usdIndex?.base_value || 640000;

  const kitMarginExposure = kits.map((k) => {
    const dyn = calculateDynamicSuggestedPrice({
      baseCostIrr: k.base_cost_toman * 10,
      baseIndexValue: usdBaseIrr,
      currentIndexValue: usdCurrentIrr,
      crcBufferPct: 15,
      marginPct: k.crc_margin_pct,
    });
    const currentSaleIrr = k.approved_price_toman * 10;
    const effectiveMarginPct =
      currentSaleIrr > 0 ? Number((((currentSaleIrr - dyn.bufferedCostIrr) / currentSaleIrr) * 100).toFixed(1)) : 0;
    return {
      code: k.code,
      nameEn: k.name_en,
      bufferStock: k.sub_assembly_stock,
      bufferTarget: k.monthly_buffer_target,
      currentSaleToman: k.approved_price_toman,
      projectedBufferedCostToman: Math.round(dyn.bufferedCostIrr / 10),
      suggestedSaleToman: Math.round(dyn.suggestedPriceIrr / 10),
      effectiveMarginPct,
      atRisk: effectiveMarginPct < 15,
    };
  });

  const parts = db
    .prepare('SELECT part_code, stock_qty, safety_threshold, in_transit_qty, lead_time_days, daily_30, daily_60, daily_90, substitute_part_code FROM stores_parts')
    .all() as unknown as Array<{
    part_code: string;
    stock_qty: number;
    safety_threshold: number;
    in_transit_qty: number;
    lead_time_days: number;
    daily_30: number;
    daily_60: number;
    daily_90: number;
    substitute_part_code: string | null;
  }>;

  const criticalParts = parts
    .map((p) => {
      const burn = computeWeightedDailyBurn(p.daily_30, p.daily_60, p.daily_90);
      const runwayDays = computeRunwayDays(p.stock_qty, p.in_transit_qty, burn, 0);
      return {
        partCode: p.part_code,
        stockQty: p.stock_qty,
        safetyThreshold: p.safety_threshold,
        runwayDays,
        leadTimeDays: p.lead_time_days,
        substitute: p.substitute_part_code,
      };
    })
    .filter((p) => p.stockQty < p.safetyThreshold || p.runwayDays <= p.leadTimeDays + 7);

  const openOrders = db
    .prepare("SELECT id, client_name, kit_id, qty, total_irr, sla_state FROM production_orders WHERE sla_state NOT IN ('SHIPPED','CANCELLED_UNPAID','CANCELLED_TO_CREDIT')")
    .all();

  const workerLedger = db
    .prepare(
      `SELECT u.full_name_en AS worker, m.piecework_units, m.piecework_earned_toman, m.open_advance_toman, m.strikes
       FROM worker_metrics m JOIN users u ON u.id = m.worker_id`
    )
    .all();

  const scrapSummary = db
    .prepare('SELECT SUM(scrapped_boards) AS totalBoards, SUM(scrap_value_toman) AS totalToman FROM monthly_scrap_metrics')
    .get();

  const rmaSummary = db
    .prepare('SELECT COUNT(*) AS count, SUM(revenue_toman) AS revenueToman, SUM(rework_cost_toman) AS costToman FROM rma_repairs')
    .get();

  const overdueCalibrations = db
    .prepare("SELECT asset_code, name_en, status, next_due_at FROM equipment_calibrations WHERE status != 'CERTIFIED'")
    .all();

  return {
    snapshotAt: new Date().toISOString(),
    macro: {
      usdIrr: usdCurrentIrr,
      usdToman: Math.round(usdCurrentIrr / 10),
      gold18kIrr: goldIndex?.current_value || 48500000,
    },
    kitMarginExposure,
    criticalParts,
    openOrders,
    workerLedger,
    scrapSummary,
    rmaSummary,
    overdueCalibrations,
  };
}

export function mountCopilotIotRoutes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // ------------------------------------------------------------------
  // PHASE 17A: OXIDE AI OPERATIONS COPILOT (Safe Read-Only SQL + Gemini)
  // ------------------------------------------------------------------
  router.post('/copilot/ask', requirePermission('ops:inventory'), async (req: AuthedRequest, res) => {
    const { question, lang } = (req.body || {}) as { question?: string; lang?: 'fa' | 'en' };
    const cleanQ = question?.trim();
    if (!cleanQ || cleanQ.length > 800) {
      res.status(400).json({
        errorFa: 'پرسش باید بین ۱ تا ۸۰۰ کاراکتر باشد.',
        errorEn: 'Question must be between 1 and 800 characters.',
      });
      return;
    }

    // Detect if user asked a USD sensitivity scenario (e.g. "95,000 Toman" or "95000")
    const usdMatch = cleanQ.match(/(\d{2,3})[,.]?(\d{3})\s*(toman|تومان)/i);
    const simulatedUsdToman = usdMatch ? Number(`${usdMatch[1]}${usdMatch[2]}`) : undefined;

    // Strictly parameterized, read-only SQLite snapshot (zero arbitrary SQL execution!)
    const factorySnapshot = buildReadOnlyFactorySnapshot(simulatedUsdToman);

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        errorFa: 'کلید GEMINI_API_KEY در محیط سرور تنظیم نشده است. داده‌های زنده SQL کارخانه پیوست شده است.',
        errorEn: 'GEMINI_API_KEY is not configured on the server. Live read-only SQL factory metrics are attached.',
        snapshot: factorySnapshot,
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const systemInstruction =
        'You are the Oxide-OS Industrial Operations Copilot for Oxide Tech (Tehran embedded electronics factory). ' +
        'Answer strictly using the provided read-only SQLite factory JSON snapshot. Never fabricate numbers, parts, or clients. ' +
        'Respect Oxide-OS rules: 100-board Sub-Assembly buffer, Non-VAT IRR/Toman billing, +15% CRC replacement buffer, ' +
        'and the 6-person internal team (Fateh, Faez, Monib, Karen, Fatemeh, Marjan). ' +
        (lang === 'fa'
          ? 'Respond concisely in Persian (Farsi) with clear numbers and bullet points.'
          : 'Respond concisely in English with clear numbers and bullet points.');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `LIVE READ-ONLY FACTORY SNAPSHOT:\n${JSON.stringify(factorySnapshot)}\n\nQUESTION:\n${cleanQ}`,
        config: {
          systemInstruction,
        },
      });

      const answer = response.text || '';

      recordImmutableDiffAudit({
        actorName: req.auth!.user.fullNameEn,
        actorRole: req.auth!.effectiveRole,
        actionFa: 'استعلام تحلیلی از دستیار عملیاتی Oxide Copilot',
        actionEn: `Queried Oxide AI Operations Copilot`,
        target: 'COPILOT',
        after: { simulatedUsdToman: simulatedUsdToman || null, questionLen: cleanQ.length },
      });

      res.json({
        ok: true,
        model: 'gemini-4-hydrogen',
        answer,
        snapshot: factorySnapshot,
      });
    } catch (err) {
      console.error('[Copilot] Upstream request failed:', err instanceof Error ? err.message : err);
      res.status(502).json({
        errorFa: 'خطا در ارتباط با سرویس هوش مصنوعی. لطفاً کمی بعد دوباره تلاش کنید.',
        errorEn: 'AI Copilot service is temporarily unavailable. Please try again shortly.',
        snapshot: factorySnapshot,
      });
    }
  });

  // Read-only live metrics preview for Copilot dashboard cards (zero AI call)
  router.get('/copilot/snapshot', requirePermission('ops:inventory'), (_req, res) => {
    res.json({ snapshot: buildReadOnlyFactorySnapshot() });
  });

  // ------------------------------------------------------------------
  // PHASE 17B: USB/SERIAL TEST-JIG HARDWARE BRIDGE (Karen's Test PC)
  // ------------------------------------------------------------------
  router.get('/workbench/test-jig', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.effectiveRole === 'vip_client' || req.auth!.effectiveRole === 'visitor') {
      res.status(403).json({ errorFa: 'دسترسی مجاز نیست.', errorEn: 'Staff only.' });
      return;
    }
    const logs = db.prepare('SELECT * FROM test_jig_logs ORDER BY logged_at DESC LIMIT 60').all();
    res.json({ logs });
  });

  router.post('/workbench/test-jig', requireAuth, (req: AuthedRequest, res) => {
    if (!['super_admin', 'operations', 'worker'].includes(req.auth!.effectiveRole)) {
      res.status(403).json({ errorFa: 'دسترسی محدود به ایستگاه تست.', errorEn: 'Test bench access required.' });
      return;
    }

    const { workOrderId, stationPort, hipotVoltageV, hipotLeakageMa, temp37cReading, temp100cReading, notes } =
      (req.body || {}) as {
        workOrderId?: string;
        stationPort?: string;
        hipotVoltageV?: number;
        hipotLeakageMa?: number;
        temp37cReading?: number;
        temp100cReading?: number;
        notes?: string;
      };

    const wo = workOrderId?.trim() || 'WO-408';
    const voltage = Math.round(Number(hipotVoltageV) || 1500);
    const leakage = Number(hipotLeakageMa);
    const t37 = Number(temp37cReading);
    const t100 = Number(temp100cReading);

    if (!Number.isFinite(leakage) || !Number.isFinite(t37) || !Number.isFinite(t100)) {
      res.status(400).json({
        errorFa: 'مقادیر جریان نشتی Hipot و دمای ۳۷/۱۰۰ درجه الزامی است.',
        errorEn: 'hipotLeakageMa, temp37cReading, and temp100cReading are required numbers.',
      });
      return;
    }

    // Automatic IEC 61010-1 & Thermal Calibration Pass/Fail Evaluation:
    // Hipot leakage < 0.50 mA AND |T37 - 37.0| <= 0.30°C AND |T100 - 100.0| <= 0.40°C
    const passed =
      leakage < 0.5 && Math.abs(t37 - 37.0) <= 0.3 && Math.abs(t100 - 100.0) <= 0.4 ? 1 : 0;

    const id = `JIG-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO test_jig_logs (
        id, work_order_id, operator_id, operator_name, station_port,
        hipot_voltage_v, hipot_leakage_ma, temp_37c_reading, temp_100c_reading,
        passed, notes, logged_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      wo,
      req.auth!.user.id,
      req.auth!.user.fullNameEn,
      stationPort?.trim() || 'COM3 / USB-JIG-01',
      voltage,
      Number(leakage.toFixed(3)),
      Number(t37.toFixed(2)),
      Number(t100.toFixed(2)),
      passed,
      notes?.trim() || (passed ? 'IEC 61010-1 Hipot & thermal spec passed' : 'FAILED Hipot/Thermal tolerance — quarantine board'),
      now
    );

    oxideEventBus.emit('test_jig:logged', {
      entityId: id,
      actor: req.auth!.user.fullNameEn,
      summary: `${wo}: ${passed ? 'PASS' : 'FAIL'} (I_leak=${leakage}mA)`,
    });

    res.status(201).json({
      ok: true,
      id,
      passed: Boolean(passed),
      spec: { maxLeakageMa: 0.5, temp37ToleranceC: 0.3, temp100ToleranceC: 0.4 },
    });
  });

  // ------------------------------------------------------------------
  // PHASE 17C: SMART CONTROLLER CLOUD TELEMETRY (Wi-Fi / RS485 Fleet)
  // ------------------------------------------------------------------
  router.get('/iot/telemetry', requirePermission('ops:inventory'), (_req, res) => {
    const telemetry = db.prepare('SELECT * FROM iot_telemetry ORDER BY recorded_at DESC LIMIT 60').all();
    res.json({ telemetry });
  });

  router.post('/iot/telemetry', requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const { deviceUid, kitCode, clientName, protocol, relayCycles, chamberTempC, setpointTempC, heatsinkTempC } =
      (req.body || {}) as {
        deviceUid?: string;
        kitCode?: string;
        clientName?: string;
        protocol?: string;
        relayCycles?: number;
        chamberTempC?: number;
        setpointTempC?: number;
        heatsinkTempC?: number;
      };

    if (!deviceUid?.trim() || !kitCode?.trim() || !clientName?.trim()) {
      res.status(400).json({
        errorFa: 'شناسه دستگاه، کد کیت و نام مشتری الزامی است.',
        errorEn: 'deviceUid, kitCode, and clientName are required.',
      });
      return;
    }

    const cycles = Math.max(0, Math.round(Number(relayCycles) || 0));
    const chamber = Number(chamberTempC ?? 37.0);
    const setpoint = Number(setpointTempC ?? 37.0);
    const heatsink = Number(heatsinkTempC ?? 40.0);

    let healthStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL' = 'HEALTHY';
    let alertMessage: string | null = null;
    if (heatsink >= 70 || cycles >= 140000 || Math.abs(chamber - setpoint) > 5) {
      healthStatus = 'CRITICAL';
      alertMessage = `Preventative maintenance alert: heatsink=${heatsink}°C, relayCycles=${cycles}`;
    } else if (heatsink >= 60 || cycles >= 85000) {
      healthStatus = 'WARNING';
      alertMessage = `Elevated wear/thermal envelope: heatsink=${heatsink}°C, relayCycles=${cycles}`;
    }

    const id = `IOT-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO iot_telemetry (
        id, device_uid, kit_code, client_name, protocol, relay_cycles,
        chamber_temp_c, setpoint_temp_c, heatsink_temp_c, health_status, alert_message, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      deviceUid.trim(),
      kitCode.trim(),
      clientName.trim(),
      protocol?.trim() || 'RS485_MODBUS',
      cycles,
      chamber,
      setpoint,
      heatsink,
      healthStatus,
      alertMessage,
      now
    );

    syncIotPingIntoTelemetry({
      deviceUid: deviceUid.trim(),
      chamberTempC: chamber,
      setpointTempC: setpoint,
      heatsinkTempC: heatsink,
    });

    if (healthStatus !== 'HEALTHY') {
      oxideEventBus.emit('iot:alert', {
        entityId: deviceUid.trim(),
        actor: 'IoT Gateway',
        summary: alertMessage || healthStatus,
      });
    }

    res.status(201).json({ ok: true, id, healthStatus, alertMessage });
  });

  // ------------------------------------------------------------------
  // REAL-TIME HARDWARE POWER DRAW & THERMAL TELEMETRY (Executive SSE)
  // ------------------------------------------------------------------
  router.get('/executive/telemetry/history', requireAuth, requirePermission('analytics:executive'), (_req, res) => {
    res.json(getHardwareTelemetrySnapshot());
  });

  router.get('/executive/telemetry/stream', requireAuth, requirePermission('analytics:executive'), (req: AuthedRequest, res) => {
    subscribeHardwareTelemetrySse(req.auth!.user.id, res);
  });

  router.post('/executive/telemetry/load-step', requireAuth, requirePermission('analytics:executive'), (req: AuthedRequest, res) => {
    const { nodeId, setpointTempC, pulseDutyBoostPct } = (req.body || {}) as {
      nodeId?: string;
      setpointTempC?: number;
      pulseDutyBoostPct?: number;
    };
    if (!nodeId?.trim()) {
      res.status(400).json({
        errorFa: 'شناسه ایستگاه سخت‌افزاری الزامی است.',
        errorEn: 'nodeId is required.',
      });
      return;
    }

    const result = applyHardwareLoadStep({
      nodeId: nodeId.trim(),
      setpointTempC: typeof setpointTempC === 'number' ? setpointTempC : undefined,
      pulseDutyBoostPct: typeof pulseDutyBoostPct === 'number' ? pulseDutyBoostPct : undefined,
    });

    if (!result.ok) {
      res.status(404).json({
        errorFa: 'ایستگاه سخت‌افزاری یافت نشد.',
        errorEn: result.error || 'Hardware node not found.',
      });
      return;
    }

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `اعمال تنظیم زنده حرارتی/توان روی ${nodeId.trim()}`,
      actionEn: `Applied live telemetry load/setpoint step on ${nodeId.trim()}`,
      target: nodeId.trim(),
      after: { setpointTempC: setpointTempC ?? null, pulseDutyBoostPct: pulseDutyBoostPct ?? null },
    });

    res.json({ ok: true, frame: result.frame });
  });

  // ------------------------------------------------------------------
  // PHASE 17D: SurrealDB Multi-Model Engine Health & TiKV Scale-Out Readiness
  // ------------------------------------------------------------------
  router.get('/system/scale-readiness', requirePermission('ops:inventory'), async (_req, res) => {
    const status = await getSurrealEngineStatus();
    const schemaVersion = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

    res.json({
      engine: `SurrealDB v3 (${status.mode === 'remote' ? 'Cluster Remote RPC' : 'Embedded SurrealKV'} — Unified Multi-Model DB + Live Queries + TTL KV Cache)`,
      mode: status.mode,
      endpointDisplay: status.endpointDisplay,
      namespace: status.namespace,
      database: status.database,
      liveQueryActive: status.liveQueryActive,
      kvCacheCount: status.kvCacheCount,
      eventStreamCount: status.eventStreamCount,
      telemetryFrameCount: status.telemetryFrameCount,
      journalMode: status.mode === 'remote' ? 'CLUSTER' : 'SURREALKV',
      busyTimeoutMs: 0,
      schemaVersion,
      tableCount: status.tableCount,
      tables: status.tables,
      scaleOutPath: {
        recommendedThreshold: 'Multi-region or > 500 concurrent operators (zero application code change)',
        targetEngine: 'SurrealDB Distributed Cluster (TiKV / FoundationDB Storage Engine)',
        readiness:
          'Active storage, Redis-replacement KV cache (oxide_kv_cache), and Live Query pub/sub (oxide_events) run natively on SurrealDB. Point SURREALDB_URL to ws://cluster:8000/rpc to scale horizontally.',
      },
    });
  });
}
