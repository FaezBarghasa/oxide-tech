import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Cpu,
  Database,
  RefreshCw,
  Send,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { IotTelemetryRecord } from '../../types/auth';

interface Props {
  lang: 'fa' | 'en';
}

interface ScaleReadiness {
  engine: string;
  mode: string;
  endpointDisplay: string;
  namespace: string;
  database: string;
  liveQueryActive: boolean;
  kvCacheCount: number;
  eventStreamCount: number;
  telemetryFrameCount: number;
  journalMode: string;
  schemaVersion: number;
  tableCount: number;
  scaleOutPath: {
    recommendedThreshold: string;
    targetEngine: string;
    readiness: string;
  };
}

interface CopilotSnapshot {
  macro: { usdIrr: number; usdToman: number; gold18kIrr: number };
  kitMarginExposure: Array<{
    code: string;
    nameEn: string;
    bufferStock: number;
    bufferTarget: number;
    currentSaleToman: number;
    suggestedSaleToman: number;
    effectiveMarginPct: number;
    atRisk: boolean;
  }>;
  criticalParts: Array<{
    partCode: string;
    stockQty: number;
    safetyThreshold: number;
    runwayDays: number;
    substitute: string | null;
  }>;
}

const PRESET_PROMPTS = [
  {
    fa: 'اگر دلار به ۹۵,۰۰۰ تومان برسد، کدام کیت‌های OEM زودتر حاشیه سود خود را از دست می‌دهند؟',
    en: 'If USD hits 95,000 Toman, which OEM kits lose margin first?',
  },
  {
    fa: 'آیا می‌توانیم ۶۰ کیت کوره تشکر تولید کنیم بدون اینکه بافر ۱۰۰ بردی بشکند؟',
    en: 'Can we build 60 Tashakor Oven Kits without breaking our 100-board buffer?',
  },
  {
    fa: 'کدام قطعات انبار زیر آستانه ایمنی هستند و کدام جایگزین تاییدشده موجود است؟',
    en: 'Which parts are below safety threshold and which approved substitutes are in stock?',
  },
];

