import crypto from 'node:crypto';
import type { Response } from 'express';
import { db, isSurrealReady, surrealStoreTelemetryFrame } from './db.ts';

export interface HardwareNodeSpec {
  id: string;
  deviceUid: string;
  nameFa: string;
  nameEn: string;
  kitCode: string;
  ratedPowerW: number;
  basePowerW: number;
  voltageV: number;
  setpointTempC: number;
  chamberTempC: number;
  heatsinkTempC: number;
  ambientTempC: number;
  thermalWarnC: number;
  thermalCritC: number;
  dutyCyclePct: number;
  protocol: string;
}

export interface NodeTelemetrySample {
  nodeId: string;
  deviceUid: string;
  nameFa: string;
  nameEn: string;
  kitCode: string;
  powerW: number;
  voltageV: number;
  currentA: number;
  chamberTempC: number;
  setpointTempC: number;
  heatsinkTempC: number;
  dutyCyclePct: number;
  status: 'NOMINAL' | 'WARNING' | 'CRITICAL';
}

export interface TelemetryFrame {
  seq: number;
  timestamp: string;
  timeLabel: string;
  totalPowerW: number;
  avgChamberTempC: number;
  peakHeatsinkTempC: number;
  avgSetpointTempC: number;
  avgDutyCyclePct: number;
  busVoltageV: number;
  nodes: Record<string, NodeTelemetrySample>;
}

const MAX_HISTORY_FRAMES = 90;
const TICK_INTERVAL_MS = 1500;

interface TelemetrySubscriber {
  id: string;
  userId: string;
  res: Response;
}

const subscribers = new Map<string, TelemetrySubscriber>();
const historyBuffer: TelemetryFrame[] = [];
let seqCounter = 0;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let initialized = false;

// Active hardware nodes hydrated from SQLite iot_telemetry + Oxide-Tech test bench specs
const nodeStates = new Map<string, HardwareNodeSpec>();

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatTimeLabel(date: Date): string {
  return date.toTimeString().slice(0, 8);
}

function evaluateThermalStatus(
  heatsinkC: number,
  chamberC: number,
  setpointC: number,
  warnC: number,
  critC: number
): 'NOMINAL' | 'WARNING' | 'CRITICAL' {
  if (heatsinkC >= critC || Math.abs(chamberC - setpointC) > 6.5) {
    return 'CRITICAL';
  }
  if (heatsinkC >= warnC || Math.abs(chamberC - setpointC) > 3.0) {
    return 'WARNING';
  }
  return 'NOMINAL';
}

