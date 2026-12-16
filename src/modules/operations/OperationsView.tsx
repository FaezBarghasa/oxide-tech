import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import {
  Cpu,
  PackageCheck,
  AlertTriangle,
  ShoppingCart,
  Wrench,
  FileText,
  CheckCircle2,
  Lock,
  ArrowRightLeft,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../lib/rbac';

const AltiumImporter = lazy(() =>
  import('./AltiumImporter').then((m) => ({ default: m.AltiumImporter }))
);
const TodoHubView = lazy(() =>
  import('../todos/TodoHubView').then((m) => ({ default: m.TodoHubView }))
);
const WmsView = lazy(() =>
  import('../warehouse/WmsView').then((m) => ({ default: m.WmsView }))
);
const ProjectsPlmView = lazy(() =>
  import('../projects/ProjectsPlmView').then((m) => ({ default: m.ProjectsPlmView }))
);
const MrpPlannerView = lazy(() =>
  import('../mrp/MrpPlannerView').then((m) => ({ default: m.MrpPlannerView }))
);
const SalesSlaView = lazy(() =>
  import('../sales/SalesSlaView').then((m) => ({ default: m.SalesSlaView }))
);
const PredictionsView = lazy(() =>
  import('../predictions/PredictionsView').then((m) => ({ default: m.PredictionsView }))
);
const TimesheetView = lazy(() =>
  import('../timetracker/TimesheetView').then((m) => ({ default: m.TimesheetView }))
);
const AccountingView = lazy(() =>
  import('../accounting/AccountingView').then((m) => ({ default: m.AccountingView }))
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
const VisualSopView = lazy(() =>
  import('../sop/VisualSopView').then((m) => ({ default: m.VisualSopView }))
);
const VendorCalibAttendanceView = lazy(() =>
  import('../vendor/VendorCalibAttendanceView').then((m) => ({
    default: m.VendorCalibAttendanceView,
  }))
);
const CopilotIotView = lazy(() =>
  import('../copilot/CopilotIotView').then((m) => ({ default: m.CopilotIotView }))
);
const ProductionMesView = lazy(() =>
  import('../production/ProductionMesView').then((m) => ({ default: m.ProductionMesView }))
);

const OpsTabLoader: React.FC<{ isRtl: boolean }> = ({ isRtl }) => (
  <div className="p-8 rounded-sm bg-[#0d0f16] border border-white/10 text-center text-xs font-mono text-[#8f7e74] animate-pulse">
    {isRtl ? 'در حال بارگذاری ماژول عملیات...' : 'Loading operations module...'}
  </div>
);
import type {
  BomRevision,
  IndustrialKit,
  InvoiceRecord,
  ProductionOrderRecord,
  PurchaseAlert,
  RmaRepairRecord,
  StoresPart,
} from '../../types/auth';

interface OperationsViewProps {
  lang: 'fa' | 'en';
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onTimerStarted?: () => void;
}

interface OpsOverviewResponse {
  kits: IndustrialKit[];
  storesParts: StoresPart[];
  bomRevisions: BomRevision[];
  purchaseAlerts: PurchaseAlert[];
  productionOrders: ProductionOrderRecord[];
  rmaRepairs: RmaRepairRecord[];
  invoices: InvoiceRecord[];
}

export const OperationsView: React.FC<OperationsViewProps> = ({
  lang,
  activeTab,
  setActiveTab,
  onTimerStarted,
}) => {
  const isRtl = lang === 'fa';
  const { effectiveRole, apiRequest } = useAuth();

  const canOps = effectiveRole ? hasPermission(effectiveRole, 'ops:inventory') : false;
  const canFinanceManage = effectiveRole ? hasPermission(effectiveRole, 'finance:manage') : false;

  const [data, setData] = useState<OpsOverviewResponse>({
    kits: [],
    storesParts: [],
    bomRevisions: [],
    purchaseAlerts: [],
    productionOrders: [],
    rmaRepairs: [],
    invoices: [],
  });
  const [loading, setLoading] = useState(true);

  // Hybrid MTS/MTO Scheduler state
  const [orderKitId, setOrderKitId] = useState('kit-laminar-01');
  const [orderClient, setOrderClient] = useState('ParsMed Lab');
  const [orderQty, setOrderQty] = useState(25);
  const [isCustomBoard, setIsCustomBoard] = useState(false);
  const [scrapPct, setScrapPct] = useState(2.5);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);

  // 100-500 Pack Purchase state
  const [buyPartCode, setBuyPartCode] = useState('BT139-800');
  const [buyPackQty, setBuyPackQty] = useState(250);
  const [buyPriceToman, setBuyPriceToman] = useState(96000);
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);

  const loadOps = useCallback(async () => {
    const res = await apiRequest<OpsOverviewResponse>('/api/ops/overview', { method: 'GET' });
    if (res.ok && res.data) {
      setData(res.data);
      if (res.data.kits.length > 0 && !res.data.kits.some((k) => k.id === orderKitId)) {
        setOrderKitId(res.data.kits[0].id);
      }
      if (res.data.storesParts.length > 0) {
        const currentPart = res.data.storesParts.find((p) => p.partCode === buyPartCode);
        if (!currentPart) {
          setBuyPartCode(res.data.storesParts[0].partCode);
          setBuyPriceToman(res.data.storesParts[0].unitPriceToman);
        }
      }
    }
    setLoading(false);
  }, [apiRequest, buyPartCode, orderKitId]);

  useEffect(() => {
    void loadOps();
  }, [loadOps]);

  useEffect(() => {
    if (!canOps && !['accounting', 'finance', 'todos', 'timesheet'].includes(activeTab)) {
      setActiveTab('accounting');
    }
  }, [canOps, activeTab, setActiveTab]);

  const handleScheduleOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderNotice(null);
    const res = await apiRequest<{
      orderId: string;
      mode: 'MTS_BUFFER' | 'MTO_CASCADE';
      alertsCreated: number;
      statusText: string;
    }>('/api/ops/orders/schedule', {
      method: 'POST',
      body: JSON.stringify({
        kitId: orderKitId,
        clientName: orderClient,
        qty: orderQty,
        isCustomBoard,
        scrapPct,
      }),
    });

    if (res.ok && res.data) {
      setOrderNotice(
        isRtl
          ? `سفارش ${res.data.orderId} با حالت ${res.data.mode} ثبت شد.${
              res.data.alertsCreated > 0
                ? ` (${res.data.alertsCreated} هشدار خرید ۱۰۰-۵۰۰ صادر گردید)`
                : ''
            }`
          : `Order ${res.data.orderId} scheduled (${res.data.mode}).${
              res.data.alertsCreated > 0 ? ` Triggered ${res.data.alertsCreated} pack alert(s)!` : ''
            }`
      );
      await loadOps();
    }
  };

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setPurchaseNotice(null);
    const res = await apiRequest<{ ok: boolean; proposalsCreated: number }>(
      '/api/ops/purchases/record',
      {
        method: 'POST',
        body: JSON.stringify({
          partCode: buyPartCode,
          packQty: buyPackQty,
          unitPriceToman: buyPriceToman,
        }),
      }
    );

    if (res.ok && res.data) {
      setPurchaseNotice(
        isRtl
          ? `بسته ${buyPackQty} عددی ${buyPartCode} به انبار اضافه شد.${
              res.data.proposalsCreated > 0
                ? ' به دلیل افزایش قیمت تامین، پیشنهاد CRC +۱۵٪ به کارتابل فاتح ارسال گردید!'
                : ''
            }`
          : `Restocked ${buyPackQty}x ${buyPartCode}.${
              res.data.proposalsCreated > 0
                ? ` Price increase detected -> ${res.data.proposalsCreated} CRC +15% proposal sent to Fateh's inbox!`
                : ''
            }`
      );
      await loadOps();
    }
  };

  const handlePrefillAlert = (alert: PurchaseAlert) => {
    const matchedPart = data.storesParts.find((p) => p.partCode === alert.partCode);
    setBuyPartCode(alert.partCode);
    setBuyPackQty(alert.orderPackQty);
    if (matchedPart) {
      setBuyPriceToman(Math.round(matchedPart.unitPriceToman * 1.12));
    }
    setActiveTab('stores');
  };

  const handleCycleRma = async (id: string) => {
    const res = await apiRequest(`/api/ops/rma/${id}/status`, { method: 'PATCH' });
    if (res.ok) await loadOps();
  };

  const handlePayInvoice = async (id: string) => {
    const res = await apiRequest(`/api/invoices/${id}/pay`, { method: 'PATCH' });
    if (res.ok) await loadOps();
  };

  const openAlerts = data.purchaseAlerts.filter((a) => a.status === 'open');

  return (
    <div className="space-y-6">
      {/* Scope Isolation Banner */}
      <div className="p-3.5 rounded-sm bg-[#0d1018] border border-[#eab308]/35 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#c8bcb4]">
          <Lock className="w-4 h-4 text-[#eab308] shrink-0" />
          <span>
            {isRtl
              ? 'پنل عملیات تولید (فائز و منیب): کنترل بافر ۱۰۰ بردی MTS/MTO، ایمپورت BOM آلتیوم و خرید بسته‌ای ۱۰۰-۵۰۰ (بدون دسترسی به تنظیمات حاشیه سود فاتح).'
              : 'Operations Command (Faez & Monib): Hybrid MTS/MTO buffer, Altium CSV BOMs, 100–500 pack purchasing & RMA (Fateh master CRC pricing locked).'}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#eab308]">
          {loading ? 'SYNC...' : `${openAlerts.length} OPEN PACK ALERTS`}
        </span>
      </div>

      {/* New Phase 1-8 Modular Views */}
      <Suspense fallback={<OpsTabLoader isRtl={isRtl} />}>
        {activeTab === 'todos' && <TodoHubView lang={lang} onTimerStarted={onTimerStarted} />}
        {activeTab === 'mes' && canOps && <ProductionMesView lang={lang} />}
        {activeTab === 'wms' && canOps && <WmsView lang={lang} />}
        {activeTab === 'projects' && canOps && (
          <ProjectsPlmView
            lang={lang}
            kits={data.kits}
            storesParts={data.storesParts}
            bomRevisions={data.bomRevisions}
            onRefreshOps={loadOps}
          />
        )}
        {activeTab === 'mrp' && canOps && <MrpPlannerView lang={lang} />}
        {activeTab === 'sales' && canOps && (
          <SalesSlaView
            lang={lang}
            productionOrders={data.productionOrders}
            rmaRepairs={data.rmaRepairs}
            onRefresh={loadOps}
          />
        )}
        {activeTab === 'predictions' && canOps && <PredictionsView lang={lang} />}
        {activeTab === 'crm' && canOps && <CrmPipelineView lang={lang} />}
        {activeTab === 'cms' && canOps && <CmsStudioView lang={lang} />}
        {activeTab === 'logistics' && canOps && <CommsLogisticsView lang={lang} />}
        {activeTab === 'sops' && canOps && <VisualSopView lang={lang} />}
        {activeTab === 'vendor' && canOps && <VendorCalibAttendanceView lang={lang} />}
        {activeTab === 'copilot' && canOps && <CopilotIotView lang={lang} />}
        {activeTab === 'timesheet' && <TimesheetView lang={lang} />}
        {activeTab === 'accounting' && <AccountingView lang={lang} />}
      </Suspense>

      {/* TAB 1: Hybrid MTS / MTO Production Engine */}
      {activeTab === 'buffer' && canOps && (
        <div className="space-y-6">
          {/* 100-Board Monthly Buffer Gauges */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {data.kits.map((kit) => {
              const pct = Math.min(
                100,
                Math.round((kit.subAssemblyStock / kit.monthlyBufferTarget) * 100)
              );
              const healthy = pct >= 40;
              return (
                <div
                  key={kit.id}
                  className="p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#ff7f41]">
                      {kit.code}
                    </span>
                    <span className="font-mono text-[10px] text-[#8f7e74]">{kit.bomRevision}</span>
                  </div>
                  <div className="text-sm font-bold text-[#fbfbfb]">
                    {isRtl ? kit.nameFa : kit.nameEn}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-[#8f7e74]">
                        {isRtl ? 'بافر نیمه‌ساخته:' : 'Sub-Assembly Buffer:'}
                      </span>
                      <span className={healthy ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                        {kit.subAssemblyStock} / {kit.monthlyBufferTarget}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#06070b] rounded-full overflow-hidden border border-white/8">
                      <div
                        className={`h-full transition-all ${
                          healthy ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Hybrid MTS / MTO Order Scheduler */}
            <form
              onSubmit={handleScheduleOrder}
              className="lg:col-span-5 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Cpu className="w-5 h-5 text-[#ff7f41]" />
                <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'موتور برنامه‌ریزی تولید هیبرید MTS / MTO' : 'Hybrid MTS / MTO Production Scheduler'}
                </h2>
              </div>

              <p className="text-xs text-[#8f7e74] leading-relaxed">
                {isRtl
                  ? 'اگر موجودی بافر ۱۰۰تایی کافی باشد، مونتاژ نهایی (MTS) زمان‌بندی می‌شود؛ در غیر این صورت یا برای برد سفارشی، مصرف قطعات BOM با ضریب ضایعات ۱ تا ۵٪ از انبار Stores کسر می‌گردد.'
                  : 'Checks Sub-Assembly buffer first (MTS final assembly). Excess or custom-board orders cascade raw BOM demand down to Stores (+1%–5% scrap allowance).'}
              </p>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'کیت صنعتی' : 'Target Kit'}
                </label>
                <select
                  value={orderKitId}
                  onChange={(e) => setOrderKitId(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white"
                >
                  {data.kits.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.code} — {isRtl ? k.nameFa : k.nameEn} (Buffer: {k.subAssemblyStock})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'نام مشتری / خط' : 'Client / Batch'}
                  </label>
                  <input
                    type="text"
                    required
                    value={orderClient}
                    onChange={(e) => setOrderClient(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'تیراژ سفارش' : 'Quantity'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={orderQty}
                    onChange={(e) => setOrderQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'ضریب ضایعات BOM (۱٪–۵٪)' : 'BOM Scrap Allowance (1–5%)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    step={0.5}
                    value={scrapPct}
                    onChange={(e) => setScrapPct(Math.min(5, Math.max(1, Number(e.target.value) || 2.5)))}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[#c8bcb4] pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCustomBoard}
                    onChange={(e) => setIsCustomBoard(e.target.checked)}
                    className="accent-[#c1552c]"
                  />
                  <span>{isRtl ? 'برد سفارشی MTO اجباری' : 'Custom Board (Force MTO)'}</span>
                </label>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm cursor-pointer"
              >
                {isRtl ? 'ثبت و بررسی بافر / کسر از Stores' : 'Schedule Hybrid Production Order'}
              </button>

              {orderNotice && (
                <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs">
                  {orderNotice}
                </div>
              )}
            </form>

            {/* Recent Production Orders */}
            <div className="lg:col-span-7 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-[#ff7f41]" />
                <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'سفارش‌های تولید فعال (MTS / MTO)' : 'Active Production Orders'}
                </h3>
              </div>

              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {data.productionOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-3 rounded-sm bg-[#080a0f] border border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#ff7f41]">{ord.id}</span>
                        <span className="text-[#fbfbfb] font-semibold">
                          {isRtl ? ord.kitNameFa : ord.kitNameEn}
                        </span>
                        <span className="font-mono text-[#c8bcb4]">×{ord.qty}</span>
                      </div>
                      <div className="text-[11px] text-[#8f7e74] mt-0.5">
                        {ord.clientName} · {ord.status}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[10px] font-bold px-2 py-1 rounded-xs shrink-0 self-start sm:self-center ${
                        ord.mode === 'MTS_BUFFER'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {ord.mode}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Stores Inventory, 100-500 Pack Alerts & Approved Substitutes */}
      {activeTab === 'stores' && canOps && (
        <div className="space-y-6">
          {/* Open 100-500 Pack Purchase Alerts */}
          {openAlerts.length > 0 && (
            <div className="p-4 rounded-sm bg-amber-500/10 border border-amber-500/40 space-y-3">
              <div className="flex items-center gap-2 text-amber-300 text-sm font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {isRtl
                    ? `هشدار خودکار موجودی بحرانی (${openAlerts.length} پیش‌نویس خرید بسته ۱۰۰-۵۰۰)`
                    : `Threshold Worker Alerts (${openAlerts.length} Pre-Filled 100–500 Pack POs)`}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {openAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="p-3.5 rounded-sm bg-[#080a0f] border border-amber-500/35 flex flex-col justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-[#ff7f41]">
                          {alert.id} · {alert.partCode}
                        </span>
                        <span className="font-mono text-red-400 font-bold">
                          Stock: {alert.currentStock} / Min {alert.threshold}
                        </span>
                      </div>
                      <div className="text-[#c8bcb4] mt-1">{alert.partComment}</div>
                      {alert.substitutePartCode && (
                        <div className="mt-2 p-2 rounded-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-mono text-[11px] flex items-center gap-1.5">
                          <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isRtl ? 'جایگزین تاییدشده:' : 'Approved Substitute:'}{' '}
                            <strong>{alert.substitutePartCode}</strong> (
                            {alert.substituteStock ?? 0} pcs in Stores)
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/8">
                      <span className="font-mono text-[#8f7e74]">
                        PO Pack: {alert.orderPackQty} pcs ·{' '}
                        {alert.estimatedCostToman.toLocaleString()} T
                      </span>
                      <button
                        type="button"
                        onClick={() => handlePrefillAlert(alert)}
                        className="px-3 py-1 bg-[#c1552c] hover:bg-[#d9531e] text-white font-semibold rounded-xs cursor-pointer"
                      >
                        {isRtl ? 'تکمیل فرم خرید' : 'Load Pack PO'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Record 100-500 Pack Supplier Purchase (Triggers Fateh CRC +15% Proposal) */}
          <form
            onSubmit={handleRecordPurchase}
            className="p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-4"
          >
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-[#ff7f41]" />
              <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                {isRtl
                  ? 'ثبت خرید بسته ۱۰۰–۵۰۰ عددی انبار (به‌روزرسانی قیمت تامین CRC)'
                  : 'Record 100–500 Pack Purchase (Triggers Fateh CRC +15% Proposal on Price Hike)'}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'کد قطعه Stores' : 'Part Code'}
                </label>
                <select
                  value={buyPartCode}
                  onChange={(e) => {
                    const code = e.target.value;
                    setBuyPartCode(code);
                    const found = data.storesParts.find((p) => p.partCode === code);
                    if (found) {
                      setBuyPackQty(found.recommendedPackQty);
                      setBuyPriceToman(found.unitPriceToman);
                    }
                  }}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                >
                  {data.storesParts.map((p) => (
                    <option key={p.partCode} value={p.partCode}>
                      {p.partCode} (Stock: {p.stockQty})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'تعداد بسته (۱۰۰ تا ۵۰۰)' : 'Pack Qty (100–500)'}
                </label>
                <input
                  type="number"
                  min={100}
                  max={500}
                  step={50}
                  value={buyPackQty}
                  onChange={(e) => setBuyPackQty(Math.max(100, Math.min(500, Number(e.target.value) || 100)))}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'قیمت خرید جدید واحد (تومان)' : 'Supplier Unit Price (Toman)'}
                </label>
                <input
                  type="number"
                  min={100}
                  step={500}
                  value={buyPriceToman}
                  onChange={(e) => setBuyPriceToman(Math.max(100, Number(e.target.value) || 100))}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                />
              </div>

              <button
                type="submit"
                className="h-[38px] px-4 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm cursor-pointer"
              >
                {isRtl ? 'ثبت ورود به Stores' : 'Record Restock & Check CRC'}
              </button>
            </div>

            {purchaseNotice && (
              <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{purchaseNotice}</span>
              </div>
            )}
          </form>

          {/* Stores Inventory & Approved Substitutes Table */}
          <div className="rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#121521] text-[#8f7e74]">
                  <tr>
                    <th className="py-3 px-4 text-start">Part Code</th>
                    <th className="py-3 px-4 text-start">Footprint</th>
                    <th className="py-3 px-4 text-start">{isRtl ? 'موجودی Stores' : 'Stock / Min'}</th>
                    <th className="py-3 px-4 text-start">{isRtl ? 'بسته خرید' : 'Pack'}</th>
                    <th className="py-3 px-4 text-start">{isRtl ? 'قیمت واحد (تومان)' : 'Unit Price'}</th>
                    <th className="py-3 px-4 text-start">{isRtl ? 'جایگزین مجاز' : 'Approved Substitute'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {data.storesParts.map((part) => {
                    const low = part.stockQty < part.safetyThreshold;
                    return (
                      <tr key={part.partCode} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-[#fbfbfb]">{part.partCode}</div>
                          <div className="text-[11px] text-[#8f7e74]">{part.comment}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[#c8bcb4]">{part.footprint}</td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          <span className={low ? 'text-red-400 font-bold' : 'text-emerald-400 font-bold'}>
                            {part.stockQty}
                          </span>{' '}
                          <span className="text-[#8f7e74]">/ {part.safetyThreshold}</span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[#c8bcb4]">
                          {part.recommendedPackQty} pcs
                        </td>
                        <td className="py-3 px-4 font-mono text-[#ff7f41] tabular-nums">
                          {part.unitPriceToman.toLocaleString()} T
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {part.substitutePartCode ? (
                            <span className="text-emerald-300">
                              {part.substitutePartCode} ({part.substituteStockQty ?? 0})
                            </span>
                          ) : (
                            <span className="text-[#8f7e74]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 1-Click Altium Designer CSV BOM Importer */}
      {activeTab === 'altium' && canOps && (
        <Suspense fallback={<OpsTabLoader isRtl={isRtl} />}>
          <AltiumImporter
            lang={lang}
            kits={data.kits}
            storesParts={data.storesParts}
            bomRevisions={data.bomRevisions}
            onImported={loadOps}
          />
        </Suspense>
      )}

      {/* TAB 4: RMA Repairs & Rework */}
      {activeTab === 'rma' && canOps && (
        <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
          <div className="flex items-center gap-2">
            <Wrench className="w-5 h-5 text-[#ff7f41]" />
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'پرونده‌های تعمیرات و خدمات پس از فروش (RMA)' : 'RMA Repairs & Rework Tracking'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {data.rmaRepairs.map((rma) => (
              <div
                key={rma.id}
                className="p-4 rounded-sm bg-[#080a0f] border border-white/8 flex flex-col justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#ff7f41]">{rma.id}</span>
                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded-xs ${
                        rma.isWarranty
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {rma.isWarranty ? 'WARRANTY REWORK' : 'PAID RMA'}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#fbfbfb] mt-1">
                    {isRtl ? rma.kitNameFa : rma.kitNameEn}
                  </div>
                  <div className="text-[#8f7e74]">{rma.clientName}</div>
                </div>

                <div className="pt-2.5 border-t border-white/8 flex items-center justify-between">
                  <div className="font-mono space-x-3 rtl:space-x-reverse">
                    <span className="text-emerald-400">
                      Rev: {rma.revenueToman.toLocaleString()} T
                    </span>
                    <span className="text-red-400">
                      Cost: {rma.reworkCostToman.toLocaleString()} T
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCycleRma(rma.id)}
                    className="px-3 py-1 bg-[#161a26] hover:bg-[#1e2433] border border-[#ff7f41]/35 text-[#fbfbfb] font-mono rounded-xs cursor-pointer"
                  >
                    {rma.status} ↻
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: Finance Invoices */}
      {activeTab === 'finance' && (
        <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#10b981]" />
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'دفاتر مالی و وضعیت فاکتورهای قرارداد' : 'Contracts & Settlement Invoices'}
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#121521] text-[#8f7e74]">
                <tr>
                  <th className="py-2.5 px-3 text-start">ID</th>
                  <th className="py-2.5 px-3 text-start">{isRtl ? 'مشتری' : 'Client'}</th>
                  <th className="py-2.5 px-3 text-start">{isRtl ? 'پروژه' : 'Project'}</th>
                  <th className="py-2.5 px-3 text-start">{isRtl ? 'مبلغ (ریال)' : 'IRR Amount'}</th>
                  <th className="py-2.5 px-3 text-start">{isRtl ? 'وضعیت' : 'Status'}</th>
                  {canFinanceManage && (
                    <th className="py-2.5 px-3 text-end">{isRtl ? 'اقدام' : 'Action'}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {data.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 px-3 font-mono text-[#ff7f41]">{inv.id}</td>
                    <td className="py-2.5 px-3 font-semibold text-[#fbfbfb]">
                      {isRtl ? inv.clientFa : inv.clientEn}
                    </td>
                    <td className="py-2.5 px-3 text-[#c8bcb4]">
                      {isRtl ? inv.projectFa : inv.projectEn}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#fbfbfb]">{inv.amountIrr}</td>
                    <td className="py-2.5 px-3 font-mono">
                      <span
                        className={
                          inv.status === 'paid' ? 'text-emerald-400' : 'text-amber-400'
                        }
                      >
                        {inv.status}
                      </span>
                    </td>
                    {canFinanceManage && (
                      <td className="py-2.5 px-3 text-end">
                        {inv.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => handlePayInvoice(inv.id)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xs cursor-pointer"
                          >
                            {isRtl ? 'تسویه شد' : 'Mark Paid'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
