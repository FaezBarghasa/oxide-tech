import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Link2,
  ExternalLink,
  Zap,
  ShieldAlert,
  Coins,
  CheckCircle2,
  Calculator,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import type {
  IndustrialKit,
  MacroIndexRecord,
  PartPricingRef,
  PriceProposal,
  ProcurementMarginLog,
} from '../../types/auth';

interface DynamicPricingViewProps {
  lang: 'fa' | 'en';
}

interface PricingOverviewPayload {
  macroIndices: MacroIndexRecord[];
  parts: PartPricingRef[];
  kits: IndustrialKit[];
  marginLogs: ProcurementMarginLog[];
  totalCapturedMarginIrr: number;
  priceProposals: PriceProposal[];
}

export const DynamicPricingView: React.FC<DynamicPricingViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [currency, setCurrency] = useState<'IRR' | 'TOMAN'>('IRR');
  const [data, setData] = useState<PricingOverviewPayload>({
    macroIndices: [],
    parts: [],
    kits: [],
    marginLogs: [],
    totalCapturedMarginIrr: 0,
    priceProposals: [],
  });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [indexDrafts, setIndexDrafts] = useState<
    Record<string, { currentValue: string; crcBufferPct: string }>
  >({});

  const [editingPart, setEditingPart] = useState<string | null>(null);
  const [refDraft, setRefDraft] = useState<{
    referencePriceIrr: string;
    referenceUrl: string;
    referenceIndexType: string;
  }>({ referencePriceIrr: '', referenceUrl: '', referenceIndexType: 'USD_IRR' });

  const [buyPartCode, setBuyPartCode] = useState('BT139-600E');
  const [buyQty, setBuyQty] = useState('250');
  const [buyUnitIrr, setBuyUnitIrr] = useState('340000');
  const [applyCascadeLive, setApplyCascadeLive] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<PricingOverviewPayload>('/api/pricing/overview', { method: 'GET' });
    if (res.ok && res.data) {
      setData(res.data);
      const drafts: Record<string, { currentValue: string; crcBufferPct: string }> = {};
      for (const idx of res.data.macroIndices) {
        drafts[idx.code] = {
          currentValue: String(idx.currentValue),
          crcBufferPct: String(idx.crcBufferPct),
        };
      }
      setIndexDrafts(drafts);
      if (res.data.parts.length > 0 && !res.data.parts.some((p) => p.partCode === buyPartCode)) {
        setBuyPartCode(res.data.parts[0].partCode);
        setBuyUnitIrr(String(Math.round(res.data.parts[0].referencePriceIrr * 0.9)));
      }
    } else if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در دریافت اطلاعات قیمت' : res.errorEn || 'Failed to load dynamic pricing.');
    }
    setLoading(false);
  }, [apiRequest, buyPartCode, isRtl]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleUpdateIndex = async (code: string, applyToCatalog: boolean) => {
    setError(null);
    setFeedback(null);
    const draft = indexDrafts[code];
    if (!draft) return;

    const res = await apiRequest<{ ok: boolean; ratio: number; kitsUpdated: number }>(
      `/api/pricing/indices/${encodeURIComponent(code)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          currentValue: Number(draft.currentValue),
          crcBufferPct: Number(draft.crcBufferPct),
          applyToCatalog,
        }),
      }
    );

    if (!res.ok || !res.data) {
      setError(isRtl ? res.errorFa || 'خطا در بروزرسانی شاخص' : res.errorEn || 'Failed to update macro index.');
      return;
    }

    setFeedback(
      isRtl
        ? `شاخص ${code} بروزرسانی شد (ضریب ${res.data.ratio.toFixed(3)})${applyToCatalog ? ` و قیمت ${res.data.kitsUpdated} کیت به‌صورت دوطرفه اصلاح گردید.` : '.'}`
        : `Index ${code} updated (ratio ${res.data.ratio.toFixed(3)}x)${applyToCatalog ? ` and ${res.data.kitsUpdated} kits repriced bidirectionally.` : '.'}`
    );
    await loadOverview();
  };

  const handleSavePartRef = async (partCode: string) => {
    setError(null);
    setFeedback(null);
    const res = await apiRequest<{ ok: boolean; ruleTriggered: string; alertSent: boolean }>(
      `/api/pricing/parts/${encodeURIComponent(partCode)}/reference`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          referencePriceIrr: Number(refDraft.referencePriceIrr),
          referenceUrl: refDraft.referenceUrl,
          referenceIndexType: refDraft.referenceIndexType,
        }),
      }
    );

    if (!res.ok || !res.data) {
      setError(isRtl ? res.errorFa || 'خطا در ذخیره قیمت مرجع' : res.errorEn || 'Failed to save part reference.');
      return;
    }

    setEditingPart(null);
    setFeedback(
      res.data.alertSent
        ? isRtl
          ? `قانون ۲ فعال شد! قیمت مرجع ${partCode} افزایش یافت و هشدار فوری + کارِ To-Do در صندوق مدیر کل ثبت شد.`
          : `Rule #2 Triggered! Reference price rose for ${partCode} — urgent Admin alert & To-Do injected.`
        : isRtl
        ? `مرجع قیمت و لینک تامین‌کننده ${partCode} ذخیره شد.`
        : `Reference price & supplier link saved for ${partCode}.`
    );
    await loadOverview();
  };

  const handleEvaluatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const res = await apiRequest<{
      ok: boolean;
      ruleTriggered: string;
      refUnitIrr: number;
      buyUnitIrr: number;
      marginCapturedIrr: number;
      affectedKitsCount: number;
      journalEntryId: string;
    }>('/api/pricing/purchase-evaluate', {
      method: 'POST',
      body: JSON.stringify({
        partCode: buyPartCode,
        qty: Number(buyQty),
        buyUnitIrr: Number(buyUnitIrr),
        applyCascadeLive,
      }),
    });

    if (!res.ok || !res.data) {
      setError(isRtl ? res.errorFa || 'خطا در ارزیابی خرید' : res.errorEn || 'Purchase evaluation failed.');
      return;
    }

    const r = res.data;
    if (r.ruleTriggered === 'CHEAPER_BUY_MARGIN_CAPTURED') {
      setFeedback(
        isRtl
          ? `قانون ۱ (خرید ارزان‌تر): قیمت کیت‌ها ثابت ماند و ${formatMoney(r.marginCapturedIrr, currency)} در حساب 4300 (سود خرید) ثبت شد (${r.journalEntryId}).`
          : `Rule #1 (Cheaper Buy): Kit prices HELD steady; captured +${formatMoney(r.marginCapturedIrr, currency)} into GL 4300 (${r.journalEntryId}).`
      );
    } else if (r.ruleTriggered === 'OVER_REF_BOARD_CASCADE') {
      setFeedback(
        isRtl
          ? `قانون ۳ (خرید بالاتر از مرجع): قیمت مرجع ارتقا یافت و ${r.affectedKitsCount} کیت مرتبط با فرمول ضایعات و حاشیه سود محاسبه شد (${applyCascadeLive ? 'اعمال زنده' : 'ارسال به صندوق تایید CRC'}).`
          : `Rule #3 (Over-Reference Buy): Reference upgraded & ${r.affectedKitsCount} kits cascaded with scrap + margin (${applyCascadeLive ? 'applied LIVE' : 'queued in CRC inbox'}).`
      );
    } else {
      setFeedback(
        isRtl
          ? `خرید دقیقاً برابر قیمت مرجع ثبت و به انبار اضافه شد (${r.journalEntryId}).`
          : `Purchase recorded at exact reference price (${r.journalEntryId}).`
      );
    }
    await loadOverview();
  };

  const selectedBuyPart = data.parts.find((p) => p.partCode === buyPartCode);
  const previewBuyIrr = Number(buyUnitIrr) || 0;
  const previewRefIrr = selectedBuyPart?.referencePriceIrr ?? 0;
  const previewQty = Number(buyQty) || 0;
  const previewDeltaIrr = (previewRefIrr - previewBuyIrr) * previewQty;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0c0e14] p-4">
        <div>
          <div className="flex items-center gap-2 text-[#ff7f41] font-mono text-xs uppercase tracking-wider">
            <Calculator className="w-4 h-4" />
            <span>PHASE 11 · DYNAMIC PRICE & MACRO-INDEX ENGINE</span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-white">
            {isRtl
              ? 'موتور قیمت‌گذاری پویا (دوطرفه)، شاخص‌های کلان و قوانین سه‌گانه خرید'
              : 'Bidirectional Macro-Index Pricing & 3 Asymmetric Purchase Rules'}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 font-mono">
            P_suggested = P_ref × (I_current / I_base) × (1 + CRC_Buffer%) · Non-VAT Factory Pricing
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-white/10 bg-[#06070b] p-1 text-xs font-mono">
            <button
              type="button"
              onClick={() => setCurrency('IRR')}
              className={`px-3 py-1 rounded-md transition cursor-pointer ${
                currency === 'IRR' ? 'bg-[#c1552c] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              IRR
            </button>
            <button
              type="button"
              onClick={() => setCurrency('TOMAN')}
              className={`px-3 py-1 rounded-md transition cursor-pointer ${
                currency === 'TOMAN' ? 'bg-[#c1552c] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              TOMAN
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isRtl ? 'بروزرسانی' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/30 to-[#0c0e14] p-4">
          <div className="flex items-center justify-between text-xs text-emerald-300 font-mono">
            <span>GL 4300 · PROCUREMENT MARGIN</span>
            <Coins className="w-4 h-4" />
          </div>
          <div className="mt-2 text-xl font-bold text-white font-mono">
            {formatMoney(data.totalCapturedMarginIrr, currency)}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {isRtl
              ? 'سود خالص ثبت‌شده از خرید قطعات ارزان‌تر از قیمت مرجع (قانون ۱)'
              : 'Hidden profit captured via below-reference purchasing (Rule #1)'}
          </p>
        </div>

        {data.macroIndices.map((idx) => {
          const draft = indexDrafts[idx.code] ?? {
            currentValue: String(idx.currentValue),
            crcBufferPct: String(idx.crcBufferPct),
          };
          const liveVal = Number(draft.currentValue) || idx.currentValue;
          const ratio = liveVal / Math.max(1, idx.baseValue);
          const pctDelta = (ratio - 1) * 100;
          const isDown = pctDelta < 0;

          return (
            <div
              key={idx.id}
              className="rounded-xl border border-white/10 bg-[#0c0e14] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-[#ff7f41]">{idx.code}</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-mono ${
                      isDown
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {isDown ? <TrendingDown className="w-3 h-3" /> : <TrendingUp className="w-3 h-3" />}
                    {pctDelta >= 0 ? '+' : ''}
                    {pctDelta.toFixed(1)}%
                  </span>
                </div>
                <div className="text-sm font-semibold text-white mt-1">
                  {isRtl ? idx.labelFa : idx.labelEn}
                </div>
                <div className="text-[11px] text-slate-400 font-mono">
                  Base: {idx.baseValue.toLocaleString()} {idx.unit}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="text-[10px] text-slate-400">
                  {isRtl ? 'نرخ فعلی' : 'Current'}
                  <input
                    type="number"
                    value={draft.currentValue}
                    onChange={(e) =>
                      setIndexDrafts((prev) => ({
                        ...prev,
                        [idx.code]: { ...draft, currentValue: e.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded border border-white/10 bg-[#06070b] px-2 py-1.5 text-xs font-mono text-white"
                  />
                </label>
                <label className="text-[10px] text-slate-400">
                  {isRtl ? 'بافر CRC %' : 'CRC Buffer %'}
                  <input
                    type="number"
                    value={draft.crcBufferPct}
                    onChange={(e) =>
                      setIndexDrafts((prev) => ({
                        ...prev,
                        [idx.code]: { ...draft, crcBufferPct: e.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded border border-white/10 bg-[#06070b] px-2 py-1.5 text-xs font-mono text-white"
                  />
                </label>
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleUpdateIndex(idx.code, false)}
                  className="flex-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  {isRtl ? 'ذخیره شاخص' : 'Save Index'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleUpdateIndex(idx.code, true)}
                  className="flex-1 rounded-lg bg-[#c1552c] hover:bg-[#ff7f41] px-2 py-1.5 text-[11px] font-semibold text-white transition cursor-pointer"
                >
                  {isRtl ? 'اعمال روی کیت‌ها' : 'Reprice Kits'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleEvaluatePurchase}
          className="lg:col-span-5 rounded-xl border border-white/10 bg-[#0c0e14] p-4 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#ff7f41]" />
              {isRtl ? 'ثبت خرید و اجرای قوانین ۳گانه قیمت' : 'Record Purchase — 3 Asymmetric Rules'}
            </h3>
          </div>

          <div className="space-y-3">
            <label className="block text-xs text-slate-300">
              {isRtl ? 'قطعه الکترونیکی' : 'Component Part'}
              <select
                value={buyPartCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setBuyPartCode(code);
                  const found = data.parts.find((p) => p.partCode === code);
                  if (found) setBuyUnitIrr(String(found.referencePriceIrr));
                }}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white font-mono"
              >
                {data.parts.map((p) => (
                  <option key={p.partCode} value={p.partCode}>
                    {p.partCode} — Ref: {p.referencePriceIrr.toLocaleString()} IRR ({p.supplierName})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-slate-300">
                {isRtl ? 'تعداد بسته خریداری‌شده' : 'Purchase Qty'}
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={buyQty}
                  onChange={(e) => setBuyQty(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs font-mono text-white"
                />
              </label>
              <label className="block text-xs text-slate-300">
                {isRtl ? 'قیمت خرید واقعی هر عدد (ریال)' : 'Actual Buy Price (IRR/unit)'}
                <input
                  type="number"
                  min={100}
                  value={buyUnitIrr}
                  onChange={(e) => setBuyUnitIrr(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs font-mono text-white"
                />
              </label>
            </div>

            {selectedBuyPart && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  previewBuyIrr < previewRefIrr
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : previewBuyIrr > previewRefIrr
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    : 'border-white/10 bg-white/5 text-slate-300'
                }`}
              >
                {previewBuyIrr < previewRefIrr ? (
                  <>
                    <div className="font-bold font-mono">RULE #1 · CHEAPER BUY → CAPTURE MARGIN</div>
                    <div className="mt-1">
                      {isRtl
                        ? `قیمت کیت‌ها ثابت می‌ماند و مبلغ ${formatMoney(previewDeltaIrr, currency)} به حساب 4300 (سود خرید) واریز می‌شود.`
                        : `Board sale prices UNCHANGED. Captures +${formatMoney(previewDeltaIrr, currency)} into GL 4300.`}
                    </div>
                  </>
                ) : previewBuyIrr > previewRefIrr ? (
                  <>
                    <div className="font-bold font-mono flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      RULE #3 · OVER-REFERENCE BUY → BOM CASCADE
                    </div>
                    <div className="mt-1">
                      {isRtl
                        ? `قیمت مرجع به ${previewBuyIrr.toLocaleString()} ریال ارتقا می‌یابد و کیت‌های وابسته با ضریب ضایعات (${selectedBuyPart.scrapPct}%) و CRC بروزرسانی می‌شوند.`
                        : `Upgrades reference to ${previewBuyIrr.toLocaleString()} IRR and cascades upward across active BOMs (+${selectedBuyPart.scrapPct}% scrap).`}
                    </div>
                  </>
                ) : (
                  <div className="font-mono">
                    {isRtl ? 'برابر قیمت مرجع (تجدید موجودی عادی)' : 'Matches reference price (standard restock)'}
                  </div>
                )}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={applyCascadeLive}
                onChange={(e) => setApplyCascadeLive(e.target.checked)}
                className="accent-[#ff7f41]"
              />
              <span>
                {isRtl
                  ? 'در قانون ۳، قیمت جدید کیت‌ها فوراً روی پرتال VIP اعمال شود'
                  : 'For Rule #3, apply recalculated prices live to VIP catalog immediately'}
              </span>
            </label>

            <button
              type="submit"
              className="w-full rounded-lg bg-[#c1552c] hover:bg-[#ff7f41] py-2.5 text-xs font-bold text-white transition cursor-pointer"
            >
              {isRtl ? 'ثبت خرید و اعمال خودکار قانون قیمت' : 'Execute Purchase & Price Rule'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#0c0e14] p-4">
          <h3 className="text-sm font-bold text-white mb-3">
            {isRtl ? 'لیست زنده قیمت کیت‌های VIP (بدون ارزش‌افزوده)' : 'Live VIP Kit Pricing Matrix (Non-VAT)'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 font-mono text-start">
                  <th className="py-2 px-2">KIT</th>
                  <th className="py-2 px-2">{isRtl ? 'بهای پایه' : 'BASE COST'}</th>
                  <th className="py-2 px-2">{isRtl ? 'حاشیه سود' : 'MARGIN'}</th>
                  <th className="py-2 px-2">{isRtl ? 'قیمت فروش مصوب' : 'APPROVED PRICE'}</th>
                  <th className="py-2 px-2">{isRtl ? 'بافر انبار' : 'BUFFER'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.kits.map((k) => (
                  <tr key={k.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-2">
                      <div className="font-mono text-[#ff7f41]">{k.code}</div>
                      <div className="text-slate-300 text-[11px]">{isRtl ? k.nameFa : k.nameEn}</div>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-300">
                      {formatMoney((k.baseCostToman ?? 0) * 10, currency)}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-300">{k.crcMarginPct ?? 32}%</td>
                    <td className="py-2.5 px-2 font-mono font-bold text-white">
                      {formatMoney(k.approvedPriceToman * 10, currency)}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-300">
                      {k.subAssemblyStock} / {k.monthlyBufferTarget}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#0c0e14] p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#ff7f41]" />
            {isRtl
              ? 'جدول قیمت مرجع قطعات و لینک تامین‌کنندگان (قانون ۲: هشدار فوری افزایش مرجع)'
              : 'Part Reference Price Links (Rule #2: Instant Alert on Reference Hike)'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-400 font-mono text-start">
                <th className="py-2 px-2">PART CODE</th>
                <th className="py-2 px-2">{isRtl ? 'تامین‌کننده و لینک مرجع' : 'SUPPLIER & LINK'}</th>
                <th className="py-2 px-2">{isRtl ? 'قیمت مرجع' : 'REFERENCE PRICE'}</th>
                <th className="py-2 px-2">{isRtl ? 'شاخص مبنا' : 'INDEX'}</th>
                <th className="py-2 px-2">{isRtl ? 'ضایعات' : 'SCRAP'}</th>
                <th className="py-2 px-2">{isRtl ? 'عملیات' : 'ACTION'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {data.parts.map((p) => {
                const isEditing = editingPart === p.partCode;
                return (
                  <tr key={p.partCode} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-2">
                      <div className="font-mono font-bold text-white">{p.partCode}</div>
                      <div className="text-[11px] text-slate-400">{p.comment}</div>
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="text-slate-200">{p.supplierName}</div>
                      {isEditing ? (
                        <input
                          type="url"
                          value={refDraft.referenceUrl}
                          onChange={(e) => setRefDraft((d) => ({ ...d, referenceUrl: e.target.value }))}
                          placeholder="https://robochip.ir/..."
                          className="mt-1 w-full rounded border border-white/15 bg-[#06070b] px-2 py-1 text-[11px] font-mono text-white"
                        />
                      ) : p.referenceUrl && /^https?:\/\//i.test(p.referenceUrl.trim()) ? (
                        <a
                          href={p.referenceUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#ff7f41] hover:underline font-mono"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{p.referenceUrl.trim().replace(/^https?:\/\//i, '').slice(0, 34)}</span>
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-500">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 font-mono">
                      {isEditing ? (
                        <input
                          type="number"
                          value={refDraft.referencePriceIrr}
                          onChange={(e) =>
                            setRefDraft((d) => ({ ...d, referencePriceIrr: e.target.value }))
                          }
                          className="w-32 rounded border border-white/15 bg-[#06070b] px-2 py-1 text-xs font-mono text-white"
                        />
                      ) : (
                        <span className="text-white font-semibold">
                          {formatMoney(p.referencePriceIrr, currency)}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-300">
                      {isEditing ? (
                        <select
                          value={refDraft.referenceIndexType}
                          onChange={(e) =>
                            setRefDraft((d) => ({ ...d, referenceIndexType: e.target.value }))
                          }
                          className="rounded border border-white/15 bg-[#06070b] px-2 py-1 text-[11px] text-white"
                        >
                          <option value="USD_IRR">USD_IRR</option>
                          <option value="GOLD_18K">GOLD_18K</option>
                          <option value="CUSTOM_FACTOR">CUSTOM_FACTOR</option>
                        </select>
                      ) : (
                        p.referenceIndexType
                      )}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-400">{p.scrapPct}%</td>
                    <td className="py-2.5 px-2">
                      {isEditing ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleSavePartRef(p.partCode)}
                            className="rounded bg-[#c1552c] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            {isRtl ? 'ذخیره' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPart(null)}
                            className="rounded border border-white/10 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                          >
                            {isRtl ? 'لغو' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPart(p.partCode);
                            setRefDraft({
                              referencePriceIrr: String(p.referencePriceIrr),
                              referenceUrl: p.referenceUrl || '',
                              referenceIndexType: p.referenceIndexType || 'USD_IRR',
                            });
                          }}
                          className="rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
                        >
                          {isRtl ? 'ویرایش مرجع' : 'Edit Ref'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#0c0e14] p-4">
        <h3 className="text-sm font-bold text-white mb-3">
          {isRtl ? 'گزارش تاریخچه قوانین خرید و سود GL 4300' : 'Asymmetric Purchase Rules & GL 4300 Log'}
        </h3>
        <div className="space-y-2">
          {data.marginLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#06070b] px-3 py-2.5 text-xs"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      log.ruleTriggered === 'CHEAPER_BUY_MARGIN_CAPTURED'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : log.ruleTriggered === 'REF_HIKE_ALERT'
                        ? 'bg-red-500/15 text-red-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {log.ruleTriggered}
                  </span>
                  <span className="font-mono font-bold text-white">{log.partCode}</span>
                  <span className="text-slate-400">× {log.qty}</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">{log.notes}</p>
              </div>
              <div className="text-end font-mono">
                <div
                  className={
                    log.marginCapturedIrr >= 0 ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'
                  }
                >
                  {log.marginCapturedIrr >= 0 ? '+' : ''}
                  {formatMoney(log.marginCapturedIrr, currency)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {log.createdBy} · {new Date(log.createdAt).toLocaleDateString()}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
