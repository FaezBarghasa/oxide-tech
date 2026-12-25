import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Cpu,
  FlaskConical,
  FileText,
  Radar,
  ArrowRightCircle,
  Plus,
  CheckCircle2,
  AlertCircle,
  Wrench,
  BellPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import type {
  CrmAccount360Record,
  CrmQuoteRecord,
  CrmSampleRecord,
} from '../../types/auth';

interface CrmV2PanelsProps {
  lang: 'fa' | 'en';
}

type CrmV2Tab = 'accounts360' | 'samples' | 'quotes' | 'radar';

interface CrmV2Overview {
  accounts: CrmAccount360Record[];
  samples: CrmSampleRecord[];
  quotes: CrmQuoteRecord[];
  kits: Array<{ id: string; code: string; nameFa: string; nameEn: string; approvedPriceToman: number }>;
  defaultTaxPct: number;
  defaultPrepaymentPct: number;
}

export const CrmV2Panels: React.FC<CrmV2PanelsProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [tab, setTab] = useState<CrmV2Tab>('accounts360');
  const [data, setData] = useState<CrmV2Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Quick Add Contact / Machine Fleet
  const [selectedAccId, setSelectedAccId] = useState<string>('');
  const [contactName, setContactName] = useState('');
  const [contactRole, setContactRole] = useState('Purchasing Manager');
  const [contactPhone, setContactPhone] = useState('');

  // New Sample Form
  const [smpAccountId, setSmpAccountId] = useState('');
  const [smpKitCode, setSmpKitCode] = useState('KIT-LAMINAR-ISO5');
  const [smpSpecs, setSmpSpecs] = useState('');
  const [smpWaybill, setSmpWaybill] = useState('');

  // Smart Tiered Proforma Builder Form
  const [qtAccountId, setQtAccountId] = useState('');
  const [qtKitCode, setQtKitCode] = useState('KIT-LAMINAR-ISO5');
  const [qtQty, setQtQty] = useState('25');
  const [qtPrepaymentPct, setQtPrepaymentPct] = useState('50');
  const [qtTaxPct, setQtTaxPct] = useState('0');

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<CrmV2Overview>('/api/crm/v2/overview');
    if (res.ok && res.data) {
      setData(res.data);
      if (res.data.accounts.length > 0) {
        setSelectedAccId((prev) => prev || res.data!.accounts[0].id);
        setSmpAccountId((prev) => prev || res.data!.accounts[0].id);
        setQtAccountId((prev) => prev || res.data!.accounts[0].id);
      }
      setQtTaxPct(String(res.data.defaultTaxPct ?? 0));
      setQtPrepaymentPct(String(res.data.defaultPrepaymentPct ?? 50));
    }
    setLoading(false);
  }, [apiRequest]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toast = (msg: string) => {
    setError(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccId) return;
    const res = await apiRequest(`/api/crm/v2/accounts/${encodeURIComponent(selectedAccId)}/contacts`, {
      method: 'POST',
      body: JSON.stringify({ fullName: contactName, roleTitle: contactRole, phone: contactPhone }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در افزودن مخاطب' : res.errorEn || 'Could not add contact');
      return;
    }
    setContactName('');
    setContactPhone('');
    toast(isRtl ? 'مخاطب جدید به پرونده کارخانه اضافه شد.' : 'Contact added to 360° Factory Account.');
    await loadData();
  };

  const handleCreateSample = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/crm/v2/samples', {
      method: 'POST',
      body: JSON.stringify({
        accountId: smpAccountId,
        kitCode: smpKitCode,
        sampleSpecs: smpSpecs,
        dispatchWaybill: smpWaybill || undefined,
      }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در ثبت نمونه' : res.errorEn || 'Could not dispatch sample');
      return;
    }
    setSmpSpecs('');
    setSmpWaybill('');
    toast(
      isRtl
        ? 'نمونه اولیه ثبت و یادآور پیگیری به لیست کارها (To-Do) اضافه شد.'
        : 'Engineering sample logged & follow-up SLA synced to To-Do Hub.'
    );
    await loadData();
  };

  const handleUpdateSampleStatus = async (sampleId: string, status: CrmSampleRecord['status']) => {
    const res = await apiRequest(`/api/crm/v2/samples/${encodeURIComponent(sampleId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast(isRtl ? `وضعیت نمونه به ${status} تغییر یافت.` : `Sample status updated to ${status}.`);
      await loadData();
    }
  };

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ ok: boolean; id: string; tierLabel: string }>('/api/crm/v2/quotes', {
      method: 'POST',
      body: JSON.stringify({
        accountId: qtAccountId,
        kitCode: qtKitCode,
        qty: Number(qtQty),
        prepaymentPct: Number(qtPrepaymentPct),
        taxPct: Number(qtTaxPct),
      }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در صدور پیش‌فاکتور' : res.errorEn || 'Quote creation failed');
      return;
    }
    toast(
      isRtl
        ? `پیش‌فاکتور هوشمند ${res.data?.id} (${res.data?.tierLabel}) صادر شد.`
        : `Tiered Proforma ${res.data?.id} generated (${res.data?.tierLabel}).`
    );
    await loadData();
  };

  const handleConvertQuote = async (quoteId: string) => {
    const res = await apiRequest<{ ok: boolean; orderId: string }>(
      `/api/crm/v2/quotes/${encodeURIComponent(quoteId)}/convert-order`,
      { method: 'POST', body: JSON.stringify({}) }
    );
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در تبدیل به سفارش' : res.errorEn || 'Conversion failed');
      return;
    }
    toast(
      isRtl
        ? `پیش‌فاکتور با موفقیت به سفارش تولید ${res.data?.orderId} تبدیل شد.`
        : `Proforma converted into live VIP Production Order ${res.data?.orderId}.`
    );
    await loadData();
  };

  const handleScheduleOutreach = async (accountId: string, company: string) => {
    const res = await apiRequest(`/api/crm/v2/accounts/${encodeURIComponent(accountId)}/outreach-todo`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (res.ok) {
      toast(
        isRtl
          ? `یادآور تماس پیگیری سفارش مجدد برای ${company} در To-Do ثبت شد.`
          : `Reorder outreach To-Do scheduled for ${company}.`
      );
    }
  };

  const selectedAccount = data?.accounts.find((a) => a.id === selectedAccId) || data?.accounts[0];
  const selectedKit = data?.kits.find((k) => k.code === qtKitCode);
  const parsedQty = Math.max(1, Number(qtQty) || 1);
  const previewDiscount = parsedQty >= 50 ? 8 : parsedQty >= 20 ? 4 : 0;
  const previewUnitIrr = selectedKit ? Math.round(selectedKit.approvedPriceToman * 10 * (1 - previewDiscount / 100)) : 0;
  const previewTotalIrr = Math.round(previewUnitIrr * parsedQty * (1 + (Number(qtTaxPct) || 0) / 100));

  const tabs: Array<{ id: CrmV2Tab; labelFa: string; labelEn: string; icon: React.ReactNode }> = [
    { id: 'accounts360', labelFa: 'پرونده ۳۶۰° کارخانه‌ها و ناوگان', labelEn: '360° Factory Accounts', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'samples', labelFa: 'نمونه‌سازی مهندسی (Samples)', labelEn: 'Engineering Samples', icon: <FlaskConical className="w-3.5 h-3.5" /> },
    { id: 'quotes', labelFa: 'پیش‌فاکتور پلکانی هوشمند', labelEn: 'Tiered Proforma Builder', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'radar', labelFa: 'رادار تاخیر سفارش مجدد', labelEn: 'Reorder Gap Radar', icon: <Radar className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4 border-t border-white/10 pt-6 text-start">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-[#fbfbfb]">
            {isRtl ? 'مدیریت ۳۶۰° کارخانه‌های OEM، نمونه‌سازی و پیش‌فاکتور هوشمند (CRM v2)' : '360° OEM Factory Accounts, Sample Pipeline & Smart Proforma'}
          </h3>
          <p className="text-xs text-[#8f7e74]">
            {isRtl
              ? 'امتیاز سلامت کارخانه (۰–۱۰۰)، ناوگان دستگاه‌ها، بازخورد RMA میدانی و تبدیل تک‌کلیکی پیش‌فاکتور به سفارش.'
              : 'Weighted OEM Health Score (0-100), machine fleet mapping, field RMA feedback loop, and 1-click quote-to-order conversion.'}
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

      {loading || !data ? (
        <div className="p-6 text-center text-xs text-[#8f7e74]">
          {isRtl ? 'در حال بارگذاری پرونده‌های OEM...' : 'Loading 360° OEM factory profiles...'}
        </div>
      ) : (
        <>
          {/* TAB 1: 360° Factory Accounts, Contacts, Machine Fleet & Field RMA Feedback */}
          {tab === 'accounts360' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Factory List */}
              <div className="lg:col-span-5 bg-[#0d0f16] border border-white/10 rounded-sm divide-y divide-white/8">
                {data.accounts.map((acc) => {
                  const active = selectedAccount?.id === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setSelectedAccId(acc.id)}
                      className={`w-full p-3.5 text-start flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        active ? 'bg-[#c1552c]/12' : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#fbfbfb] truncate">
                          {isRtl ? acc.companyFa : acc.companyEn}
                        </div>
                        <div className="text-[11px] font-mono text-[#8f7e74] truncate">
                          {acc.factoryCity} · {acc.monthlyPotentialBoards} boards/mo · {acc.contacts.length} contacts
                        </div>
                      </div>
                      <div className="text-end shrink-0 font-mono">
                        <div
                          className={`text-sm font-bold tabular-nums ${
                            acc.healthScore >= 80
                              ? 'text-emerald-400'
                              : acc.healthScore >= 60
                              ? 'text-amber-300'
                              : 'text-red-400'
                          }`}
                        >
                          {acc.healthScore}/100
                        </div>
                        <div className="text-[10px] text-[#8f7e74]">{acc.reorderStatus}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 360° Selected Account Workspace */}
              {selectedAccount && (
                <div className="lg:col-span-7 bg-[#0d0f16] border border-white/10 rounded-sm p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/8 pb-4">
                    <div>
                      <h4 className="font-display text-lg font-bold text-[#fbfbfb]">
                        {isRtl ? selectedAccount.companyFa : selectedAccount.companyEn}
                      </h4>
                      <p className="text-xs font-mono text-[#8f7e74] mt-0.5">
                        {selectedAccount.factoryCity} · Tax {selectedAccount.billingTaxPct}% · Prepay {selectedAccount.customPrepaymentPct}% · Cadence {selectedAccount.normalReorderDays}d
                      </p>
                    </div>
                    <div className="font-mono text-end">
                      <div className="text-[11px] text-[#8f7e74]">{isRtl ? 'امتیاز سلامت OEM' : 'OEM Health Score'}</div>
                      <div className="text-2xl font-bold text-emerald-400 tabular-nums">{selectedAccount.healthScore}</div>
                    </div>
                  </div>

                  {/* Machine Fleet */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#ff7f41]">
                      <Cpu className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'ناوگان دستگاه‌ها و کنترلرهای هدف' : 'OEM Machine Fleet & Target Controllers'}</span>
                    </div>
                    {selectedAccount.fleet.length === 0 ? (
                      <p className="text-xs text-[#8f7e74]">{isRtl ? 'دستگاهی ثبت نشده است.' : 'No machines mapped yet.'}</p>
                    ) : (
                      <div className="divide-y divide-white/6 border border-white/8 rounded-sm bg-[#080a0f]">
                        {selectedAccount.fleet.map((f) => (
                          <div key={f.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                            <div>
                              <div className="font-semibold text-[#fbfbfb]">{f.machineType}</div>
                              {f.customFirmwareNotes && (
                                <div className="text-[11px] text-[#8f7e74]">{f.customFirmwareNotes}</div>
                              )}
                            </div>
                            <div className="text-end font-mono shrink-0">
                              <div className="text-[#ff7f41] font-bold">{f.targetKitCode}</div>
                              <div className="text-[11px] text-[#8f7e74]">{f.monthlyVolume} pcs/mo</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Multi-Contact Hierarchy + Inline Add */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#fbfbfb]">
                      {isRtl ? 'ساختار مخاطبین کارخانه (مدیریت، خرید، R&D)' : 'Factory Contacts (CEO, Purchasing, R&D)'}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedAccount.contacts.map((c) => (
                        <div key={c.id} className="p-2.5 rounded-sm bg-[#080a0f] border border-white/8 text-xs">
                          <div className="font-semibold text-[#fbfbfb]">{c.fullName}</div>
                          <div className="text-[11px] text-[#8f7e74]">
                            {c.roleTitle} {c.phone ? `· ${c.phone}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                    <form onSubmit={handleAddContact} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder={isRtl ? 'نام مخاطب' : 'Contact name'}
                        className="bg-[#06070b] border border-white/12 rounded-sm px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={contactRole}
                        onChange={(e) => setContactRole(e.target.value)}
                        placeholder="Role"
                        className="bg-[#06070b] border border-white/12 rounded-sm px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="tel"
                        dir="ltr"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="0912..."
                        className="bg-[#06070b] border border-white/12 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white dir-ltr"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'افزودن' : 'Add'}</span>
                      </button>
                    </form>
                  </div>

                  {/* CRM-to-RMA Field Feedback Loop */}
                  <div className="space-y-2 pt-2 border-t border-white/8">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <Wrench className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'بازخورد میدانی تعمیرات (CRM-to-RMA Loop)' : 'Field RMA Tickets Linked to This Factory'}</span>
                    </div>
                    {selectedAccount.fieldRmas.length === 0 ? (
                      <p className="text-xs text-emerald-400">
                        {isRtl ? 'صفر خرابی میدانی ثبت‌شده برای این کارخانه.' : 'Zero field RMA tickets logged for this factory.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-white/6 border border-white/8 rounded-sm bg-[#080a0f]">
                        {selectedAccount.fieldRmas.map((r) => (
                          <div key={r.id} className="p-2.5 flex items-center justify-between text-xs">
                            <div>
                              <span className="font-mono text-[#ff7f41]">{r.id}</span> ·{' '}
                              <span className="text-[#fbfbfb]">{r.kitNameEn}</span>
                              <div className="text-[11px] text-[#8f7e74]">{r.damageReason}</div>
                            </div>
                            <span className="font-mono text-[11px] text-amber-300 uppercase">{r.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Engineering Sample & Prototype Evaluation Pipeline */}
          {tab === 'samples' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 bg-[#0d0f16] border border-white/10 rounded-sm divide-y divide-white/8">
                {data.samples.map((s) => (
                  <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-[#8f7e74]">
                        {s.id} · {s.kitCode} · Follow-up: {s.followupDueAt.slice(0, 10)}
                        {s.dispatchWaybill ? ` · Waybill ${s.dispatchWaybill}` : ''}
                      </div>
                      <div className="text-sm font-bold text-[#fbfbfb]">
                        {isRtl ? s.companyFa : s.companyEn}
                      </div>
                      <div className="text-xs text-[#c8bcb4]">{s.sampleSpecs}</div>
                      {s.firmwareRevRequest && (
                        <div className="text-xs text-amber-300">
                          {isRtl ? 'درخواست تغییر فریمور:' : 'Firmware Tweak:'} {s.firmwareRevRequest}
                        </div>
                      )}
                    </div>
                    <select
                      value={s.status}
                      onChange={(e) =>
                        void handleUpdateSampleStatus(s.id, e.target.value as CrmSampleRecord['status'])
                      }
                      className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white shrink-0"
                    >
                      <option value="DISPATCHED">DISPATCHED</option>
                      <option value="EVALUATING">EVALUATING</option>
                      <option value="FIRMWARE_TWEAK">FIRMWARE_TWEAK</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="REJECTED">REJECTED</option>
                    </select>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleCreateSample}
                className="lg:col-span-4 p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3 h-fit"
              >
                <h4 className="text-sm font-bold text-[#fbfbfb]">
                  {isRtl ? 'ارسال نمونه مهندسی جدید' : 'Dispatch Engineering Sample'}
                </h4>
                <select
                  value={smpAccountId}
                  onChange={(e) => setSmpAccountId(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs text-white"
                >
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {isRtl ? a.companyFa : a.companyEn}
                    </option>
                  ))}
                </select>
                <select
                  value={smpKitCode}
                  onChange={(e) => setSmpKitCode(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                >
                  {data.kits.map((k) => (
                    <option key={k.code} value={k.code}>
                      {k.code}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={smpSpecs}
                  onChange={(e) => setSmpSpecs(e.target.value)}
                  placeholder={isRtl ? 'مشخصات فنی نمونه (پراب، نمایشگر، فریمور)' : 'Sample specs (probe, OLED, firmware)'}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={smpWaybill}
                  onChange={(e) => setSmpWaybill(e.target.value)}
                  placeholder="Waybill / Peyk Code (Optional)"
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs font-mono text-white dir-ltr"
                />
                <button
                  type="submit"
                  className="w-full py-2 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer"
                >
                  {isRtl ? 'ثبت نمونه + یادآور To-Do' : 'Log Sample & Sync SLA To-Do'}
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: Interactive Volume-Tiered Quote & Proforma Builder */}
          {tab === 'quotes' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-[#0d0f16] border border-white/10 rounded-sm overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead className="bg-[#080a0f] text-[#8f7e74] font-mono border-b border-white/10">
                    <tr>
                      <th className="p-3 text-start">{isRtl ? 'پیش‌فاکتور / کارخانه' : 'Quote / Factory'}</th>
                      <th className="p-3 text-start">{isRtl ? 'کیت و تیراژ' : 'Kit & Tier'}</th>
                      <th className="p-3 text-end">{isRtl ? 'جمع کل (تومان)' : 'Total (Toman)'}</th>
                      <th className="p-3 text-end">{isRtl ? 'تبدیل به سفارش' : 'Convert'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {data.quotes.map((q) => (
                      <tr key={q.id}>
                        <td className="p-3">
                          <div className="font-mono text-[#ff7f41]">{q.id}</div>
                          <div className="font-semibold text-[#fbfbfb]">
                            {isRtl ? q.companyFa : q.companyEn}
                          </div>
                        </td>
                        <td className="p-3 font-mono text-[11px]">
                          <div className="text-[#fbfbfb]">{q.kitCode} × {q.qty}</div>
                          <div className="text-[#8f7e74]">{q.tierLabel} · Tax {q.taxPct}%</div>
                        </td>
                        <td className="p-3 text-end font-mono font-bold text-emerald-400 tabular-nums">
                          {formatMoney(q.totalIrr, 'TOMAN')}
                        </td>
                        <td className="p-3 text-end">
                          {q.status === 'CONVERTED' ? (
                            <span className="font-mono text-[11px] text-emerald-400">
                              ✓ {q.convertedOrderId}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleConvertQuote(q.id)}
                              className="px-2.5 py-1.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-[11px] font-semibold rounded-sm cursor-pointer inline-flex items-center gap-1"
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5" />
                              <span>{isRtl ? 'تبدیل به سفارش' : 'To Order'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <form
                onSubmit={handleCreateQuote}
                className="lg:col-span-5 p-4 rounded-sm bg-[#0d0f16] border border-white/10 space-y-3 h-fit"
              >
                <h4 className="text-sm font-bold text-[#fbfbfb]">
                  {isRtl ? 'صدور پیش‌فاکتور پلکانی هوشمند' : 'Volume-Tiered Proforma Builder'}
                </h4>
                <select
                  value={qtAccountId}
                  onChange={(e) => setQtAccountId(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs text-white"
                >
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {isRtl ? a.companyFa : a.companyEn}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={qtKitCode}
                    onChange={(e) => setQtKitCode(e.target.value)}
                    className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
                  >
                    {data.kits.map((k) => (
                      <option key={k.code} value={k.code}>
                        {k.code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    dir="ltr"
                    value={qtQty}
                    onChange={(e) => setQtQty(e.target.value)}
                    placeholder="Qty"
                    className="bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white dir-ltr"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-[#8f7e74] mb-1">
                      {isRtl ? 'پیش‌پرداخت (%)' : 'Prepayment (%)'}
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      dir="ltr"
                      value={qtPrepaymentPct}
                      onChange={(e) => setQtPrepaymentPct(e.target.value)}
                      className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white dir-ltr"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#8f7e74] mb-1">
                      {isRtl ? 'مالیات (% - پیش‌فرض ۰٪)' : 'Tax (% — 0% Non-VAT)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step="0.5"
                      dir="ltr"
                      value={qtTaxPct}
                      onChange={(e) => setQtTaxPct(e.target.value)}
                      className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white dir-ltr"
                    />
                  </div>
                </div>
                <div className="p-3 rounded-sm bg-[#080a0f] border border-white/8 text-xs font-mono space-y-1 tabular-nums">
                  <div className="flex justify-between text-[#8f7e74]">
                    <span>Tier Discount:</span>
                    <span className="text-[#ff7f41]">-{previewDiscount}%</span>
                  </div>
                  <div className="flex justify-between text-[#8f7e74]">
                    <span>Unit Price:</span>
                    <span className="text-white">{formatMoney(previewUnitIrr, 'TOMAN')}</span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-400 pt-1 border-t border-white/8">
                    <span>Proforma Total:</span>
                    <span>{formatMoney(previewTotalIrr, 'TOMAN')}</span>
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm cursor-pointer"
                >
                  {isRtl ? 'صدور پیش‌فاکتور' : 'Generate Tiered Proforma'}
                </button>
              </form>
            </div>
          )}

          {/* TAB 4: Reorder Gap Radar */}
          {tab === 'radar' && (
            <div className="bg-[#0d0f16] border border-white/10 rounded-sm overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="bg-[#080a0f] text-[#8f7e74] font-mono border-b border-white/10">
                  <tr>
                    <th className="p-3 text-start">{isRtl ? 'کارخانه OEM' : 'OEM Factory'}</th>
                    <th className="p-3 text-end">{isRtl ? 'دوره معمول' : 'Normal Cadence'}</th>
                    <th className="p-3 text-end">{isRtl ? 'گذشته از آخرین سفارش' : 'Days Since Order'}</th>
                    <th className="p-3 text-start">{isRtl ? 'وضعیت رادار' : 'Radar Status'}</th>
                    <th className="p-3 text-end">{isRtl ? 'امتیاز سلامت' : 'Health'}</th>
                    <th className="p-3 text-end">{isRtl ? 'اقدام پیگیری' : 'Outreach'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {[...data.accounts]
                    .sort((a, b) => b.overdueDays - a.overdueDays)
                    .map((acc) => (
                      <tr key={acc.id}>
                        <td className="p-3">
                          <div className="font-semibold text-[#fbfbfb]">
                            {isRtl ? acc.companyFa : acc.companyEn}
                          </div>
                          <div className="text-[11px] font-mono text-[#8f7e74]">{acc.factoryCity}</div>
                        </td>
                        <td className="p-3 text-end font-mono tabular-nums text-[#c8bcb4]">
                          {acc.normalReorderDays}d
                        </td>
                        <td className="p-3 text-end font-mono tabular-nums text-[#fbfbfb]">
                          {acc.daysSinceLastOrder}d
                        </td>
                        <td className="p-3 font-mono font-bold">
                          <span
                            className={
                              acc.reorderStatus === 'OVERDUE'
                                ? 'text-red-400'
                                : acc.reorderStatus === 'DUE_SOON'
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }
                          >
                            {acc.reorderStatus}
                            {acc.overdueDays > 0 ? ` (+${acc.overdueDays}d)` : ''}
                          </span>
                        </td>
                        <td className="p-3 text-end font-mono font-bold tabular-nums text-[#fbfbfb]">
                          {acc.healthScore}/100
                        </td>
                        <td className="p-3 text-end">
                          <button
                            type="button"
                            onClick={() => void handleScheduleOutreach(acc.id, acc.companyEn)}
                            className="px-2.5 py-1.5 border border-white/15 hover:border-[#ff7f41] text-[#c8bcb4] hover:text-white text-[11px] font-semibold rounded-sm cursor-pointer inline-flex items-center gap-1"
                          >
                            <BellPlus className="w-3.5 h-3.5" />
                            <span>{isRtl ? 'افزودن به To-Do' : 'Schedule To-Do'}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
};