function initHardwareNodes() {
  if (initialized) return;
  initialized = true;

  // Baseline Oxide-Tech fleet/bench specifications
  const defaults: HardwareNodeSpec[] = [
    {
      id: 'autoclave',
      deviceUid: 'OX-AUT-SIL2-004',
      nameFa: 'اتوکلاو کلاس B (ایستگاه تست)',
      nameEn: 'Class-B Steam Autoclave',
      kitCode: 'KIT-AUTOCLAVE-SIL2',
      ratedPowerW: 2200,
      basePowerW: 1180,
      voltageV: 224.0,
      setpointTempC: 121.0,
      chamberTempC: 120.6,
      heatsinkTempC: 59.4,
      ambientTempC: 25.0,
      thermalWarnC: 63.0,
      thermalCritC: 70.0,
      dutyCyclePct: 54,
      protocol: 'RS485_MODBUS',
    },
    {
      id: 'furnace',
      deviceUid: 'OX-FRN-40A-011',
      nameFa: 'آون و کوره صنعتی ۴۰ آمپر',
      nameEn: '40A Industrial Drying Oven',
      kitCode: 'KIT-FURNACE-40A',
      ratedPowerW: 3100,
      basePowerW: 1840,
      voltageV: 223.4,
      setpointTempC: 180.0,
      chamberTempC: 179.4,
      heatsinkTempC: 66.2,
      ambientTempC: 25.0,
      thermalWarnC: 63.0,
      thermalCritC: 70.0,
      dutyCyclePct: 60,
      protocol: 'RS485_MODBUS',
    },
    {
      id: 'bain-marie',
      deviceUid: 'OX-MPC-BATH-022',
      nameFa: 'حمام حرارتی بن‌ماری MPC',
      nameEn: 'MPC Bain-Marie Thermal Bath',
      kitCode: 'KIT-MPC-BATH',
      ratedPowerW: 1200,
      basePowerW: 510,
      voltageV: 224.8,
      setpointTempC: 65.0,
      chamberTempC: 64.9,
      heatsinkTempC: 44.8,
      ambientTempC: 24.5,
      thermalWarnC: 60.0,
      thermalCritC: 68.0,
      dutyCyclePct: 42,
      protocol: 'WIFI_TLS',
    },
    {
      id: 'laminar',
      deviceUid: 'OX-LAM-407-018',
      nameFa: 'هود لامینار ISO-5 (بلوئر FOC)',
      nameEn: 'ISO-5 Laminar Flow Hood',
      kitCode: 'KIT-LAMINAR-ISO5',
      ratedPowerW: 480,
      basePowerW: 265,
      voltageV: 225.2,
      setpointTempC: 24.5,
      chamberTempC: 24.4,
      heatsinkTempC: 37.6,
      ambientTempC: 24.0,
      thermalWarnC: 58.0,
      thermalCritC: 66.0,
      dutyCyclePct: 55,
      protocol: 'WIFI_TLS',
    },
  ];

  // Hydrate initial temperatures from SQLite iot_telemetry if rows exist
  try {
    const rows = db
      .prepare(
        `SELECT device_uid, chamber_temp_c, setpoint_temp_c, heatsink_temp_c
         FROM iot_telemetry
         ORDER BY recorded_at DESC
         LIMIT 20`
      )
      .all() as unknown as Array<{
      device_uid: string;
      chamber_temp_c: number;
      setpoint_temp_c: number;
      heatsink_temp_c: number;
    }>;

    const latestByUid = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      if (!latestByUid.has(r.device_uid)) {
        latestByUid.set(r.device_uid, r);
      }
    }

    for (const spec of defaults) {
      const dbRow = latestByUid.get(spec.deviceUid);
      if (dbRow) {
        spec.chamberTempC = Number(dbRow.chamber_temp_c) || spec.chamberTempC;
        spec.setpointTempC = Number(dbRow.setpoint_temp_c) || spec.setpointTempC;
        spec.heatsinkTempC = Number(dbRow.heatsink_temp_c) || spec.heatsinkTempC;
      }
      nodeStates.set(spec.id, spec);
    }
  } catch {
    for (const spec of defaults) {
      nodeStates.set(spec.id, spec);
    }
  }

  // Pre-seed 24 historical points (36 seconds of rolling history) so the chart opens populated immediately
  const nowMs = Date.now();
  for (let i = 24; i >= 1; i--) {
    const sampleDate = new Date(nowMs - i * TICK_INTERVAL_MS);
    const frame = computeNextFrame(sampleDate);
    historyBuffer.push(frame);
  }
}

