import React, { useState, useEffect, useCallback } from 'react';
import {
  Warehouse,
  ArrowRightLeft,
  ClipboardCheck,
  History,
  CheckCircle2,
  AlertCircle,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import type { StockLedgerEntry, StoresPart, WarehouseCode } from '../../types/auth';

interface WmsViewProps {
  lang: 'fa' | 'en';
}

interface WmsOverviewResponse {
  parts: StoresPart[];
  ledger: StockLedgerEntry[];
  warehouses: Array<{
    code: WarehouseCode;
    labelFa: string;
    labelEn: string;
    items: number;
    valueIrr: number;
  }>;
}

const WAREHOUSE_TARGETS: WarehouseCode[] = [
  'WIP',
  'SUB_ASSEMBLY',
  'R_AND_D',
  'RMA_REPAIRS',
  'SCRAP',
  'FINISHED_GOODS',
];

export const WmsView: React.FC<WmsViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [data, setData] = useState<WmsOverviewResponse>({
    parts: [],
    ledger: [],
    warehouses: [],
  });
  const [loading, setLoading] = useState(true);

  // Transfer form state
  const [transferPart, setTransferPart] = useState('');
  const [transferQty, setTransferQty] = useState(25);
  const [transferTo, setTransferTo] = useState<WarehouseCode>('WIP');
  const [transferRef, setTransferRef] = useState('WO-408');

  // Cycle count state
  const [cyclePart, setCyclePart] = useState('');
  const [physicalCount, setPhysicalCount] = useState(0);

  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const loadWms = useCallback(async () => {
    const res = await apiRequest<WmsOverviewResponse>('/api/wms/overview', { method: 'GET' });
    if (res.ok && res.data) {
      setData(res.data);
      if (res.data.parts.length > 0) {
        if (!transferPart || !res.data.parts.some((p) => p.partCode === transferPart)) {
          setTransferPart(res.data.parts[0].partCode);
        }
        if (!cyclePart || !res.data.parts.some((p) => p.partCode === cyclePart)) {
          setCyclePart(res.data.parts[0].partCode);
          setPhysicalCount(res.data.parts[0].stockQty);
        }
      }
    }
    setLoading(false);
  }, [apiRequest, cyclePart, transferPart]);

  useEffect(() => {
    void loadWms();
  }, [loadWms]);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await apiRequest<{ ok: boolean; nextQty: number }>('/api/wms/transfer', {
      method: 'POST',
      body: JSON.stringify({
        partCode: transferPart,
        qty: transferQty,
        toWarehouse: transferTo,
        refNote: transferRef,
      }),
    });
    if (res.ok && res.data) {
      setNotice({
        ok: true,
        text: isRtl
          ? `انتقال ${transferQty} عدد ${transferPart} به انبار ${transferTo} ثبت شد (مانده Stores: ${res.data.nextQty}).`
          : `Transferred ${transferQty}x ${transferPart} -> ${transferTo} (Stores remaining: ${res.data.nextQty}).`,
      });
      await loadWms();
    } else {
      setNotice({
        ok: false,
        text: isRtl ? res.errorFa || 'خطا در انتقال' : res.errorEn || 'Transfer blocked',
      });
    }
  };

  const handleCycleCount = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await apiRequest<{ ok: boolean; varianceQty: number; varianceIrr: number }>(
      '/api/wms/cycle-count',
      {
        method: 'POST',
        body: JSON.stringify({ partCode: cyclePart, physicalCount }),
      }
    );
    if (res.ok && res.data) {
      setNotice({
        ok: true,
        text: isRtl
          ? `انبارگردانی ${cyclePart} ثبت شد | مغایرت: ${res.data.varianceQty} عدد (${formatMoney(res.data.varianceIrr, 'TOMAN')})`
          : `Shelf Cycle Count reconciled ${cyclePart} | Variance: ${res.data.varianceQty} pcs (${formatMoney(res.data.varianceIrr, 'TOMAN')})`,
      });
      await loadWms();
    } else {
      setNotice({
        ok: false,
        text: isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Cycle count failed',
      });
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* 7 Segregated Warehouses Valuation Grid */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Warehouse className="w-5 h-5 text-[#ff7f41]" />
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'انبارداری ۷-گانه (WMS) و ارزش موجودی به میانگین موزون (MAC)' : '7-Warehouse Segregated WMS & Moving Average Cost Valuation'}
            </h2>
          </div>
          {loading && <span className="font-mono text-xs text-[#8f7e74]">SYNC...</span>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.warehouses.map((wh) => (
            <div
              key={wh.code}
              className="p-3.5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-1.5"
            >
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="text-[#ff7f41] font-bold">{wh.code}</span>
                <span className="text-[#8f7e74]">{wh.items} items</span>
              </div>
              <div className="text-xs font-semibold text-[#fbfbfb]">
                {isRtl ? wh.labelFa : wh.labelEn}
              </div>
              <div className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                {formatMoney(wh.valueIrr, 'TOMAN')}
              </div>
            </div>
          ))}
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-sm text-xs flex items-center gap-2 border ${
            notice.ok
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
              : 'bg-red-500/12 border-red-500/35 text-red-300'
          }`}
        >
          {notice.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Action Forms: Zero-Negative-Stock Transfer + Mobile Shelf Cycle Count */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleTransfer}
          className="p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-[#ff7f41]" />
            <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
              {isRtl ? 'حواله انتقال بین انبارها (با قفل موجودی منفی)' : 'Zero-Negative-Stock Transfer / Issue'}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'قطعه از Stores' : 'Source Part (STORES)'}</label>
              <select
                value={transferPart}
                onChange={(e) => setTransferPart(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
              >
                {data.parts.map((p) => (
                  <option key={p.partCode} value={p.partCode}>
                    {p.partCode} [{p.binLocation}] ({p.stockQty})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'انبار مقصد' : 'Destination Warehouse'}</label>
              <select
                value={transferTo}
                onChange={(e) => setTransferTo(e.target.value as WarehouseCode)}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
              >
                {WAREHOUSE_TARGETS.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'تعداد انتقال' : 'Quantity'}</label>
              <input
                type="number"
                min={1}
                max={2000}
                value={transferQty}
                onChange={(e) => setTransferQty(Math.max(1, Number(e.target.value) || 1))}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'شماره مرجع (WO / RD)' : 'Reference ID'}</label>
              <input
                type="text"
                value={transferRef}
                onChange={(e) => setTransferRef(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm cursor-pointer"
          >
            {isRtl ? 'ثبت حواله و بروزرسانی کاردکس' : 'Post Atomic Stock Transfer'}
          </button>
        </form>

        <form
          onSubmit={handleCycleCount}
          className="p-5 rounded-sm bg-[#0d0f16] border border-emerald-500/30 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
              {isRtl ? 'حالت انبارگردانی موبایلی قفسه (Cycle Count)' : 'Mobile Shelf Cycle Count & Reconciliation'}
            </h3>
          </div>
          <p className="text-[11px] text-[#8f7e74]">
            {isRtl
              ? 'شمارش فیزیکی کشو/کابینت را وارد کنید؛ کسری خودکار در حساب ضایعات (۵۰۳۰) سند می‌خورد.'
              : 'Enter physical bin count. Negative variance automatically posts a balanced Shrinkage Journal Entry.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'کد قطعه و قفسه' : 'Part & Bin Location'}</label>
              <select
                value={cyclePart}
                onChange={(e) => {
                  const code = e.target.value;
                  setCyclePart(code);
                  const found = data.parts.find((p) => p.partCode === code);
                  if (found) setPhysicalCount(found.stockQty);
                }}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
              >
                {data.parts.map((p) => (
                  <option key={p.partCode} value={p.partCode}>
                    {p.binLocation} · {p.partCode} (Sys: {p.stockQty})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'شمارش فیزیکی واقعی' : 'Actual Physical Count'}</label>
              <input
                type="number"
                min={0}
                max={10000}
                value={physicalCount}
                onChange={(e) => setPhysicalCount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-sm cursor-pointer"
          >
            {isRtl ? 'ثبت شمارش فیزیکی و سند مغایرت' : 'Reconcile Bin & Post Ledger Variance'}
          </button>
        </form>
      </div>

      {/* Bin Coordinates Directory */}
      <div className="rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
        <div className="p-4 border-b border-white/8 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#ff7f41]" />
          <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
            {isRtl ? 'نقشه قفسه‌ها و کشوهای انبار Stores (کابینت / کشو)' : 'Cabinet & Drawer Bin Directory (MAC Valuation)'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#121521] text-[#8f7e74]">
              <tr>
                <th className="py-2.5 px-3 text-start">Bin</th>
                <th className="py-2.5 px-3 text-start">Part Code</th>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'تامین‌کننده' : 'Supplier'}</th>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'موجودی / حداقل' : 'On Hand / Min'}</th>
                <th className="py-2.5 px-3 text-start">MAC (Toman)</th>
                <th className="py-2.5 px-3 text-start">{isRtl ? 'جایگزین' : 'Substitute'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {data.parts.map((p) => (
                <tr key={p.partCode} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 px-3 font-mono text-[#38bdf8] font-bold">{p.binLocation}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-mono font-bold text-[#fbfbfb]">{p.partCode}</div>
                    <div className="text-[11px] text-[#8f7e74]">{p.comment}</div>
                  </td>
                  <td className="py-2.5 px-3 text-[#c8bcb4]">{p.supplierName}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    <span className={p.stockQty < p.safetyThreshold ? 'text-red-400 font-bold' : 'text-emerald-400 font-bold'}>
                      {p.stockQty}
                    </span>{' '}
                    <span className="text-[#8f7e74]">/ {p.safetyThreshold}</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#ff7f41]">
                    {formatMoney(p.macIrr, 'TOMAN')}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-emerald-300">
                    {p.substitutePartCode ? `${p.substitutePartCode} (${p.substituteStockQty ?? 0})` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Stock Ledger */}
      <div className="rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
        <div className="p-4 border-b border-white/8 flex items-center gap-2">
          <History className="w-4 h-4 text-[#ff7f41]" />
          <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
            {isRtl ? 'کاردکس تغییرناپذیر گردش انبار (Immutable Stock Ledger)' : 'Immutable Stock Ledger Entries'}
          </h3>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#121521] text-[#8f7e74] sticky top-0">
              <tr>
                <th className="py-2 px-3 text-start">Item</th>
                <th className="py-2 px-3 text-start">Warehouse / Bin</th>
                <th className="py-2 px-3 text-start">Delta</th>
                <th className="py-2 px-3 text-start">Balance</th>
                <th className="py-2 px-3 text-start">Ref</th>
                <th className="py-2 px-3 text-end">Value Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 font-mono">
              {data.ledger.map((row) => (
                <tr key={row.id}>
                  <td className="py-2 px-3 text-[#fbfbfb] font-bold">{row.itemId}</td>
                  <td className="py-2 px-3 text-[#c8bcb4]">
                    {row.warehouse} · {row.binLocation || '—'}
                  </td>
                  <td className={`py-2 px-3 font-bold ${row.qtyChange >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {row.qtyChange >= 0 ? `+${row.qtyChange}` : row.qtyChange}
                  </td>
                  <td className="py-2 px-3 text-[#c8bcb4]">{row.balanceAfter}</td>
                  <td className="py-2 px-3 text-[#8f7e74]">
                    {row.refType} #{row.refId}
                  </td>
                  <td className="py-2 px-3 text-end text-[#ff7f41]">
                    {formatMoney(row.valueDiffIrr, 'TOMAN')}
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
