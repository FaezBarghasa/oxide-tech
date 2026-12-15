import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Factory,
  Play,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Activity,
  Plus,
  Printer,
  ClipboardCheck,
  ShieldAlert,
  Check,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../lib/rbac';

interface ProductionMesViewProps {
  lang: 'fa' | 'en';
}

interface RoutingStep {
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
  status: 'PENDING' | 'ACTIVE' | 'BLOCKED' | 'DONE';
  startedAt?: string | null;
  completedAt?: string | null;
}

interface ProductionLot {
  id: string;
  lotCode: string;
  kitCode: string;
  kitNameFa: string;
  kitNameEn: string;
  orderRef?: string | null;
  clientName: string;
  productionMode: 'MTS_BUFFER' | 'MTO_VIP' | 'R_AND_D_PILOT';
  priority: 'NORMAL' | 'RUSH' | 'VIP_URGENT';
  targetQty: number;
  completedQty: number;
  scrappedQty: number;
  plannedStartAt: string;
  plannedEndAt: string;
  status: 'PLANNED' | 'IN_PROGRESS' | 'QC_HOLD' | 'COMPLETED';
  bomReady: boolean;
  notes?: string | null;
  steps: RoutingStep[];
}

interface StationStat {
  stationCode: string;
  nameFa: string;
  nameEn: string;
  defaultOperator: string;
  queuedMins: number;
  plannedMins: number;
  actualMins: number;
  loadPct: number;
  activeSteps: number;
  openAndons: number;
}

interface AndonAlert {
  id: string;
  stationCode: string;
  lotCode?: string | null;
  reasonCategory: string;
  severity: 'MINOR' | 'MAJOR' | 'LINE_STOP';
  durationMinutes: number;
  notes: string;
  resolved: boolean;
  reportedBy: string;
  resolvedBy?: string | null;
  createdAt: string;
}

interface MesOverviewResponse {
  kpis: {
    oeePct: number;
    availabilityPct: number;
    performancePct: number;
    qualityPct: number;
    fpyPct: number;
    scrapRatePct: number;
    wipBoards: number;
    openAndonCount: number;
    activeLotsCount: number;
  };
  lots: ProductionLot[];
  stationStats: StationStat[];
  andonAlerts: AndonAlert[];
  defectPareto: Array<{ cause: string; count: number }>;
  kits: Array<{ id: string; code: string; nameFa: string; nameEn: string; subAssemblyStock: number }>;
}

interface BomCheckItem {
  partCode: string;
  comment: string;
  binLocation: string;
  requiredQty: number;
  availableQty: number;
  shortageQty: number;
}

type MesTab = 'traveler' | 'oee' | 'release' | 'andon';

