import React, { useState, useEffect, useCallback } from 'react';
import {
  BookOpen,
  Scale,
  Wallet,
  CheckCircle2,
  ArrowLeftRight,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../lib/rbac';
import { formatMoney, type CurrencyDisplay } from '../../../packages/shared/oxideMath';
import type {
  AccountSummary,
  JournalEntryRecord,
  WorkerPerformanceRecord,
} from '../../types/auth';
import { AccountingV2Panels } from './AccountingV2Panels';

interface AccountingViewProps {
  lang: 'fa' | 'en';
}

interface AccountingOverviewResponse {
  accounts: AccountSummary[];
  journals: JournalEntryRecord[];
  workers: WorkerPerformanceRecord[];
  statements: {
    totalRevenueIrr: number;
    totalExpenseIrr: number;
    netProfitIrr: number;
    totalAssetsIrr: number;
    totalLiabilitiesIrr: number;
    totalEquityIrr: number;
    balanced: boolean;
  };
}

export const AccountingView: React.FC<AccountingViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { effectiveRole, apiRequest } = useAuth();
  const canManage = effectiveRole ? hasPermission(effectiveRole, 'finance:manage') : false;

  const [currency, setCurrency] = useState<CurrencyDisplay>('TOMAN');
  const [data, setData] = useState<AccountingOverviewResponse>({
    accounts: [],
    journals: [],
    workers: [],
    statements: {
      totalRevenueIrr: 0,
      totalExpenseIrr: 0,
      netProfitIrr: 0,
      totalAssetsIrr: 0,
      totalLiabilitiesIrr: 0,
      totalEquityIrr: 0,
      balanced: true,
    },
  });
  const [loading, setLoading] = useState(true);

  // Worker Cash Advance Rollover form
  const [advWorkerId, setAdvWorkerId] = useState('');
  const [advAmountToman, setAdvAmountToman] = useState(2000000);
  const [advSource, setAdvSource] = useState<'1020' | '1010'>('1020');
  const [notice, setNotice] = useState<string | null>(null);

  const loadAccounting = useCallback(async () => {
    const res = await apiRequest<AccountingOverviewResponse>('/api/accounting/overview', {
      method: 'GET',
    });
    if (res.ok && res.data) {
      setData(res.data);
      if (res.data.workers.length > 0 && !advWorkerId) {
        setAdvWorkerId(res.data.workers[0].workerId);
      }
    }
    setLoading(false);
  }, [advWorkerId, apiRequest]);

  useEffect(() => {
    void loadAccounting();
  }, [loadAccounting]);

  const handlePostAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await apiRequest<{ ok: boolean; jeId: string }>('/api/accounting/advance', {
      method: 'POST',
      body: JSON.stringify({
        workerId: advWorkerId,
        amountToman: advAmountToman,
        sourceAccount: advSource,
      }),
    });
    if (res.ok && res.data) {
      setNotice(
        isRtl
          ? `مساعده ثبت و سند دوبل متوازن ${res.data.jeId} (بدهکار ۱۳۰۰ / بستانکار ${advSource}) صادر گردید.`
          : `Posted Cash Advance Rollover & balanced Journal Entry ${res.data.jeId} (Dr 1300 / Cr ${advSource}).`
      );
      await loadAccounting();
    }
  };

  const st = data.statements;

  return (
    <div className="space-y-6 pb-20">
      {/* Header + IRR / Toman Toggle */}
      <div className="p-4 rounded-sm bg-[#0d1018] border border-emerald-500/35 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Scale className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl
                ? 'حسابداری دوبل بدون ارزش‌افزوده (Non-VAT)، سود و زیان و دفتر مساعده پرسنل'
                : 'Double-Entry Non-VAT Accounting, Live P&L / Balance Sheet & Payroll Ledger'}
            </h2>
            <p className="text-xs text-[#8f7e74]">
              {isRtl
                ? 'تمام اسناد با تراز اجباری SUM(Debit) === SUM(Credit) بر پایه ریال (IRR) ثبت می‌شوند.'
                : 'Enforces SUM(debit) === SUM(credit) on every IRR voucher with real-time Balance Sheet equation check.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`font-mono text-[11px] px-2.5 py-1 rounded-xs border ${
              st.balanced
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                : 'bg-red-500/15 border-red-500/40 text-red-300'
            }`}
          >
            {st.balanced ? 'A = L + E BALANCED' : 'UNBALANCED'}
          </span>
          <button
            type="button"
            onClick={() => setCurrency((c) => (c === 'TOMAN' ? 'IRR' : 'TOMAN'))}
            className="px-3 py-1.5 bg-[#141824] hover:bg-[#1e2436] border border-[#ff7f41]/40 text-xs font-mono font-bold text-[#ff7f41] rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{currency === 'TOMAN' ? 'Display: TOMAN' : 'Display: IRR'}</span>
          </button>
        </div>
      </div>

      {/* Real-Time P&L & Balance Sheet KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
          <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'کل درآمدها (Non-VAT)' : 'Total Revenue (Non-VAT)'}</div>
          <div className="font-mono text-xl font-bold text-emerald-400 mt-1 tabular-nums">
            {formatMoney(st.totalRevenueIrr, currency)}
          </div>
        </div>
        <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
          <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'هزینه‌ها (تولید، دستمزد، ضایعات)' : 'Total Operating & COGS Expense'}</div>
          <div className="font-mono text-xl font-bold text-amber-400 mt-1 tabular-nums">
            {formatMoney(st.totalExpenseIrr, currency)}
          </div>
        </div>
        <div className="p-4 rounded-sm bg-[#0d0f16] border border-emerald-500/35">
          <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'سود خالص عملیاتی' : 'Real-Time Net Profit'}</div>
          <div
            className={`font-mono text-xl font-bold mt-1 tabular-nums ${
              st.netProfitIrr >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {formatMoney(st.netProfitIrr, currency)}
          </div>
        </div>
        <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/10">
          <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'جمع دارایی‌ها (ترازنامه)' : 'Total Balance Sheet Assets'}</div>
          <div className="font-mono text-xl font-bold text-[#fbfbfb] mt-1 tabular-nums">
            {formatMoney(st.totalAssetsIrr, currency)}
          </div>
          <div className="font-mono text-[10px] text-[#8f7e74] mt-0.5">
            L: {formatMoney(st.totalLiabilitiesIrr, currency)} · E: {formatMoney(st.totalEquityIrr, currency)}
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Dual Payroll & Worker Cash-Advance Debt Rollover */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#ff7f41]" />
              <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
                {isRtl ? 'حقوق کارمزدی کارگاه و دفتر مساعده باز (Rollover)' : 'Piecework Payroll & Open Cash-Advance Rollover'}
              </h3>
            </div>
            {loading && <span className="font-mono text-xs text-[#8f7e74]">SYNC...</span>}
          </div>

          <div className="space-y-2.5">
            {data.workers.map((w) => {
              const netPayableIrr =
                (w.pieceworkEarnedToman - w.openAdvanceToman - w.penaltiesToman) * 10;
              return (
                <div
                  key={w.workerId}
                  className="p-3.5 rounded-sm bg-[#080a0f] border border-white/8 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-sm text-[#fbfbfb]">
                      {isRtl ? w.nameFa : w.nameEn}{' '}
                      <span className="font-mono text-[11px] text-[#8f7e74]">({w.pieceworkUnits} pcs)</span>
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        netPayableIrr >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {netPayableIrr >= 0 ? 'Net Payable: ' : 'Carryover Debt: '}
                      {formatMoney(Math.abs(netPayableIrr), currency)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-2 font-mono text-[11px]">
                    <div className="text-emerald-400">
                      Earned: {formatMoney(w.pieceworkEarnedToman * 10, currency)}
                    </div>
                    <div className="text-amber-300">
                      Advance: {formatMoney(w.openAdvanceToman * 10, currency)}
                    </div>
                    <div className="text-red-400 sm:text-end">
                      Penalties ({w.strikes} str): {formatMoney(w.penaltiesToman * 10, currency)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Issue Cash Advance Voucher */}
        {canManage && (
          <form
            onSubmit={handlePostAdvance}
            className="lg:col-span-5 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-3.5 h-fit"
          >
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#ff7f41]" />
              <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
                {isRtl ? 'پرداخت مساعده پرسنل (ثبت خودکار در دریافتنی ۱۳۰۰)' : 'Issue Worker Cash Advance (Auto-Rollover)'}
              </h3>
            </div>

            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'پرسنل کارگاه' : 'Worker'}</label>
              <select
                value={advWorkerId}
                onChange={(e) => setAdvWorkerId(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
              >
                {data.workers.map((w) => (
                  <option key={w.workerId} value={w.workerId}>
                    {isRtl ? w.nameFa : w.nameEn} (Open: {w.openAdvanceToman.toLocaleString()} T)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'مبلغ مساعده (تومان)' : 'Amount (Toman)'}</label>
                <input
                  type="number"
                  min={100000}
                  step={500000}
                  value={advAmountToman}
                  onChange={(e) => setAdvAmountToman(Math.max(100000, Number(e.target.value) || 100000))}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'محل پرداخت' : 'Source Account'}</label>
                <select
                  value={advSource}
                  onChange={(e) => setAdvSource(e.target.value as '1020' | '1010')}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                >
                  <option value="1020">1020 — Cashbox (صندوق)</option>
                  <option value="1010">1010 — Bank (بانک)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm cursor-pointer"
            >
              {isRtl ? 'ثبت مساعده و صدور سند دوبل' : 'Post Cash Advance Voucher'}
            </button>
          </form>
        )}
      </div>

      {/* Chart of Accounts & Balanced Double-Entry Journal Vouchers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
          <div className="p-4 border-b border-white/8 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#ff7f41]" />
            <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
              {isRtl ? 'کدینگ حساب‌ها (Chart of Accounts)' : 'Chart of Accounts (Live Balances)'}
            </h3>
          </div>
          <div className="divide-y divide-white/6 max-h-96 overflow-y-auto text-xs">
            {data.accounts.map((acc) => (
              <div key={acc.code} className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[#ff7f41] font-bold me-2">{acc.code}</span>
                  <span className="text-[#fbfbfb]">{isRtl ? acc.nameFa : acc.nameEn}</span>
                  <span className="font-mono text-[10px] text-[#8f7e74] ms-2">[{acc.type}]</span>
                </div>
                <span className="font-mono font-bold text-[#c8bcb4] tabular-nums">
                  {formatMoney(acc.balanceIrr, currency)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-sm bg-[#0d0f16] border border-white/10 overflow-hidden">
          <div className="p-4 border-b border-white/8 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#fbfbfb]">
              {isRtl ? 'دفتر روزنامه اسناد دوبل متوازن' : 'Recent Balanced Double-Entry Journal Vouchers'}
            </h3>
            <span className="font-mono text-[10px] text-emerald-400">DR === CR ENFORCED</span>
          </div>
          <div className="divide-y divide-white/6 max-h-96 overflow-y-auto">
            {data.journals.map((je) => (
              <div key={je.id} className="p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#ff7f41]">{je.id}</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-xs bg-white/8 text-[#c8bcb4]">
                      {je.voucherType}
                    </span>
                    <span className="text-[#fbfbfb] font-semibold">{je.memo}</span>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-400">
                    {formatMoney(je.totalDebitIrr, currency)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[10px]">
                  {je.lines.map((line) => (
                    <div
                      key={line.id}
                      className="px-2 py-1 rounded-xs bg-[#080a0f] border border-white/6 flex items-center justify-between"
                    >
                      <span className="text-[#c8bcb4] truncate">
                        {line.accountCode} {line.accountNameEn}
                      </span>
                      <span className={line.debitIrr > 0 ? 'text-[#38bdf8]' : 'text-amber-300'}>
                        {line.debitIrr > 0
                          ? `Dr ${formatMoney(line.debitIrr, currency)}`
                          : `Cr ${formatMoney(line.creditIrr, currency)}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <AccountingV2Panels
        lang={lang}
        currency={currency}
        canManage={canManage}
        onLedgerMutated={() => void loadAccounting()}
      />
    </div>
  );
};
