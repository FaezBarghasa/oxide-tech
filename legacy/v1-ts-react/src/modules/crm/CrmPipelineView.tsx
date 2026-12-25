import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Plus,
  PhoneCall,
  MessageSquare,
  Mail,
  Calendar,
  ArrowRight,
  Crown,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../lib/rbac';
import type { CrmLeadRecord, CrmStage } from '../../types/auth';
import { CrmV2Panels } from './CrmV2Panels';

interface CrmPipelineViewProps {
  lang: 'fa' | 'en';
}

const STAGES: Array<{ key: CrmStage; labelFa: string; labelEn: string; accent: string }> = [
  { key: 'NEW_CALL', labelFa: 'تماس جدید', labelEn: 'New Call', accent: 'border-slate-500/40' },
  { key: 'CONSULTATION', labelFa: 'مشاوره فنی', labelEn: 'Consultation', accent: 'border-sky-500/40' },
  { key: 'SAMPLE_SENT', labelFa: 'ارسال نمونه برد', labelEn: 'Sample Sent', accent: 'border-purple-500/40' },
  { key: 'QUOTE_SENT', labelFa: 'ارسال پیش‌فاکتور', labelEn: 'Quote Sent', accent: 'border-amber-500/40' },
  { key: 'WON_VIP', labelFa: 'مشتری VIP تاییدشده', labelEn: 'Won VIP', accent: 'border-emerald-500/40' },
];

