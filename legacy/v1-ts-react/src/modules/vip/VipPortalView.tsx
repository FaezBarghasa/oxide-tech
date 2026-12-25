import React, { useState, useEffect, useCallback } from 'react';
import {
  ShoppingBag,
  ShoppingCart,
  Send,
  CheckCircle2,
  Package,
  Lock,
  Sliders,
  Trash2,
  RotateCcw,
  Printer,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../lib/rbac';
import { formatMoney } from '../../../packages/shared/oxideMath';
import { EditorialPageHeader } from '../layout/WorkspacePrimitives';
import vipOemBannerImg from '../../assets/images/vip_oem_banner_1797423051272.webp';
import type {
  IndustrialKit,
  ProductionOrderRecord,
  QuoteInquiryRecord,
  VipCartItemRecord,
} from '../../types/auth';

interface VipPortalViewProps {
  lang: 'fa' | 'en';
  activeTab: string;
}

interface VipPortalResponse {
  catalog: IndustrialKit[];
  orders: ProductionOrderRecord[];
  inquiries: QuoteInquiryRecord[];
}

interface VariantOptions {
  orientation: 'Horizontal' | 'Vertical';
  sensor: '1S NTC 75cm' | '2S Dual NTC 120cm' | 'Hall RPM + NTC';
  powerStage: 'BT139-600E Triac' | 'BTA16-600B Heavy Triac';
  standoffs: '10mm Brass Standoffs' | '15mm Insulated Nylon';
}

const DEFAULT_VARIANT: VariantOptions = {
  orientation: 'Horizontal',
  sensor: '1S NTC 75cm',
  powerStage: 'BT139-600E Triac',
  standoffs: '10mm Brass Standoffs',
};

const CLEAN_CLIENT_STATUS: Record<string, { fa: string; en: string; color: string }> = {
  AWAITING_DEPOSIT: {
    fa: 'در انتظار پیش‌پرداخت ۵۰٪ (مهلت ۵ روز)',
    en: 'Awaiting 50% Deposit (5-Day SLA)',
    color: 'text-amber-400',
  },
  IN_PRODUCTION: {
    fa: 'در حال تولید و تست کنترل کیفیت',
    en: 'In Production & Calibration',
    color: 'text-[#ff7f41]',
  },
  DELIVERY_HOLD: {
    fa: 'آماده تحویل — در انتظار تسویه مانده (مهلت ۱۰ روز)',
    en: 'Ready for Dispatch — Awaiting Final Balance (10-Day Hold)',
    color: 'text-red-400',
  },
  SHIPPED: {
    fa: 'تسویه کامل و ارسال‌شده',
    en: 'Paid in Full & Dispatched',
    color: 'text-emerald-400',
  },
  CANCELLED_UNPAID: {
    fa: 'لغوشده به دلیل عدم واریز پیش‌پرداخت',
    en: 'Cancelled (Deposit SLA Expired)',
    color: 'text-[#7c7a86]',
  },
  CONVERTED_STORE_CREDIT: {
    fa: 'پیش‌پرداخت به اعتبار فروشگاه تبدیل شد',
    en: 'Deposit Converted to Open Store Credit',
    color: 'text-[#d4d2dd]',
  },
};

export const VipPortalView: React.FC<VipPortalViewProps> = ({ lang, activeTab }) => {
  const isRtl = lang === 'fa';
  const { currentUser, effectiveRole, apiRequest } = useAuth();

  const canOrder = effectiveRole ? hasPermission(effectiveRole, 'vip:orders') : false;

  const [data, setData] = useState<VipPortalResponse>({
    catalog: [],
    orders: [],
    inquiries: [],
  });
  const [orderQtyMap, setOrderQtyMap] = useState<Record<string, number>>({});
  const [customMap, setCustomMap] = useState<Record<string, boolean>>({});
  const [variantMap, setVariantMap] = useState<Record<string, VariantOptions>>({});
  const [orderBanner, setOrderBanner] = useState<string | null>(null);
  const [cartItems, setCartItems] = useState<VipCartItemRecord[]>([]);
  const [availableStoreCreditIrr, setAvailableStoreCreditIrr] = useState(0);
  const [bankSlipRef, setBankSlipRef] = useState('');
  const [applyStoreCredit, setApplyStoreCredit] = useState(true);

  const [inquiryMessage, setInquiryMessage] = useState('');
  const [inquiryNotice, setInquiryNotice] = useState<string | null>(null);

  const loadVip = useCallback(async () => {
    const res = await apiRequest<VipPortalResponse>('/api/vip/portal', { method: 'GET' });
    if (res.ok && res.data) {
      setData(res.data);
    }
    if (canOrder) {
      const cartRes = await apiRequest<{
        items: VipCartItemRecord[];
        availableStoreCreditIrr: number;
      }>('/api/vip/cart', { method: 'GET' });
      if (cartRes.ok && cartRes.data) {
        setCartItems(cartRes.data.items);
        setAvailableStoreCreditIrr(cartRes.data.availableStoreCreditIrr);
      }
    }
  }, [apiRequest, canOrder]);

  useEffect(() => {
    void loadVip();
  }, [loadVip]);

  const handleAddToCart = async (kit: IndustrialKit) => {
    setOrderBanner(null);
    const qty = orderQtyMap[kit.id] ?? 10;
    const isCustomBoard = Boolean(customMap[kit.id]);
    const v = getVariant(kit.id);
    const variantSpec = `${v.orientation} · ${v.sensor} · ${v.powerStage} · ${v.standoffs}`;
    const res = await apiRequest('/api/vip/cart', {
      method: 'POST',
      body: JSON.stringify({ kitId: kit.id, qty, isCustomBoard, variantSpec }),
    });
    if (res.ok) {
      setOrderBanner(
        isRtl
          ? `${qty} عدد ${kit.nameFa} به سبد خرید B2B اضافه شد.`
          : `Added ${qty}x ${kit.nameEn} to your persistent B2B cart.`
      );
      await loadVip();
    }
  };

  const handleRemoveCartItem = async (id: string) => {
    const res = await apiRequest(`/api/vip/cart/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) await loadVip();
  };

  const handleCheckoutCart = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderBanner(null);
    const res = await apiRequest<{
      orderIds: string[];
      totalOrderIrr: number;
      creditAppliedIrr: number;
      netDueIrr: number;
    }>('/api/vip/cart/checkout', {
      method: 'POST',
      body: JSON.stringify({ bankSlipRef, applyStoreCredit }),
    });
    if (res.ok && res.data) {
      setBankSlipRef('');
      setOrderBanner(
        isRtl
          ? `تسویه سبد انجام شد (${res.data.orderIds.join(', ')}). اعتبار اعمال‌شده: ${formatMoney(res.data.creditAppliedIrr, 'TOMAN')} | مانده بدون ارزش‌افزوده: ${formatMoney(res.data.netDueIrr, 'TOMAN')}`
          : `Checkout complete (${res.data.orderIds.join(', ')}). Store credit applied: ${formatMoney(res.data.creditAppliedIrr, 'TOMAN')} | Net Non-VAT due: ${formatMoney(res.data.netDueIrr, 'TOMAN')}`
      );
      await loadVip();
    }
  };

  const handleReorder = async (orderId: string) => {
    setOrderBanner(null);
    const res = await apiRequest(`/api/vip/orders/${encodeURIComponent(orderId)}/reorder`, {
      method: 'POST',
    });
    if (res.ok) {
      setOrderBanner(
        isRtl
          ? `سفارش ${orderId} با یک کلیک به سبد خرید اضافه شد.`
          : `1-Click Reorder: copied ${orderId} straight into your B2B Cart.`
      );
      await loadVip();
    }
  };

  const getVariant = (kitId: string): VariantOptions => variantMap[kitId] || DEFAULT_VARIANT;

  const updateVariant = <K extends keyof VariantOptions>(
    kitId: string,
    key: K,
    value: VariantOptions[K]
  ) => {
    setVariantMap((prev) => ({
      ...prev,
      [kitId]: { ...(prev[kitId] || DEFAULT_VARIANT), [key]: value },
    }));
  };

  const handlePlaceOrder = async (kit: IndustrialKit) => {
    setOrderBanner(null);
    const qty = orderQtyMap[kit.id] ?? 10;
    const isCustomBoard = Boolean(customMap[kit.id]);
    const v = getVariant(kit.id);
    const variantSpec = `${v.orientation} · ${v.sensor} · ${v.powerStage} · ${v.standoffs}`;

    const res = await apiRequest<{
      orderId: string;
      mode: 'MTS_BUFFER' | 'MTO_CASCADE';
      statusText: string;
    }>('/api/vip/orders', {
      method: 'POST',
      body: JSON.stringify({ kitId: kit.id, qty, isCustomBoard, variantSpec }),
    });

    if (res.ok && res.data) {
      setOrderBanner(
        isRtl
          ? `سفارش OEM شما (${res.data.orderId}) برای ${qty} عدد ${kit.nameFa} ثبت شد. لطفاً پیش‌پرداخت ۵۰٪ را ظرف ۵ روز کاری واریز فرمایید.`
          : `VIP OEM order ${res.data.orderId} (${qty}x ${kit.nameEn}) created. Please settle 50% bank deposit within 5 business days.`
      );
      await loadVip();
    }
  };

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setInquiryNotice(null);
    const res = await apiRequest('/api/inquiries', {
      method: 'POST',
      body: JSON.stringify({ message: inquiryMessage }),
    });
    if (res.ok) {
      setInquiryMessage('');
      setInquiryNotice(
        isRtl
          ? 'درخواست استعلام مهندسی شما برای تیم اکساید تک ثبت شد.'
          : 'Technical inquiry submitted to Oxide Tech engineering desk.'
      );
      await loadVip();
    }
  };

  return (
    <div className="space-y-7 pb-12">
      <EditorialPageHeader
        kicker={isRtl ? 'پرتال اختصاصی شرکای OEM' : 'VIP OEM Hardware Atelier'}
        title={
          isRtl
            ? `خوش آمدید، ${currentUser?.fullNameFa || 'شریک صنعتی'}`
            : `Direct OEM Procurement — ${currentUser?.fullNameEn || 'Partner'}`
        }
        subtitle={
          isRtl
            ? 'پیکربندی دقیق واریانت‌های سخت‌افزاری (Option B)، قیمت‌گذاری مستقیم کارخانه بدون ارزش‌افزوده (۰٪) و رهگیری شفاف تحویل.'
            : 'Configure Option-B hardware variants directly against ready sub-assembly buffers with factory Non-VAT (0%) pricing and live SLA dispatch tracking.'
        }
        metaItems={[
          isRtl ? `${data.catalog.length} کیت آماده` : `${data.catalog.length} industrial kits`,
          isRtl ? `${cartItems.length} قلم در سبد` : `${cartItems.length} in cart`,
          isRtl ? 'معاف از ارزش‌افزوده ۰٪' : 'Non-VAT 0%',
        ]}
        visualSrc={vipOemBannerImg}
        visualAlt={isRtl ? 'کیت‌های صنعتی اکسایدتک' : 'Oxide Tech precision industrial controller kits'}
      />

      {orderBanner && (
        <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{orderBanner}</span>
        </div>
      )}

      {/* TAB 1: VIP Custom Hardware Kit Catalog with Option B Variant Configurator */}
      {activeTab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {data.catalog.map((kit) => {
            const qty = orderQtyMap[kit.id] ?? 10;
            const custom = Boolean(customMap[kit.id]);
            const v = getVariant(kit.id);
            return (
              <div
                key={kit.id}
                className="ws-panel-interactive p-6 flex flex-col justify-between gap-6"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-[#8f8d9a] font-mono">
                      <span className="text-[#ff7f41] font-medium">{kit.code}</span>
                      <span aria-hidden="true" className="text-white/20">·</span>
                      <span>{kit.category}</span>
                      <span aria-hidden="true" className="text-white/20">·</span>
                      <span>{kit.bomRevision}</span>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4">
                    <h3 className="font-display text-lg font-semibold text-[#f5f5f7] leading-snug">
                      {isRtl ? kit.nameFa : kit.nameEn}
                    </h3>
                    <div className="text-end shrink-0">
                      <div className="font-mono text-lg font-semibold text-[#f5f5f7] tabular-nums">
                        {kit.approvedPriceToman.toLocaleString()} T
                      </div>
                      <div className="text-[11px] text-[#7c7a86]">
                        {isRtl ? 'فی واحد (بدون مالیات)' : 'per unit · 0% VAT'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[#8f8d9a] pt-1">
                    <span>{isRtl ? 'بافر آماده تحویل فوری:' : 'Immediate ready buffer:'}</span>
                    <span className="font-mono font-medium text-emerald-400 tabular-nums">
                      {kit.subAssemblyStock} pcs
                    </span>
                  </div>
                </div>

                {canOrder ? (
                  <div className="pt-5 border-t border-white/[0.075] space-y-4">
                    {/* Option B Variant Configurator (Clean Inline Surface, Zero Nested Card Clutter) */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-medium text-[#a1a0ab] flex items-center gap-2">
                        <Sliders className="w-3.5 h-3.5 text-[#ff7f41]" />
                        <span>{isRtl ? 'پیکربندی سخت‌افزاری (Option B)' : 'Option B Hardware Configuration'}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <select
                          value={v.orientation}
                          onChange={(e) =>
                            updateVariant(kit.id, 'orientation', e.target.value as VariantOptions['orientation'])
                          }
                          className="h-9 bg-[#09090c] border border-white/[0.09] px-2.5 text-[#f5f5f7]"
                        >
                          <option value="Horizontal">Horizontal Display</option>
                          <option value="Vertical">Vertical Display</option>
                        </select>
                        <select
                          value={v.sensor}
                          onChange={(e) =>
                            updateVariant(kit.id, 'sensor', e.target.value as VariantOptions['sensor'])
                          }
                          className="h-9 bg-[#09090c] border border-white/[0.09] px-2.5 text-[#f5f5f7]"
                        >
                          <option value="1S NTC 75cm">1S NTC 75cm</option>
                          <option value="2S Dual NTC 120cm">2S Dual NTC 120cm</option>
                          <option value="Hall RPM + NTC">Hall RPM + NTC</option>
                        </select>
                        <select
                          value={v.powerStage}
                          onChange={(e) =>
                            updateVariant(kit.id, 'powerStage', e.target.value as VariantOptions['powerStage'])
                          }
                          className="h-9 bg-[#09090c] border border-white/[0.09] px-2.5 text-[#f5f5f7]"
                        >
                          <option value="BT139-600E Triac">BT139-600E Triac</option>
                          <option value="BTA16-600B Heavy Triac">BTA16-600B Heavy Triac</option>
                        </select>
                        <select
                          value={v.standoffs}
                          onChange={(e) =>
                            updateVariant(kit.id, 'standoffs', e.target.value as VariantOptions['standoffs'])
                          }
                          className="h-9 bg-[#09090c] border border-white/[0.09] px-2.5 text-[#f5f5f7]"
                        >
                          <option value="10mm Brass Standoffs">10mm Brass Standoffs</option>
                          <option value="15mm Insulated Nylon">15mm Insulated Nylon</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-[#8f8d9a]">{isRtl ? 'تعداد:' : 'Qty:'}</span>
                          <input
                            type="number"
                            min={1}
                            max={200}
                            value={qty}
                            onChange={(e) =>
                              setOrderQtyMap((prev) => ({
                                ...prev,
                                [kit.id]: Math.max(1, Number(e.target.value) || 1),
                              }))
                            }
                            className="w-20 h-9 bg-[#09090c] border border-white/12 px-2.5 text-xs font-mono text-white tabular-nums"
                          />
                        </div>
                        <label className="flex items-center gap-2 text-xs text-[#b8b6c2] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={custom}
                            onChange={(e) =>
                              setCustomMap((prev) => ({ ...prev, [kit.id]: e.target.checked }))
                            }
                            className="accent-[#c1552c]"
                          />
                          <span>{isRtl ? 'سفارشی‌سازی PCB' : 'Custom PCB'}</span>
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleAddToCart(kit)}
                        className="ws-btn-ghost h-10 px-4 text-xs font-medium text-[#f5f5f7] inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                      >
                        <ShoppingCart className="w-3.5 h-3.5 text-[#ff7f41]" />
                        <span>{isRtl ? 'افزودن به سبد خرید' : 'Add to Cart'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlaceOrder(kit)}
                        className="ws-btn-primary h-10 px-4 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span className="tabular-nums">
                          {isRtl
                            ? `سفارش فوری (${(qty * kit.approvedPriceToman).toLocaleString()} T)`
                            : `Order (${(qty * kit.approvedPriceToman).toLocaleString()} T)`}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-4 border-t border-white/[0.075] text-xs text-[#7c7a86] flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-[#ff7f41] shrink-0" />
                    <span>
                      {isRtl
                        ? 'ثبت سفارش مستقیم ویژه حساب‌های VIP OEM است؛ از تب استعلام پیام ارسال کنید.'
                        : 'Direct ordering requires a VIP OEM Client account; submit a quote inquiry instead.'}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 1B: Persistent B2B Shopping Cart & Store Credit Checkout */}
      {activeTab === 'cart' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-[#ff7f41]" />
                <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'سبد خرید اختصاصی B2B OEM' : 'Persistent VIP B2B Shopping Cart'} ({cartItems.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xs border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isRtl ? 'چاپ پیش‌فاکتور (بدون ارزش‌افزوده)' : 'Print Non-VAT Proforma'}</span>
              </button>
            </div>

            {cartItems.length === 0 ? (
              <div className="text-xs text-[#8f7e74] py-8 text-center">
                {isRtl
                  ? 'سبد خرید شما خالی است. از تب کاتالوگ یا دکمه سفارش مجدد استفاده کنید.'
                  : 'Your cart is empty. Add configured Option-B kits from Catalog or use 1-Click Reorder.'}
              </div>
            ) : (
              <div className="space-y-3">
                {cartItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-sm bg-[#080a0f] border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="font-mono font-bold text-[#ff7f41]">
                        {item.kitCode} · {isRtl ? item.kitNameFa : item.kitNameEn} (×{item.qty})
                      </div>
                      <div className="font-mono text-[11px] text-[#38bdf8]">{item.variantSpec}</div>
                      <div className="font-mono text-[#c8bcb4]">
                        {item.unitPriceToman.toLocaleString()} T × {item.qty} ={' '}
                        <strong className="text-white">
                          {(item.unitPriceToman * item.qty).toLocaleString()} T
                        </strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveCartItem(item.id)}
                      className="p-2 rounded-xs bg-red-500/10 hover:bg-red-500/20 text-red-300 cursor-pointer"
                      title="Remove"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleCheckoutCart}
            className="lg:col-span-4 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/35 space-y-4 h-fit"
          >
            <h3 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'تسویه غیرمالیاتی (Non-VAT) و اعتبار فروشگاه' : 'Non-VAT Checkout & Store Credit'}
            </h3>
            {(() => {
              const subtotalIrr = cartItems.reduce((s, i) => s + i.unitPriceToman * 10 * i.qty, 0);
              const creditApplied = applyStoreCredit
                ? Math.min(availableStoreCreditIrr, subtotalIrr)
                : 0;
              const netIrr = Math.max(0, subtotalIrr - creditApplied);
              return (
                <div className="space-y-2 font-mono text-xs bg-[#06070b] p-3 rounded-sm border border-white/10">
                  <div className="flex justify-between text-[#c8bcb4]">
                    <span>{isRtl ? 'جمع کل:' : 'Subtotal:'}</span>
                    <span>{formatMoney(subtotalIrr, 'TOMAN')}</span>
                  </div>
                  <div className="flex justify-between text-emerald-400">
                    <span>{isRtl ? 'مالیات ارزش‌افزوده:' : 'VAT (Factory Non-VAT):'}</span>
                    <span>0 T (0%)</span>
                  </div>
                  <div className="flex justify-between text-purple-300">
                    <span>{isRtl ? 'اعتبار فروشگاه موجود:' : 'Available Store Credit:'}</span>
                    <span>-{formatMoney(creditApplied, 'TOMAN')}</span>
                  </div>
                  <div className="flex justify-between text-white font-bold pt-2 border-t border-white/10 text-sm">
                    <span>{isRtl ? 'قابل پرداخت:' : 'Net Payable:'}</span>
                    <span>{formatMoney(netIrr, 'TOMAN')}</span>
                  </div>
                </div>
              );
            })()}

            {availableStoreCreditIrr > 0 && (
              <label className="flex items-center gap-2 text-xs text-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyStoreCredit}
                  onChange={(e) => setApplyStoreCredit(e.target.checked)}
                  className="accent-[#c1552c]"
                />
                <span>
                  {isRtl
                    ? `کسر خودکار اعتبار فروشگاه (${formatMoney(availableStoreCreditIrr, 'TOMAN')})`
                    : `Auto-apply open Store Credit (${formatMoney(availableStoreCreditIrr, 'TOMAN')})`}
                </span>
              </label>
            )}

            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">
                {isRtl ? 'شماره پیگیری فیش بانکی پایا / ساتنا (اختیاری)' : 'Bank Transfer Slip Ref (Optional)'}
              </label>
              <input
                type="text"
                value={bankSlipRef}
                onChange={(e) => setBankSlipRef(e.target.value)}
                placeholder="PAYA-884120 / SATNA-..."
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
              />
            </div>

            <button
              type="submit"
              disabled={cartItems.length === 0}
              className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] disabled:opacity-45 text-white text-xs font-bold rounded-sm cursor-pointer"
            >
              {isRtl ? 'تایید و ارسال سفارش‌های سبد' : 'Confirm & Checkout Cart'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: Clean VIP Order & Payment SLA Tracking (No internal workshop steps exposed!) */}
      {activeTab === 'orders' && (
        <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Package className="w-5 h-5 text-[#ff7f41]" />
              <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                {isRtl ? 'سفارش‌های OEM و وضعیت پرداخت / تحویل' : 'VIP OEM Orders & Payment SLA Status'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xs border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isRtl ? 'چاپ صورتحساب' : 'Print Non-VAT Statement'}</span>
            </button>
          </div>

          {!canOrder ? (
            <div className="text-xs text-[#8f7e74]">
              {isRtl
                ? 'حساب مهمان امکان ثبت سفارش اختصاصی ندارد.'
                : 'Guest visitor accounts do not have private OEM order tracking.'}
            </div>
          ) : data.orders.length === 0 ? (
            <div className="text-xs text-[#8f7e74]">
              {isRtl ? 'هنوز سفارشی ثبت نشده است.' : 'No orders placed yet.'}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.075]">
              {data.orders.map((ord) => {
                const statusMeta = CLEAN_CLIENT_STATUS[ord.slaState] || CLEAN_CLIENT_STATUS.IN_PRODUCTION;
                return (
                  <div
                    key={ord.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#ff7f41]">{ord.id}</span>
                        <span aria-hidden="true" className="text-white/20">·</span>
                        <span className="font-medium text-[#f5f5f7]">
                          {isRtl ? ord.kitNameFa : ord.kitNameEn}
                        </span>
                        <span className="font-mono text-[#a1a0ab] tabular-nums">×{ord.qty}</span>
                      </div>
                      {ord.variantSpec && (
                        <div className="font-mono text-[11px] text-[#8f8d9a]">{ord.variantSpec}</div>
                      )}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#a1a0ab] tabular-nums">
                        <span>
                          {isRtl ? 'مبلغ کل:' : 'Non-VAT Total:'}{' '}
                          <strong className="text-[#f5f5f7]">
                            {formatMoney(ord.totalIrr || 0, 'TOMAN')}
                          </strong>
                        </span>
                        {ord.storeCreditIrr > 0 && (
                          <span className="text-emerald-400">
                            {isRtl ? 'اعتبار:' : 'Credit:'} {formatMoney(ord.storeCreditIrr, 'TOMAN')}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <span className={`text-xs font-medium ${statusMeta.color}`}>
                        {isRtl ? statusMeta.fa : statusMeta.en}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleReorder(ord.id)}
                        className="ws-btn-ghost h-8 px-3 text-[11px] font-medium text-[#f5f5f7] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3 text-[#ff7f41]" />
                        <span>{isRtl ? 'سفارش مجدد' : 'Reorder'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Engineering Quote Inquiries */}
      {activeTab === 'inquiries' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitInquiry}
            className="lg:col-span-5 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'ارسال درخواست استعلام پروژه سفارشی' : 'Submit Custom Hardware RFQ'}
            </h2>
            <textarea
              required
              minLength={5}
              rows={4}
              value={inquiryMessage}
              onChange={(e) => setInquiryMessage(e.target.value)}
              placeholder={
                isRtl
                  ? 'نیازمندی برد، تعداد در ماه، سنسورها و پروتکل ارتباطی (Modbus / MQTT / Slint)...'
                  : 'Specify target PCB, monthly batch qty, sensors, and protocol requirements...'
              }
              className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm p-3 text-xs text-white focus:outline-none"
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{isRtl ? 'ارسال استعلام مهندسی' : 'Send Engineering Inquiry'}</span>
            </button>

            {inquiryNotice && (
              <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs">
                {inquiryNotice}
              </div>
            )}
          </form>

          <div className="lg:col-span-7 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3">
            <h3 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'سوابق استعلام‌های ارسال‌شده' : 'Submitted Inquiries'}
            </h3>
            {data.inquiries.length === 0 ? (
              <div className="text-xs text-[#8f7e74]">
                {isRtl ? 'هنوز استعلامی ثبت نکرده‌اید.' : 'No inquiries submitted yet.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.inquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className="p-3 rounded-sm bg-[#080a0f] border border-white/8 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-[#ff7f41]">{inq.id}</span>
                      <span className="text-emerald-400 uppercase">{inq.status}</span>
                    </div>
                    <p className="text-[#c8bcb4] leading-relaxed">{inq.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
