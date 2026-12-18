import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  CreditCard,
  FileSpreadsheet,
  Calculator,
  Lock,
  Unlock,
  Plus,
  Printer,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import type {
  BankPettyWalletRecord,
  CoaAccountV2Record,
  FiscalPeriodLockRecord,
  KitUnitCostRecord,
  PartyStatementLine,
  SayadiCheckRecord,
} from '../../types/auth';

interface AccountingV2PanelsProps {
  lang: 'fa' | 'en';
  currency: 'TOMAN' | 'IRR';
  canManage: boolean;
  onLedgerMutated?: () => void;
}

type V2Tab = 'wallets' | 'checks' | 'costing' | 'coa' | 'statements';

interface AccountingV2Overview {
  coaTree: CoaAccountV2Record[];
  wallets: BankPettyWalletRecord[];
  sayadiChecks: SayadiCheckRecord[];
  fiscalLocks: FiscalPeriodLockRecord[];
  kitCosting: KitUnitCostRecord[];
  parties: Array<{ partyId: string; partyType: string }>;
}

export const AccountingV2Panels: React.FC<AccountingV2PanelsProps> = ({
  lang,
  currency,
  canManage,
  onLedgerMutated,
}) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [tab, setTab] = useState<V2Tab>('wallets');
  const [overview, setOverview] = useState<AccountingV2Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Replenish wallet form
  const [replenishTarget, setReplenishTarget] = useState<string | null>(null);
  const [replenishAmountIrr, setReplenishAmountIrr] = useState('50000000');

  // New Sayadi check form
  const [chkDirection, setChkDirection] = useState<'RECEIVABLE' | 'PAYABLE'>('RECEIVABLE');
  const [chkSayadiId, setChkSayadiId] = useState('');
  const [chkBank, setChkBank] = useState('Bank Mellat');
  const [chkParty, setChkParty] = useState('');
  const [chkAmountIrr, setChkAmountIrr] = useState('');
  const [chkDueDate, setChkDueDate] = useState(() =>
    new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10)
  );

  // New CoA account form
  const [coaCode, setCoaCode] = useState('');
  const [coaNameFa, setCoaNameFa] = useState('');
  const [coaNameEn, setCoaNameEn] = useState('');
  const [coaType, setCoaType] = useState('EXPENSE');
  const [coaParent, setCoaParent] = useState('5000');

  // Party Statement & Period Lock
  const [selectedParty, setSelectedParty] = useState('');
  const [statement, setStatement] = useState<{
    partyId: string;
    totalDebitIrr: number;
    totalCreditIrr: number;
    closingBalanceIrr: number;
    lines: PartyStatementLine[];
  } | null>(null);
  const [lockPeriodKey, setLockPeriodKey] = useState(() => new Date().toISOString().slice(0, 7));

  const loadOverview = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<AccountingV2Overview>('/api/accounting/v2/overview');
    if (res.ok && res.data) {
      setOverview(res.data);
      if (!selectedParty && res.data.parties.length > 0) {
        setSelectedParty(res.data.parties[0].partyId);
      }
    }
    setLoading(false);
  }, [apiRequest, selectedParty]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const loadPartyStatement = useCallback(
    async (party: string) => {
      if (!party) return;
      const res = await apiRequest<{
        partyId: string;
        totalDebitIrr: number;
        totalCreditIrr: number;
        closingBalanceIrr: number;
        lines: PartyStatementLine[];
      }>(`/api/accounting/v2/party-statement?partyId=${encodeURIComponent(party)}`);
      if (res.ok && res.data) {
        setStatement(res.data);
      }
    },
    [apiRequest]
  );

  useEffect(() => {
    if (tab === 'statements' && selectedParty) {
      void loadPartyStatement(selectedParty);
    }
  }, [tab, selectedParty, loadPartyStatement]);

  const showSuccess = (msg: string) => {
    setError(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleReplenish = async (walletId: string) => {
    const res = await apiRequest<{ ok: boolean; journalEntryId: string }>(
      `/api/accounting/v2/wallets/${encodeURIComponent(walletId)}/replenish`,
      {
        method: 'POST',
        body: JSON.stringify({ amountIrr: Number(replenishAmountIrr) }),
      }
    );
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در شارژ تنخواه' : res.errorEn || 'Replenishment failed');
      return;
    }
    setReplenishTarget(null);
    showSuccess(
      isRtl
        ? `سند شارژ تنخواه (${res.data?.journalEntryId}) با موفقیت صادر شد.`
        : `Petty cash replenishment posted (${res.data?.journalEntryId}).`
    );
    await loadOverview();
    onLedgerMutated?.();
  };

  const handleRegisterCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await apiRequest<{ ok: boolean; id: string }>('/api/accounting/v2/checks', {
      method: 'POST',
      body: JSON.stringify({
        direction: chkDirection,
        sayadiId: chkSayadiId,
        bankName: chkBank,
        partyName: chkParty,
        amountIrr: Number(chkAmountIrr),
        dueDate: new Date(chkDueDate).toISOString(),
      }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در ثبت چک صیادی' : res.errorEn || 'Failed to register check');
      return;
    }
    setChkSayadiId('');
    setChkParty('');
    setChkAmountIrr('');
    showSuccess(isRtl ? 'چک صیادی در دفتر اسناد ثبت شد.' : 'Sayadi check registered.');
    await loadOverview();
  };

  const handleUpdateCheckStatus = async (checkId: string, status: SayadiCheckRecord['status']) => {
    const res = await apiRequest<{ ok: boolean; journalEntryId?: string | null }>(
      `/api/accounting/v2/checks/${encodeURIComponent(checkId)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    );
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در تغییر وضعیت چک' : res.errorEn || 'Status update failed');
      return;
    }
    showSuccess(
      res.data?.journalEntryId
        ? isRtl
          ? `چک پاس شد و سند حسابداری ${res.data.journalEntryId} صادر گردید.`
          : `Check cleared & balanced GL journal ${res.data.journalEntryId} posted.`
        : isRtl
        ? `وضعیت چک به ${status} تغییر یافت.`
        : `Check status updated to ${status}.`
    );
    await loadOverview();
    onLedgerMutated?.();
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/accounting/v2/accounts', {
      method: 'POST',
      body: JSON.stringify({
        code: coaCode,
        nameFa: coaNameFa,
        nameEn: coaNameEn,
        accountType: coaType,
        parentCode: coaParent || null,
      }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در افزودن حساب' : res.errorEn || 'Could not add GL account');
      return;
    }
    setCoaCode('');
    setCoaNameFa('');
    setCoaNameEn('');
    showSuccess(isRtl ? 'حساب جدید به کدینگ اضافه شد.' : 'GL Account added to Chart of Accounts.');
    await loadOverview();
  };

  const handleToggleAccount = async (acc: CoaAccountV2Record) => {
    const res = await apiRequest(`/api/accounting/v2/accounts/${encodeURIComponent(acc.code)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !acc.isActive }),
    });
    if (res.ok) {
      await loadOverview();
    }
  };

  const handleLockPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/accounting/v2/periods/lock', {
      method: 'POST',
      body: JSON.stringify({ periodKey: lockPeriodKey }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در بستن دوره' : res.errorEn || 'Period lock failed');
      return;
    }
    showSuccess(isRtl ? `دوره مالی ${lockPeriodKey} قفل شد.` : `Fiscal period ${lockPeriodKey} locked.`);
    await loadOverview();
  };

  const handleUnlockPeriod = async (periodKey: string) => {
    const res = await apiRequest(`/api/accounting/v2/periods/${encodeURIComponent(periodKey)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showSuccess(isRtl ? `قفل دوره ${periodKey} باز شد.` : `Fiscal period ${periodKey} unlocked.`);
      await loadOverview();
    }
  };

  const tabs: Array<{ id: V2Tab; labelFa: string; labelEn: string; icon: React.ReactNode }> = [
    { id: 'wallets', labelFa: 'بانک، صندوق و تنخواه', labelEn: 'Banks & Petty Cash', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'checks', labelFa: 'چک‌های صیادی (PDC)', labelEn: 'Sayadi Checks', icon: <CreditCard className="w-3.5 h-3.5" /> },
    { id: 'costing', labelFa: 'بهای تمام‌شده کیت و حاشیه سود', labelEn: 'Kit Unit Costing', icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'coa', labelFa: 'کدینگ پویا (CoA)', labelEn: 'Dynamic CoA', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'statements', labelFa: 'گردش تفصیلی اشخاص و قفل دوره', labelEn: 'Party Statements & Locks', icon: <Lock className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4 border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-[#fbfbfb]">
            {isRtl ? 'خزانه‌داری، چک صیادی، بهای تمام‌شده و دفتر تفصیلی (Accounting v2)' : 'Treasury, Sayadi Checks, Kit Unit Costing & Party Ledgers'}
          </h3>
          <p className="text-xs text-[#8f7e74]">
            {isRtl
              ? 'کنترل چندحسابی بانکی، تنخواه جمهوری، یادآور ۳ روزه چک صیادی و قفل دوره‌های مالی بسته‌شده.'
              : 'Multi-bank & petty cash control, Sayadi check maturity alerts, true kit MAC+labor costing, and fiscal period locking.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-sm text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-[#c1552c]/20 text-[#ff7f41] border border-[#c1552c]/50'
                  : 'bg-[#0d0f16] text-[#9b8d84] border border-white/10 hover:text-white'
              }`}
            >
              {t.icon}
              <span>{isRtl ? t.labelFa : t.labelEn}</span>
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-sm bg-emerald-500/10 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-sm bg-red-500/10 border border-red-500/35 text-red-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading || !overview ? (
        <div className="p-6 text-center text-xs text-[#8f7e74]">
          {isRtl ? 'در حال همگام‌سازی خزانه‌داری...' : 'Syncing treasury & costing data...'}
        </div>
      ) : (
        <>
          {/* TAB 1: Multi-Bank, Workshop Safe & Staff Petty Cash */}
          {tab === 'wallets' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {overview.wallets.map((w) => (
                <div
                  key={w.id}
                  className="p-4 rounded-sm bg-[#0d0f16] border border-white/10 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#8f7e74]">
                      <span>{w.walletType} · GL {w.glAccountCode}</span>
                      <span>{w.code}</span>
                    </div>
                    <h4 className="text-sm font-bold text-[#fbfbfb]">
                      {isRtl ? w.titleFa : w.titleEn}
                    </h4>
                    <div className="font-mono text-lg font-bold text-emerald-400 tabular-nums">
                      {formatMoney(w.balanceIrr, currency)}
                    </div>
                    <div className="text-[11px] font-mono text-[#8f7e74] space-y-0.5" dir="ltr">
                      {w.shebaIban && <div>IBAN: {w.shebaIban}</div>}
                      {w.cardNumber && <div>CARD: {w.cardNumber}</div>}
                      {w.custodianName && <div>Custodian: {w.custodianName}</div>}
                    </div>
                  </div>

                  {canManage && w.walletType !== 'BANK' && (
                    <div className="pt-2 border-t border-white/8">
                      {replenishTarget === w.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            dir="ltr"
                            value={replenishAmountIrr}
                            onChange={(e) => setReplenishAmountIrr(e.target.value)}
                            className="flex-1 bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white"
                            placeholder="IRR"
                          />
                          <button
                            type="button"
                            onClick={() => void handleReplenish(w.id)}
                            className="px-3 py-1.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer"
                          >
                            {isRtl ? 'ثبت سند' : 'Post'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setReplenishTarget(w.id)}
                          className="w-full py-1.5 text-xs font-semibold text-[#ff7f41] hover:text-white border border-[#ff7f41]/35 hover:border-[#ff7f41] rounded-sm cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'شارژ تنخواه با سند دوبل' : '1-Click Replenish Voucher'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: Iranian Sayadi Post-Dated Check Register */}
          {tab === 'checks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 bg-[#0d0f16] border border-white/10 rounded-sm overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead className="bg-[#080a0f] text-[#8f7e74] font-mono border-b border-white/10">
                    <tr>
                      <th className="p-3 text-start">{isRtl ? 'نوع / شناسه صیادی' : 'Type / Sayadi ID'}</th>
                      <th className="p-3 text-start">{isRtl ? 'طرف‌حساب و بانک' : 'Party & Bank'}</th>
                      <th className="p-3 text-end">{isRtl ? 'مبلغ' : 'Amount'}</th>
                      <th className="p-3 text-start">{isRtl ? 'سررسید' : 'Due Date'}</th>
                      <th className="p-3 text-start">{isRtl ? 'وضعیت' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {overview.sayadiChecks.map((chk) => {
                      const daysLeft = Math.ceil(
                        (new Date(chk.dueDate).getTime() - Date.now()) / 86400000
                      );
                      const isSoon = daysLeft <= 3 && (chk.status === 'IN_SAFE' || chk.status === 'DEPOSITED');
                      return (
                        <tr key={chk.id} className="hover:bg-white/[0.02]">
                          <td className="p-3">
                            <div className={`font-mono text-[11px] font-bold ${chk.direction === 'RECEIVABLE' ? 'text-emerald-400' : 'text-amber-400'}`}>
                              {chk.direction}
                            </div>
                            <div className="font-mono text-[#fbfbfb] tabular-nums" dir="ltr">
                              {chk.sayadiId}
                            </div>
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-[#fbfbfb]">{chk.partyName}</div>
                            <div className="text-[11px] text-[#8f7e74]">{chk.bankName}</div>
                          </td>
                          <td className="p-3 text-end font-mono font-bold text-[#fbfbfb] tabular-nums">
                            {formatMoney(chk.amountIrr, currency)}
                          </td>
                          <td className="p-3 font-mono tabular-nums">
                            <div className={isSoon ? 'text-amber-300 font-bold' : 'text-[#c8bcb4]'}>
                              {chk.dueDate.slice(0, 10)}
                            </div>
                            <div className="text-[10px] text-[#8f7e74]">
                              {daysLeft >= 0 ? `${daysLeft}d left` : `${Math.abs(daysLeft)}d overdue`}
                            </div>
                          </td>
                          <td className="p-3">
                            {canManage ? (
                              <select
                                value={chk.status}
                                onChange={(e) =>
                                  void handleUpdateCheckStatus(
                                    chk.id,
                                    e.target.value as SayadiCheckRecord['status']
                                  )
                                }
                                className="bg-[#06070b] border border-white/15 rounded-sm px-2 py-1 text-[11px] font-mono text-white"
                              >
                                <option value="IN_SAFE">IN_SAFE</option>
                                <option value="DEPOSITED">DEPOSITED</option>
                                <option value="CLEARED">CLEARED (Post GL)</option>
                                <option value="BOUNCED">BOUNCED</option>
                                <option value="ENDORSED">ENDORSED</option>
                              </select>
                            ) : (
                              <span className="font-mono text-[11px] text-[#c8bcb4]">{chk.status}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {canManage && (
                <form
                  onSubmit={handleRegisterCheck}
                  className="lg:col-span-4 p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3 h-fit"
                >
                  <h4 className="text-sm font-bold text-[#fbfbfb]">
                    {isRtl ? 'ثبت چک صیادی جدید' : 'Register Sayadi Check'}
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={chkDirection}
                      onChange={(e) => setChkDirection(e.target.value as 'RECEIVABLE' | 'PAYABLE')}
                      className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs text-white"
                    >
                      <option value="RECEIVABLE">{isRtl ? 'دریافتنی' : 'Receivable'}</option>
                      <option value="PAYABLE">{isRtl ? 'پرداختنی' : 'Payable'}</option>
                    </select>
                    <input
                      type="date"
                      required
                      value={chkDueDate}
                      onChange={(e) => setChkDueDate(e.target.value)}
                      className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    minLength={16}
                    maxLength={16}
                    dir="ltr"
                    value={chkSayadiId}
                    onChange={(e) => setChkSayadiId(e.target.value.replace(/\D/g, '').slice(0, 16))}
                    placeholder="16-digit Sayadi ID"
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white dir-ltr"
                  />
                  <input
                    type="text"
                    required
                    value={chkParty}
                    onChange={(e) => setChkParty(e.target.value)}
                    placeholder={isRtl ? 'نام مشتری OEM یا تامین‌کننده' : 'Party (VIP OEM / Supplier)'}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={chkBank}
                      onChange={(e) => setChkBank(e.target.value)}
                      placeholder="Bank"
                      className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      required
                      min={1}
                      dir="ltr"
                      value={chkAmountIrr}
                      onChange={(e) => setChkAmountIrr(e.target.value)}
                      placeholder="Amount (IRR)"
                      className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white dir-ltr"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer"
                  >
                    {isRtl ? 'ثبت در دفتر چک‌ها' : 'Register Post-Dated Check'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TAB 3: True Kit Unit Costing & OEM Profitability */}
          {tab === 'costing' && (
            <div className="bg-[#0d0f16] border border-white/10 rounded-sm overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="bg-[#080a0f] text-[#8f7e74] font-mono border-b border-white/10">
                  <tr>
                    <th className="p-3 text-start">{isRtl ? 'کیت صنعتی' : 'Industrial Kit'}</th>
                    <th className="p-3 text-end">{isRtl ? 'قطعات (MAC)' : 'BOM MAC'}</th>
                    <th className="p-3 text-end">{isRtl ? 'ضایعات ۳٪' : 'Scrap 3%'}</th>
                    <th className="p-3 text-end">{isRtl ? 'دستمزد کنتراتی' : 'Piecework'}</th>
                    <th className="p-3 text-end">{isRtl ? 'دوباره‌کاری' : 'Rework'}</th>
                    <th className="p-3 text-end">{isRtl ? 'بهای تمام‌شده واقعی' : 'True Unit Cost'}</th>
                    <th className="p-3 text-end">{isRtl ? 'قیمت فروش' : 'Selling Price'}</th>
                    <th className="p-3 text-end">{isRtl ? 'حاشیه سود' : 'Gross Margin'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 font-mono tabular-nums">
                  {overview.kitCosting.map((k) => (
                    <tr key={k.kitId} className="hover:bg-white/[0.02]">
                      <td className="p-3 font-sans">
                        <div className="font-semibold text-[#fbfbfb]">{isRtl ? k.nameFa : k.nameEn}</div>
                        <div className="font-mono text-[11px] text-[#8f7e74]">{k.kitCode}</div>
                      </td>
                      <td className="p-3 text-end text-[#c8bcb4]">{formatMoney(k.bomMacIrr, currency)}</td>
                      <td className="p-3 text-end text-amber-300">{formatMoney(k.scrapInflationIrr, currency)}</td>
                      <td className="p-3 text-end text-[#c8bcb4]">{formatMoney(k.pieceworkLaborIrr, currency)}</td>
                      <td className="p-3 text-end text-[#8f7e74]">{formatMoney(k.reworkAllocIrr, currency)}</td>
                      <td className="p-3 text-end font-bold text-[#fbfbfb]">{formatMoney(k.trueUnitCostIrr, currency)}</td>
                      <td className="p-3 text-end text-emerald-300">{formatMoney(k.sellingPriceIrr, currency)}</td>
                      <td className="p-3 text-end">
                        <span
                          className={`font-bold ${
                            k.grossMarginPct >= 25
                              ? 'text-emerald-400'
                              : k.grossMarginPct >= 15
                              ? 'text-amber-300'
                              : 'text-red-400'
                          }`}
                        >
                          {k.grossMarginPct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 4: Dynamic Chart of Accounts */}
          {tab === 'coa' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 bg-[#0d0f16] border border-white/10 rounded-sm overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead className="bg-[#080a0f] text-[#8f7e74] font-mono border-b border-white/10">
                    <tr>
                      <th className="p-3 text-start">{isRtl ? 'کد / والد' : 'Code / Parent'}</th>
                      <th className="p-3 text-start">{isRtl ? 'عنوان حساب' : 'Account Title'}</th>
                      <th className="p-3 text-start">{isRtl ? 'گروه' : 'Type'}</th>
                      <th className="p-3 text-end">{isRtl ? 'مانده' : 'Net Balance'}</th>
                      <th className="p-3 text-end">{isRtl ? 'وضعیت' : 'State'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {overview.coaTree.map((acc) => (
                      <tr key={acc.code} className={!acc.isActive ? 'opacity-50' : ''}>
                        <td className="p-3 font-mono text-[#ff7f41]">
                          {acc.code}
                          {acc.parentCode && <span className="text-[#8f7e74]"> ← {acc.parentCode}</span>}
                        </td>
                        <td className="p-3 text-[#fbfbfb] font-medium">
                          {isRtl ? acc.nameFa : acc.nameEn}
                        </td>
                        <td className="p-3 font-mono text-[11px] text-[#8f7e74]">{acc.accountType}</td>
                        <td className="p-3 text-end font-mono tabular-nums text-[#fbfbfb]">
                          {formatMoney(acc.netBalanceIrr, currency)}
                        </td>
                        <td className="p-3 text-end">
                          {canManage ? (
                            <button
                              type="button"
                              onClick={() => void handleToggleAccount(acc)}
                              className="text-[11px] font-mono text-[#c8bcb4] hover:text-white underline cursor-pointer"
                            >
                              {acc.isActive ? (isRtl ? 'بایگانی' : 'Archive') : (isRtl ? 'فعال‌سازی' : 'Restore')}
                            </button>
                          ) : (
                            <span className="font-mono text-[11px] text-[#8f7e74]">
                              {acc.isActive ? 'ACTIVE' : 'ARCHIVED'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {canManage && (
                <form
                  onSubmit={handleAddAccount}
                  className="lg:col-span-4 p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3 h-fit"
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-[#fbfbfb]">
                    <Plus className="w-4 h-4 text-[#ff7f41]" />
                    <span>{isRtl ? 'افزودن کد حساب جدید' : 'Add GL Account'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={coaCode}
                      onChange={(e) => setCoaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Code (e.g. 5410)"
                      className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white dir-ltr"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={coaParent}
                      onChange={(e) => setCoaParent(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Parent (e.g. 5000)"
                      className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white dir-ltr"
                    />
                  </div>
                  <select
                    value={coaType}
                    onChange={(e) => setCoaType(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                  >
                    <option value="ASSET">ASSET</option>
                    <option value="LIABILITY">LIABILITY</option>
                    <option value="EQUITY">EQUITY</option>
                    <option value="REVENUE">REVENUE</option>
                    <option value="COGS">COGS</option>
                    <option value="EXPENSE">EXPENSE</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={coaNameFa}
                    onChange={(e) => setCoaNameFa(e.target.value)}
                    placeholder="نام حساب (فارسی)"
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={coaNameEn}
                    onChange={(e) => setCoaNameEn(e.target.value)}
                    placeholder="Account Name (English)"
                    className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white dir-ltr"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer"
                  >
                    {isRtl ? 'ثبت در کدینگ حسابداری' : 'Add to Chart of Accounts'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TAB 5: Detailed Party Statement & Fiscal Period Locking */}
          {tab === 'statements' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 bg-[#0d0f16] border border-white/10 rounded-sm p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedParty}
                      onChange={(e) => setSelectedParty(e.target.value)}
                      className="bg-[#06070b] border border-white/15 rounded-sm px-3 py-1.5 text-xs text-white"
                    >
                      {overview.parties.map((p) => (
                        <option key={p.partyId} value={p.partyId}>
                          {p.partyId} ({p.partyType})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 text-xs font-semibold border border-white/15 hover:border-[#ff7f41] text-[#c8bcb4] hover:text-white rounded-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'چاپ صورت‌حساب تفصیلی' : 'Print Statement'}</span>
                  </button>
                </div>

                {statement && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums border-y border-white/8 py-3">
                      <div>
                        <div className="text-[#8f7e74]">{isRtl ? 'جمع بدهکار' : 'Total Debit'}</div>
                        <div className="font-bold text-[#fbfbfb]">{formatMoney(statement.totalDebitIrr, currency)}</div>
                      </div>
                      <div>
                        <div className="text-[#8f7e74]">{isRtl ? 'جمع بستانکار' : 'Total Credit'}</div>
                        <div className="font-bold text-[#fbfbfb]">{formatMoney(statement.totalCreditIrr, currency)}</div>
                      </div>
                      <div className="sm:text-end">
                        <div className="text-[#8f7e74]">{isRtl ? 'مانده نهایی' : 'Closing Balance'}</div>
                        <div className="font-bold text-emerald-400">{formatMoney(statement.closingBalanceIrr, currency)}</div>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-start">
                        <thead className="text-[#8f7e74] font-mono border-b border-white/10">
                          <tr>
                            <th className="py-2 text-start">{isRtl ? 'تاریخ / سند' : 'Date / JE'}</th>
                            <th className="py-2 text-start">{isRtl ? 'شرح و حساب' : 'Memo & Account'}</th>
                            <th className="py-2 text-end">{isRtl ? 'بدهکار' : 'Debit'}</th>
                            <th className="py-2 text-end">{isRtl ? 'بستانکار' : 'Credit'}</th>
                            <th className="py-2 text-end">{isRtl ? 'مانده تجمعی' : 'Running'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/6 font-mono tabular-nums">
                          {statement.lines.map((l, idx) => (
                            <tr key={`${l.journalId}-${idx}`}>
                              <td className="py-2 text-[#8f7e74]">
                                {l.postingDate.slice(0, 10)} · {l.journalId}
                              </td>
                              <td className="py-2 font-sans text-[#fbfbfb]">
                                <div>{l.memo}</div>
                                <div className="font-mono text-[10px] text-[#8f7e74]">
                                  {l.accountCode} · {isRtl ? l.accountNameFa : l.accountNameEn}
                                </div>
                              </td>
                              <td className="py-2 text-end text-[#c8bcb4]">
                                {l.debitIrr > 0 ? formatMoney(l.debitIrr, currency) : '—'}
                              </td>
                              <td className="py-2 text-end text-[#c8bcb4]">
                                {l.creditIrr > 0 ? formatMoney(l.creditIrr, currency) : '—'}
                              </td>
                              <td className="py-2 text-end font-bold text-[#fbfbfb]">
                                {formatMoney(l.runningBalanceIrr, currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {/* Fiscal Period Locking */}
              <div className="lg:col-span-4 p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4 h-fit">
                <div>
                  <h4 className="text-sm font-bold text-[#fbfbfb]">
                    {isRtl ? 'بستن و قفل دوره مالی' : 'Fiscal Period Locking'}
                  </h4>
                  <p className="text-[11px] text-[#8f7e74] mt-0.5">
                    {isRtl
                      ? 'ثبت هرگونه سند حسابداری با تاریخ متعلق به ماه‌های قفل‌شده توسط هسته دیتابیس مسدود می‌شود.'
                      : 'Prevents backdated journal entries or edits inside closed fiscal months.'}
                  </p>
                </div>

                {canManage && (
                  <form onSubmit={handleLockPeriod} className="flex items-center gap-2">
                    <input
                      type="month"
                      required
                      value={lockPeriodKey}
                      onChange={(e) => setLockPeriodKey(e.target.value)}
                      className="flex-1 bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer flex items-center gap-1"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'قفل دوره' : 'Lock'}</span>
                    </button>
                  </form>
                )}

                <div className="divide-y divide-white/8 border-t border-white/8">
                  {overview.fiscalLocks.length === 0 ? (
                    <div className="py-4 text-xs text-[#8f7e74]">
                      {isRtl ? 'هیچ دوره مالی هنوز قفل نشده است.' : 'No fiscal periods locked yet.'}
                    </div>
                  ) : (
                    overview.fiscalLocks.map((fl) => (
                      <div key={fl.periodKey} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-mono font-bold text-amber-300">{fl.periodKey}</div>
                          <div className="text-[11px] text-[#8f7e74]">
                            {fl.lockedBy} · {fl.lockedAt.slice(0, 10)}
                          </div>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => void handleUnlockPeriod(fl.periodKey)}
                            className="text-[11px] text-[#c8bcb4] hover:text-white flex items-center gap-1 cursor-pointer"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>{isRtl ? 'بازگشایی' : 'Unlock'}</span>
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
