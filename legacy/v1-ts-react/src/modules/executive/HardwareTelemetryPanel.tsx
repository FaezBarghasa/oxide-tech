import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  Activity,
  Download,
  Flame,
  Pause,
  Play,
  Sliders,
  Thermometer,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { downloadCsvFile } from '../../lib/datasheet';

export interface TelemetryNodeMeta {
  id: string;
  deviceUid: string;
  nameFa: string;
  nameEn: string;
  kitCode: string;
  ratedPowerW: number;
  thermalWarnC: number;
  thermalCritC: number;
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

interface TelemetryInitPayload {
  intervalMs: number;
  thermalSafetyCeilingC: number;
  nodes: TelemetryNodeMeta[];
  history: TelemetryFrame[];
}

interface HardwareTelemetryPanelProps {
  lang: 'fa' | 'en';
  compact?: boolean;
}

type WindowSize = 20 | 40 | 80;

const MAX_CLIENT_FRAMES = 90;

interface ChartPoint {
  seq: number;
  timeLabel: string;
  powerW: number;
  voltageV: number;
  currentA: number;
  chamberTempC: number;
  heatsinkTempC: number;
  setpointTempC: number;
  dutyCyclePct: number;
}

export const HardwareTelemetryPanel: React.FC<HardwareTelemetryPanelProps> = ({
  lang,
  compact = false,
}) => {
  const isRtl = lang === 'fa';
  const { apiRequest, fetchAuthedStream } = useAuth();

  const [nodes, setNodes] = useState<TelemetryNodeMeta[]>([]);
  const [frames, setFrames] = useState<TelemetryFrame[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('all');
  const [windowSize, setWindowSize] = useState<WindowSize>(40);
  const [paused, setPaused] = useState(false);
  const [streamState, setStreamState] = useState<'connecting' | 'live' | 'reconnecting'>('connecting');
  const [safetyCeilingC, setSafetyCeilingC] = useState<number>(70);
  const [intervalMs, setIntervalMs] = useState<number>(1500);
  const [loadBusy, setLoadBusy] = useState(false);
  const [controlFeedback, setControlFeedback] = useState<string | null>(null);

  const pausedRef = useRef(false);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const appendFrameIdempotent = useCallback((incoming: TelemetryFrame) => {
    if (pausedRef.current) return;
    setFrames((prev) => {
      if (prev.length > 0 && prev[prev.length - 1].seq >= incoming.seq) {
        return prev;
      }
      const next = [...prev, incoming];
      return next.length > MAX_CLIENT_FRAMES
        ? next.slice(next.length - MAX_CLIENT_FRAMES)
        : next;
    });
  }, []);

  // Real Server-Sent Events subscription with automatic reconnect & initial sync
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let activeController: AbortController | null = null;

    const connect = async () => {
      if (cancelled) return;
      activeController = new AbortController();
      setStreamState(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        const res = await fetchAuthedStream(
          '/api/executive/telemetry/stream',
          activeController.signal
        );
        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }

        attempt = 0;
        setStreamState('live');

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';

          for (const block of blocks) {
            if (!block.trim() || block.startsWith(':')) continue;
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (dataLines.length === 0) continue;
            const rawJson = dataLines.join('\n');
            try {
              if (eventName === 'telemetry_init') {
                const init = JSON.parse(rawJson) as TelemetryInitPayload;
                setNodes(init.nodes || []);
                setSafetyCeilingC(init.thermalSafetyCeilingC ?? 70);
                setIntervalMs(init.intervalMs ?? 1500);
                if (!pausedRef.current && Array.isArray(init.history)) {
                  setFrames(init.history.slice(-MAX_CLIENT_FRAMES));
                }
              } else if (eventName === 'telemetry_tick') {
                const tick = JSON.parse(rawJson) as TelemetryFrame;
                appendFrameIdempotent(tick);
              }
            } catch {
              // Ignore malformed partial chunk
            }
          }
        }
      } catch {
        // Handled by reconnect scheduler below
      }

      if (!cancelled) {
        attempt += 1;
        setStreamState('reconnecting');
        const delay = Math.min(5000, 1200 * attempt);
        reconnectTimer = window.setTimeout(connect, delay);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      activeController?.abort();
    };
  }, [fetchAuthedStream, appendFrameIdempotent]);

  const activeNodeMeta = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const chartSeries = useMemo<ChartPoint[]>(() => {
    const sliced = frames.slice(-windowSize);
    return sliced.map((f) => {
      if (selectedNodeId === 'all' || !f.nodes[selectedNodeId]) {
        const totalCurrent =
          f.busVoltageV > 0 ? Math.round((f.totalPowerW / f.busVoltageV) * 100) / 100 : 0;
        return {
          seq: f.seq,
          timeLabel: f.timeLabel,
          powerW: f.totalPowerW,
          voltageV: f.busVoltageV,
          currentA: totalCurrent,
          chamberTempC: f.avgChamberTempC,
          heatsinkTempC: f.peakHeatsinkTempC,
          setpointTempC: f.avgSetpointTempC,
          dutyCyclePct: f.avgDutyCyclePct,
        };
      }
      const n = f.nodes[selectedNodeId];
      return {
        seq: f.seq,
        timeLabel: f.timeLabel,
        powerW: n.powerW,
        voltageV: n.voltageV,
        currentA: n.currentA,
        chamberTempC: n.chamberTempC,
        heatsinkTempC: n.heatsinkTempC,
        setpointTempC: n.setpointTempC,
        dutyCyclePct: n.dutyCyclePct,
      };
    });
  }, [frames, selectedNodeId, windowSize]);

  const latestFrame = frames.length > 0 ? frames[frames.length - 1] : null;
  const latestPoint = chartSeries.length > 0 ? chartSeries[chartSeries.length - 1] : null;

  const activeThermalCeiling = activeNodeMeta?.thermalCritC ?? safetyCeilingC;
  const activeThermalWarn = activeNodeMeta?.thermalWarnC ?? 63;

  const thermalHealth: 'NOMINAL' | 'WARNING' | 'CRITICAL' = useMemo(() => {
    if (!latestPoint) return 'NOMINAL';
    if (latestPoint.heatsinkTempC >= activeThermalCeiling) return 'CRITICAL';
    if (latestPoint.heatsinkTempC >= activeThermalWarn) return 'WARNING';
    return 'NOMINAL';
  }, [latestPoint, activeThermalCeiling, activeThermalWarn]);

  const handleLoadStep = async (opts: { setpointDelta?: number; pulseBoost?: number }) => {
    if (!activeNodeMeta || !latestPoint || loadBusy) return;
    setLoadBusy(true);
    setControlFeedback(null);
    const nextSetpoint =
      opts.setpointDelta !== undefined
        ? Math.max(18, Math.min(240, Math.round((latestPoint.setpointTempC + opts.setpointDelta) * 10) / 10))
        : undefined;

    const res = await apiRequest<{ ok: boolean; frame?: TelemetryFrame }>(
      '/api/executive/telemetry/load-step',
      {
        method: 'POST',
        body: JSON.stringify({
          nodeId: activeNodeMeta.id,
          setpointTempC: nextSetpoint,
          pulseDutyBoostPct: opts.pulseBoost,
        }),
      }
    );

    if (res.ok && res.data?.frame) {
      if (paused) setPaused(false);
      appendFrameIdempotent(res.data.frame);
      setControlFeedback(
        nextSetpoint !== undefined
          ? isRtl
            ? `نقطه تنظیم ${activeNodeMeta.nameFa} به ${nextSetpoint}°C به‌روزرسانی شد.`
            : `${activeNodeMeta.nameEn} setpoint updated to ${nextSetpoint}°C.`
          : isRtl
          ? `پالس تست بار +${opts.pulseBoost}% روی ${activeNodeMeta.nameFa} اعمال شد.`
          : `Applied +${opts.pulseBoost}% diagnostic load pulse on ${activeNodeMeta.nameEn}.`
      );
    }
    setLoadBusy(false);
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `oxide-live-telemetry-${selectedNodeId}-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`,
      [
        'Seq',
        'Time',
        'Power_W',
        'Voltage_V',
        'Current_A',
        'Chamber_Temp_C',
        'Setpoint_C',
        'Heatsink_Temp_C',
        'Duty_Pct',
      ],
      chartSeries.map((pt) => [
        pt.seq,
        pt.timeLabel,
        pt.powerW,
        pt.voltageV,
        pt.currentA,
        pt.chamberTempC,
        pt.setpointTempC,
        pt.heatsinkTempC,
        pt.dutyCyclePct,
      ])
    );
  };

  const tempDelta = latestPoint
    ? Math.round((latestPoint.chamberTempC - latestPoint.setpointTempC) * 10) / 10
    : 0;
  const thermalHeadroom = latestPoint
    ? Math.round((activeThermalCeiling - latestPoint.heatsinkTempC) * 10) / 10
    : 0;

  return (
    <section className="rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
      {/* Top Bar: Title, Live SSE Connection Telemetry & Controls */}
      <div className="px-5 py-4 border-b border-white/8 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <Activity className="w-4 h-4 text-[#ff7f41] shrink-0" />
            <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb] truncate">
              {isRtl
                ? 'پایش زنده توان مصرفی سخت‌افزار و پایداری حرارتی (SSE)'
                : 'Live Hardware Power Draw & Thermal Telemetry'}
            </h3>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono text-[#8f7e74]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  paused
                    ? 'bg-amber-400'
                    : streamState === 'live'
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
                }`}
              />
              <span
                className={
                  paused
                    ? 'text-amber-300'
                    : streamState === 'live'
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }
              >
                {paused
                  ? isRtl
                    ? 'متوقف برای بررسی'
                    : 'STREAM PAUSED'
                  : streamState === 'live'
                  ? isRtl
                    ? 'جریان زنده SSE متصل'
                    : 'SSE LIVE'
                  : isRtl
                  ? 'در حال اتصال مجدد...'
                  : 'CONNECTING...'}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>{(intervalMs / 1000).toFixed(1)}s cadence</span>
            <span aria-hidden="true">·</span>
            <span>
              {activeNodeMeta
                ? `${activeNodeMeta.deviceUid} (${activeNodeMeta.protocol})`
                : isRtl
                ? `${nodes.length || 4} کنترلر فعال روی باس ۲۲۰V`
                : `${nodes.length || 4} Active Controllers on 220V Bus`}
            </span>
          </div>
        </div>

        {/* Functional Controls: Window, Pause/Resume, Export CSV */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-xs bg-[#080a0f] border border-white/10">
            {([
              { size: 20 as WindowSize, label: '30s' },
              { size: 40 as WindowSize, label: '60s' },
              { size: 80 as WindowSize, label: '120s' },
            ]).map((w) => (
              <button
                key={w.size}
                type="button"
                onClick={() => setWindowSize(w.size)}
                className={`px-2 py-1 text-[11px] font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  windowSize === w.size
                    ? 'bg-[#c1552c] text-white'
                    : 'text-[#9e9aa6] hover:text-white'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="px-2.5 py-1.5 bg-[#141824] hover:bg-[#1e2436] border border-white/12 text-[#fbfbfb] font-mono text-[11px] rounded-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {paused ? (
              <>
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isRtl ? 'ادامه' : 'Resume'}</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 text-[#ff7f41]" />
                <span>{isRtl ? 'توقف' : 'Pause'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 bg-[#141824] hover:bg-[#1e2436] border border-white/12 text-[#fbfbfb] font-mono text-[11px] rounded-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#ff7f41]" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Hardware Channel Selector Strip */}
      <div className="px-5 py-2.5 border-b border-white/8 bg-[#090b10] flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => {
            setSelectedNodeId('all');
            setControlFeedback(null);
          }}
          className={`px-3 py-1.5 rounded-xs text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            selectedNodeId === 'all'
              ? 'bg-[#c1552c] text-white'
              : 'bg-[#121622] text-[#b8b5be] hover:text-white border border-white/8'
          }`}
        >
          {isRtl ? 'کل باس کارگاه (تجمیعی)' : 'All Units (Aggregate Bus)'}
        </button>
        {nodes.map((node) => {
          const sample = latestFrame?.nodes[node.id];
          const isSelected = selectedNodeId === node.id;
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => {
                setSelectedNodeId(node.id);
                setControlFeedback(null);
              }}
              className={`px-3 py-1.5 rounded-xs text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-2 ${
                isSelected
                  ? 'bg-[#c1552c] text-white'
                  : 'bg-[#121622] text-[#b8b5be] hover:text-white border border-white/8'
              }`}
            >
              <span>{isRtl ? node.nameFa : node.nameEn}</span>
              {sample && (
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    isSelected
                      ? 'text-white/90'
                      : sample.status === 'CRITICAL'
                      ? 'text-red-400'
                      : sample.status === 'WARNING'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {sample.powerW.toFixed(0)}W · {sample.heatsinkTempC.toFixed(1)}°C
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Live 4-Column Tabular Telemetry Summary Strip (Flat hairline dividers, zero nested cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/8 border-b border-white/8 bg-[#0b0d13]">
        <div className="p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#8f7e74]">
            <span>{isRtl ? 'توان مصرفی لحظه‌ای' : 'Active Power Draw'}</span>
            <Zap className="w-3.5 h-3.5 text-[#ff7f41]" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#ff7f41] tabular-nums">
            {latestPoint ? `${latestPoint.powerW.toLocaleString(undefined, { maximumFractionDigits: 1 })} W` : '—'}
          </div>
          <div className="font-mono text-[11px] text-[#9e9aa6] tabular-nums">
            {latestPoint
              ? `${latestPoint.currentA.toFixed(2)} A @ ${latestPoint.voltageV.toFixed(1)} V AC`
              : 'Awaiting telemetry frame'}
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#8f7e74]">
            <span>
              {selectedNodeId === 'all'
                ? isRtl
                  ? 'میانگین دمای چمبرها'
                  : 'Mean Chamber Temp'
                : isRtl
                ? 'دمای چمبر / سنسور PT1000'
                : 'Chamber PT1000 Temp'}
            </span>
            <Thermometer className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-sky-400 tabular-nums">
            {latestPoint ? `${latestPoint.chamberTempC.toFixed(1)} °C` : '—'}
          </div>
          <div className="font-mono text-[11px] text-[#9e9aa6] tabular-nums">
            {latestPoint
              ? `Setpoint ${latestPoint.setpointTempC.toFixed(1)}°C (Δ ${tempDelta >= 0 ? '+' : ''}${tempDelta.toFixed(1)}°C)`
              : '—'}
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#8f7e74]">
            <span>
              {selectedNodeId === 'all'
                ? isRtl
                  ? 'بیشینه دمای هیت‌سینک SSR'
                  : 'Peak SSR Heatsink Temp'
                : isRtl
                ? 'دمای هیت‌سینک BT139 / SSR'
                : 'BT139 / SSR Heatsink'}
            </span>
            <Flame
              className={`w-3.5 h-3.5 ${
                thermalHealth === 'CRITICAL'
                  ? 'text-red-400'
                  : thermalHealth === 'WARNING'
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            />
          </div>
          <div
            className={`font-mono text-xl sm:text-2xl font-bold tabular-nums ${
              thermalHealth === 'CRITICAL'
                ? 'text-red-400'
                : thermalHealth === 'WARNING'
                ? 'text-amber-400'
                : 'text-emerald-400'
            }`}
          >
            {latestPoint ? `${latestPoint.heatsinkTempC.toFixed(1)} °C` : '—'}
          </div>
          <div className="font-mono text-[11px] text-[#9e9aa6] tabular-nums">
            {thermalHealth} ·{' '}
            {thermalHeadroom >= 0
              ? `${thermalHeadroom.toFixed(1)}°C margin (<${activeThermalCeiling}°C)`
              : `${Math.abs(thermalHeadroom).toFixed(1)}°C OVER CEILING`}
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#8f7e74]">
            <span>{isRtl ? 'چرخه کاری PWM و فریم زنده' : 'PWM Duty & Frame Seq'}</span>
            <Sliders className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#fbfbfb] tabular-nums">
            {latestPoint ? `${latestPoint.dutyCyclePct.toFixed(1)}%` : '—'}
          </div>
          <div className="font-mono text-[11px] text-[#9e9aa6] tabular-nums">
            {latestPoint
              ? `Frame #${latestPoint.seq} · ${latestPoint.timeLabel}`
              : 'Connecting stream...'}
          </div>
        </div>
      </div>

      {/* Main Dual-Axis Recharts Power Draw (Area) + Thermal Monitoring (Lines) */}
      <div className="p-5 space-y-4">
        {chartSeries.length === 0 ? (
          <div className="h-[290px] flex items-center justify-center text-xs font-mono text-[#8f7e74]">
            {isRtl
              ? 'در حال دریافت داده‌های زنده توان و دما از سرور...'
              : 'Waiting for initial hardware telemetry frames from server...'}
          </div>
        ) : (
          <div className={`w-full ${compact ? 'h-[280px]' : 'h-[320px]'}`} dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartSeries}
                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="oxidePowerGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ff7f41" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#ff7f41" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" />
                <XAxis
                  dataKey="timeLabel"
                  stroke="#8f7e74"
                  fontSize={10}
                  tickMargin={6}
                  minTickGap={22}
                />
                <YAxis
                  yAxisId="power"
                  stroke="#ff7f41"
                  fontSize={10}
                  width={56}
                  tickFormatter={(v) => `${Math.round(Number(v))}W`}
                />
                <YAxis
                  yAxisId="thermal"
                  orientation="right"
                  stroke="#38bdf8"
                  fontSize={10}
                  width={50}
                  tickFormatter={(v) => `${Math.round(Number(v))}°C`}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const pt = payload[0]?.payload as ChartPoint | undefined;
                    if (!pt) return null;
                    return (
                      <div className="rounded-xs bg-[#0b0d13] border border-white/15 px-3 py-2.5 text-[11px] font-mono text-[#e4e4e7] space-y-1 shadow-lg">
                        <div className="text-[#ff7f41] font-semibold pb-1 border-b border-white/10">
                          {label} · Frame #{pt.seq}
                        </div>
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span className="text-[#a1a1aa]">Power Draw</span>
                          <span className="text-[#ff7f41] font-bold">
                            {pt.powerW.toFixed(1)} W ({pt.currentA.toFixed(2)}A / {pt.voltageV.toFixed(1)}V)
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span className="text-[#a1a1aa]">Chamber Temp</span>
                          <span className="text-sky-400 font-bold">{pt.chamberTempC.toFixed(1)} °C</span>
                        </div>
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span className="text-[#a1a1aa]">Thermal Setpoint</span>
                          <span className="text-emerald-400">{pt.setpointTempC.toFixed(1)} °C</span>
                        </div>
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span className="text-[#a1a1aa]">SSR Heatsink</span>
                          <span className="text-amber-400 font-bold">{pt.heatsinkTempC.toFixed(1)} °C</span>
                        </div>
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span className="text-[#a1a1aa]">PWM Duty</span>
                          <span className="text-[#fbfbfb]">{pt.dutyCyclePct.toFixed(1)}%</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                <ReferenceLine
                  yAxisId="thermal"
                  y={activeThermalCeiling}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                  label={{
                    value: `SSR Limit ${activeThermalCeiling}°C`,
                    position: 'insideTopRight',
                    fill: '#ef4444',
                    fontSize: 10,
                  }}
                />
                <Area
                  yAxisId="power"
                  type="monotone"
                  dataKey="powerW"
                  name={isRtl ? 'توان مصرفی (W)' : 'Power Draw (W)'}
                  stroke="#ff7f41"
                  strokeWidth={2}
                  fill="url(#oxidePowerGrad)"
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="thermal"
                  type="monotone"
                  dataKey="chamberTempC"
                  name={isRtl ? 'دمای چمبر (°C)' : 'Chamber Temp (°C)'}
                  stroke="#38bdf8"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="thermal"
                  type="monotone"
                  dataKey="heatsinkTempC"
                  name={isRtl ? 'دمای هیت‌سینک SSR (°C)' : 'SSR Heatsink (°C)'}
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="thermal"
                  type="monotone"
                  dataKey="setpointTempC"
                  name={isRtl ? 'نقطه تنظیم (°C)' : 'Setpoint (°C)'}
                  stroke="#10b981"
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Interactive Server-Authoritative Setpoint & Load Step Bar (Active when a specific unit is selected) */}
        {activeNodeMeta && latestPoint && (
          <div className="pt-3 border-t border-white/8 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-[#c8bcb4]">
              <span className="font-semibold text-[#fbfbfb]">
                {isRtl ? activeNodeMeta.nameFa : activeNodeMeta.nameEn}
              </span>
              <span className="mx-2 text-[#52525b]" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-[#8f7e74]">
                {isRtl
                  ? 'ارسال فرمان تست زنده به سرور (پاسخ PID روی نمودار)'
                  : 'Live bench setpoint & load-step test (updates SSE stream)'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={loadBusy}
                onClick={() => void handleLoadStep({ setpointDelta: -5 })}
                className="px-2.5 py-1.5 rounded-xs bg-[#141824] hover:bg-[#1e2436] border border-white/12 text-[#e4e4e7] font-mono text-[11px] cursor-pointer disabled:opacity-50"
              >
                -5°C Setpoint
              </button>
              <button
                type="button"
                disabled={loadBusy}
                onClick={() => void handleLoadStep({ setpointDelta: 5 })}
                className="px-2.5 py-1.5 rounded-xs bg-[#141824] hover:bg-[#1e2436] border border-white/12 text-[#e4e4e7] font-mono text-[11px] cursor-pointer disabled:opacity-50"
              >
                +5°C Setpoint
              </button>
              <button
                type="button"
                disabled={loadBusy}
                onClick={() => void handleLoadStep({ pulseBoost: 16 })}
                className="px-2.5 py-1.5 rounded-xs bg-[#c1552c] hover:bg-[#d9531e] text-white font-mono text-[11px] cursor-pointer disabled:opacity-50"
              >
                {isRtl ? '+۱۶٪ پالس بار تست' : '+16% Load Pulse'}
              </button>
            </div>
          </div>
        )}

        {controlFeedback && (
          <div className="text-[11px] font-mono text-emerald-400">
            {controlFeedback}
          </div>
        )}

        {/* Per-Unit Live Hardware Telemetry Matrix (Click row to isolate device in chart) */}
        {!compact && latestFrame && (
          <div className="pt-3 border-t border-white/8 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-[#8f7e74] border-b border-white/8">
                <tr>
                  <th className="py-2 px-2 text-start font-medium">
                    {isRtl ? 'دستگاه / شناسه' : 'Hardware Node'}
                  </th>
                  <th className="py-2 px-2 text-end font-medium">
                    {isRtl ? 'توان (W)' : 'Power'}
                  </th>
                  <th className="py-2 px-2 text-end font-medium">
                    {isRtl ? 'ولتاژ / جریان' : 'Rail V / A'}
                  </th>
                  <th className="py-2 px-2 text-end font-medium">
                    {isRtl ? 'چمبر / تنظیم' : 'Chamber / Set'}
                  </th>
                  <th className="py-2 px-2 text-end font-medium">
                    {isRtl ? 'هیت‌سینک SSR' : 'SSR Heatsink'}
                  </th>
                  <th className="py-2 px-2 text-end font-medium">
                    {isRtl ? 'وضعیت' : 'State'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 font-mono tabular-nums">
                {nodes.map((meta) => {
                  const s = latestFrame.nodes[meta.id];
                  if (!s) return null;
                  const active = selectedNodeId === meta.id;
                  return (
                    <tr
                      key={meta.id}
                      onClick={() =>
                        setSelectedNodeId((prev) => (prev === meta.id ? 'all' : meta.id))
                      }
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-[#ff7f41]/10' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <td className="py-2.5 px-2 font-sans">
                        <div className="font-semibold text-[#fbfbfb]">
                          {isRtl ? meta.nameFa : meta.nameEn}
                        </div>
                        <div className="font-mono text-[10px] text-[#7e7b86]">
                          {meta.deviceUid} · {meta.kitCode}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-end text-[#ff7f41] font-semibold">
                        {s.powerW.toFixed(1)} W
                      </td>
                      <td className="py-2.5 px-2 text-end text-[#c8bcb4]">
                        {s.voltageV.toFixed(1)}V · {s.currentA.toFixed(2)}A
                      </td>
                      <td className="py-2.5 px-2 text-end text-sky-400">
                        {s.chamberTempC.toFixed(1)}°C / {s.setpointTempC.toFixed(1)}°C
                      </td>
                      <td
                        className={`py-2.5 px-2 text-end font-semibold ${
                          s.status === 'CRITICAL'
                            ? 'text-red-400'
                            : s.status === 'WARNING'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {s.heatsinkTempC.toFixed(1)}°C
                      </td>
                      <td
                        className={`py-2.5 px-2 text-end text-[11px] font-bold ${
                          s.status === 'CRITICAL'
                            ? 'text-red-400'
                            : s.status === 'WARNING'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {s.status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};

export default HardwareTelemetryPanel;
