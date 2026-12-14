import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  Check,
  X,
  Sliders,
  AlertTriangle,
  ShieldCheck,
  Users,
  DollarSign,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import UserManagementView from '../../components/portal/UserManagementView';
import RoleMatrixView from '../../components/portal/RoleMatrixView';
import { getRouteForRole } from '../../lib/rbac';
import type {
  AppRoute,
  HistoricalBoardCost,
  IndustrialKit,
  MonthlyScrapMetric,
  PriceProposal,
  ProductionOrderRecord,
  RmaRepairRecord,
  UserRole,
  WorkerPerformanceRecord,
} from '../../types/auth';

interface ExecutiveViewProps {
  lang: 'fa' | 'en';
  activeTab: string;
  onNavigateRoute: (route: AppRoute) => void;
}

interface ExecutiveAnalyticsResponse {
  priceProposals: PriceProposal[];
  kits: IndustrialKit[];
  historicalCosts: HistoricalBoardCost[];
  scrapMetrics: MonthlyScrapMetric[];
  rmaRepairs: RmaRepairRecord[];
  workerPerformance: WorkerPerformanceRecord[];
  productionOrders: ProductionOrderRecord[];
}

export const ExecutiveView: React.FC<ExecutiveViewProps> = ({
  lang,
  activeTab,
  onNavigateRoute,
}) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [data, setData] = useState<ExecutiveAnalyticsResponse>({
    priceProposals: [],
    kits: [],
    historicalCosts: [],
    scrapMetrics: [],
    rmaRepairs: [],
    workerPerformance: [],
    productionOrders: [],
  });
  const [loading, setLoading] = useState(true);
  const [marginDrafts, setMarginDrafts] = useState<Record<string, number>>({});
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadExecutive = useCallback(async () => {
    const res = await apiRequest<ExecutiveAnalyticsResponse>('/api/executive/analytics', {
      method: 'GET',
    });
    if (res.ok && res.data) {
      setData(res.data);
      const drafts: Record<string, number> = {};
      res.data.kits.forEach((k) => {
        drafts[k.id] = k.crcMarginPct ?? 30;
      });
      setMarginDrafts(drafts);
    }
    setLoading(false);
  }, [apiRequest]);

  useEffect(() => {
    void loadExecutive();
  }, [loadExecutive]);

  const handleApproveProposal = async (id: string) => {
    setActionNotice(null);
    const res = await apiRequest(`/api/executive/proposals/${id}/approve`, { method: 'POST' });
    if (res.ok) {
      setActionNotice(
        isRtl
          ? `پیشنهاد قیمت ${id} با بافر تورم +۱۵٪ CRC در یک لمس تایید و روی کاتالوگ اعمال شد.`
          : `1-Tap approved ${id}: CRC +15% price pushed live to kit catalog.`
      );
      await loadExecutive();
    }
  };

  const handleRejectProposal = async (id: string) => {
    const res = await apiRequest(`/api/executive/proposals/${id}/reject`, { method: 'POST' });
    if (res.ok) await loadExecutive();
  };

  const handleSaveKitMargin = async (kitId: string) => {
    setActionNotice(null);
    const marginPct = marginDrafts[kitId] ?? 30;
    const res = await apiRequest<{ ok: boolean; approvedPriceToman: number }>(
      `/api/executive/kits/${kitId}/pricing`,
      {
        method: 'PATCH',
        body: JSON.stringify({ marginPct }),
      }
    );
    if (res.ok && res.data) {
      setActionNotice(
        isRtl
          ? `حاشیه سود دستی کیت ذخیره شد -> قیمت تاییدشده: ${res.data.approvedPriceToman.toLocaleString()} تومان`
          : `Saved custom margin (${marginPct}%) -> Live price: ${res.data.approvedPriceToman.toLocaleString()} Toman`
      );
      await loadExecutive();
    }
  };

  const totalBufferStock = data.kits.reduce((acc, k) => acc + k.subAssemblyStock, 0);
  const totalBufferTarget = data.kits.reduce((acc, k) => acc + k.monthlyBufferTarget, 0) || 400;
  const totalVipDemand = data.productionOrders.reduce((acc, o) => acc + o.qty, 0);
  const bufferHealthPct = Math.round((totalBufferStock / totalBufferTarget) * 100);

  const totalRmaRevenue = data.rmaRepairs.reduce((acc, r) => acc + r.revenueToman, 0);
  const totalRmaRework = data.rmaRepairs.reduce((acc, r) => acc + r.reworkCostToman, 0);
  const netRmaProfit = totalRmaRevenue - totalRmaRework;

  const pendingProposals = data.priceProposals.filter((p) => p.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Executive Header Strip */}
      <div className="p-3.5 rounded-sm bg-[#0d1018] border border-[#ff7f41]/40 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#fbfbfb]">
          <ShieldCheck className="w-4 h-4 text-[#ff7f41] shrink-0" />
          <span className="font-semibold">
            {isRtl
              ? 'مرکز فرماندهی اجرایی فاتح برق‌آسا — قیمت‌گذاری CRC +۱۵٪ و تحلیل کارخانه (۱۴۰۰–۱۴۰۵)'
              : 'Fateh Executive Command Center — CRC +15% Pricing Engine & 1400–1405 Analytics'}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#ff7f41]">
          {loading ? 'LOADING...' : `${pendingProposals.length} PENDING CRC PROPOSALS`}
        </span>
      </div>

      {actionNotice && (
        <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs">
          {actionNotice}
        </div>
      )}

      {/* TAB 1: Fateh Mobile Executive Analytics Suite */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Top Mobile-First KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 100-Board Buffer Health Gauge */}
            <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-2">
              <div className="text-[11px] text-[#8f7e74]">
                {isRtl ? 'سلامت بافر ۱۰۰ بردی در برابر تقاضای VIP' : '100-Board Buffer Health vs VIP Demand'}
              </div>
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-2xl font-bold text-[#ff7f41] tabular-nums">
                  {bufferHealthPct}%
                </span>
                <span className="font-mono text-xs text-[#c8bcb4]">
                  {totalBufferStock}/{totalBufferTarget} vs {totalVipDemand} ord
                </span>
              </div>
              <div className="w-full h-2 bg-[#06070b] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#c1552c] to-emerald-400"
                  style={{ width: `${Math.min(100, bufferHealthPct)}%` }}
                />
              </div>
            </div>

            {/* RMA Repair Revenue vs Rework */}
            <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-1">
              <div className="text-[11px] text-[#8f7e74]">
                {isRtl ? 'خالص درآمد تعمیرات RMA (منهای دوباره‌کاری)' : 'Net RMA Repair Revenue vs Rework'}
              </div>
              <div
                className={`font-mono text-2xl font-bold tabular-nums ${
                  netRmaProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {netRmaProfit.toLocaleString()} T
              </div>
              <div className="font-mono text-[11px] text-[#8f7e74]">
                +{totalRmaRevenue.toLocaleString()} / -{totalRmaRework.toLocaleString()} T
              </div>
            </div>

            {/* Latest Monthly Scrap Value (Toman & IRR) */}
            <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-1">
              <div className="text-[11px] text-[#8f7e74]">
                {isRtl ? 'ارزش ضایعات ماه جاری (تومان / ریال)' : 'Monthly Scrap Loss (Toman / IRR)'}
              </div>
              <div className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {(data.scrapMetrics[data.scrapMetrics.length - 1]?.scrapValueToman ?? 0).toLocaleString()} T
              </div>
              <div className="font-mono text-[11px] text-[#8f7e74]">
                {(data.scrapMetrics[data.scrapMetrics.length - 1]?.scrapValueIrr ?? 0).toLocaleString()} IRR
              </div>
            </div>

            {/* Pending CRC Inbox */}
            <div className="p-4 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-1">
              <div className="text-[11px] text-[#8f7e74]">
                {isRtl ? 'پیشنهادهای قیمت CRC +۱۵٪ در انتظار' : 'Pending CRC +15% Proposals'}
              </div>
              <div className="font-mono text-2xl font-bold text-[#ff7f41] tabular-nums">
                {pendingProposals.length}
              </div>
              <div className="text-[11px] text-[#c8bcb4]">
                {isRtl ? 'آماده تایید تک‌لمسی فاتح' : 'Ready for Fateh 1-tap approval'}
              </div>
            </div>
          </div>

          {/* Charts Grid: Historical Cost Curve (1400-1405) + Scrap Loss Monitor */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Historical Cost Curve (1400-1405) */}
            <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#ff7f41]" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                    {isRtl
                      ? 'منحنی تورم بهای تمام‌شده برد (۱۴۰۰ تا ۱۴۰۵)'
                      : 'Historical Board Cost Curve (1400–1405)'}
                  </h3>
                </div>
                <span className="font-mono text-[10px] text-[#8f7e74]">Toman (BOM + Labor)</span>
              </div>

              <div className="w-full h-[270px]" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.historicalCosts}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="year" stroke="#8f7e74" fontSize={11} />
                    <YAxis
                      stroke="#8f7e74"
                      fontSize={10}
                      tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}M`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0e1017',
                        borderColor: '#ff7f41',
                        fontSize: 11,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Area
                      type="monotone"
                      dataKey="semiconductorsToman"
                      name="Semiconductors (T)"
                      stackId="1"
                      stroke="#ff7f41"
                      fill="rgba(255,127,65,0.35)"
                    />
                    <Area
                      type="monotone"
                      dataKey="pcbBareToman"
                      name="Bare PCB (T)"
                      stackId="1"
                      stroke="#eab308"
                      fill="rgba(234,179,8,0.3)"
                    />
                    <Area
                      type="monotone"
                      dataKey="assemblyLaborToman"
                      name="Assembly Labor (T)"
                      stackId="1"
                      stroke="#38bdf8"
                      fill="rgba(56,189,248,0.28)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Scrap Loss Monitor (IRR & Tomans) */}
            <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                    {isRtl
                      ? 'پایشگر زیان ضایعات ماهانه (تومان و تعداد برد)'
                      : 'Monthly Scrap Loss Monitor (Toman & Scrapped Boards)'}
                  </h3>
                </div>
                <span className="font-mono text-[10px] text-[#8f7e74]">IRR = 10× Toman</span>
              </div>

              <div className="w-full h-[270px]" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.scrapMetrics}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="monthEn" stroke="#8f7e74" fontSize={11} />
                    <YAxis
                      yAxisId="left"
                      stroke="#ff7f41"
                      fontSize={10}
                      tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}M`}
                    />
                    <YAxis yAxisId="right" orientation="right" stroke="#38bdf8" fontSize={10} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0e1017',
                        borderColor: '#ff7f41',
                        fontSize: 11,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      yAxisId="left"
                      dataKey="scrapValueToman"
                      name="Scrap Value (Toman)"
                      fill="#c1552c"
                      radius={[3, 3, 0, 0]}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="scrappedBoards"
                      name="Scrapped Boards"
                      stroke="#38bdf8"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* RMA Revenue vs Rework Comparison + Buffer Stock Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-emerald-400" />
                <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'مقایسه درآمد تعمیرات RMA در برابر هزینه دوباره‌کاری' : 'RMA Repair Revenue vs. Internal Rework Cost'}
                </h3>
              </div>
              <div className="w-full h-[240px]" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.rmaRepairs}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="id" stroke="#8f7e74" fontSize={11} />
                    <YAxis
                      stroke="#8f7e74"
                      fontSize={10}
                      tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}M`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0e1017',
                        borderColor: '#10b981',
                        fontSize: 11,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="revenueToman" name="Customer Revenue (T)" fill="#10b981" />
                    <Bar dataKey="reworkCostToman" name="Rework Cost (T)" fill="#ef4444" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Team Performance & 3-Strike Quality Ledger (Karen, Fatemeh, Marjan) */}
            <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#ff7f41]" />
                <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                  {isRtl
                    ? 'عملکرد تیم کارگاه، مساعده‌ها و وضعیت کیفی ۳-اخطاره'
                    : 'Team Performance, Open Advances & 3-Strike Quality Ledger'}
                </h3>
              </div>

              <div className="space-y-3">
                {data.workerPerformance.map((w) => (
                  <div
                    key={w.workerId}
                    className="p-3.5 rounded-sm bg-[#080a0f] border border-white/8 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-bold text-sm text-[#fbfbfb]">
                          {isRtl ? w.nameFa : w.nameEn}
                        </span>
                        <span className="font-mono text-[11px] text-[#8f7e74] ms-2">
                          {w.pieceworkUnits} pcs
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-xs ${
                          w.strikes === 0
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : w.strikes < 2
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-red-500/15 text-red-300'
                        }`}
                      >
                        Strikes: {w.strikes} / 3
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                      <div className="text-emerald-400">
                        {isRtl ? 'کارمزد کسب‌شده:' : 'Piecework:'}{' '}
                        {w.pieceworkEarnedToman.toLocaleString()} T
                      </div>
                      <div className="text-amber-300 text-end">
                        {isRtl ? 'مساعده باز:' : 'Open Advance:'}{' '}
                        {w.openAdvanceToman.toLocaleString()} T
                      </div>
                    </div>
                    <div className="text-[11px] text-[#8f7e74]">{w.lastQaNote}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CRC +15% Inflation Buffer Inbox & Master Pricing Controls */}
      {activeTab === 'crc' && (
        <div className="space-y-6">
          {/* Proposals Inbox */}
          <div className="p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-4">
            <div className="flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-[#ff7f41]" />
              <div>
                <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl
                    ? 'صندوق پیشنهاد قیمت جایگزینی فعلی (CRC +۱۵٪ بافر تورم)'
                    : 'Current Replacement Cost (CRC) +15% Inflation Proposal Inbox'}
                </h2>
                <p className="text-xs text-[#8f7e74]">
                  {isRtl
                    ? 'با ثبت خرید گران‌تر قطعه توسط فائز یا منیب، سیستم بهای کیت‌های متاثر را با +۱۵٪ حاشیه احتیاط تورمی محاسبه کرده و اینجا قرار می‌دهد.'
                    : 'Auto-recalculated whenever Faez/Monib records a supplier component price increase (+15% CRC inflation buffer).'}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {data.priceProposals.map((prop) => (
                <div
                  key={prop.id}
                  className={`p-4 rounded-sm border flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs ${
                    prop.status === 'pending'
                      ? 'bg-[#121622] border-[#ff7f41]/45'
                      : 'bg-[#080a0f] border-white/8 opacity-75'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#ff7f41]">{prop.id}</span>
                      <span className="font-bold text-sm text-[#fbfbfb]">
                        {isRtl ? prop.kitNameFa : prop.kitNameEn}
                      </span>
                      <span className="font-mono text-[11px] text-amber-300">
                        Trigger: {prop.triggeredByPart}
                      </span>
                    </div>
                    <div className="font-mono text-[#c8bcb4] flex flex-wrap gap-4">
                      <span>Base: {prop.oldUnitCostToman.toLocaleString()} → {prop.newUnitCostToman.toLocaleString()} T</span>
                      <span className="text-amber-300">
                        CRC (+15%): {prop.crcCostWithBufferToman.toLocaleString()} T
                      </span>
                      <span className="text-emerald-400 font-bold">
                        Proposed Sale ({prop.marginPct}%): {prop.proposedPriceToman.toLocaleString()} T
                      </span>
                    </div>
                  </div>

                  {prop.status === 'pending' ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApproveProposal(prop.id)}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-sm inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>{isRtl ? 'تایید تک‌لمسی' : '1-Tap Approve'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectProposal(prop.id)}
                        className="px-3 py-2 bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 font-semibold rounded-sm inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        <span>{isRtl ? 'رد' : 'Reject'}</span>
                      </button>
                    </div>
                  ) : (
                    <span className="font-mono uppercase text-[11px] text-[#8f7e74]">
                      {prop.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Manual Margin Override per Kit */}
          <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
            <div className="flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[#ff7f41]" />
              <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                {isRtl ? 'تنظیم دستی حاشیه سود کیت‌ها (همراه با بافر +۱۵٪ CRC)' : 'Per-Kit Master CRC Margin Controls'}
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.kits.map((kit) => {
                const draftMargin = marginDrafts[kit.id] ?? kit.crcMarginPct ?? 30;
                const crcCost = Math.round((kit.baseCostToman ?? 0) * 1.15);
                const previewPrice = Math.round(crcCost * (1 + draftMargin / 100));

                return (
                  <div
                    key={kit.id}
                    className="p-4 rounded-sm bg-[#080a0f] border border-white/8 space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-bold text-sm text-[#fbfbfb]">
                          {isRtl ? kit.nameFa : kit.nameEn}
                        </div>
                        <div className="font-mono text-[11px] text-[#8f7e74]">
                          Base Cost: {(kit.baseCostToman ?? 0).toLocaleString()} T · CRC (+15%):{' '}
                          {crcCost.toLocaleString()} T
                        </div>
                      </div>
                      <span className="font-mono text-[#ff7f41] font-bold">
                        {kit.approvedPriceToman.toLocaleString()} T
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={draftMargin}
                        onChange={(e) =>
                          setMarginDrafts((prev) => ({
                            ...prev,
                            [kit.id]: Number(e.target.value),
                          }))
                        }
                        className="flex-1 accent-[#c1552c]"
                      />
                      <span className="font-mono font-bold text-white w-12 text-end">
                        {draftMargin}%
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSaveKitMargin(kit.id)}
                        className="px-3 py-1.5 bg-[#c1552c] hover:bg-[#d9531e] text-white font-semibold rounded-xs cursor-pointer"
                      >
                        {isRtl ? 'اعمال' : 'Apply'}
                      </button>
                    </div>
                    <div className="font-mono text-[11px] text-emerald-400">
                      Preview Sale Price: {previewPrice.toLocaleString()} Toman
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: User Directory & Biometrics */}
      {activeTab === 'users' && <UserManagementView lang={lang} />}

      {/* TAB 4: RBAC Matrix & Workspace Role Switcher */}
      {activeTab === 'roles' && (
        <RoleMatrixView
          lang={lang}
          onRoleSwitched={(role: UserRole) => onNavigateRoute(getRouteForRole(role))}
        />
      )}
    </div>
  );
};
