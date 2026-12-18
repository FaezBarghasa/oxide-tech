import React, { useState } from 'react';
import {
  ShieldAlert,
  Banknote,
  CheckCircle2,
  Wrench,
  Clock,
  Plus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import type { ProductionOrderRecord, RmaRepairRecord } from '../../types/auth';

interface SalesSlaViewProps {
  lang: 'fa' | 'en';
  productionOrders: ProductionOrderRecord[];
  rmaRepairs: RmaRepairRecord[];
  onRefresh: () => Promise<void>;
}

const SLA_BADGES: Record<string, string> = {
  AWAITING_DEPOSIT: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  IN_PRODUCTION: 'bg-[#38bdf8]/15 text-[#38bdf8] border-[#38bdf8]/35',
  DELIVERY_HOLD: 'bg-red-500/15 text-red-300 border-red-500/35',
  SHIPPED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  CANCELLED_UNPAID: 'bg-white/8 text-[#8f7e74] border-white/15',
  CONVERTED_STORE_CREDIT: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
};

export const SalesSlaView: React.FC<SalesSlaViewProps> = ({
  lang,
  productionOrders,
  rmaRepairs,
  onRefresh,
}) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [notice, setNotice] = useState<string | null>(null);
  const [rmaClient, setRmaClient] = useState('Shakibaei Industrial');
  const [rmaKit, setRmaKit] = useState('Laminar Hood Controller v4');
  const [rmaReason, setRmaReason] = useState('Mains Power Surge / Triac Short');
  const [rmaHours, setRmaHours] = useState(2);
  const [rmaWarranty, setRmaWarranty] = useState(false);
  const [rmaRevenueToman, setRmaRevenueToman] = useState(4200000);
  const [rmaReworkToman, setRmaReworkToman] = useState(1100000);

  const handleRunSlaEngine = async () => {
    setNotice(null);
    const res = await apiRequest<{
      ok: boolean;
      cancelledUnpaid: number;
      convertedToCredit: number;
    }>('/api/sales/sla-run', { method: 'POST' });

    if (res.ok && res.data) {
      setNotice(
        isRtl
          ? `موتور SLA پرداخت اجرا شد: ${res.data.cancelledUnpaid} سفارش لغو خودکار (۵روزه)، ${res.data.convertedToCredit} پیش‌پرداخت به اعتبار فروشگاه تبدیل شد (۱۰روزه).`
          : `Payment SLA Engine completed: ${res.data.cancelledUnpaid} auto-cancelled (5d unpaid), ${res.data.convertedToCredit} converted to Customer Store Credit (10d hold expired).`
      );
      await onRefresh();
    }
  };

  const handleVerifyDeposit = async (orderId: string) => {
    setNotice(null);
    const res = await apiRequest(`/api/sales/orders/${orderId}/verify-deposit`, {
      method: 'PATCH',
      body: JSON.stringify({ bankRef: `PAYA-${Date.now().toString().slice(-5)}` }),
    });
    if (res.ok) {
      setNotice(
        isRtl
          ? `پیش‌پرداخت ۵۰٪ سفارش ${orderId} تایید و سند بانکی دوبل در دفتر کل ثبت شد.`
          : `Verified 50% bank transfer deposit for ${orderId} & posted double-entry ledger voucher.`
      );
      await onRefresh();
    }
  };

  const handleVerifyBalance = async (orderId: string) => {
    setNotice(null);
    const res = await apiRequest(`/api/sales/orders/${orderId}/verify-balance`, {
      method: 'PATCH',
      body: JSON.stringify({ bankRef: `SATNA-${Date.now().toString().slice(-5)}` }),
    });
    if (res.ok) {
      setNotice(
        isRtl
          ? `تسویه کامل (بدون مالیات بر ارزش افزوده) سفارش ${orderId} تایید و به وضعیت ارسال‌شده رفت.`
          : `Verified final balance (Non-VAT) for ${orderId}, recognized revenue & marked Shipped.`
      );
      await onRefresh();
    }
  };

  const handleCreateRma = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await apiRequest<{ ok: boolean; id: string }>('/api/sales/rma', {
      method: 'POST',
      body: JSON.stringify({
        clientName: rmaClient,
        kitNameEn: rmaKit,
        damageReason: rmaReason,
        repairHours: rmaHours,
        isWarranty: rmaWarranty,
        revenueToman: rmaWarranty ? 0 : rmaRevenueToman,
        reworkCostToman: rmaReworkToman,
      }),
    });
    if (res.ok && res.data) {
      setNotice(
        isRtl
          ? `پرونده تعمیرات ${res.data.id} ثبت و در صورت غیرگارانتی، فاکتور Non-VAT در حسابداری صادر شد.`
          : `Logged RMA Ticket ${res.data.id}${!rmaWarranty ? ' + auto-posted Paid RMA Non-VAT invoice.' : ' (Warranty Rework).'}`
      );
      await onRefresh();
    }
  };

  const handleCycleRma = async (id: string) => {
    const res = await apiRequest(`/api/ops/rma/${id}/status`, { method: 'PATCH' });
    if (res.ok) await onRefresh();
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Payment SLA Automation Header */}
      <div className="p-4 rounded-sm bg-[#0d1018] border border-amber-500/35 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Clock className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl
                ? 'موتور قوانین پرداخت VIP (پیش‌پرداخت ۵۰٪ ۵-روزه + نگهداری ۱۰-روزه تحویل)'
                : 'VIP OEM Payment SLA Engine (5-Day 50% Deposit & 10-Day Delivery Hold)'}
            </h2>
            <p className="text-xs text-[#8f7e74]">
              {isRtl
                ? 'عدم واریز پیش‌پرداخت تا ۵ روز = لغو خودکار | عدم تسویه مانده تا ۱۰ روز = تبدیل پیش‌پرداخت به اعتبار باز مشتری.'
                : 'Unpaid deposit >5d auto-cancels & releases stock; unpaid balance >10d converts 50% deposit into Customer Store Credit.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunSlaEngine}
          className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-sm inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ShieldAlert className="w-4 h-4" />
          <span>{isRtl ? 'اجرای بررسی SLA ۵ و ۱۰ روزه' : 'Run 5d / 10d SLA Check'}</span>
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* VIP OEM Orders & Bank Transfer Verification Table */}
      <div className="rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
        <div className="p-4 border-b border-white/8 flex items-center gap-2">
          <Banknote className="w-4 h-4 text-[#ff7f41]" />
          <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
            {isRtl ? 'سفارش‌های OEM و تایید فیش بانکی پایا / ساتنا (Non-VAT)' : 'VIP OEM Orders & Bank Transfer Verification (Non-VAT)'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#121521] text-[#8f7e74]">
              <tr>
                <th className="py-2.5 px-3 text-start">Order</th>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'مشتری / کیت' : 'OEM Client & Kit'}</th>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'مبلغ کل' : 'Total (Toman)'}</th>
                <th className="py-2.5 px-3 text-start">SLA State</th>
                <th className="py-2.5 px-3 text-end">{isRtl ? 'تایید واریز' : 'Bank Verification'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {productionOrders.map((ord) => (
                <tr key={ord.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-3 font-mono font-bold text-[#ff7f41]">
                    <div>{ord.id}</div>
                    <div className="text-[10px] text-[#8f7e74]">{ord.mode}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-bold text-[#fbfbfb]">{ord.clientName}</div>
                    <div className="text-[11px] text-[#c8bcb4]">
                      {isRtl ? ord.kitNameFa : ord.kitNameEn} ×{ord.qty}
                    </div>
                    {ord.variantSpec && (
                      <div className="font-mono text-[10px] text-[#38bdf8] mt-0.5">{ord.variantSpec}</div>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-[#fbfbfb] tabular-nums">
                    <div>{formatMoney(ord.totalIrr || 0, 'TOMAN')}</div>
                    {ord.storeCreditIrr > 0 && (
                      <div className="text-[10px] text-purple-300">
                        Store Credit: {formatMoney(ord.storeCreditIrr, 'TOMAN')}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-xs border ${
                        SLA_BADGES[ord.slaState] || SLA_BADGES.IN_PRODUCTION
                      }`}
                    >
                      {ord.slaState}
                    </span>
                    <div className="text-[10px] text-[#8f7e74] mt-1">{ord.status}</div>
                  </td>
                  <td className="py-3 px-3 text-end">
                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                      {ord.slaState === 'AWAITING_DEPOSIT' && (
                        <button
                          type="button"
                          onClick={() => handleVerifyDeposit(ord.id)}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold rounded-xs cursor-pointer"
                        >
                          {isRtl ? 'تایید پیش‌پرداخت ۵۰٪' : 'Verify 50% Deposit'}
                        </button>
                      )}
                      {(ord.slaState === 'IN_PRODUCTION' || ord.slaState === 'DELIVERY_HOLD') && (
                        <button
                          type="button"
                          onClick={() => handleVerifyBalance(ord.id)}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold rounded-xs cursor-pointer"
                        >
                          {isRtl ? 'تسویه نهایی و ارسال' : 'Verify Balance & Ship'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Paid Field RMA Repairs + Non-VAT Invoice Creator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateRma}
          className="lg:col-span-5 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#ff7f41]" />
            <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
              {isRtl ? 'ثبت پذیرش تعمیرات RMA و صدور فاکتور Non-VAT' : 'Log Field RMA Repair & Auto-Invoice (Non-VAT)'}
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'مشتری' : 'Client'}</label>
              <input
                type="text"
                required
                value={rmaClient}
                onChange={(e) => setRmaClient(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'برد / کیت' : 'Board / Kit'}</label>
              <input
                type="text"
                required
                value={rmaKit}
                onChange={(e) => setRmaKit(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'علت خرابی میدانی' : 'Field Damage Cause'}</label>
            <input
              type="text"
              value={rmaReason}
              onChange={(e) => setRmaReason(e.target.value)}
              className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2">
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'ساعت تعمیر' : 'Hours'}</label>
              <input
                type="number"
                step={0.5}
                min={0.5}
                value={rmaHours}
                onChange={(e) => setRmaHours(Math.max(0.5, Number(e.target.value) || 0.5))}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2 py-1.5 text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-emerald-400 mb-1">{isRtl ? 'فاکتور (تومان)' : 'Invoice (T)'}</label>
              <input
                type="number"
                disabled={rmaWarranty}
                value={rmaWarranty ? 0 : rmaRevenueToman}
                onChange={(e) => setRmaRevenueToman(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2 py-1.5 text-xs font-mono text-white disabled:opacity-40"
              />
            </div>
            <div>
              <label className="block text-[11px] text-red-400 mb-1">{isRtl ? 'هزینه قطعه' : 'Rework (T)'}</label>
              <input
                type="number"
                value={rmaReworkToman}
                onChange={(e) => setRmaReworkToman(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2 py-1.5 text-xs font-mono text-white"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#c8bcb4] cursor-pointer">
            <input
              type="checkbox"
              checked={rmaWarranty}
              onChange={(e) => setRmaWarranty(e.target.checked)}
              className="accent-[#c1552c]"
            />
            <span>{isRtl ? 'شامل گارانتی (رایگان / هزینه داخلی)' : 'Warranty Claim (Free Internal Rework)'}</span>
          </label>

          <button
            type="submit"
            className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isRtl ? 'ثبت پرونده RMA' : 'Log RMA & Post Accounting'}</span>
          </button>
        </form>

        <div className="lg:col-span-7 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
            {isRtl ? 'پرونده‌های فعال و تسویه‌شده RMA' : 'Active & Closed Field RMA Tickets'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {rmaRepairs.map((rma) => (
              <div
                key={rma.id}
                className="p-3.5 rounded-sm bg-[#080a0f] border border-white/8 flex flex-col justify-between gap-2.5 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-bold text-[#ff7f41]">{rma.id}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-xs ${
                        rma.isWarranty ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {rma.isWarranty ? 'WARRANTY' : 'PAID RMA'}
                    </span>
                  </div>
                  <div className="font-bold text-[#fbfbfb] mt-1">
                    {isRtl ? rma.kitNameFa : rma.kitNameEn}
                  </div>
                  <div className="text-[11px] text-[#8f7e74]">{rma.clientName}</div>
                </div>

                <div className="pt-2 border-t border-white/8 flex items-center justify-between font-mono text-[11px]">
                  <span className="text-emerald-400">+{rma.revenueToman.toLocaleString()} T</span>
                  <span className="text-red-400">-{rma.reworkCostToman.toLocaleString()} T</span>
                  <button
                    type="button"
                    onClick={() => handleCycleRma(rma.id)}
                    className="px-2 py-0.5 bg-[#161a26] border border-[#ff7f41]/35 text-[#fbfbfb] rounded-xs cursor-pointer"
                  >
                    {rma.status} ↻
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
