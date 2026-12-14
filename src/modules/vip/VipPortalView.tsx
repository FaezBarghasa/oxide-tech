import React, { useState, useEffect, useCallback } from 'react';
import {
  ShoppingBag,
  Send,
  CheckCircle2,
  Package,
  Lock,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../lib/rbac';
import type {
  IndustrialKit,
  ProductionOrderRecord,
  QuoteInquiryRecord,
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
  const [orderBanner, setOrderBanner] = useState<string | null>(null);

  const [inquiryMessage, setInquiryMessage] = useState('');
  const [inquiryNotice, setInquiryNotice] = useState<string | null>(null);

  const loadVip = useCallback(async () => {
    const res = await apiRequest<VipPortalResponse>('/api/vip/portal', { method: 'GET' });
    if (res.ok && res.data) {
      setData(res.data);
    }
  }, [apiRequest]);

  useEffect(() => {
    void loadVip();
  }, [loadVip]);

  const handlePlaceOrder = async (kit: IndustrialKit) => {
    setOrderBanner(null);
    const qty = orderQtyMap[kit.id] ?? 10;
    const isCustomBoard = Boolean(customMap[kit.id]);
    const res = await apiRequest<{
      orderId: string;
      mode: 'MTS_BUFFER' | 'MTO_CASCADE';
      statusText: string;
    }>('/api/vip/orders', {
      method: 'POST',
      body: JSON.stringify({ kitId: kit.id, qty, isCustomBoard }),
    });

    if (res.ok && res.data) {
      setOrderBanner(
        isRtl
          ? `سفارش OEM شما (${res.data.orderId}) برای ${qty} عدد ${kit.nameFa} در موتور تولید (${res.data.mode}) ثبت شد.`
          : `VIP OEM order ${res.data.orderId} (${qty}x ${kit.nameEn}) routed directly to production (${res.data.mode}).`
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
    <div className="space-y-6">
      <div className="p-3.5 rounded-sm bg-[#0d1018] border border-[#c1552c]/35 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#c8bcb4]">
          <Sparkles className="w-4 h-4 text-[#ff7f41] shrink-0" />
          <span>
            {isRtl
              ? `پرتال اختصاصی مشتریان VIP OEM (${currentUser?.fullNameFa}): مشاهده کاتالوگ کیت‌های صنعتی با قیمت نهایی تاییدشده فاتح و ثبت سفارش مستقیم در خط تولید.`
              : `VIP OEM Portal (${currentUser?.fullNameEn}): Private custom hardware catalog, Fateh-approved pricing, and direct MTS/MTO production ordering.`}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#ff7f41]">/vip-portal</span>
      </div>

      {orderBanner && (
        <div className="p-3.5 rounded-sm bg-emerald-500/12 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{orderBanner}</span>
        </div>
      )}

      {/* TAB 1: VIP Custom Hardware Kit Catalog */}
      {activeTab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {data.catalog.map((kit) => {
            const qty = orderQtyMap[kit.id] ?? 10;
            const custom = Boolean(customMap[kit.id]);
            return (
              <div
                key={kit.id}
                className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 hover:border-[#ff7f41]/40 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#ff7f41]">{kit.code}</span>
                    <span className="font-mono text-[11px] text-[#8f7e74]">
                      {kit.category} · {kit.bomRevision}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#fbfbfb]">
                    {isRtl ? kit.nameFa : kit.nameEn}
                  </h3>
                  <div className="flex items-center justify-between pt-2 text-xs">
                    <span className="text-[#8f7e74]">
                      {isRtl ? 'آماده تحویل فوری از بافر:' : 'Immediate Sub-Assembly Buffer:'}{' '}
                      <strong className="font-mono text-emerald-400">
                        {kit.subAssemblyStock} pcs
                      </strong>
                    </span>
                    <span className="font-mono text-base font-bold text-[#fbfbfb]">
                      {kit.approvedPriceToman.toLocaleString()} T
                    </span>
                  </div>
                </div>

                {canOrder ? (
                  <div className="pt-3 border-t border-white/8 space-y-2.5">
                    <div className="flex items-center gap-2.5">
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
                        className="w-24 bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white"
                      />
                      <label className="flex items-center gap-1.5 text-xs text-[#c8bcb4] cursor-pointer">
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
                    <button
                      type="button"
                      onClick={() => handlePlaceOrder(kit)}
                      className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>
                        {isRtl
                          ? `ثبت سفارش ${qty} عددی (${(qty * kit.approvedPriceToman).toLocaleString()} تومان)`
                          : `Order ${qty} Units (${(qty * kit.approvedPriceToman).toLocaleString()} Toman)`}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-white/8 text-[11px] text-[#8f7e74] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#ff7f41]" />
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

      {/* TAB 2: VIP Production & Delivery Tracking */}
      {activeTab === 'orders' && (
        <div className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-[#ff7f41]" />
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'سفارش‌های تولید و تحویل OEM' : 'VIP OEM Order Pipeline'}
            </h2>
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
            <div className="space-y-2.5">
              {data.orders.map((ord) => (
                <div
                  key={ord.id}
                  className="p-3.5 rounded-sm bg-[#080a0f] border border-white/8 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#ff7f41]">
                      {ord.id} · {isRtl ? ord.kitNameFa : ord.kitNameEn} (×{ord.qty})
                    </div>
                    <div className="text-[11px] text-[#8f7e74] mt-0.5">{ord.status}</div>
                  </div>
                  <span className="font-mono text-[11px] px-2 py-1 rounded-xs bg-emerald-500/15 text-emerald-300">
                    {ord.mode}
                  </span>
                </div>
              ))}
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
