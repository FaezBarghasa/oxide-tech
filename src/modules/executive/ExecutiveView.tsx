import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  ComposedChart,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  ScatterChart,
  Scatter,
  ZAxis,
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
  Download,
  Printer,
  History,
  Flame,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getRouteForRole } from '../../lib/rbac';
import { downloadCsvFile } from '../../lib/datasheet';
import { formatMoney } from '../../../packages/shared/oxideMath';

const UserManagementView = lazy(() => import('../../components/portal/UserManagementView'));
const RoleMatrixView = lazy(() => import('../../components/portal/RoleMatrixView'));
const TodoHubView = lazy(() =>
  import('../todos/TodoHubView').then((m) => ({ default: m.TodoHubView }))
);
const AccountingView = lazy(() =>
  import('../accounting/AccountingView').then((m) => ({ default: m.AccountingView }))
);
const PredictionsView = lazy(() =>
  import('../predictions/PredictionsView').then((m) => ({ default: m.PredictionsView }))
);
const DynamicPricingView = lazy(() =>
  import('../pricing/DynamicPricingView').then((m) => ({ default: m.DynamicPricingView }))
);
const CrmPipelineView = lazy(() =>
  import('../crm/CrmPipelineView').then((m) => ({ default: m.CrmPipelineView }))
);
const CmsStudioView = lazy(() =>
  import('../cms/CmsStudioView').then((m) => ({ default: m.CmsStudioView }))
);
const CommsLogisticsView = lazy(() =>
  import('../comms/CommsLogisticsView').then((m) => ({ default: m.CommsLogisticsView }))
);
const VendorCalibAttendanceView = lazy(() =>
  import('../vendor/VendorCalibAttendanceView').then((m) => ({
    default: m.VendorCalibAttendanceView,
  }))
);
const CopilotIotView = lazy(() =>
  import('../copilot/CopilotIotView').then((m) => ({ default: m.CopilotIotView }))
);
const SystemControlCenterView = lazy(() =>
  import('../settings/SystemControlCenterView').then((m) => ({
    default: m.SystemControlCenterView,
  }))
);
const ProductionMesView = lazy(() =>
  import('../production/ProductionMesView').then((m) => ({ default: m.ProductionMesView }))
);
const HardwareTelemetryPanel = lazy(() =>
  import('./HardwareTelemetryPanel').then((m) => ({ default: m.HardwareTelemetryPanel }))
);

const ExecutiveTabLoader: React.FC<{ isRtl: boolean }> = ({ isRtl }) => (
  <div className="p-8 rounded-sm bg-[#0d0f16] border border-white/10 text-center text-xs font-mono text-[#8f7e74] animate-pulse">
    {isRtl ? 'در حال بارگذاری زیرماژول مدیریتی...' : 'Loading executive module...'}
  </div>
);
import type {
  AppRoute,
  AuditLogEntry,
  HistoricalBoardCost,
  IndustrialKit,
  MonthlyScrapMetric,
  PartForecastRecord,
  PriceProposal,
  ProductionOrderRecord,
  QualityStrikeRecord,
  RmaRepairRecord,
  UserRole,
  WorkerPerformanceRecord,
} from '../../types/auth';

