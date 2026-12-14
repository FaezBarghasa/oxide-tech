import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Flame,
  Archive,
  TrendingUp,
  Gauge,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import type { PartForecastRecord } from '../../types/auth';

interface PredictionsViewProps {
  lang: 'fa' | 'en';
}

interface PredictionsResponse {
  forecasts: PartForecastRecord[];
  bufferDepletion: Array<{
    kitId: string;
    code: string;
    nameFa: string;
    nameEn: string;
    subAssemblyStock: number;
    daysUntilBelow30: number;
    projectedDate: string;
  }>;
  deadStock: PartForecastRecord[];
  inflationAlerts: PartForecastRecord[];
}

const STATUS_STYLE: Record<PartForecastRecord['status'], string> = {
  RED: 'bg-red-500/15 text-red-300 border-red-500/45',
  AMBER: 'bg-amber-500/15 text-amber-300 border-amber-500/45',
  GREEN: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/45',
};

export const PredictionsView: React.FC<PredictionsViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [data, setData] = useState<PredictionsResponse>({
    forecasts: [],
    bufferDepletion: [],
    deadStock: [],
    inflationAlerts: [],
  });
  const [loading, setLoading] = useState(true);

  const loadPredictions = useCallback(async () => {
    const res = await apiRequest<PredictionsResponse>('/api/predictions/overview', {
      method: 'GET',
    });
    if (res.ok && res.data) {
      setData(res.data);
    }
    setLoading(false);
  }, [apiRequest]);

  useEffect(() => {
    void loadPredictions();
  }, [loadPredictions]);

  const redCount = data.forecasts.filter((f) => f.status === 'RED').length;
  const amberCount = data.forecasts.filter((f) => f.status === 'AMBER').length;
  const totalDeadCapitalIrr = data.deadStock.reduce((s, d) => s + d.lockedCapitalIrr, 0);

  return (
    <div className="space-y-6 pb-20">
      {/* Header Banner */}
      <div className="p-4 rounded-sm bg-[#0d1018] border border-[#ff7f41]/35 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-[#ff7f41] shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl
                ? 'مرکز پیش‌بینی انبار، نرخ مصرف وزن‌دار (Burn-Rate) و هشدار تورم قطعات'
                : 'Warehouse Burn-Rate Forecasting, Stock Runway Countdown & Inflation Radar'}
            </h2>
            <p className="text-xs text-[#8f7e74]">
              {isRtl
                ? 'محاسبه مصرف روزانه با وزن‌دهی نمایی (۵۰٪ سی‌روزه + ۳۰٪ شصت‌روزه + ۲۰٪ نودروزه) و پیشنهاد خرید مضرب بسته ۱۰۰-۵۰۰.'
                : 'Weighted burn B_daily = 0.5·u30 + 0.3·u60 + 0.2·u90, pack-aligned Iranian PO quantities, dead-stock >120d & >10%/mo inflation radar.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs">
          <span className="px-2.5 py-1 rounded-xs bg-red-500/15 text-red-300 font-bold">
            {redCount} RED
          </span>
          <span className="px-2.5 py-1 rounded-xs bg-amber-500/15 text-amber-300 font-bold">
            {amberCount} AMBER
          </span>
        </div>
      </div>

      {/* 100-Board Buffer Depletion Predictor */}
      <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3">
        <div className="flex items-center gap-2">
          <Gauge className="w-4 h-4 text-[#ff7f41]" />
          <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
            {isRtl
              ? 'پیش‌بینی تاریخ افت بافر ۱۰۰ بردی به زیر ۳۰ عدد (هشدار شروع تولید مجدد)'
              : '100-Board Sub-Assembly Buffer Depletion Predictor (<30 Unit Threshold)'}
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.bufferDepletion.map((b) => (
            <div
              key={b.kitId}
              className="p-3.5 rounded-sm bg-[#080a0f] border border-white/8 space-y-1 text-xs"
            >
              <div className="flex items-center justify-between font-mono">
                <span className="text-[#ff7f41] font-bold">{b.code}</span>
                <span className="text-emerald-400">{b.subAssemblyStock} pcs</span>
              </div>
              <div className="font-semibold text-[#fbfbfb] truncate">
                {isRtl ? b.nameFa : b.nameEn}
              </div>
              <div className="font-mono text-[11px] text-amber-300 pt-1">
                {b.daysUntilBelow30 <= 7 ? 'REFILL NOW' : `${b.daysUntilBelow30}d left`} ·{' '}
                {new Date(b.projectedDate).toLocaleDateString()}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Stock Runway Countdown & Pack-Aligned Reorder Table */}
      <div className="rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
        <div className="p-4 border-b border-white/8 flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
            {isRtl ? 'جدول روزهای باقی‌مانده موجودی (Stock Runway) و پیشنهاد خرید ۱۰۰-۵۰۰' : 'Component Stock Runway Countdown & Pack-Aligned Reorder Quantities'}
          </h3>
          {loading && <span className="font-mono text-xs text-[#8f7e74]">CALCULATING...</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#121521] text-[#8f7e74]">
              <tr>
                <th className="py-2.5 px-3 text-start">Status</th>
                <th className="py-2.5 px-3 text-start">Part / Supplier</th>
                <th className="py-2.5 px-3 text-start">Stock (+Transit)</th>
                <th className="py-2.5 px-3 text-start">Daily Burn</th>
                <th className="py-2.5 px-3 text-start">Runway vs Lead</th>
                <th className="py-2.5 px-3 text-end">Suggested Pack PO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {data.forecasts.map((f) => (
                <tr key={f.partCode} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 px-3">
                    <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-xs border ${STATUS_STYLE[f.status]}`}>
                      {f.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-mono font-bold text-[#fbfbfb]">{f.partCode}</div>
                    <div className="text-[11px] text-[#8f7e74]">
                      {f.supplierName} · {f.binLocation}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#c8bcb4]">
                    {f.stockQty} {f.inTransitQty > 0 && <span className="text-[#38bdf8]">(+{f.inTransitQty})</span>}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#c8bcb4]">
                    {f.dailyBurn}/d (+{f.scheduledBurn} sched)
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold">
                    <span className={f.status === 'RED' ? 'text-red-400' : f.status === 'AMBER' ? 'text-amber-300' : 'text-emerald-400'}>
                      {f.runwayDays >= 999 ? '999d' : `${f.runwayDays}d`}
                    </span>{' '}
                    <span className="text-[#8f7e74] font-normal">/ {f.leadTimeDays}d lead</span>
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono">
                    {f.suggestedOrderQty > 0 ? (
                      <div>
                        <span className="text-[#ff7f41] font-bold">{f.suggestedOrderQty} pcs</span>
                        <div className="text-[10px] text-[#8f7e74]">
                          {formatMoney(f.estimatedOrderIrr, 'TOMAN')}
                        </div>
                      </div>
                    ) : (
                      <span className="text-emerald-400">Sufficient</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Radar Cards: Dead Stock (>120d) & Component Inflation (>10%/mo) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-sm bg-[#0d0f16] border border-purple-500/30 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-purple-400" />
              <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
                {isRtl ? 'رادار سرمایه راکد انبار (بدون گردش > ۱۲۰ روز)' : 'Dead-Stock & Slow-Mover Radar (>120 Days Unmoved)'}
              </h3>
            </div>
            <span className="font-mono text-xs text-purple-300">
              {formatMoney(totalDeadCapitalIrr, 'TOMAN')}
            </span>
          </div>
          {data.deadStock.length === 0 ? (
            <div className="text-xs text-[#8f7e74]">
              {isRtl ? 'هیچ قطعه راکدی یافت نشد.' : 'Zero dead-stock items detected.'}
            </div>
          ) : (
            <div className="space-y-2">
              {data.deadStock.map((d) => (
                <div
                  key={d.partCode}
                  className="p-3 rounded-xs bg-[#080a0f] border border-white/8 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#fbfbfb]">{d.partCode}</div>
                    <div className="text-[11px] text-[#8f7e74]">
                      {d.comment} · {d.lastMovedDaysAgo} days idle
                    </div>
                  </div>
                  <div className="text-end font-mono">
                    <div className="text-purple-300 font-bold">{formatMoney(d.lockedCapitalIrr, 'TOMAN')}</div>
                    <div className="text-[10px] text-[#8f7e74]">{d.stockQty} pcs</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-sm bg-[#0d0f16] border border-red-500/35 space-y-3">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-red-400" />
            <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
              {isRtl ? 'هشدار پیش‌دستانه تورم قطعات (> ۱۰٪ رشد ماهانه)' : 'Component Inflation Early-Warning (>10%/mo)'}
            </h3>
          </div>
          {data.inflationAlerts.length === 0 ? (
            <div className="text-xs text-[#8f7e74]">
              {isRtl ? 'افزایش قیمت بالای ۱۰٪ ماهانه گزارش نشده است.' : 'No parts currently exceeding 10%/mo inflation.'}
            </div>
          ) : (
            <div className="space-y-2">
              {data.inflationAlerts.map((inf) => (
                <div
                  key={inf.partCode}
                  className="p-3 rounded-xs bg-[#080a0f] border border-red-500/25 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#fbfbfb]">{inf.partCode}</div>
                    <div className="text-[11px] text-[#8f7e74]">
                      {inf.comment} ({inf.supplierName})
                    </div>
                  </div>
                  <div className="text-end font-mono">
                    <div className="text-red-400 font-bold inline-flex items-center gap-1">
                      <TrendingUp className="w-3.5 h-3.5" />+{inf.monthlyPriceGrowthPct}% / mo
                    </div>
                    <div className="text-[10px] text-amber-300">
                      {isRtl ? 'پیشنهاد خرید ۵۰۰تایی پیش از گرانی' : 'Pre-buy 500-pack before hike'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