export const CopilotIotView: React.FC<Props> = ({ lang }) => {
  const { apiRequest } = useAuth();
  const isFa = lang === 'fa';

  const [tab, setTab] = useState<'copilot' | 'iot' | 'scale'>('copilot');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<CopilotSnapshot | null>(null);
  const [telemetry, setTelemetry] = useState<IotTelemetryRecord[]>([]);
  const [readiness, setReadiness] = useState<ScaleReadiness | null>(null);

  // New IoT telemetry ping form
  const [iotForm, setIotForm] = useState({
    deviceUid: 'OX-LAM-407-022',
    kitCode: 'KIT-LAMINAR-ISO5',
    clientName: 'Tashakor Lab Systems',
    protocol: 'WIFI_TLS',
    relayCycles: 48200,
    chamberTempC: 24.5,
    setpointTempC: 24.5,
    heatsinkTempC: 44.0,
  });

  const loadAll = useCallback(async () => {
    const [snapRes, iotRes, scaleRes] = await Promise.all([
      apiRequest<{ snapshot: CopilotSnapshot }>('/api/copilot/snapshot'),
      apiRequest<{ telemetry: IotTelemetryRecord[] }>('/api/iot/telemetry'),
      apiRequest<ScaleReadiness>('/api/system/scale-readiness'),
    ]);
    if (snapRes.ok && snapRes.data) setSnapshot(snapRes.data.snapshot);
    if (iotRes.ok && iotRes.data) setTelemetry(iotRes.data.telemetry);
    if (scaleRes.ok && scaleRes.data) setReadiness(scaleRes.data);
  }, [apiRequest]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q) return;
    setQuestion(q);
    setAsking(true);
    setAiNotice(null);
    setAnswer(null);

    const res = await apiRequest<{
      ok?: boolean;
      answer?: string;
      snapshot?: CopilotSnapshot;
    }>('/api/copilot/ask', {
      method: 'POST',
      body: JSON.stringify({ question: q, lang }),
    });

    if (res.data?.snapshot) {
      setSnapshot(res.data.snapshot);
    }

    if (res.ok && res.data?.answer) {
      setAnswer(res.data.answer);
    } else {
      setAiNotice(
        isFa
          ? res.errorFa || 'پاسخ هوش مصنوعی دریافت نشد — جداول زنده SQL کارخانه در زیر به‌روز شد.'
          : res.errorEn || 'AI response unavailable — live read-only SQL factory metrics updated below.'
      );
    }
    setAsking(false);
  };

  const handleIngestTelemetry = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/iot/telemetry', {
      method: 'POST',
      body: JSON.stringify(iotForm),
    });
    if (res.ok) {
      void loadAll();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white">
            {isFa
              ? 'دستیار هوشمند عملیات (AI Copilot)، تله‌متری IoT کنترلرها و مقیاس‌پذیری دیتابیس'
              : 'Oxide AI Operations Copilot, Smart Controller IoT Telemetry & Scale-Out'}
          </h2>
          <p className="text-xs text-slate-400">
            {isFa
              ? 'تحلیل زنده با داده‌های فقط‌خواندنی SQLite WAL + پایش ناوگان کنترلرهای Wi-Fi/RS485'
              : 'Read-only live SQLite WAL factory analytics + opt-in Wi-Fi/RS485 fleet telemetry & PostgreSQL 16 readiness'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {isFa ? 'بروزرسانی' : 'Refresh'}
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {(
          [
            { id: 'copilot', icon: Bot, fa: 'دستیار تحلیلی AI Copilot', en: 'AI Operations Copilot' },
            { id: 'iot', icon: Wifi, fa: `تله‌متری کنترلرهای IoT (${telemetry.length})`, en: `Smart Controller IoT (${telemetry.length})` },
            { id: 'scale', icon: Database, fa: 'وضعیت SQLite WAL / Postgres 16', en: 'SQLite WAL / Postgres 16 Readiness' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold ${
              tab === t.id ? 'bg-[#c1552c] text-white' : 'border border-white/10 bg-[#0d1018] text-slate-300'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {isFa ? t.fa : t.en}
          </button>
        ))}
      </div>

      {tab === 'copilot' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#c1552c]/30 bg-[#0d1018] p-4">
            <div className="mb-3 flex flex-wrap gap-2">
              {PRESET_PROMPTS.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => void handleAsk(isFa ? p.fa : p.en)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#06070b] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-[#ff7f41]"
                >
                  <Sparkles className="h-3 w-3 text-[#ff7f41]" />
                  {isFa ? p.fa : p.en}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAsk();
              }}
              className="flex gap-2"
            >
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={
                  isFa
                    ? 'سوال تحلیلی بپرسید (مثلاً: اگر دلار ۹۵,۰۰۰ تومان شود کدام کیت ضرر می‌دهد؟)...'
                    : 'Ask an industrial question (e.g., If USD hits 95,000 Toman, which OEM kits lose margin first?)...'
                }
                className="flex-1 rounded-xl border border-white/10 bg-[#06070b] px-4 py-3 text-xs text-white outline-none focus:border-[#ff7f41]"
              />
              <button
                type="submit"
                disabled={asking}
                className="inline-flex items-center gap-2 rounded-xl bg-[#c1552c] px-5 py-3 text-xs font-black text-white hover:bg-[#ff7f41] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {asking ? (isFa ? 'تحلیل...' : 'Analyzing...') : isFa ? 'تحلیل' : 'Ask'}
              </button>
            </form>

            {aiNotice && (
              <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {aiNotice}
              </div>
            )}

            {answer && (
              <div className="mt-4 whitespace-pre-wrap rounded-xl border border-emerald-500/30 bg-[#06070b] p-4 text-xs leading-relaxed text-slate-100">
                {answer}
              </div>
            )}
          </div>

          {snapshot && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
                <h3 className="mb-3 text-sm font-black text-white">
                  {isFa
                    ? `حساسیت حاشیه سود کیت‌ها (دلار: ${snapshot.macro.usdToman.toLocaleString()} تومان)`
                    : `Live Kit Margin Exposure (USD: ${snapshot.macro.usdToman.toLocaleString()} T)`}
                </h3>
                <div className="space-y-2">
                  {snapshot.kitMarginExposure.map((k) => (
                    <div
                      key={k.code}
                      className="flex items-center justify-between rounded-lg border border-white/5 bg-[#06070b] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-white">{k.code}</span>
                        <span className="mx-2 text-slate-400">
                          Buffer {k.bufferStock}/{k.bufferTarget}
                        </span>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 font-mono font-black ${
                          k.atRisk ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {k.effectiveMarginPct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
                <h3 className="mb-3 text-sm font-black text-white">
                  {isFa ? 'قطعات بحرانی انبار و جایگزین‌های تاییدشده' : 'Critical Stores Runway & Approved Substitutes'}
                </h3>
                <div className="space-y-2">
                  {snapshot.criticalParts.map((p) => (
                    <div
                      key={p.partCode}
                      className="flex items-center justify-between rounded-lg border border-white/5 bg-[#06070b] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#ff7f41]">{p.partCode}</span>
                        <span className="mx-2 text-slate-400">
                          Stock {p.stockQty} / Min {p.safetyThreshold}
                        </span>
                      </div>
                      <div className="font-mono text-slate-200">
                        {p.runwayDays}d {p.substitute ? `· Sub: ${p.substitute}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'iot' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleIngestTelemetry}
            className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1018] p-4 lg:col-span-4"
          >
            <h3 className="flex items-center gap-2 text-sm font-black text-white">
              <Cpu className="h-4 w-4 text-[#ff7f41]" />
              {isFa ? 'ثبت بسته تله‌متری کنترلر (Wi-Fi / RS485)' : 'Ingest Smart Controller Telemetry'}
            </h3>
            <input
              value={iotForm.deviceUid}
              onChange={(e) => setIotForm({ ...iotForm, deviceUid: e.target.value })}
              placeholder="OX-LAM-407-022"
              className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 font-mono text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={iotForm.kitCode}
                onChange={(e) => setIotForm({ ...iotForm, kitCode: e.target.value })}
                className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 font-mono text-xs text-white"
              />
              <select
                value={iotForm.protocol}
                onChange={(e) => setIotForm({ ...iotForm, protocol: e.target.value })}
                className="rounded-lg border border-white/10 bg-[#06070b] px-2 py-2 text-xs text-white"
              >
                <option value="WIFI_TLS">Wi-Fi TLS</option>
                <option value="RS485_MODBUS">RS485 Modbus</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2">
              <input
                type="number"
                value={iotForm.relayCycles}
                onChange={(e) => setIotForm({ ...iotForm, relayCycles: Number(e.target.value) })}
                placeholder="Relay Cycles"
                className="rounded-lg border border-white/10 bg-[#06070b] px-2 py-2 font-mono text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                value={iotForm.chamberTempC}
                onChange={(e) => setIotForm({ ...iotForm, chamberTempC: Number(e.target.value) })}
                placeholder="Chamber °C"
                className="rounded-lg border border-white/10 bg-[#06070b] px-2 py-2 font-mono text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                value={iotForm.heatsinkTempC}
                onChange={(e) => setIotForm({ ...iotForm, heatsinkTempC: Number(e.target.value) })}
                placeholder="Heatsink °C"
                className="rounded-lg border border-white/10 bg-[#06070b] px-2 py-2 font-mono text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#c1552c] py-2.5 text-xs font-black text-white hover:bg-[#ff7f41]"
            >
              {isFa ? 'ثبت تله‌متری دستگاه' : 'Record Device Ping'}
            </button>
          </form>

          <div className="space-y-3 lg:col-span-8">
            {telemetry.map((t) => (
              <div key={t.id} className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-black text-[#ff7f41]">{t.device_uid}</span>
                    <span className="mx-2 text-xs font-bold text-white">{t.client_name}</span>
                    <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      {t.protocol}
                    </span>
                  </div>
                  <span
                    className={`rounded-md px-2.5 py-1 text-[11px] font-black ${
                      t.health_status === 'HEALTHY'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : t.health_status === 'WARNING'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {t.health_status}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-2 font-mono text-xs text-slate-300">
                  <div>Relay Cycles: {t.relay_cycles.toLocaleString()}</div>
                  <div>
                    Chamber: {t.chamber_temp_c}°C / {t.setpoint_temp_c}°C
                  </div>
                  <div>Heatsink: {t.heatsink_temp_c}°C</div>
                </div>
                {t.alert_message && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {t.alert_message}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'scale' && readiness && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-emerald-500/30 bg-[#0d1018] p-5">
            <h3 className="text-sm font-black text-emerald-300">
              {lang === 'fa' ? 'موتور یکپارچه SurrealDB (جایگزین SQLite و Redis)' : 'Active SurrealDB Engine (Replaces SQLite & Redis)'}
            </h3>
            <p className="mt-1 text-xs text-slate-200">{readiness.engine}</p>
            <div className="mt-4 grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="rounded-lg bg-[#06070b] p-3">
                <div className="text-slate-400">Storage Mode</div>
                <div className="mt-1 text-sm font-black uppercase text-white">{readiness.journalMode}</div>
              </div>
              <div className="rounded-lg bg-[#06070b] p-3">
                <div className="text-slate-400">Namespace / DB</div>
                <div className="mt-1 text-sm font-black text-white">
                  {readiness.namespace} / {readiness.database}
                </div>
              </div>
              <div className="rounded-lg bg-[#06070b] p-3">
                <div className="text-slate-400">Live Query Pub/Sub</div>
                <div
                  className={`mt-1 text-sm font-black ${
                    readiness.liveQueryActive ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {readiness.liveQueryActive ? 'ACTIVE' : 'STANDBY'} · {readiness.eventStreamCount} ev
                </div>
              </div>
              <div className="rounded-lg bg-[#06070b] p-3">
                <div className="text-slate-400">Tables / KV Cache</div>
                <div className="mt-1 text-sm font-black text-white">
                  {readiness.tableCount} tbl · {readiness.kvCacheCount} kv
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0d1018] p-5">
            <h3 className="text-sm font-black text-[#ff7f41]">
              {lang === 'fa' ? 'مسیر مقیاس‌پذیری کلاستر SurrealDB (TiKV)' : 'SurrealDB Horizontal Cluster Scale-Out'}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              {readiness.scaleOutPath.readiness}
            </p>
            <div className="mt-4 space-y-2 text-xs text-slate-400">
              <div>
                <span className="font-bold text-white">Target Engine:</span> {readiness.scaleOutPath.targetEngine}
              </div>
              <div>
                <span className="font-bold text-white">Endpoint:</span>{' '}
                <span className="font-mono text-slate-200">{readiness.endpointDisplay}</span>
              </div>
              <div>
                <span className="font-bold text-white">Scale Threshold:</span>{' '}
                {readiness.scaleOutPath.recommendedThreshold}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
