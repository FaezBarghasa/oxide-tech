import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  Gauge,
  AlertTriangle,
  CalendarClock,
  Sliders,
  ArrowRightLeft,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { MrpSimulationResult, WorkstationCapacity } from '../../types/auth';

interface MrpPlannerViewProps {
  lang: 'fa' | 'en';
}

interface MrpPlanResponse {
  kits: Array<{
    id: string;
    code: string;
    nameFa: string;
    nameEn: string;
    subAssemblyStock: number;
    monthlyBufferTarget: number;
  }>;
  stations: WorkstationCapacity[];
}

export const MrpPlannerView: React.FC<MrpPlannerViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [plan, setPlan] = useState<MrpPlanResponse>({ kits: [], stations: [] });
  const [simKitId, setSimKitId] = useState('kit-laminar-01');
  const [simQty, setSimQty] = useState(120);
  const [simCustom, setSimCustom] = useState(false);
  const [simResult, setSimResult] = useState<MrpSimulationResult | null>(null);
  const [running, setRunning] = useState(false);

  const loadPlan = useCallback(async () => {
    const res = await apiRequest<MrpPlanResponse>('/api/mrp/plan', { method: 'GET' });
    if (res.ok && res.data) {
      setPlan(res.data);
      if (res.data.kits.length > 0 && !res.data.kits.some((k) => k.id === simKitId)) {
        setSimKitId(res.data.kits[0].id);
      }
    }
  }, [apiRequest, simKitId]);

  useEffect(() => {
    void loadPlan();
  }, [loadPlan]);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    const res = await apiRequest<MrpSimulationResult>('/api/mrp/simulate', {
      method: 'POST',
      body: JSON.stringify({
        kitId: simKitId,
        orderQty: simQty,
        isCustomBoard: simCustom,
      }),
    });
    setRunning(false);
    if (res.ok && res.data) {
      setSimResult(res.data);
    }
  };

  const activeStations = simResult ? simResult.projectedStations : plan.stations;

  return (
    <div className="space-y-6 pb-20">
      {/* Workstation Capacity Load Bars (Fatemeh, Marjan, Karen) */}
      <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="w-5 h-5 text-[#ff7f41]" />
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl
                ? 'ظرفیت ایستگاه‌های کارگاه (فاطمه، مرجان، کارن — شیفت ۴۴ ساعته)'
                : 'Shop-Floor Workstation Capacity Load (44h/wk Standard Shift)'}
            </h2>
          </div>
          {simResult && (
            <span className="font-mono text-[11px] px-2.5 py-0.5 rounded-xs bg-[#c1552c]/25 text-[#ff7f41]">
              SIMULATED WITH +{simResult.toManufacture} MTO BOARDS
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeStations.map((st) => (
            <div
              key={st.station}
              className={`p-4 rounded-sm bg-[#080a0f] border space-y-2 ${
                st.bottleneck ? 'border-red-500/50' : 'border-white/8'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <div>
                  <span className="font-mono font-bold text-[#ff7f41]">{st.station}</span>
                  <span className="text-[#8f7e74] ms-2">{st.operators}</span>
                </div>
                <span
                  className={`font-mono font-bold ${
                    st.bottleneck
                      ? 'text-red-400'
                      : st.loadPct > 75
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {st.loadPct}%
                </span>
              </div>

              <div className="w-full h-2.5 bg-[#121622] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    st.bottleneck
                      ? 'bg-red-500'
                      : st.loadPct > 75
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, st.loadPct)}%` }}
                />
              </div>

              <div className="flex items-center justify-between font-mono text-[11px] text-[#8f7e74]">
                <span>Queue: {st.queuedUnits} units · {st.cycleTimeSec}s/unit</span>
                {st.bottleneck && (
                  <span className="text-red-400 font-bold inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> BOTTLENECK (&gt;95%)
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive "What-If" Delivery Date Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSimulate}
          className="lg:col-span-5 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[#ff7f41]" />
            <h3 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'شبیه‌ساز هوشمند تحویل سفارش (What-If MRP)' : 'Interactive "What-If" Delivery Date Simulator'}
            </h3>
          </div>
          <p className="text-xs text-[#8f7e74] leading-relaxed">
            {isRtl
              ? 'قبل از تعهد تاریخ تحویل به مشتری VIP (مثلاً ۱۴۰ برد تشکر)، انفجار BOM با ضریب ضایعات، گلوگاه کارگاه و تاریخ دقیق تحویل را شبیه‌سازی کنید.'
              : 'Simulate scrap-inflated BOM explosion, substitute stock, and bottleneck impact before committing a delivery date to a VIP OEM.'}
          </p>

          <div>
            <label className="block text-[11px] text-[#c8bcb4] mb-1">
              {isRtl ? 'کیت درخواستی' : 'Target Hardware Kit'}
            </label>
            <select
              value={simKitId}
              onChange={(e) => setSimKitId(e.target.value)}
              className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
            >
              {plan.kits.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.code} — {isRtl ? k.nameFa : k.nameEn} (Buffer: {k.subAssemblyStock})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">
                {isRtl ? 'تیراژ فرضی سفارش' : 'Hypothetical Order Qty'}
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={simQty}
                onChange={(e) => setSimQty(Math.max(1, Number(e.target.value) || 1))}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#c8bcb4] pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={simCustom}
                onChange={(e) => setSimCustom(e.target.checked)}
                className="accent-[#c1552c]"
              />
              <span>{isRtl ? 'برد سفارشی (بدون بافر)' : 'Custom Board (Bypass Buffer)'}</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={running}
            className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] disabled:opacity-50 text-white text-xs font-bold rounded-sm cursor-pointer"
          >
            {running
              ? isRtl
                ? 'در حال انفجار BOM...'
                : 'Running MRP Explosion...'
              : isRtl
              ? 'اجرای شبیه‌سازی ظرفیت و تاریخ تحویل'
              : 'Simulate BOM Shortages & Delivery Date'}
          </button>
        </form>

        {/* Simulation Output */}
        <div className="lg:col-span-7 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
          {!simResult ? (
            <div className="py-12 text-center space-y-2 text-xs text-[#8f7e74]">
              <Cpu className="w-8 h-8 text-[#ff7f41]/50 mx-auto" />
              <div>
                {isRtl
                  ? 'یک سفارش فرضی (مثلاً ۱۲۰ برد) وارد کنید و شبیه‌سازی MRP را اجرا کنید.'
                  : 'Configure a hypothetical order (e.g. 120 Laminar kits) and run the MRP simulator.'}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-sm bg-[#080a0f] border border-white/8">
                  <div className="text-[10px] text-[#8f7e74]">{isRtl ? 'حالت تولید' : 'Production Mode'}</div>
                  <div className="font-mono text-sm font-bold text-[#ff7f41] mt-1">{simResult.mode}</div>
                  <div className="font-mono text-[10px] text-[#c8bcb4]">
                    Buffer: {simResult.coveredByBuffer} · MTO: {simResult.toManufacture}
                  </div>
                </div>
                <div className="p-3 rounded-sm bg-[#080a0f] border border-emerald-500/30 sm:col-span-2">
                  <div className="text-[10px] text-[#8f7e74] flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{isRtl ? 'تاریخ واقعی پیشنهادی تحویل' : 'Committed Delivery Estimate'}</span>
                  </div>
                  <div className="font-mono text-lg font-bold text-emerald-400 mt-0.5">
                    {new Date(simResult.estimatedDeliveryDate).toLocaleDateString()} ({simResult.estimatedCompletionDays}{' '}
                    {isRtl ? 'روز کاری' : 'days'})
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#c8bcb4]">
                  {isRtl ? 'انفجار BOM و کسری قطعات (با ضریب ضایعات):' : 'Scrap-Inflated BOM Explosion & Net Shortages:'}
                </div>
                {simResult.shortages.length === 0 ? (
                  <div className="text-xs text-emerald-400">
                    {isRtl ? 'تمام سفارش از بافر نیمه‌ساخته تامین می‌شود.' : '100% covered by Sub-Assembly buffer — zero raw component cascade.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#121521] text-[#8f7e74]">
                        <tr>
                          <th className="py-2 px-3 text-start">Part</th>
                          <th className="py-2 px-3 text-start">Gross Need</th>
                          <th className="py-2 px-3 text-start">Available</th>
                          <th className="py-2 px-3 text-start">Shortage / Pack PO</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6 font-mono">
                        {simResult.shortages.map((sh) => (
                          <tr key={sh.partCode}>
                            <td className="py-2 px-3 text-[#fbfbfb] font-bold">{sh.partCode}</td>
                            <td className="py-2 px-3 text-[#c8bcb4]">{sh.grossQty}</td>
                            <td className="py-2 px-3 text-emerald-400">{sh.availableQty}</td>
                            <td className="py-2 px-3">
                              {sh.shortageQty > 0 ? (
                                <div className="space-y-0.5">
                                  <span className="text-red-400 font-bold">
                                    -{sh.shortageQty} (PO: {sh.suggestedPackPo})
                                  </span>
                                  {sh.substitutePartCode && (
                                    <div className="text-[10px] text-emerald-300 flex items-center gap-1">
                                      <ArrowRightLeft className="w-3 h-3" />
                                      Sub: {sh.substitutePartCode} ({sh.substituteStock ?? 0})
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-emerald-400">OK</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