function computeNextFrame(atDate: Date): TelemetryFrame {
  seqCounter += 1;
  const phase = seqCounter * 0.34;
  const nodes: Record<string, NodeTelemetrySample> = {};

  let totalPowerW = 0;
  let sumChamberC = 0;
  let sumSetpointC = 0;
  let sumDuty = 0;
  let peakHeatsinkC = 0;
  let sumVoltage = 0;
  let count = 0;

  let nodeIdx = 0;
  for (const spec of nodeStates.values()) {
    nodeIdx += 1;
    // Closed-loop PID proportional-thermal response toward setpoint
    const tempError = spec.setpointTempC - spec.chamberTempC;
    const harmonicLoad =
      Math.sin(phase + nodeIdx * 1.35) * 4.2 + Math.cos(phase * 0.45 + nodeIdx) * 2.1;

    const targetDuty = clamp(
      (spec.basePowerW / spec.ratedPowerW) * 100 + tempError * 11.5 + harmonicLoad,
      10,
      98
    );
    spec.dutyCyclePct = round1(spec.dutyCyclePct * 0.72 + targetDuty * 0.28);

    // Line voltage dips slightly under heavy inductive/resistive heater load
    const voltageV = round1(
      spec.voltageV - (spec.dutyCyclePct / 100) * 2.2 + Math.sin(phase * 0.7 + nodeIdx) * 0.6
    );
    const powerW = round1((spec.dutyCyclePct / 100) * spec.ratedPowerW);
    const currentA = round2(powerW / Math.max(180, voltageV));

    // First-order thermal dynamics on chamber & BT139/SSR heatsink
    const chamberDelta = tempError * 0.22 + (Math.sin(phase * 0.6 + nodeIdx) * 0.14);
    spec.chamberTempC = round1(spec.chamberTempC + chamberDelta);

    const steadyHeatsinkC =
      spec.ambientTempC +
      (spec.dutyCyclePct / 100) * (spec.ratedPowerW > 2000 ? 64 : 36) +
      Math.max(0, (spec.chamberTempC - 25) * 0.06);
    spec.heatsinkTempC = round1(
      spec.heatsinkTempC * 0.88 + steadyHeatsinkC * 0.12 + Math.cos(phase + nodeIdx) * 0.22
    );

    const status = evaluateThermalStatus(
      spec.heatsinkTempC,
      spec.chamberTempC,
      spec.setpointTempC,
      spec.thermalWarnC,
      spec.thermalCritC
    );

    nodes[spec.id] = {
      nodeId: spec.id,
      deviceUid: spec.deviceUid,
      nameFa: spec.nameFa,
      nameEn: spec.nameEn,
      kitCode: spec.kitCode,
      powerW,
      voltageV,
      currentA,
      chamberTempC: spec.chamberTempC,
      setpointTempC: spec.setpointTempC,
      heatsinkTempC: spec.heatsinkTempC,
      dutyCyclePct: spec.dutyCyclePct,
      status,
    };

    totalPowerW += powerW;
    sumChamberC += spec.chamberTempC;
    sumSetpointC += spec.setpointTempC;
    sumDuty += spec.dutyCyclePct;
    sumVoltage += voltageV;
    if (spec.heatsinkTempC > peakHeatsinkC) peakHeatsinkC = spec.heatsinkTempC;
    count += 1;
  }

  return {
    seq: seqCounter,
    timestamp: atDate.toISOString(),
    timeLabel: formatTimeLabel(atDate),
    totalPowerW: round1(totalPowerW),
    avgChamberTempC: round1(sumChamberC / Math.max(1, count)),
    peakHeatsinkTempC: round1(peakHeatsinkC),
    avgSetpointTempC: round1(sumSetpointC / Math.max(1, count)),
    avgDutyCyclePct: round1(sumDuty / Math.max(1, count)),
    busVoltageV: round1(sumVoltage / Math.max(1, count)),
    nodes,
  };
}