export const ProductionMesView: React.FC<ProductionMesViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest, effectiveRole, currentUser } = useAuth();
  const canReleaseLots = effectiveRole
    ? hasPermission(effectiveRole, 'ops:inventory', currentUser?.customPermissions)
    : false;

  const [tab, setTab] = useState<MesTab>('traveler');
  const [data, setData] = useState<MesOverviewResponse | null>(null);
  const [selectedLotId, setSelectedLotId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Inline Step Completion Draft
  const [completingStepId, setCompletingStepId] = useState<string | null>(null);
  const [stepGood, setStepGood] = useState('24');
  const [stepRework, setStepRework] = useState('0');
  const [stepScrap, setStepScrap] = useState('0');
  const [stepMinutes, setStepMinutes] = useState('120');
  const [stepDefectCause, setStepDefectCause] = useState('');

  // BOM Readiness Check Drawer
  const [bomCheckResult, setBomCheckResult] = useState<{
    lotCode: string;
    bomReady: boolean;
    items: BomCheckItem[];
  } | null>(null);

  // Release New Production Lot Form
  const [lotKitCode, setLotKitCode] = useState('KIT-LAMINAR-ISO5');
  const [lotQty, setLotQty] = useState('25');
  const [lotClient, setLotClient] = useState('Internal 100-Board Buffer');
  const [lotMode, setLotMode] = useState<'MTS_BUFFER' | 'MTO_VIP' | 'R_AND_D_PILOT'>('MTS_BUFFER');
  const [lotPriority, setLotPriority] = useState<'NORMAL' | 'RUSH' | 'VIP_URGENT'>('NORMAL');
  const [lotNotes, setLotNotes] = useState('');

  // Andon Trigger Form
  const [andonStation, setAndonStation] = useState('WS-SOLDER-POT');
  const [andonLotCode, setAndonLotCode] = useState('');
  const [andonReason, setAndonReason] = useState('SOLDER_POT_TEMP');
  const [andonSeverity, setAndonSeverity] = useState<'MINOR' | 'MAJOR' | 'LINE_STOP'>('MAJOR');
  const [andonDuration, setAndonDuration] = useState('20');
  const [andonNotes, setAndonNotes] = useState('');

  const loadMes = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<MesOverviewResponse>('/api/mes/overview');
    if (res.ok && res.data) {
      setData(res.data);
      if (res.data.lots.length > 0) {
        setSelectedLotId((prev) =>
          prev && res.data!.lots.some((l) => l.id === prev) ? prev : res.data!.lots[0].id
        );
      }
      if (res.data.kits.length > 0 && !lotKitCode) {
        setLotKitCode(res.data.kits[0].code);
      }
    } else {
      setError(isRtl ? res.errorFa || 'خطا در بارگذاری داده‌های MES' : res.errorEn || 'Failed to load MES data');
    }
    setLoading(false);
  }, [apiRequest, isRtl, lotKitCode]);

  useEffect(() => {
    void loadMes();
  }, [loadMes]);

  const toast = (msg: string) => {
    setError(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleStartStep = async (stepId: string) => {
    const res = await apiRequest(`/api/mes/routing/${encodeURIComponent(stepId)}/advance`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'START' }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در شروع ایستگاه' : res.errorEn || 'Failed to start stage');
      return;
    }
    toast(isRtl ? 'ایستگاه کاری فعال شد.' : 'Routing stage started.');
    await loadMes();
  };

  const openCompleteStep = (step: RoutingStep, targetQty: number) => {
    setCompletingStepId(step.id);
    setStepGood(String(step.qtyIn || targetQty));
    setStepRework('0');
    setStepScrap('0');
    setStepMinutes(String(step.plannedMinutes));
    setStepDefectCause('');
  };

  const handleCompleteStep = async (stepId: string) => {
    const res = await apiRequest<{ ok: boolean; completedLot?: boolean }>(
      `/api/mes/routing/${encodeURIComponent(stepId)}/advance`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'COMPLETE',
          qtyGood: Number(stepGood),
          qtyRework: Number(stepRework),
          qtyScrap: Number(stepScrap),
          actualMinutes: Number(stepMinutes),
          defectCategory: stepDefectCause || undefined,
        }),
      }
    );
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در تکمیل ایستگاه' : res.errorEn || 'Failed to complete stage');
      return;
    }
    setCompletingStepId(null);
    toast(
      res.data?.completedLot
        ? isRtl
          ? 'ایستگاه نهایی تکمیل و بچ تولید با موفقیت بسته شد.'
          : 'Final stage completed — Production Lot finalized and buffer credited.'
        : isRtl
        ? 'ایستگاه تکمیل شد و مرحله بعدی به صورت خودکار آزاد گردید.'
        : 'Stage completed and next shop-floor routing station unlocked.'
    );
    await loadMes();
  };

  const handleBomCheck = async (lot: ProductionLot) => {
    const res = await apiRequest<{ ok: boolean; bomReady: boolean; items: BomCheckItem[] }>(
      `/api/mes/lots/${encodeURIComponent(lot.id)}/bom-check`,
      { method: 'POST', body: JSON.stringify({}) }
    );
    if (res.ok && res.data) {
      setBomCheckResult({
        lotCode: lot.lotCode,
        bomReady: res.data.bomReady,
        items: res.data.items,
      });
      await loadMes();
    }
  };

  const handleReleaseLot = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{
      ok: boolean;
      lotId: string;
      lotCode: string;
      bomReady: boolean;
      shortages: Array<{ partCode: string; required: number; available: number }>;
    }>('/api/mes/lots', {
      method: 'POST',
      body: JSON.stringify({
        kitCode: lotKitCode,
        targetQty: Number(lotQty),
        clientName: lotClient,
        productionMode: lotMode,
        priority: lotPriority,
        notes: lotNotes || undefined,
      }),
    });
    if (!res.ok || !res.data) {
      setError(isRtl ? res.errorFa || 'خطا در صدور بچ تولید' : res.errorEn || 'Failed to release production lot');
      return;
    }
    setLotNotes('');
    setSelectedLotId(res.data.lotId);
    setTab('traveler');
    toast(
      res.data.bomReady
        ? isRtl
          ? `بچ تولید ${res.data.lotCode} با ۵ ایستگاه روتینگ و تایید کامل موجودی BOM صادر شد.`
          : `Released ${res.data.lotCode} with 5-stage routing & full BOM material readiness.`
        : isRtl
        ? `بچ ${res.data.lotCode} صادر شد (هشدار: ${res.data.shortages.length} قطعه کمبود BOM دارد).`
        : `Released ${res.data.lotCode} (Warning: ${res.data.shortages.length} BOM part shortage(s) flagged).`
    );
    await loadMes();
  };

  const handleTriggerAndon = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ ok: boolean; id: string }>('/api/mes/andon', {
      method: 'POST',
      body: JSON.stringify({
        stationCode: andonStation,
        lotCode: andonLotCode || undefined,
        reasonCategory: andonReason,
        severity: andonSeverity,
        durationMinutes: Number(andonDuration),
        notes: andonNotes,
      }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در ثبت هشدار آندون' : res.errorEn || 'Failed to log Andon alert');
      return;
    }
    setAndonNotes('');
    toast(
      andonSeverity === 'LINE_STOP'
        ? isRtl
          ? 'توقف خط (LINE_STOP) ثبت شد و هشدار فوری به To-Do عملیات ارسال گردید.'
          : 'LINE_STOP Andon raised & URGENT To-Do dispatched to Operations.'
        : isRtl
        ? 'گزارش توقف ایستگاه ثبت شد.'
        : 'Station downtime event logged.'
    );
    await loadMes();
  };

  const handleResolveAndon = async (id: string) => {
    const res = await apiRequest(`/api/mes/andon/${encodeURIComponent(id)}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
    if (res.ok) {
      toast(isRtl ? 'هشدار آندون بسته و ایستگاه آزاد شد.' : 'Andon alert resolved.');
      await loadMes();
    }
  };

  const selectedLot = data?.lots.find((l) => l.id === selectedLotId) || data?.lots[0];

  const tabs: Array<{ id: MesTab; labelFa: string; labelEn: string; icon: React.ReactNode }> = [
    { id: 'traveler', labelFa: 'کارت گردش و روتینگ خط تولید', labelEn: 'Lot Traveler & 5-Stage Routing', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'oee', labelFa: 'آنالیز گلوگاه ایستگاه‌ها و OEE', labelEn: 'Station Bottlenecks & OEE', icon: <Activity className="w-3.5 h-3.5" /> },
    ...(canReleaseLots
      ? [{ id: 'release' as MesTab, labelFa: 'صدور بچ تولید و کنترل BOM', labelEn: 'Release Batch & Kitting', icon: <Plus className="w-3.5 h-3.5" /> }]
      : []),
    { id: 'andon', labelFa: 'آندون و ثبت توقفات خط', labelEn: 'Andon & Downtime Log', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-6 text-start">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2 text-[#ff7f41] font-mono text-xs uppercase tracking-wider">
            <Factory className="w-4 h-4" />
            <span>INDUSTRIAL MES · PRODUCTION EXECUTION & OEE CONTROL</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-[#fbfbfb] mt-1">
            {isRtl ? 'مدیریت تولید پیشرفته (MES) · OEE، روتینگ ۵-ایستگاهی و آندون' : 'Advanced Industrial Production Management (MES)'}
          </h2>
          <p className="text-xs sm:text-sm text-[#8f7e74] mt-0.5">
            {isRtl
              ? 'کنترل زنده بچ‌های تولید (SMT → وان قلع ۲۶۵°C → پراب NTC → تست ۱۵۰۰V Hipot → بسته‌بندی ESD)، راندمان OEE و هشدار توقف خط.'
              : 'Live shop-floor traveler routing (SMD → 265°C Solder Pot → NTC Potting → 1500V Hipot → ESD Pack), real-time OEE, BOM kitting, and Andon alerts.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadMes()}
          className="px-3.5 py-2 text-xs font-semibold text-[#c8bcb4] hover:text-white border border-white/12 rounded-sm flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{isRtl ? 'بروزرسانی زنده' : 'Refresh Floor'}</span>
        </button>
      </div>

      {/* Live Factory OEE & Shop-Floor KPI Strip */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-4 rounded-sm bg-[#0d0f16] border border-[#c1552c]/45">
            <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'شاخص کل OEE کارخانه' : 'Factory OEE'}</div>
            <div className="font-mono text-2xl font-bold text-[#ff7f41] mt-1 tabular-nums">
              {data.kpis.oeePct}%
            </div>
            <div className="font-mono text-[10px] text-[#8f7e74] mt-0.5 tabular-nums">
              A {data.kpis.availabilityPct}% · P {data.kpis.performancePct}% · Q {data.kpis.qualityPct}%
            </div>
          </div>

          <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
            <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'نرخ قبولی بار اول (FPY)' : 'First-Pass Yield (FPY)'}</div>
            <div className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
              {data.kpis.fpyPct}%
            </div>
            <div className="font-mono text-[10px] text-[#8f7e74] mt-0.5">
              {isRtl ? 'تست Hipot و وان قلع' : 'Hipot & Solder Pot QC'}
            </div>
          </div>

          <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
            <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'برد در جریان ساخت (WIP)' : 'Active WIP Boards'}</div>
            <div className="font-mono text-2xl font-bold text-[#fbfbfb] mt-1 tabular-nums">
              {data.kpis.wipBoards}
            </div>
            <div className="font-mono text-[10px] text-[#8f7e74] mt-0.5">
              {data.kpis.activeLotsCount} {isRtl ? 'بچ فعال در خط' : 'active lot(s)'}
            </div>
          </div>

          <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
            <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'نرخ ضایعات خط' : 'Line Scrap Rate'}</div>
            <div
              className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
                data.kpis.scrapRatePct <= 2.5 ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {data.kpis.scrapRatePct}%
            </div>
            <div className="font-mono text-[10px] text-[#8f7e74] mt-0.5">
              {isRtl ? 'هدف صنعتی: < ۳.۰٪' : 'Target threshold: < 3.0%'}
            </div>
          </div>

          <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
            <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'هشدار آندون باز' : 'Open Andon Alerts'}</div>
            <div
              className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
                data.kpis.openAndonCount > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {data.kpis.openAndonCount}
            </div>
            <div className="font-mono text-[10px] text-[#8f7e74] mt-0.5">
              {isRtl ? 'پایش ایستگاه‌های کارگاه' : 'Live station telemetry'}
            </div>
          </div>
        </div>
      )}

      {/* Alerts */}
      {notice && (
        <div className="p-3 rounded-sm bg-emerald-500/10 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-sm bg-red-500/10 border border-red-500/35 text-red-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Segmented MES Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-sm text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
              tab === t.id
                ? 'bg-[#c1552c]/20 text-[#ff7f41] border border-[#c1552c]/50'
                : 'bg-[#0d0f16] text-[#9b8d84] border border-white/10 hover:text-white'
            }`}
          >
            {t.icon}
            <span>{isRtl ? t.labelFa : t.labelEn}</span>
          </button>
        ))}
      </div>

      {loading || !data ? (
        <div className="p-8 text-center text-xs text-[#8f7e74]">
          {isRtl ? 'در حال خواندن وضعیت خط تولید...' : 'Loading live MES production floor...'}
        </div>
      ) : (
        <>
          {/* TAB 1: Live Lot Traveler & 5-Stage Shop-Floor Routing */}
          {tab === 'traveler' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Lots Queue */}
              <div className="lg:col-span-4 bg-[#0d0f16] border border-white/10 rounded-sm divide-y divide-white/8 h-fit">
                {data.lots.map((lot) => {
                  const active = selectedLot?.id === lot.id;
                  const doneSteps = lot.steps.filter((s) => s.status === 'DONE').length;
                  return (
                    <button
                      key={lot.id}
                      type="button"
                      onClick={() => {
                        setSelectedLotId(lot.id);
                        setBomCheckResult(null);
                      }}
                      className={`w-full p-4 text-start space-y-1.5 cursor-pointer transition-colors ${
                        active ? 'bg-[#c1552c]/12' : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="text-[#ff7f41] font-bold">{lot.lotCode}</span>
                        <span
                          className={
                            lot.status === 'COMPLETED'
                              ? 'text-emerald-400'
                              : lot.priority === 'VIP_URGENT'
                              ? 'text-amber-300 font-bold'
                              : 'text-[#8f7e74]'
                          }
                        >
                          {lot.status} · {lot.priority}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-[#fbfbfb]">
                        {isRtl ? lot.kitNameFa : lot.kitNameEn}
                      </div>
                      <div className="text-[11px] font-mono text-[#8f7e74] tabular-nums">
                        {lot.clientName} · {lot.completedQty}/{lot.targetQty} pcs · Stage {doneSteps}/5
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Traveler Routing Sheet */}
              {selectedLot && (
                <div className="lg:col-span-8 bg-[#0d0f16] border border-white/10 rounded-sm p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                    <div>
                      <div className="font-mono text-xs text-[#ff7f41] font-bold">
                        {selectedLot.lotCode} · {selectedLot.kitCode} · {selectedLot.productionMode}
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#fbfbfb] mt-0.5">
                        {isRtl ? selectedLot.kitNameFa : selectedLot.kitNameEn}
                      </h3>
                      <p className="text-xs text-[#8f7e74] mt-0.5">
                        {selectedLot.clientName}
                        {selectedLot.orderRef ? ` · Ref ${selectedLot.orderRef}` : ''} · Target {selectedLot.targetQty} pcs · Good {selectedLot.completedQty} · Scrap {selectedLot.scrappedQty}
                      </p>
                      {selectedLot.notes && (
                        <p className="text-xs text-[#c8bcb4] mt-1">{selectedLot.notes}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleBomCheck(selectedLot)}
                        className="px-3 py-1.5 text-xs font-semibold border border-white/15 hover:border-[#ff7f41] text-[#c8bcb4] hover:text-white rounded-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'کنترل موجودی BOM' : 'BOM Kitting Check'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="px-3 py-1.5 text-xs font-semibold border border-white/15 hover:border-[#ff7f41] text-[#c8bcb4] hover:text-white rounded-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'چاپ کارت گردش' : 'Print Traveler'}</span>
                      </button>
                    </div>
                  </div>

                  {/* BOM Kitting Readiness Output */}
                  {bomCheckResult && bomCheckResult.lotCode === selectedLot.lotCode && (
                    <div className="p-3.5 rounded-sm bg-[#080a0f] border border-white/10 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className={bomCheckResult.bomReady ? 'text-emerald-400' : 'text-amber-300'}>
                          {bomCheckResult.bomReady
                            ? isRtl
                              ? 'موجودی قطعات انبار برای این بچ ۱۰۰٪ آماده است (+۳٪ ضریب ضایعات)'
                              : 'Material Kitting Ready: 100% of BOM parts in stock (+3% scrap allowance)'
                            : isRtl
                            ? 'هشدار کمبود قطعه در انبار پیش از شروع مونتاژ'
                            : 'BOM Shortage Detected — Replenish Stores before full line release'}
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px] font-mono tabular-nums">
                          <thead className="text-[#8f7e74] border-b border-white/8">
                            <tr>
                              <th className="py-1.5 text-start">Part Code</th>
                              <th className="py-1.5 text-start">Bin</th>
                              <th className="py-1.5 text-end">Req (+3%)</th>
                              <th className="py-1.5 text-end">In Stock</th>
                              <th className="py-1.5 text-end">Shortage</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/6">
                            {bomCheckResult.items.map((item) => (
                              <tr key={item.partCode}>
                                <td className="py-1.5 text-[#fbfbfb]">{item.partCode}</td>
                                <td className="py-1.5 text-[#8f7e74]">{item.binLocation}</td>
                                <td className="py-1.5 text-end text-[#c8bcb4]">{item.requiredQty}</td>
                                <td className="py-1.5 text-end text-[#c8bcb4]">{item.availableQty}</td>
                                <td className={`py-1.5 text-end font-bold ${item.shortageQty > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                                  {item.shortageQty > 0 ? `-${item.shortageQty}` : 'OK'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* 5-Stage Electronics Routing Pipeline */}
                  <div className="divide-y divide-white/8 border border-white/10 rounded-sm bg-[#080a0f]">
                    {selectedLot.steps.map((step) => {
                      const isEditing = completingStepId === step.id;
                      return (
                        <div key={step.id} className="p-4 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2 font-mono text-[11px]">
                                <span className="text-[#8f7e74]">0{step.seqOrder}</span>
                                <span className="text-[#ff7f41] font-bold">{step.stationCode}</span>
                                <span className="text-[#8f7e74]">· {step.assignedOperator}</span>
                                <span
                                  className={
                                    step.status === 'DONE'
                                      ? 'text-emerald-400 font-bold'
                                      : step.status === 'ACTIVE'
                                      ? 'text-amber-300 font-bold'
                                      : 'text-[#8f7e74]'
                                  }
                                >
                                  · {step.status}
                                </span>
                              </div>
                              <div className="text-sm font-semibold text-[#fbfbfb]">
                                {isRtl ? step.stationNameFa : step.stationNameEn}
                              </div>
                              <div className="font-mono text-[11px] text-[#8f7e74] tabular-nums">
                                Plan {step.plannedMinutes}m · Actual {step.actualMinutes}m · In {step.qtyIn} · Good {step.qtyGood} · Rework {step.qtyRework} · Scrap {step.qtyScrap}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {step.status === 'PENDING' && (
                                <button
                                  type="button"
                                  onClick={() => void handleStartStep(step.id)}
                                  className="px-3 py-1.5 bg-[#17202b] hover:bg-[#1f2c3b] border border-white/15 text-white text-xs font-semibold rounded-sm flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5 text-[#ff7f41]" />
                                  <span>{isRtl ? 'شروع ایستگاه' : 'Start Stage'}</span>
                                </button>
                              )}
                              {step.status === 'ACTIVE' && !isEditing && (
                                <button
                                  type="button"
                                  onClick={() => openCompleteStep(step, selectedLot.targetQty)}
                                  className="px-3 py-1.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{isRtl ? 'ثبت خروجی و تکمیل' : 'Log Output & Complete'}</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditing && (
                            <div className="pt-3 border-t border-white/8 grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                              <div>
                                <label className="block text-[10px] text-[#8f7e74] mb-1">Good Qty</label>
                                <input
                                  type="number"
                                  min={0}
                                  dir="ltr"
                                  value={stepGood}
                                  onChange={(e) => setStepGood(e.target.value)}
                                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2 py-1.5 text-xs font-mono text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-[#8f7e74] mb-1">Rework</label>
                                <input
                                  type="number"
                                  min={0}
                                  dir="ltr"
                                  value={stepRework}
                                  onChange={(e) => setStepRework(e.target.value)}
                                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2 py-1.5 text-xs font-mono text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-[#8f7e74] mb-1">Scrap</label>
                                <input
                                  type="number"
                                  min={0}
                                  dir="ltr"
                                  value={stepScrap}
                                  onChange={(e) => setStepScrap(e.target.value)}
                                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2 py-1.5 text-xs font-mono text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-[#8f7e74] mb-1">Actual (min)</label>
                                <input
                                  type="number"
                                  min={1}
                                  dir="ltr"
                                  value={stepMinutes}
                                  onChange={(e) => setStepMinutes(e.target.value)}
                                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2 py-1.5 text-xs font-mono text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-[#8f7e74] mb-1">Defect Cause</label>
                                <input
                                  type="text"
                                  value={stepDefectCause}
                                  onChange={(e) => setStepDefectCause(e.target.value)}
                                  placeholder="Optional"
                                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2 py-1.5 text-xs text-white"
                                />
                              </div>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleCompleteStep(step.id)}
                                  className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-sm cursor-pointer"
                                >
                                  {isRtl ? 'تایید' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCompletingStepId(null)}
                                  className="px-2 py-1.5 border border-white/15 text-[#9b8d84] hover:text-white text-xs rounded-sm cursor-pointer"
                                >
                                  ×
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Station Bottleneck Load & OEE / Defect Pareto Analytics */}
          {tab === 'oee' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
                <div>
                  <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                    {isRtl ? 'مقایسه زمان برنامه‌ریزی‌شده در برابر واقعی ایستگاه‌ها (دقیقه)' : 'Workstation Cycle Time: Planned vs Actual (Minutes)'}
                  </h3>
                  <p className="text-xs text-[#8f7e74]">
                    {isRtl ? 'شناسایی گلوگاه‌های خط تولید الکترونیک کارگاه اکساید تک' : 'Identifies bottleneck benches across the 5-stage electronics assembly line'}
                  </p>
                </div>
                <div className="h-64 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.stationStats}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                      <XAxis dataKey="stationCode" tick={{ fill: '#9b8d84', fontSize: 10 }} />
                      <YAxis tick={{ fill: '#9b8d84', fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0d0f16',
                          borderColor: 'rgba(255,255,255,0.12)',
                          fontSize: '12px',
                        }}
                      />
                      <Legend />
                      <Bar dataKey="plannedMins" name="Planned (min)" fill="#38bdf8" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="actualMins" name="Actual (min)" fill="#ff7f41" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3">
                  <h4 className="text-sm font-bold text-[#fbfbfb]">
                    {isRtl ? 'بار کاری لحظه‌ای ایستگاه‌ها (Bottleneck Monitor)' : 'Live Station Bottleneck Load'}
                  </h4>
                  <div className="space-y-3">
                    {data.stationStats.map((st) => (
                      <div key={st.stationCode} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#fbfbfb]">
                            {isRtl ? st.nameFa : st.nameEn}{' '}
                            <span className="font-mono text-[10px] text-[#8f7e74]">({st.defaultOperator})</span>
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              st.loadPct >= 95
                                ? 'text-red-400'
                                : st.loadPct >= 75
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }`}
                          >
                            {st.loadPct}% ({st.queuedMins}m)
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#06070b] rounded-full overflow-hidden">
                          <div
                            className={`h-full ${
                              st.loadPct >= 95
                                ? 'bg-red-500'
                                : st.loadPct >= 75
                                ? 'bg-amber-400'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, st.loadPct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-2.5">
                  <h4 className="text-sm font-bold text-[#fbfbfb]">
                    {isRtl ? 'پارتوی خطاهای کیفیت خط تولید (Defect Pareto)' : 'Shop-Floor Defect Pareto'}
                  </h4>
                  {data.defectPareto.length === 0 ? (
                    <p className="text-xs text-emerald-400">
                      {isRtl ? 'هیچ خطای کیفیتی ثبت نشده است.' : 'Zero shop-floor defects recorded.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-white/8">
                      {data.defectPareto.map((d) => (
                        <div key={d.cause} className="py-2 flex items-center justify-between text-xs">
                          <span className="text-[#c8bcb4]">{d.cause}</span>
                          <span className="font-mono font-bold text-amber-300 tabular-nums">{d.count} pcs</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Release New Production Lot & BOM Readiness */}
          {tab === 'release' && canReleaseLots && (
            <form
              onSubmit={handleReleaseLot}
              className="max-w-2xl p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4"
            >
              <div>
                <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'صدور بچ تولید جدید و ایجاد خودکار روتینگ ۵-ایستگاهی' : 'Release New Production Lot (Auto 5-Stage Routing)'}
                </h3>
                <p className="text-xs text-[#8f7e74] mt-0.5">
                  {isRtl
                    ? 'پس از صدور، سیستم موجودی BOM انبار (+۳٪ ضریب ضایعات) را بررسی کرده و کارت گردش کارگاه را ایجاد می‌کند.'
                    : 'Automatically verifies live Stores BOM availability (+3% scrap allowance) and creates all 5 shop-floor routing tickets.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'کیت صنعتی' : 'Target Industrial Kit'}
                  </label>
                  <select
                    value={lotKitCode}
                    onChange={(e) => setLotKitCode(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                  >
                    {data.kits.map((k) => (
                      <option key={k.code} value={k.code}>
                        {k.code} — {isRtl ? k.nameFa : k.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'تعداد برد بچ (Qty)' : 'Batch Target Quantity'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={500}
                    dir="ltr"
                    value={lotQty}
                    onChange={(e) => setLotQty(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white dir-ltr"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'حالت تولید' : 'Production Mode'}
                  </label>
                  <select
                    value={lotMode}
                    onChange={(e) =>
                      setLotMode(e.target.value as 'MTS_BUFFER' | 'MTO_VIP' | 'R_AND_D_PILOT')
                    }
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                  >
                    <option value="MTS_BUFFER">MTS_BUFFER (100-Board Rolling Buffer)</option>
                    <option value="MTO_VIP">MTO_VIP (Dedicated VIP OEM Order)</option>
                    <option value="R_AND_D_PILOT">R_AND_D_PILOT (Engineering Sample Run)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'اولویت خط' : 'Line Priority'}
                  </label>
                  <select
                    value={lotPriority}
                    onChange={(e) => setLotPriority(e.target.value as 'NORMAL' | 'RUSH' | 'VIP_URGENT')}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                  >
                    <option value="NORMAL">NORMAL</option>
                    <option value="RUSH">RUSH</option>
                    <option value="VIP_URGENT">VIP_URGENT</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'نام مشتری OEM یا مقصد بافر' : 'OEM Client / Buffer Destination'}
                  </label>
                  <input
                    type="text"
                    required
                    value={lotClient}
                    onChange={(e) => setLotClient(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'توضیحات فنی خط (پراب، نمایشگر، فریمور)' : 'Shop-Floor Build Notes (Probes, OLED, Firmware)'}
                  </label>
                  <input
                    type="text"
                    value={lotNotes}
                    onChange={(e) => setLotNotes(e.target.value)}
                    placeholder={isRtl ? 'مثال: پراب ۷۵ سانت ضدآب + OLED عمودی' : 'e.g. 75cm waterproof NTC + vertical OLED Option-B'}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer"
              >
                {isRtl ? 'صدور بچ تولید و ایجاد کارت گردش' : 'Release Production Lot to Floor'}
              </button>
            </form>
          )}

          {/* TAB 4: Shop-Floor Andon Alerts & Downtime Log */}
          {tab === 'andon' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-[#0d0f16] border border-white/10 rounded-sm divide-y divide-white/8">
                {data.andonAlerts.map((a) => (
                  <div key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-mono text-[11px] flex flex-wrap items-center gap-2">
                        <span
                          className={
                            a.resolved
                              ? 'text-emerald-400 font-bold'
                              : a.severity === 'LINE_STOP'
                              ? 'text-red-400 font-bold'
                              : 'text-amber-300 font-bold'
                          }
                        >
                          {a.resolved ? 'RESOLVED' : a.severity}
                        </span>
                        <span className="text-[#ff7f41]">{a.stationCode}</span>
                        <span className="text-[#8f7e74]">· {a.reasonCategory} · {a.durationMinutes}m</span>
                        {a.lotCode && <span className="text-[#8f7e74]">· {a.lotCode}</span>}
                      </div>
                      <p className="text-xs text-[#fbfbfb]">{a.notes}</p>
                      <div className="font-mono text-[10px] text-[#8f7e74]">
                        Reported by {a.reportedBy} · {a.createdAt.slice(0, 16).replace('T', ' ')}
                        {a.resolvedBy ? ` · Resolved by ${a.resolvedBy}` : ''}
                      </div>
                    </div>

                    {!a.resolved && (
                      <button
                        type="button"
                        onClick={() => void handleResolveAndon(a.id)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-sm shrink-0 cursor-pointer"
                      >
                        {isRtl ? 'رفع توقف و بستن' : 'Resolve'}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleTriggerAndon}
                className="lg:col-span-5 p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3 h-fit"
              >
                <h4 className="text-sm font-bold text-[#fbfbfb]">
                  {isRtl ? 'اعلام توقف خط یا هشدار ایستگاه (Andon)' : 'Trigger Station Andon / Downtime'}
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={andonStation}
                    onChange={(e) => setAndonStation(e.target.value)}
                    className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                  >
                    <option value="WS-PICK-PLACE">WS-PICK-PLACE</option>
                    <option value="WS-SOLDER-POT">WS-SOLDER-POT</option>
                    <option value="WS-SENSOR-PREP">WS-SENSOR-PREP</option>
                    <option value="WS-HIPOT-CAL">WS-HIPOT-CAL</option>
                    <option value="WS-FINAL-PACK">WS-FINAL-PACK</option>
                  </select>
                  <select
                    value={andonSeverity}
                    onChange={(e) => setAndonSeverity(e.target.value as 'MINOR' | 'MAJOR' | 'LINE_STOP')}
                    className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                  >
                    <option value="MINOR">MINOR</option>
                    <option value="MAJOR">MAJOR</option>
                    <option value="LINE_STOP">LINE_STOP (Urgent To-Do)</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={andonReason}
                    onChange={(e) => setAndonReason(e.target.value)}
                    className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                  >
                    <option value="SOLDER_POT_TEMP">SOLDER_POT_TEMP</option>
                    <option value="PART_SHORTAGE">PART_SHORTAGE</option>
                    <option value="JIG_FAILURE">JIG_FAILURE</option>
                    <option value="POWER_OUTAGE">POWER_OUTAGE</option>
                    <option value="CHANGEOVER">CHANGEOVER</option>
                    <option value="QUALITY_HOLD">QUALITY_HOLD</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={andonDuration}
                    onChange={(e) => setAndonDuration(e.target.value)}
                    placeholder="Downtime (min)"
                    className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white dir-ltr"
                  />
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={andonLotCode}
                  onChange={(e) => setAndonLotCode(e.target.value)}
                  placeholder="Affected Lot Code (Optional, e.g. LOT-1405-001)"
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white dir-ltr"
                />
                <textarea
                  required
                  rows={3}
                  value={andonNotes}
                  onChange={(e) => setAndonNotes(e.target.value)}
                  placeholder={isRtl ? 'شرح دقیق مشکل فنی یا توقف ایستگاه...' : 'Describe equipment fault, part shortage, or quality stop...'}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="w-full py-2 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer"
                >
                  {isRtl ? 'ثبت هشدار آندون در خط تولید' : 'Log Andon Alert'}
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
};
