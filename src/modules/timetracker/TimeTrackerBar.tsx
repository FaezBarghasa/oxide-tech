import React, { useState, useEffect, useCallback } from 'react';
import { Play, Square, Clock, Users, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { OPERATION_RATES, formatMoney } from '../../../packages/shared/oxideMath';
import type { ActiveTimerPresence, TimeCategory, TimeEntryRecord } from '../../types/auth';

interface TimeTrackerBarProps {
  lang: 'fa' | 'en';
  refreshSignal?: number;
}

interface TrackerOverviewResponse {
  entries: TimeEntryRecord[];
  activeOwn: ActiveTimerPresence | null;
  activePresence: ActiveTimerPresence[];
}

function formatHms(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export const TimeTrackerBar: React.FC<TimeTrackerBarProps> = ({ lang, refreshSignal = 0 }) => {
  const isRtl = lang === 'fa';
  const { currentUser, apiRequest } = useAuth();

  const [activeOwn, setActiveOwn] = useState<ActiveTimerPresence | null>(null);
  const [activePresence, setActivePresence] = useState<ActiveTimerPresence[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [quickCategory, setQuickCategory] = useState<TimeCategory>('PRODUCTION');
  const [quickOpCode, setQuickOpCode] = useState(OPERATION_RATES[0].code);
  const [quickLabel, setQuickLabel] = useState('');
  const [completedQty, setCompletedQty] = useState(1);
  const [lastEarnedToast, setLastEarnedToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const syncOverview = useCallback(async () => {
    const res = await apiRequest<TrackerOverviewResponse>('/api/timetracker/overview', {
      method: 'GET',
    });
    if (res.ok && res.data) {
      setActiveOwn(res.data.activeOwn);
      setActivePresence(res.data.activePresence || []);
      if (res.data.activeOwn) {
        const diff = Math.max(
          0,
          Math.floor((Date.now() - new Date(res.data.activeOwn.startedAt).getTime()) / 1000)
        );
        setElapsedSec(diff);
      } else {
        setElapsedSec(0);
      }
    }
  }, [apiRequest]);

  useEffect(() => {
    void syncOverview();
  }, [syncOverview, refreshSignal]);

  // Live 1-second stopwatch tick while activeOwn exists
  useEffect(() => {
    if (!activeOwn) return;
    const id = window.setInterval(() => {
      const diff = Math.max(
        0,
        Math.floor((Date.now() - new Date(activeOwn.startedAt).getTime()) / 1000)
      );
      setElapsedSec(diff);
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeOwn]);

  // Default worker operation based on who is logged in
  useEffect(() => {
    if (!currentUser) return;
    if (currentUser.email === 'karen@oxide-tech.com') {
      setQuickOpCode('OP-TEST-HIPOT');
    } else if (
      currentUser.email === 'fatemeh@oxide-tech.com' ||
      currentUser.email === 'marjan@oxide-tech.com'
    ) {
      setQuickOpCode('OP-PP-SMD');
    }
  }, [currentUser]);

  if (!currentUser || currentUser.role === 'visitor' || currentUser.role === 'vip_client') {
    return null;
  }

  const handleStart = async () => {
    setBusy(true);
    setLastEarnedToast(null);
    const selectedOp = OPERATION_RATES.find((op) => op.code === quickOpCode);
    const label =
      quickLabel.trim() ||
      (quickCategory === 'PRODUCTION' && selectedOp
        ? selectedOp.labelEn
        : `${quickCategory} Session`);

    const res = await apiRequest('/api/timetracker/start', {
      method: 'POST',
      body: JSON.stringify({
        category: quickCategory,
        operationCode: quickCategory === 'PRODUCTION' ? quickOpCode : undefined,
        label,
      }),
    });
    setBusy(false);
    if (res.ok) {
      setQuickLabel('');
      await syncOverview();
    }
  };

  const handleStop = async () => {
    if (!activeOwn) return;
    setBusy(true);
    const res = await apiRequest<{ ok: boolean; durationSec: number; earnedWageIrr: number }>(
      '/api/timetracker/stop',
      {
        method: 'POST',
        body: JSON.stringify({
          entryId: activeOwn.id,
          completedQty: activeOwn.category === 'PRODUCTION' ? completedQty : 0,
        }),
      }
    );
    setBusy(false);
    if (res.ok && res.data) {
      if (res.data.earnedWageIrr > 0) {
        setLastEarnedToast(
          isRtl
            ? `ثبت شد (+${formatMoney(res.data.earnedWageIrr, 'TOMAN')} کارمزد)`
            : `Logged (+${formatMoney(res.data.earnedWageIrr, 'TOMAN')} wage)`
        );
      } else {
        setLastEarnedToast(isRtl ? 'تایم ثبت شد' : `Logged ${formatHms(res.data.durationSec)}`);
      }
      window.setTimeout(() => setLastEarnedToast(null), 5000);
      await syncOverview();
    }
  };

  return (
    <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none px-0 sm:px-5 sm:pb-3.5">
      <div
        className={`pointer-events-auto max-w-5xl mx-auto bg-[#0c0c10]/92 backdrop-blur-xl border-t sm:border sm:rounded-xl px-3.5 sm:px-4 py-2 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.85)] transition-colors ${
          activeOwn ? 'border-[#ff7f41]/40' : 'border-white/[0.10]'
        }`}
      >
        <div className="flex items-center justify-between gap-2.5 text-xs">
          {activeOwn ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span className="font-mono text-sm sm:text-base font-semibold text-[#ff7f41] tabular-nums dir-ltr">
                  {formatHms(elapsedSec)}
                </span>
                <span aria-hidden="true" className="text-white/20 hidden sm:inline">
                  ·
                </span>
                <span className="font-mono text-[11px] text-[#8f8d9a] shrink-0 hidden sm:inline">
                  {activeOwn.category}
                </span>
                <span className="text-[#f5f5f7] font-medium truncate max-w-[140px] sm:max-w-[300px]">
                  {activeOwn.label}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeOwn.category === 'PRODUCTION' && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#7c7a86] hidden sm:inline">
                      {isRtl ? 'تعداد:' : 'Qty:'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={250}
                      value={completedQty}
                      onChange={(e) => setCompletedQty(Math.max(0, Number(e.target.value) || 0))}
                      className="w-14 h-8 bg-[#070709] border border-white/12 px-2 text-xs font-mono text-white tabular-nums"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStop}
                  className="h-8 px-3.5 bg-red-600/90 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>{isRtl ? 'توقف و ثبت' : 'Stop & Log'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <Clock className="w-3.5 h-3.5 text-[#ff7f41] shrink-0" />
                <select
                  value={quickCategory}
                  onChange={(e) => setQuickCategory(e.target.value as TimeCategory)}
                  className="h-8 bg-[#121217] border border-white/[0.09] px-2 text-[11px] font-mono text-[#e5e4ec] shrink-0"
                >
                  <option value="PRODUCTION">PRODUCTION</option>
                  <option value="R_AND_D">R_AND_D</option>
                  <option value="RMA_REPAIR">RMA_REPAIR</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="TODO">TODO</option>
                </select>

                {quickCategory === 'PRODUCTION' ? (
                  <select
                    value={quickOpCode}
                    onChange={(e) => setQuickOpCode(e.target.value)}
                    className="h-8 bg-[#121217] border border-white/[0.09] px-2.5 text-[11px] text-[#e5e4ec] max-w-[220px] truncate"
                  >
                    {OPERATION_RATES.map((op) => (
                      <option key={op.code} value={op.code}>
                        {op.code} — {isRtl ? op.labelFa : op.labelEn}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={quickLabel}
                    onChange={(e) => setQuickLabel(e.target.value)}
                    placeholder={isRtl ? 'شرح فعالیت...' : 'What are you working on?'}
                    className="h-8 flex-1 min-w-[120px] max-w-[260px] bg-[#070709] border border-white/[0.09] px-2.5 text-xs text-white placeholder-[#5e5d68]"
                  />
                )}

                {lastEarnedToast && (
                  <span className="text-emerald-400 font-mono text-[11px] inline-flex items-center gap-1 truncate">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lastEarnedToast}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {activePresence.length > 0 && (
                  <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-[#9694a2] font-mono tabular-nums">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {activePresence.length} {isRtl ? 'نفر فعال' : 'active'}
                    </span>
                  </span>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStart}
                  className="ws-btn-primary h-8 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{isRtl ? 'شروع تایمر' : 'Start Timer'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