function broadcastFrame(frame: TelemetryFrame) {
  if (isSurrealReady()) {
    void surrealStoreTelemetryFrame(frame as unknown as Record<string, unknown>).catch(() => {
      // Non-blocking time-series write
    });
  }
  const payload = `event: telemetry_tick\ndata: ${JSON.stringify(frame)}\n\n`;
  for (const [id, sub] of subscribers.entries()) {
    try {
      sub.res.write(payload);
    } catch {
      subscribers.delete(id);
    }
  }
  if (subscribers.size === 0 && tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

function ensureSamplerRunning() {
  initHardwareNodes();
  if (tickTimer || subscribers.size === 0) return;
  tickTimer = setInterval(() => {
    if (subscribers.size === 0) {
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
      return;
    }
    const frame = computeNextFrame(new Date());
    historyBuffer.push(frame);
    if (historyBuffer.length > MAX_HISTORY_FRAMES) {
      historyBuffer.shift();
    }
    broadcastFrame(frame);
  }, TICK_INTERVAL_MS);
}

export function getHardwareTelemetrySnapshot() {
  initHardwareNodes();
  const catalog = Array.from(nodeStates.values()).map((n) => ({
    id: n.id,
    deviceUid: n.deviceUid,
    nameFa: n.nameFa,
    nameEn: n.nameEn,
    kitCode: n.kitCode,
    ratedPowerW: n.ratedPowerW,
    thermalWarnC: n.thermalWarnC,
    thermalCritC: n.thermalCritC,
    protocol: n.protocol,
  }));
  return {
    intervalMs: TICK_INTERVAL_MS,
    thermalSafetyCeilingC: 70,
    nodes: catalog,
    history: historyBuffer,
  };
}

const MAX_TELEMETRY_SSE_PER_USER = 5;

export function subscribeHardwareTelemetrySse(userId: string, res: Response): string {
  initHardwareNodes();
  // Cap concurrent streams per user to prevent file-descriptor / memory exhaustion
  const userSubs: Array<{ id: string; res: Response }> = [];
  for (const sub of subscribers.values()) {
    if (sub.userId === userId) {
      userSubs.push({ id: sub.id, res: sub.res });
    }
  }
  while (userSubs.length >= MAX_TELEMETRY_SSE_PER_USER) {
    const oldest = userSubs.shift();
    if (!oldest) break;
    subscribers.delete(oldest.id);
    try {
      oldest.res.end();
    } catch {
      // ignore
    }
  }

  const id = `hw-sse-${crypto.randomBytes(12).toString('hex')}`;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  subscribers.set(id, { id, userId, res });

  // Initial sync frame (Server as source of truth)
  res.write(
    `event: telemetry_init\ndata: ${JSON.stringify(getHardwareTelemetrySnapshot())}\n\n`
  );

  ensureSamplerRunning();

  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat\n\n`);
    } catch {
      clearInterval(heartbeat);
      subscribers.delete(id);
    }
  }, 20000);

  res.on('close', () => {
    clearInterval(heartbeat);
    subscribers.delete(id);
    if (subscribers.size === 0 && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  });

  return id;
}

export function applyHardwareLoadStep(params: {
  nodeId: string;
  setpointTempC?: number;
  pulseDutyBoostPct?: number;
}): { ok: boolean; frame?: TelemetryFrame; error?: string } {
  initHardwareNodes();
  const spec = nodeStates.get(params.nodeId);
  if (!spec) {
    return { ok: false, error: 'Unknown hardware telemetry node.' };
  }

  if (typeof params.setpointTempC === 'number' && Number.isFinite(params.setpointTempC)) {
    spec.setpointTempC = round1(clamp(params.setpointTempC, 15, 250));
  }
  if (typeof params.pulseDutyBoostPct === 'number' && Number.isFinite(params.pulseDutyBoostPct)) {
    spec.dutyCyclePct = round1(clamp(spec.dutyCyclePct + params.pulseDutyBoostPct, 10, 98));
    spec.heatsinkTempC = round1(
      clamp(spec.heatsinkTempC + params.pulseDutyBoostPct * 0.14, 22, 85)
    );
  }

  // Immediately emit an authoritative update frame to all connected executive subscribers
  const frame = computeNextFrame(new Date());
  historyBuffer.push(frame);
  if (historyBuffer.length > MAX_HISTORY_FRAMES) {
    historyBuffer.shift();
  }
  broadcastFrame(frame);
  return { ok: true, frame };
}

export function syncIotPingIntoTelemetry(params: {
  deviceUid: string;
  chamberTempC: number;
  setpointTempC: number;
  heatsinkTempC: number;
}) {
  initHardwareNodes();
  for (const spec of nodeStates.values()) {
    if (spec.deviceUid === params.deviceUid) {
      spec.chamberTempC = round1(params.chamberTempC);
      spec.setpointTempC = round1(params.setpointTempC);
      spec.heatsinkTempC = round1(params.heatsinkTempC);
      const frame = computeNextFrame(new Date());
      historyBuffer.push(frame);
      if (historyBuffer.length > MAX_HISTORY_FRAMES) {
        historyBuffer.shift();
      }
      broadcastFrame(frame);
      break;
    }
  }
}
