import React, { useState, useEffect, useCallback } from 'react';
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
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { WorkOrderRecord, WorkshopTimerLog } from '../../types/auth';

interface WorkbenchViewProps {
  lang: 'fa' | 'en';
}

interface WorkbenchResponse {
  workOrders: WorkOrderRecord[];
  timerLogs: WorkshopTimerLog[];
  metric: {
    pieceworkUnits: number;
    strikes: number;
    lastQaNote: string;
  };
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export const WorkbenchView: React.FC<WorkbenchViewProps> = ({ lang }) => {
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
  });
  const [loading, setLoading] = useState(true);

  const [selectedOrderId, setSelectedOrderId] = useState<string>('WO-881');
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [unitsInput, setUnitsInput] = useState(5);
  const [scrapNotes, setScrapNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadWorkbench = useCallback(async () => {
    const res = await apiRequest<WorkbenchResponse>('/api/workbench/data', { method: 'GET' });
    if (res.ok && res.data) {
      setData(res.data);
      if (res.data.workOrders.length > 0 && !res.data.workOrders.some((w) => w.id === selectedOrderId)) {
        setSelectedOrderId(res.data.workOrders[0].id);
      }
    }
    setLoading(false);
  }, [apiRequest, selectedOrderId]);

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

  const handleTimerAction = async (action: 'start' | 'pause' | 'complete' | 'scrap') => {
    setFeedback(null);
    if (action === 'start') {
      setTimerRunning(true);
    } else if (action === 'pause') {
      setTimerRunning(false);
    } else {
      setTimerRunning(false);
    }

    const result = await queueAndSyncTimerEvent({
      workOrderId: selectedOrderId,
      action,
      durationSec: elapsedSec,
      unitsCompleted: action === 'complete' ? unitsInput : 0,
      notes: action === 'scrap' ? scrapNotes || 'QA solder/thermal scrap logged' : undefined,
    });

    if (action === 'complete' || action === 'scrap') {
      setElapsedSec(0);
      setScrapNotes('');
    }

    if (result.synced) {
      setFeedback(
        isRtl
          ? 'رویداد تایمر بلافاصله در سرور SQLite ثبت شد.'
          : 'Workshop timer event synced cleanly to SQLite.'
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

  return (
    <div className="space-y-6">
      {/* Strict Role Isolation Notice */}
      <div className="p-3.5 rounded-sm bg-[#0d1018] border border-[#38bdf8]/35 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#c8bcb4]">
          <Lock className="w-4 h-4 text-[#38bdf8] shrink-0" />
          <span>
            {isRtl
              ? `ایستگاه کارگاه ${currentUser?.fullNameFa}: دسترسی کاملاً ایزوله از قیمت‌گذاری CRC، فهرست مشتریان OEM و اسناد مالی.`
              : `Workbench Isolation (${currentUser?.fullNameEn}): Strictly locked out of CRC pricing, customer lists, and financial ledgers.`}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#38bdf8]">ROLE: WORKER · /workbench</span>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
          <div className="text-[11px] text-[#8f7e74]">
            {isRtl ? 'تولید تاییدشده کارمزدی (تعداد برد)' : 'Piecework Output (Completed Units)'}
          </div>
          <div className="font-mono text-2xl font-bold text-[#fbfbfb] mt-1 tabular-nums">
            {data.metric.pieceworkUnits}
          </div>
        </div>
        <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
          <div className="text-[11px] text-[#8f7e74]">
            {isRtl ? 'شاخص کیفیت ۳-اخطاره (3-Strike QA)' : '3-Strike Quality Standing'}
          </div>
          <div
            className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
              data.metric.strikes === 0
                ? 'text-emerald-400'
                : data.metric.strikes < 2
                ? 'text-amber-400'
                : 'text-red-400'
            }`}
          >
            {data.metric.strikes} / 3
          </div>
        </div>
        <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
          <div className="text-[11px] text-[#8f7e74]">
            {isRtl ? 'صف همگام‌سازی آفلاین تایمر' : 'Background Sync Timer Queue'}
          </div>
          <div className="flex items-center justify-between mt-1">
            <span
              className={`font-mono text-xl font-bold tabular-nums ${
                pendingTimerCount > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {pendingTimerCount} {isRtl ? 'در صف' : 'queued'}
            </span>
            {pendingTimerCount > 0 && isOnline && (
              <button
                type="button"
                onClick={handleManualSync}
                className="px-2.5 py-1 bg-[#c1552c] text-white text-[11px] font-semibold rounded-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{isRtl ? 'ارسال' : 'Sync'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Workshop Timer Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#ff7f41]" />
              <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                {isRtl ? 'تایمر زنده خط مونتاژ (آفلاین‌پذیر)' : 'Offline-Resilient Assembly Timer'}
              </h2>
            </div>
            {!isOnline && (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-mono">
                <CloudOff className="w-3.5 h-3.5" /> OFFLINE
              </span>
            )}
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

          {/* Digital Stopwatch Display */}
          <div className="py-5 px-4 rounded-sm bg-[#06070b] border border-white/10 text-center">
            <div className="font-mono text-4xl font-bold tracking-wider text-[#ff7f41] tabular-nums dir-ltr">
              {formatDuration(elapsedSec)}
            </div>
            <div className="text-[11px] text-[#8f7e74] mt-1">
              {timerRunning
                ? isRtl
                  ? 'در حال ثبت زمان ایستگاه مونتاژ...'
                  : 'Recording active assembly station duration...'
                : isRtl
                ? 'آماده شروع یا ثبت دسته‌ای'
                : 'Ready to start or log completed batch'}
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
                {isRtl ? 'گزارش خطا / ضایعات' : 'Scrap Reason (Optional)'}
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
            <span>{isRtl ? 'ثبت برد ضایعاتی (QA Scrap)' : 'Log Board Scrap Incident'}</span>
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
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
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
    </div>
  );
};
