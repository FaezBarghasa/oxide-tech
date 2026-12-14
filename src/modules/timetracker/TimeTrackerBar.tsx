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
    <div className="fixed bottom-0 inset-x-0 z-40 bg-[#0b0d15]/95 backdrop-blur-xl border-t border-[#ff7f41]/35 px-3 sm:px-6 py-2.5 shadow-[0_-8px_32px_rgba(0,0,0,0.6)]">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5 text-xs">
        {activeOwn ? (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="font-mono text-base sm:text-lg font-bold text-[#ff7f41] tabular-nums dir-ltr">
                {formatHms(elapsedSec)}
              </span>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded-xs bg-[#c1552c]/25 text-[#ff7f41] shrink-0">
                {activeOwn.category}
              </span>
              <span className="text-[#fbfbfb] font-semibold truncate max-w-[180px] sm:max-w-[320px]">
                {activeOwn.label}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {activeOwn.category === 'PRODUCTION' && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-[#8f7e74] hidden sm:inline">
                    {isRtl ? 'تعداد:' : 'Qty:'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={250}
                    value={completedQty}
                    onChange={(e) => setCompletedQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-16 bg-[#06070b] border border-white/15 rounded-xs px-2 py-1 text-xs font-mono text-white"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleStop}
                className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{isRtl ? 'توقف و ثبت' : 'Stop & Log'}</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
              <Clock className="w-4 h-4 text-[#ff7f41] shrink-0" />
              <select
                value={quickCategory}
                onChange={(e) => setQuickCategory(e.target.value as TimeCategory)}
                className="bg-[#121622] border border-white/12 rounded-xs px-2 py-1 text-[11px] font-mono text-[#fbfbfb]"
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
                  className="bg-[#121622] border border-white/12 rounded-xs px-2 py-1 text-[11px] text-[#fbfbfb] max-w-[240px]"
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
                  className="flex-1 min-w-[140px] max-w-[260px] bg-[#06070b] border border-white/12 rounded-xs px-2.5 py-1 text-xs text-white"
                />
              )}

              {lastEarnedToast && (
                <span className="text-emerald-400 font-mono text-[11px] inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {lastEarnedToast}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {activePresence.length > 0 && (
                <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-xs">
                  <Users className="w-3.5 h-3.5" />
                  {activePresence.length} {isRtl ? 'نفر فعال' : 'LIVE NOW'}
                </span>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleStart}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{isRtl ? 'شروع تایمر' : 'Start Timer'}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
