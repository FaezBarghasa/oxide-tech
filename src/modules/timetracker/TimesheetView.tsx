import React, { useState, useEffect, useCallback } from 'react';
import { Clock, Users, DollarSign, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import type { ActiveTimerPresence, TimeEntryRecord } from '../../types/auth';

interface TimesheetViewProps {
  lang: 'fa' | 'en';
}

interface TrackerOverviewResponse {
  entries: TimeEntryRecord[];
  activeOwn: ActiveTimerPresence | null;
  activePresence: ActiveTimerPresence[];
}

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export const TimesheetView: React.FC<TimesheetViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();
  const [data, setData] = useState<TrackerOverviewResponse>({
    entries: [],
    activeOwn: null,
    activePresence: [],
  });
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    const res = await apiRequest<TrackerOverviewResponse>('/api/timetracker/overview', {
      method: 'GET',
    });
    if (res.ok && res.data) {
      setData(res.data);
    }
    setLoading(false);
  }, [apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totalSec = data.entries.reduce((sum, e) => sum + (e.durationSec || 0), 0);
  const totalEarnedIrr = data.entries.reduce((sum, e) => sum + (e.earnedWageIrr || 0), 0);
  const totalUnits = data.entries.reduce((sum, e) => sum + (e.completedQty || 0), 0);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
          <div className="text-[11px] text-[#8f7e74]">
            {isRtl ? 'کل زمان ثبت‌شده اخیر' : 'Logged Time (Recent Sessions)'}
          </div>
          <div className="font-mono text-2xl font-bold text-[#ff7f41] mt-1 tabular-nums dir-ltr">
            {formatDuration(totalSec)}
          </div>
        </div>

        <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
          <div className="text-[11px] text-[#8f7e74]">
            {isRtl ? 'تعداد برد/قطعه تکمیل‌شده' : 'Completed Production Units'}
          </div>
          <div className="font-mono text-2xl font-bold text-[#fbfbfb] mt-1 tabular-nums">
            {totalUnits} pcs
          </div>
        </div>

        <div className="p-4 rounded-sm bg-[#0d0f16] border border-emerald-500/30">
          <div className="text-[11px] text-[#8f7e74] flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isRtl ? 'کارمزد تولیدی ثبت‌شده' : 'Accrued Piecework Wages'}</span>
          </div>
          <div className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {formatMoney(totalEarnedIrr, 'TOMAN')}
          </div>
        </div>
      </div>

      {/* Live Team Presence (Visible to Faez, Monib, Fateh) */}
      {data.activePresence.length > 0 && (
        <div className="p-5 rounded-sm bg-[#0d0f16] border border-emerald-500/35 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
                {isRtl ? 'حضور زنده تیم کارگاه و مهندسی (Live Presence)' : 'Live Shop-Floor & Engineering Presence'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="px-2.5 py-1 bg-[#141824] border border-white/10 text-[11px] text-[#c8bcb4] rounded-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{isRtl ? 'بروزرسانی' : 'Refresh'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {data.activePresence.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-sm bg-[#080a0f] border border-emerald-500/25 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#fbfbfb] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="truncate">{p.userName}</span>
                  </div>
                  <div className="text-[11px] text-[#8f7e74] truncate mt-0.5">{p.label}</div>
                </div>
                <span className="font-mono text-[10px] px-2 py-0.5 rounded-xs bg-white/8 text-[#ff7f41] shrink-0">
                  {p.category}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detailed Timesheet Table */}
      <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#ff7f41]" />
            <h3 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'تایم‌شیت ۵-گانه (تولید، R&D، تعمیرات RMA، اداری و کارها)' : 'Unified 5-Category Timesheet Ledger'}
            </h3>
          </div>
          {loading && <span className="font-mono text-xs text-[#8f7e74]">SYNC...</span>}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#121521] text-[#8f7e74]">
              <tr>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'دسته' : 'Category'}</th>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'شرح / عملیات' : 'Activity / Op Code'}</th>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'مدت زمان' : 'Duration'}</th>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'تیراژ' : 'Units'}</th>
                <th className="py-2.5 px-3 text-end">{isRtl ? 'کارمزد (تومان)' : 'Piecework Wage'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {data.entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[#ff7f41]">
                    {entry.category}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-[#fbfbfb]">{entry.label}</div>
                    {entry.operationCode && (
                      <div className="font-mono text-[10px] text-[#8f7e74]">{entry.operationCode}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#c8bcb4] tabular-nums dir-ltr">
                    {entry.endedAt ? formatDuration(entry.durationSec) : 'RUNNING...'}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#fbfbfb]">
                    {entry.completedQty > 0 ? `${entry.completedQty} pcs` : '—'}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-end text-emerald-400">
                    {entry.earnedWageIrr > 0 ? formatMoney(entry.earnedWageIrr, 'TOMAN') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