export const CrmPipelineView: React.FC<CrmPipelineViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest, effectiveRole, currentUser } = useAuth();
  const canProvisionUsers = effectiveRole
    ? hasPermission(effectiveRole, 'users:manage', currentUser?.customPermissions)
    : false;

  const [leads, setLeads] = useState<CrmLeadRecord[]>([]);
  const [selectedLead, setSelectedLead] = useState<CrmLeadRecord | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [provisionedCreds, setProvisionedCreds] = useState<{
    company: string;
    username: string;
    phone: string | null;
    temporaryPassword: string;
  } | null>(null);

  const [companyFa, setCompanyFa] = useState('');
  const [companyEn, setCompanyEn] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [estBoards, setEstBoards] = useState('35');
  const [targetKitCode, setTargetKitCode] = useState('KIT-LAMINAR-ISO5');
  const [notes, setNotes] = useState('');

  const [actChannel, setActChannel] = useState<'CALL' | 'WHATSAPP' | 'EMAIL' | 'MEETING'>('CALL');
  const [actSummary, setActSummary] = useState('');
  const [actCreateTodo, setActCreateTodo] = useState(true);

  const loadLeads = useCallback(async () => {
    const res = await apiRequest<{ leads: CrmLeadRecord[] }>('/api/crm/leads', { method: 'GET' });
    if (res.ok && res.data) {
      setLeads(res.data.leads);
      setSelectedLead((prev) => (prev ? res.data!.leads.find((l) => l.id === prev.id) ?? null : null));
    } else if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در دریافت سرنخ‌ها' : res.errorEn || 'Failed to load CRM leads.');
    }
  }, [apiRequest, isRtl]);

  useEffect(() => {
    void loadLeads();
  }, [loadLeads]);

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await apiRequest('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({
        companyFa,
        companyEn,
        contactName,
        phone,
        email,
        estimatedMonthlyBoards: Number(estBoards) || 25,
        targetKitCode,
        notes,
        createFollowupTodo: true,
      }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در ثبت سرنخ' : res.errorEn || 'Failed to create lead.');
      return;
    }
    setShowNewForm(false);
    setCompanyFa('');
    setCompanyEn('');
    setContactName('');
    setPhone('');
    setEmail('');
    setNotes('');
    setFeedback(
      isRtl
        ? 'سرنخ جدید OEM ثبت شد و یادآور پیگیری به لیست To-Do اضافه گردید.'
        : 'New OEM lead added & automatic follow-up To-Do injected.'
    );
    await loadLeads();
  };

  const handleMoveStage = async (leadId: string, nextStage: CrmStage) => {
    setError(null);
    const res = await apiRequest(`/api/crm/leads/${encodeURIComponent(leadId)}/stage`, {
      method: 'PATCH',
      body: JSON.stringify({ stage: nextStage }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در تغییر مرحله' : res.errorEn || 'Stage update failed.');
      return;
    }
    await loadLeads();
  };

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;
    setError(null);
    const res = await apiRequest(`/api/crm/leads/${encodeURIComponent(selectedLead.id)}/activities`, {
      method: 'POST',
      body: JSON.stringify({
        channel: actChannel,
        summary: actSummary,
        createFollowupTodo: actCreateTodo,
      }),
    });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در ثبت فعالیت' : res.errorEn || 'Failed to log activity.');
      return;
    }
    setActSummary('');
    await loadLeads();
  };

  const handleGraduate = async (lead: CrmLeadRecord) => {
    setError(null);
    setFeedback(null);
    const res = await apiRequest<{
      ok: boolean;
      mode: 'PROVISIONED_VIP_ACCOUNT' | 'REQUESTED_ADMIN_PROVISIONING';
      messageFa?: string;
      messageEn?: string;
      credentials?: { username: string; phone: string | null; temporaryPassword: string };
    }>(`/api/crm/leads/${encodeURIComponent(lead.id)}/graduate`, {
      method: 'POST',
      body: JSON.stringify({}),
    });

    if (!res.ok || !res.data) {
      setError(isRtl ? res.errorFa || 'خطا در تبدیل سرنخ' : res.errorEn || 'Graduation failed.');
      return;
    }

    if (res.data.mode === 'PROVISIONED_VIP_ACCOUNT' && res.data.credentials) {
      setProvisionedCreds({
        company: isRtl ? lead.companyFa : lead.companyEn,
        ...res.data.credentials,
      });
      setFeedback(
        isRtl
          ? `اکانت خصوصی مشتری VIP برای ${lead.companyFa} ساخته شد.`
          : `Live VIP Portal account provisioned for ${lead.companyEn}.`
      );
    } else {
      setFeedback(
        isRtl ? res.data.messageFa || 'درخواست ارسال شد.' : res.data.messageEn || 'Sent to Super Admin.'
      );
    }
    await loadLeads();
  };

  const totalMonthlyPipelineBoards = leads.reduce((s, l) => s + l.estimatedMonthlyBoards, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0c0e14] p-4">
        <div>
          <div className="flex items-center gap-2 text-[#ff7f41] font-mono text-xs uppercase tracking-wider">
            <Users className="w-4 h-4" />
            <span>PHASE 8 · INDUSTRIAL OEM CRM & LEAD-TO-VIP PIPELINE</span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-white">
            {isRtl
              ? 'کانبان فروش صنعتی OEM و تبدیل تک‌کلیکی به مشتری VIP'
              : 'Industrial OEM Kanban Pipeline & 1-Click VIP Graduation'}
          </h2>
          <p className="text-xs text-slate-400 font-mono mt-0.5">
            {leads.length} {isRtl ? 'سرنخ فعال' : 'Active Leads'} · {totalMonthlyPipelineBoards}{' '}
            {isRtl ? 'برد/ماه پتانسیل خط تولید' : 'boards/mo projected demand'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewForm((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#c1552c] hover:bg-[#ff7f41] px-4 py-2 text-xs font-bold text-white transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{isRtl ? 'ثبت سرنخ OEM جدید' : 'New OEM Lead'}</span>
        </button>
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

      {provisionedCreds && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
              <Crown className="w-4 h-4" />
              <span>
                {isRtl
                  ? `اطلاعات ورود VIP ساخته شد — ${provisionedCreds.company}`
                  : `VIP OEM Credentials Ready — ${provisionedCreds.company}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setProvisionedCreds(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-xs bg-[#06070b] p-3 rounded-lg border border-white/10">
            <div>
              <span className="text-slate-400">USERNAME: </span>
              <span className="text-white font-bold">{provisionedCreds.username}</span>
            </div>
            <div>
              <span className="text-slate-400">PHONE: </span>
              <span className="text-white">{provisionedCreds.phone || '—'}</span>
            </div>
            <div>
              <span className="text-slate-400">TEMP PASSWORD: </span>
              <span className="text-[#ff7f41] font-bold">{provisionedCreds.temporaryPassword}</span>
            </div>
          </div>
        </div>
      )}

      {showNewForm && (
        <form
          onSubmit={handleCreateLead}
          className="rounded-xl border border-[#c1552c]/40 bg-[#0c0e14] p-4 grid grid-cols-1 md:grid-cols-3 gap-3"
        >
          <input
            type="text"
            required
            value={companyFa}
            onChange={(e) => setCompanyFa(e.target.value)}
            placeholder={isRtl ? 'نام شرکت (فارسی)' : 'Company Name (FA)'}
            className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            value={companyEn}
            onChange={(e) => setCompanyEn(e.target.value)}
            placeholder={isRtl ? 'نام شرکت (انگلیسی)' : 'Company Name (EN)'}
            className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            required
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder={isRtl ? 'نام رابط فنی / خرید' : 'Contact Person'}
            className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0912..."
            className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs font-mono text-white"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="contact@company.ir"
            className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs font-mono text-white"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={1}
              value={estBoards}
              onChange={(e) => setEstBoards(e.target.value)}
              placeholder="Boards/mo"
              className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs font-mono text-white"
            />
            <select
              value={targetKitCode}
              onChange={(e) => setTargetKitCode(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#06070b] px-2 py-2 text-xs font-mono text-white"
            >
              <option value="KIT-LAMINAR-ISO5">KIT-LAMINAR-ISO5</option>
              <option value="KIT-FURNACE-40A">KIT-FURNACE-40A</option>
              <option value="KIT-AUTOCLAVE-SIL2">KIT-AUTOCLAVE-SIL2</option>
              <option value="KIT-CENTRIFUGE-PRO">KIT-CENTRIFUGE-PRO</option>
            </select>
          </div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={isRtl ? 'توضیحات فنی (ولتاژ، سنسور، استاندارد...)' : 'Technical requirements notes...'}
            className="md:col-span-2 rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-[#c1552c] hover:bg-[#ff7f41] py-2 text-xs font-bold text-white cursor-pointer"
            >
              {isRtl ? 'ثبت سرنخ + To-Do' : 'Create Lead + To-Do'}
            </button>
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 cursor-pointer"
            >
              {isRtl ? 'بستن' : 'Cancel'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {STAGES.map((stage, stageIdx) => {
          const colLeads = leads.filter((l) => l.stage === stage.key);
          const nextStage = STAGES[stageIdx + 1]?.key;

          return (
            <div
              key={stage.key}
              className={`rounded-xl border ${stage.accent} bg-[#0c0e14] p-3 flex flex-col gap-2.5 min-h-[340px]`}
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-bold text-white">
                  {isRtl ? stage.labelFa : stage.labelEn}
                </span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  {colLeads.length}
                </span>
              </div>

              <div className="space-y-2.5 flex-1">
                {colLeads.map((lead) => (
                  <div
                    key={lead.id}
                    onClick={() => setSelectedLead(lead)}
                    className={`cursor-pointer rounded-lg border p-2.5 transition ${
                      selectedLead?.id === lead.id
                        ? 'border-[#ff7f41] bg-[#ff7f41]/10'
                        : 'border-white/10 bg-[#06070b] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] text-[#ff7f41]">{lead.id}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {lead.estimatedMonthlyBoards}/mo
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-white">
                      {isRtl ? lead.companyFa : lead.companyEn}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{lead.contactName}</div>
                    <div className="text-[10px] font-mono text-slate-500 mt-0.5">{lead.phone}</div>

                    {lead.targetKitCode && (
                      <div className="mt-1.5 inline-block rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                        {lead.targetKitCode}
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {nextStage && (
                        <button
                          type="button"
                          onClick={() => void handleMoveStage(lead.id, nextStage)}
                          className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-1 text-[10px] text-slate-200 hover:bg-white/10 cursor-pointer"
                        >
                          <ArrowRight className="w-3 h-3" />
                          <span>{isRtl ? 'مرحله بعد' : 'Advance'}</span>
                        </button>
                      )}

                      {lead.graduatedUserId ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-1 text-[10px] text-emerald-300 font-mono">
                          <Crown className="w-3 h-3" />
                          VIP LIVE
                        </span>
                      ) : (
                        (lead.stage === 'QUOTE_SENT' || lead.stage === 'WON_VIP') && (
                          <button
                            type="button"
                            onClick={() => void handleGraduate(lead)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-500 px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
                          >
                            <Crown className="w-3 h-3" />
                            <span>
                              {canProvisionUsers
                                ? isRtl
                                  ? 'تبدیل به VIP'
                                  : 'Graduate VIP'
                                : isRtl
                                ? 'درخواست اکانت VIP'
                                : 'Request VIP'}
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {selectedLead && (
        <div className="rounded-xl border border-white/10 bg-[#0c0e14] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-mono text-xs text-[#ff7f41]">{selectedLead.id}</div>
                <h3 className="text-base font-bold text-white">
                  {isRtl ? selectedLead.companyFa : selectedLead.companyEn}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300">{selectedLead.notes || '—'}</p>

            <form onSubmit={handleLogActivity} className="space-y-2.5 pt-2 border-t border-white/10">
              <div className="text-xs font-bold text-white">
                {isRtl ? 'ثبت تماس / واتساپ / جلسه جدید' : 'Log Call / WhatsApp / Meeting'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(['CALL', 'WHATSAPP', 'EMAIL', 'MEETING'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setActChannel(ch)}
                    className={`min-h-[40px] sm:min-h-0 rounded-lg border py-1.5 text-[10px] font-mono transition cursor-pointer ${
                      actChannel === ch
                        ? 'border-[#ff7f41] bg-[#c1552c]/30 text-white'
                        : 'border-white/10 bg-[#06070b] text-slate-400'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                required
                value={actSummary}
                onChange={(e) => setActSummary(e.target.value)}
                placeholder={isRtl ? 'خلاصه مذاکره با مشتری OEM...' : 'Summary of technical call or quote follow-up...'}
                className="w-full rounded-lg border border-white/10 bg-[#06070b] p-2.5 text-xs text-white"
              />
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={actCreateTodo}
                  onChange={(e) => setActCreateTodo(e.target.checked)}
                  className="accent-[#ff7f41]"
                />
                <span>{isRtl ? 'ساخت یادآور خودکار در لیست To-Do' : 'Auto-inject follow-up To-Do task'}</span>
              </label>
              <button
                type="submit"
                className="w-full rounded-lg bg-[#c1552c] hover:bg-[#ff7f41] py-2 text-xs font-bold text-white cursor-pointer"
              >
                {isRtl ? 'ثبت فعالیت در پرونده CRM' : 'Log Activity'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs font-bold text-slate-300 font-mono uppercase">
              {isRtl ? 'تاریخچه تماس‌ها و پیگیری‌ها' : 'Communication Timeline'} ({selectedLead.activities.length})
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
              {selectedLead.activities.map((act) => (
                <div
                  key={act.id}
                  className="rounded-lg border border-white/10 bg-[#06070b] p-3 text-xs flex items-start gap-2.5"
                >
                  <div className="mt-0.5 text-[#ff7f41]">
                    {act.channel === 'CALL' && <PhoneCall className="w-3.5 h-3.5" />}
                    {act.channel === 'WHATSAPP' && <MessageSquare className="w-3.5 h-3.5" />}
                    {act.channel === 'EMAIL' && <Mail className="w-3.5 h-3.5" />}
                    {act.channel === 'MEETING' && <Calendar className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span>{act.channel} · {act.actorName}</span>
                      <span>{new Date(act.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 text-slate-200">{act.summary}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <CrmV2Panels lang={lang} />
    </div>
  );
};
