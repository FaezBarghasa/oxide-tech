import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import {
  Play,
  Pause,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  Clock,
  Lock,
  Wrench,
  CloudOff,
  Sliders,
  ShieldAlert,
  Factory,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { OPERATION_RATES, formatMoney } from '../../../packages/shared/oxideMath';
import { TestJigBridgeCard } from './TestJigBridgeCard';
import { EditorialPageHeader, MetricLedgerStrip } from '../layout/WorkspacePrimitives';
import type {
  QualityStrikeRecord,
  WorkOrderRecord,
  WorkshopTimerLog,
} from '../../types/auth';

const TodoHubView = lazy(() =>
  import('../todos/TodoHubView').then((m) => ({ default: m.TodoHubView }))
);
const TimesheetView = lazy(() =>
  import('../timetracker/TimesheetView').then((m) => ({ default: m.TimesheetView }))
);
const VisualSopView = lazy(() =>
  import('../sop/VisualSopView').then((m) => ({ default: m.VisualSopView }))
);
const VendorCalibAttendanceView = lazy(() =>
  import('../vendor/VendorCalibAttendanceView').then((m) => ({
    default: m.VendorCalibAttendanceView,
  }))
);
const ProductionMesView = lazy(() =>
  import('../production/ProductionMesView').then((m) => ({ default: m.ProductionMesView }))
);

const WorkbenchLazyFallback: React.FC<{ isRtl: boolean }> = ({ isRtl }) => (
  <div className="p-8 rounded-sm bg-[#0d0f16] border border-white/10 text-xs font-mono text-[#8f7e74]">
    {isRtl ? 'در حال بارگذاری ماژول کارگاه...' : 'Loading shop-floor module...'}
  </div>
);

interface WorkbenchViewProps {
  lang: 'fa' | 'en';
  activeTab?: string;
  onTimerStarted?: () => void;
}

interface WorkbenchResponse {
  workOrders: WorkOrderRecord[];
  timerLogs: WorkshopTimerLog[];
  metric: {
    pieceworkUnits: number;
    strikes: number;
    lastQaNote: string;
  };
  kitsBasic?: Array<{ id: string; code: string; nameFa: string; nameEn: string }>;
  spareParts?: Array<{ partCode: string; comment: string; stockQty: number }>;
  workshopOperators?: Array<{ id: string; fullNameFa: string; fullNameEn: string; email: string }>;
  recentStrikes?: QualityStrikeRecord[];
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export const WorkbenchView: React.FC<WorkbenchViewProps> = ({
  lang,
  activeTab = 'timer',
  onTimerStarted,
}) => {
  const isRtl = lang === 'fa';
  const {
    currentUser,
    apiRequest,
    queueAndSyncTimerEvent,
    syncPendingTimers,
    pendingTimerCount,
    isOnline,
  } = useAuth();

  const [data, setData] = useState<WorkbenchResponse>({
    workOrders: [],
    timerLogs: [],
    metric: { pieceworkUnits: 0, strikes: 0, lastQaNote: '' },
    kitsBasic: [],
    spareParts: [],
    workshopOperators: [],
    recentStrikes: [],
  });
  const [loading, setLoading] = useState(true);
  const [floorMode, setFloorMode] = useState<'bench' | 'mes'>('bench');

  const [selectedOrderId, setSelectedOrderId] = useState<string>('WO-881');
  const [selectedOpCode, setSelectedOpCode] = useState<string>(OPERATION_RATES[0].code);
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [unitsInput, setUnitsInput] = useState(5);
  const [scrapNotes, setScrapNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Karen's Post-Test Triage & 3-Strike Quality Engine state
  const [triageKitId, setTriageKitId] = useState('kit-laminar-01');
  const [passedQty, setPassedQty] = useState(8);
  const [repairedQty, setRepairedQty] = useState(1);
  const [scrapQty, setScrapQty] = useState(0);
  const [destinationWarehouse, setDestinationWarehouse] = useState<'SUB_ASSEMBLY' | 'FINISHED_GOODS'>('SUB_ASSEMBLY');
  const [sparePartCode, setSparePartCode] = useState('');
  const [sparePartQty, setSparePartQty] = useState(1);
  const [faultWorkerId, setFaultWorkerId] = useState('');
  const [defectCause, setDefectCause] = useState('Cold Solder');
  const [triageMessage, setTriageMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const isKarenOrLead =
    currentUser?.email === 'karen@oxide-tech.com' ||
    currentUser?.role === 'super_admin' ||
    currentUser?.role === 'operations';

  const roleTailoredOps = OPERATION_RATES.filter((op) => {
    if (!currentUser || currentUser.role !== 'worker') return true;
    return op.assignedRoles.includes(currentUser.email);
  });

  useEffect(() => {
    if (roleTailoredOps.length > 0 && !roleTailoredOps.some((o) => o.code === selectedOpCode)) {
      setSelectedOpCode(roleTailoredOps[0].code);
    }
  }, [roleTailoredOps, selectedOpCode]);

  const loadWorkbench = useCallback(async () => {
    const res = await apiRequest<WorkbenchResponse>('/api/workbench/data', { method: 'GET' });
    if (res.ok && res.data) {
      setData(res.data);
      if (res.data.workOrders.length > 0 && !res.data.workOrders.some((w) => w.id === selectedOrderId)) {
        setSelectedOrderId(res.data.workOrders[0].id);
      }
      if (res.data.kitsBasic && res.data.kitsBasic.length > 0 && !res.data.kitsBasic.some((k) => k.id === triageKitId)) {
        setTriageKitId(res.data.kitsBasic[0].id);
      }
      if (res.data.spareParts && res.data.spareParts.length > 0 && !sparePartCode) {
        setSparePartCode(res.data.spareParts[0].partCode);
      }
    }
    setLoading(false);
  }, [apiRequest, selectedOrderId, sparePartCode, triageKitId]);

  useEffect(() => {
    void loadWorkbench();
  }, [loadWorkbench]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  if (activeTab === 'todos') {
    return <TodoHubView lang={lang} onTimerStarted={onTimerStarted} />;
  }

  if (activeTab === 'timesheet') {
    return <TimesheetView lang={lang} />;
  }

  const activeOp = OPERATION_RATES.find((op) => op.code === selectedOpCode) || OPERATION_RATES[0];

  const handleTimerAction = async (action: 'start' | 'pause' | 'complete' | 'scrap') => {
    setFeedback(null);
    if (action === 'start') {
      setTimerRunning(true);
      await apiRequest('/api/timetracker/start', {
        method: 'POST',
        body: JSON.stringify({
          category: 'PRODUCTION',
          workOrderId: selectedOrderId,
          operationCode: selectedOpCode,
          label: `${selectedOrderId} · ${activeOp.labelEn}`,
        }),
      });
      onTimerStarted?.();
    } else if (action === 'pause') {
      setTimerRunning(false);
    } else {
      setTimerRunning(false);
      await apiRequest('/api/timetracker/stop', {
        method: 'POST',
        body: JSON.stringify({ completedQty: action === 'complete' ? unitsInput : 0 }),
      });
      onTimerStarted?.();
    }

    const result = await queueAndSyncTimerEvent({
      workOrderId: selectedOrderId,
      action,
      durationSec: elapsedSec,
      unitsCompleted: action === 'complete' ? unitsInput : 0,
      notes: action === 'scrap' ? scrapNotes || 'QA solder/thermal scrap logged' : activeOp.code,
    });

    if (action === 'complete' || action === 'scrap') {
      setElapsedSec(0);
      setScrapNotes('');
    }

    if (result.synced) {
      setFeedback(
        isRtl
          ? 'رویداد تایمر و کارمزد ایستگاه بلافاصله در SQLite ثبت شد.'
          : 'Workshop timer event & station piecework synced cleanly to SQLite.'
      );
      await loadWorkbench();
    } else {
      setFeedback(
        isRtl
          ? 'حالت آفلاین: رویداد در صف پس‌زمینه PWA ذخیره شد و پس از اتصال ارسال می‌شود.'
          : 'Offline/queued: Timer event stored in PWA background sync queue.'
      );
    }
  };

  const handleAdvanceWorkOrder = async (id: string) => {
    const res = await apiRequest(`/api/workorders/${id}/advance`, { method: 'PATCH' });
    if (res.ok) {
      await loadWorkbench();
    }
  };

  const handleManualSync = async () => {
    const count = await syncPendingTimers();
    if (count > 0) {
      await loadWorkbench();
    }
  };

  const handleSubmitTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    setTriageMessage(null);
    const res = await apiRequest<{
      ok: boolean;
      strikeLogged: { strikeNumber: number; penaltyIrr: number; workerName: string } | null;
    }>('/api/workbench/triage', {
      method: 'POST',
      body: JSON.stringify({
        workOrderId: selectedOrderId,
        kitId: triageKitId,
        passedQty,
        repairedQty,
        scrapQty,
        destinationWarehouse,
        sparePartCode: repairedQty > 0 ? sparePartCode : '',
        sparePartQty: repairedQty > 0 ? sparePartQty : 0,
        operatorFaultWorkerId: faultWorkerId,
        defectCause,
      }),
    });

    if (res.ok && res.data) {
      const st = res.data.strikeLogged;
      const strikeNote = st
        ? st.penaltyIrr > 0
          ? isRtl
            ? ` | اخطار #${st.strikeNumber} (${st.workerName}): جریمه ${formatMoney(st.penaltyIrr, 'TOMAN')} ثبت شد!`
            : ` | Strike #${st.strikeNumber} (${st.workerName}): ${formatMoney(st.penaltyIrr, 'TOMAN')} payroll penalty posted!`
          : isRtl
          ? ` | اخطار آموزشی #${st.strikeNumber}/۳ برای ${st.workerName} (بدون کسر حقوق)`
          : ` | Training Warning #${st.strikeNumber}/3 logged for ${st.workerName} (0 IRR deduction)`
        : '';

      setTriageMessage({
        ok: true,
        text:
          (isRtl
            ? `تریاژ نهایی ثبت شد: ${passedQty} سالم -> ${destinationWarehouse}، ${repairedQty} تعمیر روی میز، ${scrapQty} ضایعات.`
            : `Post-Test Triage committed: ${passedQty} passed -> ${destinationWarehouse}, ${repairedQty} bench-repaired, ${scrapQty} scrap.`) +
          strikeNote,
      });
      await loadWorkbench();
    } else {
      setTriageMessage({
        ok: false,
        text: isRtl ? res.errorFa || 'خطا در تریاژ' : res.errorEn || 'Triage failed',
      });
    }
  };

  if (activeTab === 'todos') {
    return (
      <Suspense fallback={<WorkbenchLazyFallback isRtl={isRtl} />}>
        <TodoHubView lang={lang} onTimerStarted={onTimerStarted} />
      </Suspense>
    );
  }
  if (activeTab === 'timesheet') {
    return (
      <Suspense fallback={<WorkbenchLazyFallback isRtl={isRtl} />}>
        <TimesheetView lang={lang} />
      </Suspense>
    );
  }
  if (activeTab === 'sops') {
    return (
      <Suspense fallback={<WorkbenchLazyFallback isRtl={isRtl} />}>
        <VisualSopView lang={lang} />
      </Suspense>
    );
  }
  if (activeTab === 'attendance') {
    return (
      <Suspense fallback={<WorkbenchLazyFallback isRtl={isRtl} />}>
        <VendorCalibAttendanceView lang={lang} initialTab="attendance" />
      </Suspense>
    );
  }
  if (activeTab === 'mes') {
    return (
      <Suspense fallback={<WorkbenchLazyFallback isRtl={isRtl} />}>
        <ProductionMesView lang={lang} />
      </Suspense>
    );
  }

  return (
    <div className="space-y-7 pb-16">
      <EditorialPageHeader
        kicker={isRtl ? 'ایستگاه کارگاه و کنترل کیفیت' : 'Shop-Floor Workbench'}
        title={
          isRtl
            ? `میز کار اختصاصی ${currentUser?.fullNameFa || 'اپراتور'}`
            : `Assembly & QC Station — ${currentUser?.fullNameEn || 'Operator'}`
        }
        subtitle={
          isRtl
            ? 'ثبت دقیق کارمزد مونتاژ، همگام‌سازی آفلاین تایمر، تریاژ پس از تست و مسیریابی ۵-مرحله‌ای MES.'
            : 'Piecework chronometer, offline PWA sync queue, 3-strike post-test QC triage, and 5-stage MES routing.'
        }
        metaItems={[
          isKarenOrLead ? 'WS-BOARD-SOLDER · WS-FINAL-TEST' : 'WS-PICK-PLACE · WS-SENSOR-PREP',
          isOnline ? (isRtl ? 'متصل' : 'Online') : isRtl ? 'آفلاین' : 'Offline',
        ]}
        actions={
          <div className="ws-segmented inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setFloorMode('bench')}
              className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                floorMode === 'bench'
                  ? 'bg-[#c1552c] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                  : 'text-[#9694a2] hover:text-[#f5f5f7]'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تایمر و تریاژ QC' : 'Piecework & QC'}</span>
            </button>
            <button
              type="button"
              onClick={() => setFloorMode('mes')}
              className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                floorMode === 'mes'
                  ? 'bg-[#c1552c] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                  : 'text-[#9694a2] hover:text-[#f5f5f7]'
              }`}
            >
              <Factory className="w-3.5 h-3.5" />
              <span>{isRtl ? 'مسیریابی MES' : '5-Stage MES'}</span>
            </button>
          </div>
        }
      />

      {floorMode === 'mes' ? (
        <Suspense fallback={<WorkbenchLazyFallback isRtl={isRtl} />}>
          <ProductionMesView lang={lang} />
        </Suspense>
      ) : (
        <>
          {/* Architectural Hairline KPI Ledger */}
          <MetricLedgerStrip
            columns={3}
            items={[
              {
                label: isRtl ? 'تولید تاییدشده کارمزدی' : 'Piecework Output (Completed Units)',
                value: `${data.metric.pieceworkUnits}`,
                detail: isRtl ? 'برد ثبت‌شده در سیستم' : 'verified boards logged',
                tone: 'default',
              },
              {
                label: isRtl ? 'شاخص کیفیت ۳-اخطاره' : '3-Strike Quality Standing',
                value: `${data.metric.strikes} / 3`,
                detail: isRtl ? 'اخطار ۱ تا ۳ صرفاً آموزشی' : 'strikes 1–3 training warnings',
                tone:
                  data.metric.strikes === 0
                    ? 'positive'
                    : data.metric.strikes <= 3
                    ? 'warning'
                    : 'danger',
              },
              {
                label: isRtl ? 'صف همگام‌سازی آفلاین تایمر' : 'Background Sync Timer Queue',
                value: (
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      {pendingTimerCount} {isRtl ? 'در صف' : 'queued'}
                    </span>
                    {pendingTimerCount > 0 && isOnline && (
                      <button
                        type="button"
                        onClick={handleManualSync}
                        className="ws-btn-primary h-7 px-2.5 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>{isRtl ? 'ارسال' : 'Sync'}</span>
                      </button>
                    )}
                  </div>
                ),
                detail: isOnline
                  ? isRtl
                    ? 'همگام‌سازی خودکار فعال'
                    : 'auto-sync connected'
                  : isRtl
                  ? 'ذخیره محلی در مرورگر'
                  : 'storing locally in browser',
                tone: pendingTimerCount > 0 ? 'warning' : 'positive',
              },
            ]}
          />

      {/* Main Workshop Timer Panel & Work Orders Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#ff7f41]" />
              <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                {isRtl ? 'تایمر زنده ایستگاه مونتاژ (کارمزدی)' : 'Piecework Station Assembly Timer'}
              </h2>
            </div>
            {!isOnline && (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-mono">
                <CloudOff className="w-3.5 h-3.5" /> OFFLINE
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                {isRtl ? 'عملیات استاندارد ایستگاه (نرخ کارمزد)' : 'Role-Tailored Station Operation'}
              </label>
              <select
                value={selectedOpCode}
                onChange={(e) => setSelectedOpCode(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
              >
                {roleTailoredOps.map((op) => (
                  <option key={op.code} value={op.code}>
                    [{op.station}] {isRtl ? op.labelFa : op.labelEn} — {formatMoney(op.rateIrr, 'TOMAN')}/pc
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                {isRtl ? 'دستور کار انتخابی' : 'Target Work Order'}
              </label>
              <select
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
              >
                {data.workOrders.map((wo) => (
                  <option key={wo.id} value={wo.id}>
                    {wo.id} — {isRtl ? wo.boardFa : wo.boardEn} ({wo.batch})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Anodized Precision Chronometer Readout */}
          <div className="py-6 px-5 rounded-lg bg-[#060608] border border-white/[0.09] shadow-[inset_0_2px_12px_rgba(0,0,0,0.75)] text-center space-y-1.5">
            <div className="font-mono text-4xl sm:text-[2.75rem] font-semibold tracking-wider text-[#ff7f41] tabular-nums dir-ltr leading-none">
              {formatDuration(elapsedSec)}
            </div>
            <div className="text-xs text-emerald-400/90 font-mono tabular-nums">
              {isRtl ? 'دستمزد تخمینی:' : 'Estimated piecework:'}{' '}
              {formatMoney(activeOp.rateIrr * unitsInput, 'TOMAN')} · {unitsInput}×
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {!timerRunning ? (
              <button
                type="button"
                onClick={() => handleTimerAction('start')}
                className="py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>{isRtl ? 'شروع تایمر' : 'Start Timer'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleTimerAction('pause')}
                className="py-2.5 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Pause className="w-4 h-4" />
                <span>{isRtl ? 'توقف موقت' : 'Pause Timer'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleTimerAction('complete')}
              className="py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isRtl ? 'ثبت اتمام دسته' : 'Complete Batch'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/8">
            <div>
              <label className="block text-[11px] text-[#8f7e74] mb-1">
                {isRtl ? 'تعداد برد تکمیل‌شده' : 'Units Completed'}
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={unitsInput}
                onChange={(e) => setUnitsInput(Math.max(1, Number(e.target.value) || 1))}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-1.5 text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8f7e74] mb-1">
                {isRtl ? 'گزارش خطا / ضایعات' : 'Scrap Reason'}
              </label>
              <input
                type="text"
                value={scrapNotes}
                onChange={(e) => setScrapNotes(e.target.value)}
                placeholder={isRtl ? 'پل لحیم یا سوختگی...' : 'Bridge / thermal fault...'}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleTimerAction('scrap')}
            className="w-full py-2 bg-red-500/12 hover:bg-red-500/20 border border-red-500/35 text-red-300 text-xs font-semibold rounded-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{isRtl ? 'ثبت برد ضایعاتی سریع' : 'Quick Log Scrap Incident'}</span>
          </button>

          {feedback && (
            <div className="p-2.5 rounded-sm bg-[#141824] border border-[#ff7f41]/30 text-xs text-[#fbfbfb]">
              {feedback}
            </div>
          )}
        </div>

        {/* Work Orders Queue */}
        <div className="lg:col-span-7 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#ff7f41]" />
              <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                {isRtl ? 'صف دستورات کار کارگاه و کنترل کیفیت' : 'Workshop Assembly & QA Queue'}
              </h2>
            </div>
            {loading && <span className="text-xs text-[#8f7e74]">...</span>}
          </div>

          <div className="space-y-2.5">
            {data.workOrders.map((wo) => (
              <div
                key={wo.id}
                className="p-3.5 rounded-sm bg-[#080a0f] border border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#ff7f41]">{wo.id}</span>
                    <span className="font-mono text-[11px] text-[#8f7e74]">{wo.batch}</span>
                  </div>
                  <div className="text-sm font-semibold text-[#fbfbfb] mt-0.5">
                    {isRtl ? wo.boardFa : wo.boardEn}
                  </div>
                  <div className="text-[11px] text-[#8f7e74]">
                    {isRtl ? `مسئول: ${wo.assigneeFa}` : `Assignee: ${wo.assigneeEn}`}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <span
                    className={`px-2.5 py-1 rounded-xs text-[11px] font-mono font-bold ${
                      wo.stage === 'qa_passed'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : wo.stage === 'in_progress'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-white/8 text-[#c8bcb4]'
                    }`}
                  >
                    {wo.stage}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAdvanceWorkOrder(wo.id)}
                    className="px-3 py-1.5 bg-[#151924] hover:bg-[#1e2433] border border-[#ff7f41]/35 text-xs font-semibold text-[#fbfbfb] rounded-xs cursor-pointer"
                  >
                    {isRtl ? 'مرحله بعد' : 'Advance QA'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Recent Timer Logs */}
          <div className="pt-3 border-t border-white/10">
            <div className="text-xs font-semibold text-[#c8bcb4] mb-2 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>{isRtl ? 'آخرین لاگ‌های تایمر همگام‌سازی‌شده' : 'Recent Synced Timer Logs'}</span>
            </div>
            {data.timerLogs.length === 0 ? (
              <div className="text-xs text-[#8f7e74]">
                {isRtl ? 'هنوز تایمری ثبت نشده است.' : 'No timer events recorded yet.'}
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {data.timerLogs.map((log) => (
                  <div
                    key={log.id}
                    className="px-3 py-2 rounded-xs bg-[#080a0f] border border-white/6 flex items-center justify-between text-[11px]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[#ff7f41]">{log.workOrderId}</span>
                      <span className="font-mono text-[#c8bcb4] uppercase">{log.action}</span>
                      {log.unitsCompleted > 0 && (
                        <span className="text-emerald-400 font-mono">+{log.unitsCompleted} pcs</span>
                      )}
                    </div>
                    <span className="font-mono text-[#8f7e74] tabular-nums">
                      {formatDuration(log.durationSec)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Karen's Post-Test Triage & 3-Strike Quality Engine */}
      {isKarenOrLead && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitTriage}
            className="lg:col-span-7 p-5 rounded-sm bg-[#0d0f16] border border-emerald-500/30 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-400" />
                <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl
                    ? 'تریاژ تست نهایی کارن و موتور ۳-اخطاره کیفیت'
                    : 'Karen Post-Test Triage & 3-Strike Quality Engine'}
                </h3>
              </div>
              <span className="font-mono text-[10px] text-emerald-300">WS-FINAL-TEST</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#c8bcb4] mb-1">
                  {isRtl ? 'کیت تحت تست' : 'Tested Kit'}
                </label>
                <select
                  value={triageKitId}
                  onChange={(e) => setTriageKitId(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
                >
                  {(data.kitsBasic || []).map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.code} — {isRtl ? k.nameFa : k.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#c8bcb4] mb-1">
                  {isRtl ? 'انبار مقصد بردهای سالم' : 'Destination Warehouse (Passed)'}
                </label>
                <select
                  value={destinationWarehouse}
                  onChange={(e) =>
                    setDestinationWarehouse(e.target.value as 'SUB_ASSEMBLY' | 'FINISHED_GOODS')
                  }
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                >
                  <option value="SUB_ASSEMBLY">SUB_ASSEMBLY (100-Board Buffer)</option>
                  <option value="FINISHED_GOODS">FINISHED_GOODS (Ready to Ship)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-emerald-400 mb-1">
                  {isRtl ? 'سالم (Passed)' : 'Passed Qty'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={passedQty}
                  onChange={(e) => setPassedQty(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full bg-[#06070b] border border-emerald-500/35 rounded-sm px-3 py-1.5 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-amber-400 mb-1">
                  {isRtl ? 'تعمیر روی میز' : 'Bench Repaired'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={repairedQty}
                  onChange={(e) => setRepairedQty(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full bg-[#06070b] border border-amber-500/35 rounded-sm px-3 py-1.5 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-red-400 mb-1">
                  {isRtl ? 'ضایعات (Scrap)' : 'Unfixable Scrap'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={scrapQty}
                  onChange={(e) => setScrapQty(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full bg-[#06070b] border border-red-500/35 rounded-sm px-3 py-1.5 text-xs font-mono text-white"
                />
              </div>
            </div>

            {/* Bench Repair Spare Part Deduction */}
            {repairedQty > 0 && (
              <div className="p-3 rounded-sm bg-amber-500/8 border border-amber-500/25 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-amber-300 mb-1">
                    {isRtl ? 'قطعه یدکی مصرفی از Stores (قفل موجودی منفی)' : 'Spare Part Deducted from STORES'}
                  </label>
                  <select
                    value={sparePartCode}
                    onChange={(e) => setSparePartCode(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white"
                  >
                    {(data.spareParts || []).map((sp) => (
                      <option key={sp.partCode} value={sp.partCode}>
                        {sp.partCode} — {sp.comment} ({sp.stockQty} on hand)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-amber-300 mb-1">
                    {isRtl ? 'تعداد مصرفی' : 'Spare Qty'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={sparePartQty}
                    onChange={(e) => setSparePartQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
              </div>
            )}

            {/* 3-Strike Fault Attribution */}
            {(repairedQty > 0 || scrapQty > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-[#c8bcb4] mb-1">
                    {isRtl ? 'اپراتور مسئول خطا (اختیاری - سیاست ۳ اخطار)' : 'Operator Fault Attribution (3-Strike)'}
                  </label>
                  <select
                    value={faultWorkerId}
                    onChange={(e) => setFaultWorkerId(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="">{isRtl ? '— خطای قطعه / بدون اخطار —' : '— Component Fault / No Strike —'}</option>
                    {(data.workshopOperators || []).map((op) => (
                      <option key={op.id} value={op.id}>
                        {isRtl ? op.fullNameFa : op.fullNameEn} ({op.email})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#c8bcb4] mb-1">
                    {isRtl ? 'علت عیب (پارتو کیفیت)' : 'Defect Root Cause'}
                  </label>
                  <select
                    value={defectCause}
                    onChange={(e) => setDefectCause(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="Cold Solder">Cold Solder</option>
                    <option value="Bad Triac (BT139)">Bad Triac (BT139)</option>
                    <option value="Wrong Orientation">Wrong Orientation</option>
                    <option value="Thermal Stress">Thermal Stress</option>
                  </select>
                </div>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-sm cursor-pointer"
            >
              {isRtl ? 'ثبت تریاژ، حرکت انبار و لاگ کیفیت' : 'Commit Post-Test Triage & Stock Moves'}
            </button>

            {triageMessage && (
              <div
                className={`p-3 rounded-sm text-xs border ${
                  triageMessage.ok
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                    : 'bg-red-500/12 border-red-500/35 text-red-300'
                }`}
              >
                {triageMessage.text}
              </div>
            )}
          </form>

          {/* 3-Strike Policy Ledger */}
          <div className="lg:col-span-5 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
                {isRtl ? 'دفترچه اخطارهای ۳-مرحله‌ای کیفیت' : '3-Strike Quality Policy Ledger'}
              </h3>
            </div>
            <p className="text-[11px] text-[#8f7e74]">
              {isRtl
                ? 'اخطار ۱ تا ۳ صرفاً یادآوری آموزشی بدون کسر حقوق است؛ از اخطار ۴ به بعد جریمه خودکار روی دفتر کارمزد اعمال می‌شود.'
                : 'Strikes 1–3 record training notices with 0 IRR deduction. Strike 4+ automatically posts a quality penalty to payroll.'}
            </p>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(data.recentStrikes || []).length === 0 ? (
                <div className="text-xs text-[#8f7e74] py-4">
                  {isRtl ? 'هیچ اخطاری ثبت نشده است.' : 'Zero quality strikes logged.'}
                </div>
              ) : (
                (data.recentStrikes || []).map((st) => (
                  <div
                    key={st.id}
                    className="p-2.5 rounded-xs bg-[#080a0f] border border-white/8 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-bold text-[#fbfbfb]">{st.workerName}</span>
                      <span
                        className={
                          st.strikeNumber > 3
                            ? 'text-red-400 font-bold'
                            : 'text-amber-300 font-bold'
                        }
                      >
                        Strike #{st.strikeNumber}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#c8bcb4]">
                      {st.workOrderId} · {st.defectCause}
                    </div>
                    <div className="text-[10px] text-[#8f7e74]">{st.notes}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Phase 17: USB/Serial Test-Jig Bridge (Karen / Final Test Bench) */}
      {isKarenOrLead && <TestJigBridgeCard lang={lang} workOrderId={selectedOrderId} />}
        </>
      )}
    </div>
  );
};