interface ExecutiveViewProps {
  lang: 'fa' | 'en';
  activeTab: string;
  onNavigateRoute: (route: AppRoute) => void;
  onTimerStarted?: () => void;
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

interface ExecutiveBiResponse {
  accounting: {
    statements: {
      totalRevenueIrr: number;
      totalExpenseIrr: number;
      netProfitIrr: number;
      totalAssetsIrr: number;
      totalLiabilitiesIrr: number;
      totalEquityIrr: number;
      balanced: boolean;
    };
  };
  predictions: {
    forecasts: PartForecastRecord[];
  };
  defectPareto: Array<{ cause: string; count: number; cumulativePct: number }>;
  oemScorecard: Array<{
    client: string;
    volume: number;
    netMarginPct: number;
    paidOnTimePct: number;
    rmaRevenueToman: number;
  }>;
  auditLogs: AuditLogEntry[];
  strikes: QualityStrikeRecord[];
  procurementMarginIrr?: number;
  crmFunnel?: Array<{ stage: string; count: number; boards: number }>;
  userStats?: {
    totalUsers: number;
    verifiedPhones: number;
    passkeyUsers: number;
    byRole: Array<{ role: string; count: number; verifiedPhones: number }>;
  };
}

const PLOT_COLORS = ['#ff7f41', '#10b981', '#38bdf8', '#eab308', '#a855f7', '#ef4444', '#c1552c'];

export const ExecutiveView: React.FC<ExecutiveViewProps> = ({
  lang,
  activeTab,
  onNavigateRoute,
  onTimerStarted,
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
  const [bi, setBi] = useState<ExecutiveBiResponse | null>(null);
  const [biSubView, setBiSubView] = useState<
    'pulse' | 'telemetry' | 'inflation' | 'pareto' | 'oem' | 'team' | 'runway' | 'custom'
  >('pulse');
  const [plotDataset, setPlotDataset] = useState<
    'costs' | 'scrap' | 'oem' | 'runway' | 'rma' | 'team' | 'users'
  >('costs');
  const [plotType, setPlotType] = useState<'bar' | 'line' | 'area' | 'pie'>('bar');
  const [loading, setLoading] = useState(true);
  const [marginDrafts, setMarginDrafts] = useState<Record<string, number>>({});
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadExecutive = useCallback(async () => {
    const [anRes, biRes] = await Promise.all([
      apiRequest<ExecutiveAnalyticsResponse>('/api/executive/analytics', { method: 'GET' }),
      apiRequest<ExecutiveBiResponse>('/api/executive/bi', { method: 'GET' }),
    ]);

    if (anRes.ok && anRes.data) {
      setData(anRes.data);
      const drafts: Record<string, number> = {};
      anRes.data.kits.forEach((k) => {
        drafts[k.id] = k.crcMarginPct ?? 30;
      });
      setMarginDrafts(drafts);
    }
    if (biRes.ok && biRes.data) {
      setBi(biRes.data);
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

  const handleExportBiCsv = () => {
    const headers = [
      'OEM_Client',
      'Order_Volume_Boards',
      'Net_Margin_Pct',
      'Paid_On_Time_Pct',
      'RMA_Revenue_Toman',
    ];
    const rows = (bi?.oemScorecard || []).map((o) => [
      o.client,
      o.volume,
      o.netMarginPct,
      o.paidOnTimePct,
      o.rmaRevenueToman,
    ]);
    downloadCsvFile(
      `oxide-executive-scorecard-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  };

  if (activeTab === 'todos') {
    return (
      <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
        <TodoHubView lang={lang} onTimerStarted={onTimerStarted} />
      </Suspense>
    );
  }

  if (activeTab === 'accounting') {
    return (
      <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
        <AccountingView lang={lang} />
      </Suspense>
    );
  }

  if (activeTab === 'predictions') {
    return (
      <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
        <PredictionsView lang={lang} />
      </Suspense>
    );
  }

  if (activeTab === 'mes') {
    return (
      <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
        <ProductionMesView lang={lang} />
      </Suspense>
    );
  }

  if (activeTab === 'telemetry') {
    return (
      <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
        <div className="space-y-6 pb-20">
          <HardwareTelemetryPanel lang={lang} />
        </div>
      </Suspense>
    );
  }

  const totalBufferStock = data.kits.reduce((acc, k) => acc + k.subAssemblyStock, 0);
  const totalBufferTarget = data.kits.reduce((acc, k) => acc + k.monthlyBufferTarget, 0) || 400;
  const totalVipDemand = data.productionOrders.reduce((acc, o) => acc + o.qty, 0);
  const bufferHealthPct = Math.round((totalBufferStock / totalBufferTarget) * 100);

  const totalRmaRevenue = data.rmaRepairs.reduce((acc, r) => acc + r.revenueToman, 0);
  const totalRmaRework = data.rmaRepairs.reduce((acc, r) => acc + r.reworkCostToman, 0);
  const netRmaProfit = totalRmaRevenue - totalRmaRework;
  const pendingProposals = data.priceProposals.filter((p) => p.status === 'pending');

  return (
    <div className="space-y-6 pb-20">
      {/* Executive Header Strip */}
      <div className="p-3.5 rounded-sm bg-[#0d1018] border border-[#ff7f41]/40 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#fbfbfb]">
          <ShieldCheck className="w-4 h-4 text-[#ff7f41] shrink-0" />
          <span className="font-semibold">
            {isRtl
              ? 'مرکز فرماندهی اجرایی فاتح برق‌آسا — هوش تجاری ۶-بُعدی، CRC +۱۵٪ و حسابرسی'
              : 'Fateh Executive Command Center — 6-View Visual BI Suite, CRC +15% & Audit Trail'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportBiCsv}
            className="px-2.5 py-1 bg-[#141824] hover:bg-[#1e2436] border border-white/15 text-[#fbfbfb] font-mono text-[11px] rounded-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#ff7f41]" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-2.5 py-1 bg-[#141824] hover:bg-[#1e2436] border border-white/15 text-[#fbfbfb] font-mono text-[11px] rounded-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isRtl ? 'چاپ گزارش' : 'Print PDF'}</span>
          </button>
          <span className="font-mono text-[11px] text-[#ff7f41] hidden sm:inline">
            {loading ? 'LOADING...' : `${pendingProposals.length} CRC PENDING`}
          </span>
        </div>
      </div>

      {actionNotice && (
        <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs">
          {actionNotice}
        </div>
      )}

      {/* TAB 1: Phase 9 — 6-View Executive Visual BI Suite */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Top Mobile-First KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-sm bg-[#0d0f16] border border-emerald-500/30 space-y-1">
              <div className="text-[11px] text-[#8f7e74]">
                {isRtl ? 'سود خالص تراز (حسابداری دوبل)' : 'Net Operating Profit (GL)'}
              </div>
              <div className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {formatMoney(bi?.accounting.statements.netProfitIrr ?? 0, 'TOMAN')}
              </div>
              <div className="font-mono text-[10px] text-[#8f7e74]">
                Rev: {formatMoney(bi?.accounting.statements.totalRevenueIrr ?? 0, 'TOMAN')}
              </div>
            </div>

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

            <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-1">
              <div className="text-[11px] text-[#8f7e74]">
                {isRtl ? 'خالص درآمد تعمیرات RMA' : 'Net Paid RMA Profit'}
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

            <div className="p-4 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-1">
              <div className="text-[11px] text-[#8f7e74]">
                {isRtl ? 'زیان ضایعات ماه جاری' : 'Current Month Scrap Loss'}
              </div>
              <div className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {(data.scrapMetrics[data.scrapMetrics.length - 1]?.scrapValueToman ?? 0).toLocaleString()} T
              </div>
              <div className="font-mono text-[10px] text-[#8f7e74]">
                {(data.scrapMetrics[data.scrapMetrics.length - 1]?.scrapValueIrr ?? 0).toLocaleString()} IRR
              </div>
            </div>
          </div>

          {/* Interactive BI & Live Hardware Telemetry Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'pulse', fa: '۱. نبض مالی، توان و دما', en: '1. Pulse & Live Telemetry' },
                { id: 'telemetry', fa: '۲. مانیتورینگ زنده توان و حرارت', en: '2. Live Power & Thermal' },
                { id: 'inflation', fa: '۳. آزمایشگاه تورم ۱۴۰۰–۱۴۰۵', en: '3. 1400–1405 Inflation Lab' },
                { id: 'pareto', fa: '۴. پارتو ضایعات و کیفیت', en: '4. Scrap & Defect Pareto' },
                { id: 'oem', fa: '۵. سودآوری مشتریان OEM', en: '5. OEM Profitability' },
                { id: 'team', fa: '۶. کارگاه و ۳-اخطاره', en: '6. Workshop & 3-Strike' },
                { id: 'runway', fa: '۷. نقشه حرارتی انبار', en: '7. Runway Heatmap' },
                { id: 'custom', fa: '۸. استودیو نمودار و پلات دلخواه ادمین', en: '8. Admin Custom Plot Studio' },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setBiSubView(v.id)}
                className={`px-3 py-1.5 rounded-xs text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  biSubView === v.id
                    ? 'bg-[#c1552c] text-white'
                    : 'bg-[#121622] text-[#c8bcb4] hover:text-white border border-white/8'
                }`}
              >
                {isRtl ? v.fa : v.en}
              </button>
            ))}
          </div>

          {/* Dedicated Focused Live Hardware Power & Thermal Telemetry View */}
          {biSubView === 'telemetry' && <HardwareTelemetryPanel lang={lang} />}

          {/* BI View 1: Live Hardware Power & Thermal + Financial & RMA Margin Pulse */}
          {biSubView === 'pulse' && (
            <div className="space-y-6">
              <HardwareTelemetryPanel lang={lang} />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
                <div className="flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-emerald-400" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                    {isRtl ? 'درآمد تعمیرات RMA در برابر هزینه دوباره‌کاری' : 'Paid RMA Revenue vs. Internal Rework Cost'}
                  </h3>
                </div>
                <div className="w-full h-[260px]" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.rmaRepairs}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                      <XAxis dataKey="id" stroke="#8f7e74" fontSize={11} />
                      <YAxis stroke="#8f7e74" fontSize={10} tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}M`} />
                      <Tooltip contentStyle={{ backgroundColor: '#0e1017', borderColor: '#10b981', fontSize: 11 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="revenueToman" name="Customer Revenue (T)" fill="#10b981" />
                      <Bar dataKey="reworkCostToman" name="Rework Cost (T)" fill="#ef4444" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                    {isRtl ? 'روند ماهانه ارزش ضایعات (تومان و تعداد برد)' : 'Monthly Scrap Loss Trend (Toman & Boards)'}
                  </h3>
                </div>
                <div className="w-full h-[260px]" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data.scrapMetrics}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                      <XAxis dataKey="monthEn" stroke="#8f7e74" fontSize={11} />
                      <YAxis yAxisId="left" stroke="#ff7f41" fontSize={10} tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}M`} />
                      <YAxis yAxisId="right" orientation="right" stroke="#38bdf8" fontSize={10} />
                      <Tooltip contentStyle={{ backgroundColor: '#0e1017', borderColor: '#ff7f41', fontSize: 11 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="left" dataKey="scrapValueToman" name="Scrap Value (T)" fill="#c1552c" radius={[3, 3, 0, 0]} />
                      <Line yAxisId="right" type="monotone" dataKey="scrappedBoards" name="Scrapped Boards" stroke="#38bdf8" strokeWidth={2} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
            </div>
          )}

          {/* BI View 2: 1400-1405 Historical Inflation Lab */}
          {biSubView === 'inflation' && (
            <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#ff7f41]" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                    {isRtl
                      ? 'آزمایشگاه تورم تاریخی بهای تمام‌شده برد (۱۴۰۰ تا ۱۴۰۵ — قطعات + PCB + مونتاژ)'
                      : '1400–1405 Historical Board Cost Inflation Lab (Semiconductors + Bare PCB + Labor)'}
                  </h3>
                </div>
                <span className="font-mono text-[10px] text-[#8f7e74]">Stacked Toman Curve</span>
              </div>
              <div className="w-full h-[320px]" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.historicalCosts}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="year" stroke="#8f7e74" fontSize={11} />
                    <YAxis stroke="#8f7e74" fontSize={10} tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}M`} />
                    <Tooltip contentStyle={{ backgroundColor: '#0e1017', borderColor: '#ff7f41', fontSize: 11 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Area type="monotone" dataKey="semiconductorsToman" name="Semiconductors (T)" stackId="1" stroke="#ff7f41" fill="rgba(255,127,65,0.35)" />
                    <Area type="monotone" dataKey="pcbBareToman" name="Bare PCB (T)" stackId="1" stroke="#eab308" fill="rgba(234,179,8,0.3)" />
                    <Area type="monotone" dataKey="assemblyLaborToman" name="Assembly Labor (T)" stackId="1" stroke="#38bdf8" fill="rgba(56,189,248,0.28)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* BI View 3: Defect Root-Cause Pareto */}
          {biSubView === 'pareto' && (
            <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'نمودار پارتو علل خرابی و ضایعات کارگاه (۸۰/۲۰)' : 'Shop-Floor Defect Root-Cause Pareto Chart'}
                </h3>
              </div>
              <div className="w-full h-[300px]" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={bi?.defectPareto || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="cause" stroke="#8f7e74" fontSize={11} />
                    <YAxis yAxisId="left" stroke="#ff7f41" fontSize={10} />
                    <YAxis yAxisId="right" orientation="right" domain={[0, 100]} stroke="#10b981" fontSize={10} tickFormatter={(v) => `${v}%`} />
                    <Tooltip contentStyle={{ backgroundColor: '#0e1017', borderColor: '#ff7f41', fontSize: 11 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="count" name="Incidents" fill="#c1552c" radius={[3, 3, 0, 0]} />
                    <Line yAxisId="right" type="monotone" dataKey="cumulativePct" name="Cumulative %" stroke="#10b981" strokeWidth={2} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* BI View 4: OEM Client Profitability Scorecard */}
          {biSubView === 'oem' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
                  {isRtl ? 'پراکندگی تیراژ سفارش در برابر حاشیه سود خالص OEM' : 'OEM Volume vs. Net Margin % Scatter'}
                </h3>
                <div className="w-full h-[270px]" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                      <XAxis type="number" dataKey="volume" name="Boards" stroke="#8f7e74" fontSize={10} />
                      <YAxis type="number" dataKey="netMarginPct" name="Net Margin %" stroke="#ff7f41" fontSize={10} />
                      <ZAxis type="number" dataKey="paidOnTimePct" range={[60, 260]} name="On-Time %" />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ backgroundColor: '#0e1017', borderColor: '#ff7f41', fontSize: 11 }} />
                      <Scatter name="VIP OEM Clients" data={bi?.oemScorecard || []} fill="#ff7f41" />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="lg:col-span-6 rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
                <div className="p-4 border-b border-white/8 text-sm font-bold text-[#fbfbfb]">
                  {isRtl ? 'کارت امتیاز مشتریان VIP (خوش‌حسابی و سود)' : 'OEM Profitability & Payment Reliability Scorecard'}
                </div>
                <table className="w-full text-xs">
                  <thead className="bg-[#121521] text-[#8f7e74]">
                    <tr>
                      <th className="py-2 px-3 text-start">OEM</th>
                      <th className="py-2 px-3 text-start">Vol</th>
                      <th className="py-2 px-3 text-start">Margin</th>
                      <th className="py-2 px-3 text-end">SLA On-Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6 font-mono">
                    {(bi?.oemScorecard || []).map((row) => (
                      <tr key={row.client}>
                        <td className="py-2 px-3 font-sans font-semibold text-[#fbfbfb]">{row.client}</td>
                        <td className="py-2 px-3 text-[#c8bcb4]">{row.volume}</td>
                        <td className="py-2 px-3 text-emerald-400">{row.netMarginPct}%</td>
                        <td className={`py-2 px-3 text-end font-bold ${row.paidOnTimePct >= 80 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {row.paidOnTimePct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BI View 5: Workshop Productivity & 3-Strike Ledger */}
          {biSubView === 'team' && (
            <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#ff7f41]" />
                <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                  {isRtl
                    ? 'عملکرد کارمزدی کارگاه، مساعده‌های باز و وضعیت کیفی ۳-اخطاره'
                    : 'Workshop Piecework Output, Open Cash Advances & 3-Strike Ledger'}
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {data.workerPerformance.map((w) => (
                  <div
                    key={w.workerId}
                    className="p-4 rounded-sm bg-[#080a0f] border border-white/8 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-[#fbfbfb]">
                        {isRtl ? w.nameFa : w.nameEn}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-xs ${
                          w.strikes === 0
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : w.strikes <= 3
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-red-500/15 text-red-300'
                        }`}
                      >
                        Strikes: {w.strikes} / 3
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-emerald-400">
                      Piecework ({w.pieceworkUnits} pcs): {w.pieceworkEarnedToman.toLocaleString()} T
                    </div>
                    <div className="font-mono text-[11px] text-amber-300">
                      Open Advance: {w.openAdvanceToman.toLocaleString()} T
                    </div>
                    <div className="text-[11px] text-[#8f7e74]">{w.lastQaNote}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* BI View 6: Warehouse Runway Heatmap */}
          {biSubView === 'runway' && (
            <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#ff7f41]" />
                <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'نقشه حرارتی روزهای باقی‌مانده موجودی انبار (Stock Runway Heatmap)' : 'Warehouse Stock Runway Heatmap (Red / Amber / Green)'}
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(bi?.predictions.forecasts || []).map((f) => (
                  <div
                    key={f.partCode}
                    className={`p-3.5 rounded-sm border text-xs space-y-1 ${
                      f.status === 'RED'
                        ? 'bg-red-500/12 border-red-500/45'
                        : f.status === 'AMBER'
                        ? 'bg-amber-500/12 border-amber-500/45'
                        : 'bg-emerald-500/10 border-emerald-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-bold text-[#fbfbfb]">{f.partCode}</span>
                      <span className="font-bold">
                        {f.runwayDays >= 999 ? '999d' : `${f.runwayDays}d`}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#c8bcb4] truncate">{f.comment}</div>
                    <div className="font-mono text-[10px] text-[#8f7e74]">
                      Stock: {f.stockQty} · Burn: {f.dailyBurn}/d
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* BI View 7: Admin Interactive Custom Plot & Diagram Studio */}
          {biSubView === 'custom' && (() => {
            const plotSeries: Array<{ name: string; value: number; secondary?: number }> = (() => {
              switch (plotDataset) {
                case 'costs':
                  return data.historicalCosts.map((c) => ({
                    name: c.year,
                    value: c.totalBoardCostToman,
                    secondary: c.semiconductorsToman,
                  }));
                case 'scrap':
                  return data.scrapMetrics.map((s) => ({
                    name: isRtl ? s.monthFa : s.monthEn,
                    value: s.scrapValueToman,
                    secondary: s.scrappedBoards,
                  }));
                case 'oem':
                  return (bi?.oemScorecard || []).map((o) => ({
                    name: o.client,
                    value: o.volume,
                    secondary: o.netMarginPct,
                  }));
                case 'runway':
                  return (bi?.predictions.forecasts || []).map((f) => ({
                    name: f.partCode,
                    value: Math.min(180, f.runwayDays),
                    secondary: f.stockQty,
                  }));
                case 'rma':
                  return data.rmaRepairs.map((r) => ({
                    name: r.id,
                    value: r.revenueToman,
                    secondary: r.reworkCostToman,
                  }));
                case 'team':
                  return data.workerPerformance.map((w) => ({
                    name: isRtl ? w.nameFa : w.nameEn,
                    value: w.pieceworkUnits,
                    secondary: Math.round(w.pieceworkEarnedToman / 1000000),
                  }));
                case 'users':
                  return (bi?.userStats?.byRole || []).map((u) => ({
                    name: u.role.toUpperCase(),
                    value: u.count,
                    secondary: u.verifiedPhones,
                  }));
              }
            })();

            const handleExportCustomCsv = () => {
              downloadCsvFile(
                `oxide-admin-plot-${plotDataset}-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Label', 'Primary_Value', 'Secondary_Value'],
                plotSeries.map((p) => [p.name, p.value, p.secondary ?? 0])
              );
            };

            return (
              <div className="space-y-4">
                <div className="p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-sm sm:text-base font-bold text-[#fbfbfb]">
                        {isRtl
                          ? 'استودیو ساخت نمودار و پلات دلخواه ادمین (هر داده با هر نوع نمودار)'
                          : 'Admin Custom Diagram & Plot Studio (Any Dataset × Any Chart Type)'}
                      </h3>
                      <p className="text-[11px] text-[#8f7e74] mt-0.5">
                        {isRtl
                          ? 'داده مورد نظر و نوع نمودار (میله‌ای، خطی، مساحتی یا دایره‌ای) را انتخاب کنید و خروجی CSV بگیرید.'
                          : 'Pick any live SQLite dataset and render it dynamically as a Bar, Line, Area, or Pie diagram.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportCustomCsv}
                      className="px-3 py-1.5 bg-[#141824] hover:bg-[#1e2436] border border-white/15 text-[#fbfbfb] font-mono text-[11px] rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#ff7f41]" />
                      <span>{isRtl ? 'خروجی CSV این پلات' : 'Export Plot CSV'}</span>
                    </button>
                  </div>

                  {/* Controls: Dataset Selector + Chart Type Selector */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                        {isRtl ? 'انتخاب مجموعه داده (Dataset)' : 'Select Live Dataset'}
                      </label>
                      <select
                        value={plotDataset}
                        onChange={(e) => setPlotDataset(e.target.value as typeof plotDataset)}
                        className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-[#fbfbfb] focus:outline-none"
                      >
                        <option value="costs">{isRtl ? 'بهای تمام‌شده برد ۱۴۰۰–۱۴۰۵ (تومان)' : '1400–1405 Historical Board Costs (Toman)'}</option>
                        <option value="scrap">{isRtl ? 'ضایعات ماهانه خط تولید' : 'Monthly Scrap Value & Boards'}</option>
                        <option value="oem">{isRtl ? 'تیراژ و حاشیه سود مشتریان OEM' : 'OEM Client Volume & Net Margin %'}</option>
                        <option value="runway">{isRtl ? 'روزهای باقی‌مانده موجودی انبار (Runway)' : 'Warehouse Stock Runway (Days)'}</option>
                        <option value="rma">{isRtl ? 'درآمد تعمیرات RMA در برابر هزینه' : 'Paid RMA Revenue vs Rework Cost'}</option>
                        <option value="team">{isRtl ? 'خروجی کارمزدی تیم کارگاه' : 'Workshop Piecework Output'}</option>
                        <option value="users">{isRtl ? 'توزیع کاربران بر اساس نقش و تایید پیامکی' : 'Users & SMS Verification by Role'}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                        {isRtl ? 'نوع نمودار (Diagram / Plot Type)' : 'Diagram / Plot Type'}
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'bar', fa: 'میله‌ای', en: 'Bar' },
                            { id: 'line', fa: 'خطی', en: 'Line' },
                            { id: 'area', fa: 'مساحتی', en: 'Area' },
                            { id: 'pie', fa: 'دایره‌ای', en: 'Pie' },
                          ] as const
                        ).map((ct) => (
                          <button
                            key={ct.id}
                            type="button"
                            onClick={() => setPlotType(ct.id)}
                            className={`py-2 rounded-xs text-xs font-bold cursor-pointer transition-colors ${
                              plotType === ct.id
                                ? 'bg-[#c1552c] text-white'
                                : 'bg-[#06070b] border border-white/12 text-[#c8bcb4] hover:text-white'
                            }`}
                          >
                            {isRtl ? ct.fa : ct.en}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Rendered Dynamic Recharts Plot */}
                  <div className="w-full h-[340px] pt-2" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      {plotType === 'bar' ? (
                        <BarChart data={plotSeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                          <XAxis dataKey="name" stroke="#8f7e74" fontSize={11} />
                          <YAxis stroke="#8f7e74" fontSize={10} />
                          <Tooltip contentStyle={{ backgroundColor: '#0e1017', borderColor: '#ff7f41', fontSize: 11 }} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Bar dataKey="value" name="Primary Metric" fill="#ff7f41" radius={[3, 3, 0, 0]} />
                          <Bar dataKey="secondary" name="Secondary Metric" fill="#10b981" radius={[3, 3, 0, 0]} />
                        </BarChart>
                      ) : plotType === 'line' ? (
                        <LineChart data={plotSeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                          <XAxis dataKey="name" stroke="#8f7e74" fontSize={11} />
                          <YAxis stroke="#8f7e74" fontSize={10} />
                          <Tooltip contentStyle={{ backgroundColor: '#0e1017', borderColor: '#ff7f41', fontSize: 11 }} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Line type="monotone" dataKey="value" name="Primary Metric" stroke="#ff7f41" strokeWidth={2.5} />
                          <Line type="monotone" dataKey="secondary" name="Secondary Metric" stroke="#38bdf8" strokeWidth={2} />
                        </LineChart>
                      ) : plotType === 'area' ? (
                        <AreaChart data={plotSeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                          <XAxis dataKey="name" stroke="#8f7e74" fontSize={11} />
                          <YAxis stroke="#8f7e74" fontSize={10} />
                          <Tooltip contentStyle={{ backgroundColor: '#0e1017', borderColor: '#ff7f41', fontSize: 11 }} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Area type="monotone" dataKey="value" name="Primary Metric" stroke="#ff7f41" fill="rgba(255,127,65,0.3)" />
                          <Area type="monotone" dataKey="secondary" name="Secondary Metric" stroke="#10b981" fill="rgba(16,185,129,0.2)" />
                        </AreaChart>
                      ) : (
                        <PieChart>
                          <Tooltip contentStyle={{ backgroundColor: '#0e1017', borderColor: '#ff7f41', fontSize: 11 }} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Pie
                            data={plotSeries}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={115}
                            paddingAngle={3}
                            label
                          >
                            {plotSeries.map((entry, idx) => (
                              <Cell key={entry.name} fill={PLOT_COLORS[idx % PLOT_COLORS.length]} />
                            ))}
                          </Pie>
                        </PieChart>
                      )}
                    </ResponsiveContainer>
                  </div>

                  {/* Quick Security, Identity, Procurement Margin & CRM Funnel Telemetry Cards for Admin */}
                  {bi?.userStats && (
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-3 border-t border-white/10 text-xs">
                      <div className="p-3 rounded-sm bg-[#080a0f] border border-white/8">
                        <div className="text-[#8f7e74]">{isRtl ? 'کل حساب‌های کاربری' : 'Provisioned Users'}</div>
                        <div className="font-mono text-xl font-bold text-[#fbfbfb] mt-0.5">{bi.userStats.totalUsers}</div>
                      </div>
                      <div className="p-3 rounded-sm bg-[#080a0f] border border-emerald-500/25">
                        <div className="text-[#8f7e74]">{isRtl ? 'موبایل تاییدشده (SMS)' : 'SMS-Verified Phones'}</div>
                        <div className="font-mono text-xl font-bold text-emerald-400 mt-0.5">
                          {bi.userStats.verifiedPhones} / {bi.userStats.totalUsers}
                        </div>
                      </div>
                      <div className="p-3 rounded-sm bg-[#080a0f] border border-sky-500/25">
                        <div className="text-[#8f7e74]">{isRtl ? 'کاربران اثر انگشت' : 'Biometric Passkeys'}</div>
                        <div className="font-mono text-xl font-bold text-sky-400 mt-0.5">{bi.userStats.passkeyUsers}</div>
                      </div>
                      <div className="p-3 rounded-sm bg-[#080a0f] border border-emerald-500/35">
                        <div className="text-[#8f7e74]">{isRtl ? 'سود خرید GL 4300' : 'GL 4300 Buy Margin'}</div>
                        <div className="font-mono text-base font-bold text-emerald-300 mt-1">
                          {formatMoney(bi.procurementMarginIrr ?? 0, 'TOMAN')}
                        </div>
                      </div>
                      <div className="p-3 rounded-sm bg-[#080a0f] border border-[#ff7f41]/35">
                        <div className="text-[#8f7e74]">{isRtl ? 'قیف CRM (برد/ماه)' : 'CRM Pipeline'}</div>
                        <div className="font-mono text-base font-bold text-[#ff7f41] mt-1">
                          {(bi.crmFunnel ?? []).reduce((s, r) => s + r.count, 0)} leads ·{' '}
                          {(bi.crmFunnel ?? []).reduce((s, r) => s + r.boards, 0)}/mo
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 1B: Phase 11 Dynamic Macro-Index Pricing & Asymmetric Rules */}
      {activeTab === 'pricing' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <DynamicPricingView lang={lang} />
        </Suspense>
      )}

      {/* TAB 1C: Phase 8 Industrial OEM CRM Pipeline */}
      {activeTab === 'crm' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <CrmPipelineView lang={lang} />
        </Suspense>
      )}

      {/* TAB 1D: Phase 7 Headless Bilingual CMS Studio */}
      {activeTab === 'cms' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <CmsStudioView lang={lang} />
        </Suspense>
      )}

      {/* TAB 2: CRC +15% Inflation Buffer Inbox & Master Pricing Controls */}
      {activeTab === 'crc' && (
        <div className="space-y-6">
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
      {activeTab === 'users' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <UserManagementView lang={lang} />
        </Suspense>
      )}

      {/* TAB 4: RBAC Matrix & Workspace Role Switcher */}
      {activeTab === 'roles' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <RoleMatrixView
            lang={lang}
            onRoleSwitched={(role: UserRole) => onNavigateRoute(getRouteForRole(role))}
          />
        </Suspense>
      )}

      {/* Phase 15-18 Executive Command Views */}
      {activeTab === 'copilot' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <CopilotIotView lang={lang} />
        </Suspense>
      )}
      {activeTab === 'logistics' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <CommsLogisticsView lang={lang} />
        </Suspense>
      )}
      {activeTab === 'vendor' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <VendorCalibAttendanceView lang={lang} />
        </Suspense>
      )}
      {activeTab === 'settings' && (
        <Suspense fallback={<ExecutiveTabLoader isRtl={isRtl} />}>
          <SystemControlCenterView lang={lang} />
        </Suspense>
      )}

      {/* TAB 5: Phase 10 Immutable Audit Trail */}
      {activeTab === 'audit' && (
        <div className="rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
          <div className="p-4 border-b border-white/8 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#ff7f41]" />
              <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                {isRtl ? 'گزارش ممیزی و امنیت تغییرناپذیر (Immutable Audit Trail)' : 'Immutable Security & ERP Audit Trail'}
              </h3>
            </div>
            <span className="font-mono text-[11px] text-[#8f7e74]">
              {(bi?.auditLogs || []).length} events
            </span>
          </div>
          <div className="divide-y divide-white/6 max-h-[540px] overflow-y-auto">
            {(bi?.auditLogs || []).map((log) => (
              <div
                key={log.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-white/[0.02]"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs uppercase font-bold ${
                        log.severity === 'critical'
                          ? 'bg-red-500/20 text-red-300'
                          : log.severity === 'warning'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-white/8 text-[#c8bcb4]'
                      }`}
                    >
                      {log.severity}
                    </span>
                    <span className="font-semibold text-[#fbfbfb]">{log.actorName}</span>
                    <span className="font-mono text-[10px] text-[#8f7e74]">({log.actorRole})</span>
                  </div>
                  <div className="text-[#c8bcb4]">{isRtl ? log.actionFa : log.actionEn}</div>
                </div>
                <div className="text-end font-mono text-[10px] text-[#8f7e74]">
                  <div>{log.target}</div>
                  <div>{new Date(log.timestamp).toLocaleString()}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
