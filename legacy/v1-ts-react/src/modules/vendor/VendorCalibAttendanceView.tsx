import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Fingerprint,
  Link2,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import type {
  EquipmentCalibrationRecord,
  LeaveRequestRecord,
  ShiftAttendanceRecord,
  SupplierRfqRecord,
} from '../../types/auth';

interface Props {
  lang: 'fa' | 'en';
  currencyDisplay?: 'TOMAN' | 'IRR';
  initialTab?: 'rfq' | 'calibration' | 'attendance';
}

export const VendorCalibAttendanceView: React.FC<Props> = ({
  lang,
  currencyDisplay = 'TOMAN',
  initialTab = 'rfq',
}) => {
  const { apiRequest, effectiveRole } = useAuth();
  const isFa = lang === 'fa';
  const isManager = effectiveRole === 'super_admin' || effectiveRole === 'operations';

  const [tab, setTab] = useState<'rfq' | 'calibration' | 'attendance'>(
    isManager ? initialTab : 'attendance'
  );
  const [rfqs, setRfqs] = useState<SupplierRfqRecord[]>([]);
  const [equipment, setEquipment] = useState<EquipmentCalibrationRecord[]>([]);
  const [shifts, setShifts] = useState<ShiftAttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequestRecord[]>([]);
  const [activeShift, setActiveShift] = useState<ShiftAttendanceRecord | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create RFQ form
  const [rfqForm, setRfqForm] = useState({
    supplierName: 'RoboChip',
    partCode: 'STM32F407VGT6',
    packQty: 100,
  });

  // Inline Supplier Magic-Link Quote Simulator (lets Faez/Monib test submitting a supplier quote via the real public magic link)
  const [simToken, setSimToken] = useState('');
  const [simQuoteIrr, setSimQuoteIrr] = useState(4400000);
  const [simLeadDays, setSimLeadDays] = useState(4);

  // Leave request form
  const [leaveForm, setLeaveForm] = useState({
    leaveType: 'ANNUAL' as LeaveRequestRecord['leave_type'],
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const loadData = useCallback(async () => {
    const reqs: Promise<unknown>[] = [
      apiRequest<{ equipment: EquipmentCalibrationRecord[] }>('/api/equipment/calibrations').then((r) => {
        if (r.ok && r.data) setEquipment(r.data.equipment);
      }),
      apiRequest<{
        shifts: ShiftAttendanceRecord[];
        leaves: LeaveRequestRecord[];
        activeShift: ShiftAttendanceRecord | null;
      }>('/api/attendance/overview').then((r) => {
        if (r.ok && r.data) {
          setShifts(r.data.shifts);
          setLeaves(r.data.leaves);
          setActiveShift(r.data.activeShift);
        }
      }),
    ];
    if (isManager) {
      reqs.push(
        apiRequest<{ rfqs: SupplierRfqRecord[] }>('/api/vendor/rfqs').then((r) => {
          if (r.ok && r.data) setRfqs(r.data.rfqs);
        })
      );
    }
    await Promise.all(reqs);
  }, [apiRequest, isManager]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleIssueRfq = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ id: string; magicToken: string }>('/api/vendor/rfqs', {
      method: 'POST',
      body: JSON.stringify(rfqForm),
    });
    if (res.ok && res.data) {
      setSimToken(res.data.magicToken);
      setFeedback(
        isFa
          ? `لینک جادویی استعلام ${res.data.id} برای ${rfqForm.supplierName} ساخته شد.`
          : `Magic-link RFQ ${res.data.id} generated for ${rfqForm.supplierName}.`
      );
      void loadData();
    } else {
      setFeedback(isFa ? res.errorFa || 'خطا' : res.errorEn || 'Error');
    }
  };

  const handleSubmitMagicQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simToken.trim()) return;
    const res = await apiRequest<{ rule: string; savingsIrr: number }>(
      `/api/vendor/magic/${encodeURIComponent(simToken.trim())}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({
          quotedUnitIrr: simQuoteIrr,
          leadTimeDays: simLeadDays,
          supplierNotes: 'Submitted via Oxide Supplier Magic-Link Portal',
        }),
      }
    );
    if (res.ok && res.data) {
      setFeedback(
        isFa
          ? `پیشنهاد تامین‌کننده ثبت شد (${res.data.rule}).`
          : `Supplier quote submitted (${res.data.rule}, savings ${formatMoney(res.data.savingsIrr, currencyDisplay)}).`
      );
      void loadData();
    }
  };

  const handleAcceptRfq = async (id: string) => {
    const res = await apiRequest<{ rule: string; savingsIrr: number }>(`/api/vendor/rfqs/${id}/accept`, {
      method: 'POST',
    });
    if (res.ok && res.data) {
      setFeedback(
        isFa
          ? `استعلام ${id} تایید و در موتور قیمت‌گذاری و دفتر کل ثبت شد.`
          : `RFQ ${id} accepted (${res.data.rule}).`
      );
      void loadData();
    }
  };

  const handleCertifyEquip = async (id: string) => {
    const res = await apiRequest(`/api/equipment/calibrations/${id}/certify`, {
      method: 'POST',
      body: JSON.stringify({ reading: 'Verified against master lab reference' }),
    });
    if (res.ok) {
      setFeedback(isFa ? 'کالیبراسیون مجدد ثبت و گواهی تمدید شد.' : 'Calibration recertified & To-Do cleared.');
      void loadData();
    }
  };

  const handleShiftToggle = async () => {
    if (activeShift) {
      const res = await apiRequest<{ workedMinutes: number; overtimeMinutes: number }>('/api/attendance/check-out', {
        method: 'POST',
      });
      if (res.ok && res.data) {
        setFeedback(
          isFa
            ? `پایان شیفت ثبت شد (${res.data.workedMinutes} دقیقه، اضافه‌کار: ${res.data.overtimeMinutes} دقیقه).`
            : `Shift ended (${res.data.workedMinutes} min worked, ${res.data.overtimeMinutes} min overtime).`
        );
        void loadData();
      }
    } else {
      const res = await apiRequest('/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({ authMethod: 'WEBAUTHN_BIOMETRIC' }),
      });
      if (res.ok) {
        setFeedback(isFa ? 'شروع شیفت با اثرانگشت ثبت شد.' : 'Biometric shift check-in recorded.');
        void loadData();
      }
    }
  };

  const handleRequestLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/attendance/leave', {
      method: 'POST',
      body: JSON.stringify(leaveForm),
    });
    if (res.ok) {
      setFeedback(isFa ? 'درخواست مرخصی ثبت شد.' : 'Leave request submitted.');
      setLeaveForm((f) => ({ ...f, reason: '' }));
      void loadData();
    }
  };

  const handleReviewLeave = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const res = await apiRequest(`/api/attendance/leave/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setFeedback(isFa ? `درخواست مرخصی ${id} بررسی شد.` : `Leave ${id} marked ${status}.`);
      void loadData();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white">
            {isFa
              ? 'پورتال استعلام تامین‌کنندگان، کالیبراسیون آزمایشگاه و حضور و غیاب بیومتریک'
              : 'Supplier Magic-Link RFQs, Lab Calibration & Biometric Shift Attendance'}
          </h2>
          <p className="text-xs text-slate-400">
            {isFa
              ? 'استعلام بسته ۱۰۰–۵۰۰ عددی از RoboChip / Negari / Pol Electronic + تقویم کالیبراسیون + شیفت پرسنل'
              : '100–500 pack vendor quote links + Solder Pot/Hipot calibration log + 1-tap fingerprint shift check-in'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {isFa ? 'بروزرسانی' : 'Refresh'}
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-200">
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {isManager && (
          <button
            type="button"
            onClick={() => setTab('rfq')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold ${
              tab === 'rfq' ? 'bg-[#c1552c] text-white' : 'border border-white/10 bg-[#0d1018] text-slate-300'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            {isFa ? `استعلام تامین‌کننده (${rfqs.length})` : `Supplier RFQs (${rfqs.length})`}
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('calibration')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold ${
            tab === 'calibration' ? 'bg-[#c1552c] text-white' : 'border border-white/10 bg-[#0d1018] text-slate-300'
          }`}
        >
          <Wrench className="h-3.5 w-3.5" />
          {isFa ? `کالیبراسیون تجهیزات (${equipment.length})` : `Equipment Calibration (${equipment.length})`}
        </button>
        <button
          type="button"
          onClick={() => setTab('attendance')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold ${
            tab === 'attendance' ? 'bg-[#c1552c] text-white' : 'border border-white/10 bg-[#0d1018] text-slate-300'
          }`}
        >
          <Fingerprint className="h-3.5 w-3.5" />
          {isFa ? 'حضور و غیاب و مرخصی' : 'Shift Attendance & Leave'}
        </button>
      </div>

      {tab === 'rfq' && isManager && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <form onSubmit={handleIssueRfq} className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1018] p-4">
              <h3 className="text-sm font-black text-white">
                {isFa ? 'ایجاد لینک استعلام جادویی (۱۰۰–۵۰۰ عددی)' : 'Issue Supplier Magic-Link RFQ'}
              </h3>
              <select
                value={rfqForm.supplierName}
                onChange={(e) => setRfqForm({ ...rfqForm, supplierName: e.target.value })}
                className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
              >
                <option value="RoboChip">RoboChip (روبوچیپ)</option>
                <option value="Negari">Negari Electronic (نگاری)</option>
                <option value="Pol Electronic">Pol Electronic (پل الکترونیک)</option>
                <option value="IC-Kala">IC-Kala (آی‌سی کالا)</option>
              </select>
              <select
                value={rfqForm.partCode}
                onChange={(e) => setRfqForm({ ...rfqForm, partCode: e.target.value })}
                className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white font-mono"
              >
                <option value="STM32F407VGT6">STM32F407VGT6</option>
                <option value="BT139-600E">BT139-600E</option>
                <option value="BTA16-600B">BTA16-600B</option>
                <option value="NTC-10K-75CM">NTC-10K-75CM</option>
                <option value="PC817C-OPTO">PC817C-OPTO</option>
              </select>
              <input
                type="number"
                min={100}
                max={500}
                step={50}
                value={rfqForm.packQty}
                onChange={(e) => setRfqForm({ ...rfqForm, packQty: Number(e.target.value) })}
                className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-[#c1552c] py-2.5 text-xs font-black text-white hover:bg-[#ff7f41]"
              >
                {isFa ? 'تولید لینک امن استعلام' : 'Generate Magic-Link RFQ'}
              </button>
            </form>

            <form
              onSubmit={handleSubmitMagicQuote}
              className="space-y-3 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4"
            >
              <h4 className="text-xs font-black text-amber-300">
                {isFa ? 'ثبت سریع پاسخ تامین‌کننده از طریق توکن لینک' : 'Submit Supplier Quote via Magic Token'}
              </h4>
              <input
                value={simToken}
                onChange={(e) => setSimToken(e.target.value)}
                placeholder="rfq_tok_..."
                className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 font-mono text-xs text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  value={simQuoteIrr}
                  onChange={(e) => setSimQuoteIrr(Number(e.target.value))}
                  placeholder="Unit IRR"
                  className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 font-mono text-xs text-white"
                />
                <input
                  type="number"
                  value={simLeadDays}
                  onChange={(e) => setSimLeadDays(Number(e.target.value))}
                  placeholder="Lead Days"
                  className="rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg border border-amber-500/40 bg-amber-500/20 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
              >
                {isFa ? 'ارسال قیمت پیشنهادی تامین‌کننده' : 'Post Supplier Quote'}
              </button>
            </form>
          </div>

          <div className="space-y-3 lg:col-span-8">
            {rfqs.map((r) => (
              <div key={r.id} className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-black text-[#ff7f41]">{r.id}</span>
                    <span className="text-sm font-black text-white">{r.supplier_name}</span>
                    <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                      {r.part_code} × {r.pack_qty}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.is_below_reference === 1 && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-black text-emerald-300">
                        <TrendingDown className="h-3 w-3" />
                        {isFa ? 'فرصت خرید زیر مرجع (GL 4300)' : 'Below-Ref Buy (GL 4300)'}
                      </span>
                    )}
                    <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-bold text-slate-300">
                      {r.status}
                    </span>
                  </div>
                </div>
                <div className="mt-2 grid gap-2 text-xs text-slate-300 sm:grid-cols-3">
                  <div>
                    {isFa ? 'قیمت مرجع:' : 'Reference:'}{' '}
                    <span className="font-mono font-bold text-white">
                      {formatMoney(r.reference_unit_irr, currencyDisplay)}
                    </span>
                  </div>
                  <div>
                    {isFa ? 'قیمت پیشنهادی:' : 'Quoted:'}{' '}
                    <span className="font-mono font-bold text-amber-300">
                      {r.quoted_unit_irr ? formatMoney(r.quoted_unit_irr, currencyDisplay) : '—'}
                    </span>
                  </div>
                  <div>
                    {isFa ? 'سود خرید پک:' : 'Pack Savings:'}{' '}
                    <span className="font-mono font-bold text-emerald-300">
                      {r.savings_irr > 0 ? formatMoney(r.savings_irr, currencyDisplay) : '0'}
                    </span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-2">
                  <button
                    type="button"
                    onClick={() => setSimToken(r.magic_token)}
                    className="font-mono text-[11px] text-sky-400 hover:underline"
                  >
                    /api/vendor/magic/{r.magic_token}
                  </button>
                  {r.status === 'QUOTED' && (
                    <button
                      type="button"
                      onClick={() => void handleAcceptRfq(r.id)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-500"
                    >
                      {isFa ? 'تایید و اعمال در قیمت‌گذاری' : 'Accept Into Pricing Engine'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'calibration' && (
        <div className="grid gap-4 md:grid-cols-2">
          {equipment.map((eq) => (
            <div key={eq.id} className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] font-bold text-[#ff7f41]">{eq.asset_code}</span>
                  <h3 className="text-sm font-black text-white">{isFa ? eq.name_fa : eq.name_en}</h3>
                  <p className="text-xs text-slate-400">
                    {isFa ? 'مسئول:' : 'Owner:'} {eq.owner_name} · {eq.spec_target}
                  </p>
                </div>
                <span
                  className={`rounded-md px-2.5 py-1 text-[11px] font-black ${
                    eq.status === 'CERTIFIED'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : eq.status === 'DUE_SOON'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {eq.status}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
                <div className="text-slate-400">
                  {isFa ? 'آخرین قرائت:' : 'Last Reading:'}{' '}
                  <span className="font-mono text-white">{eq.last_reading}</span> · {isFa ? 'سررسید:' : 'Due:'}{' '}
                  <span className="font-mono text-amber-300">{eq.next_due_at.slice(0, 10)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCertifyEquip(eq.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/20 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-600/30"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {isFa ? 'ثبت کالیبراسیون مجدد' : 'Recertify Now'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'attendance' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-[#c1552c]/30 bg-[#0d1018] p-5 text-center">
              <Fingerprint className="mx-auto h-10 w-10 text-[#ff7f41]" />
              <h3 className="mt-2 text-base font-black text-white">
                {activeShift
                  ? isFa
                    ? 'شیفت کاری فعال در جریان است'
                    : 'Active Shift Running'
                  : isFa
                    ? 'ثبت شروع شیفت با اثرانگشت'
                    : '1-Tap Biometric Shift Check-In'}
              </h3>
              <p className="mt-1 font-mono text-xs text-slate-400">
                {activeShift
                  ? `Started: ${activeShift.check_in_at.slice(11, 16)} UTC`
                  : isFa
                    ? 'متصل به محاسبه اضافه‌کار و حسابداری حقوق'
                    : 'Integrated with Accounting overtime & monthly payroll'}
              </p>
              <button
                type="button"
                onClick={() => void handleShiftToggle()}
                className={`mt-4 w-full rounded-xl py-3 text-sm font-black text-white transition ${
                  activeShift ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {activeShift ? (isFa ? 'پایان شیفت (End Shift)' : 'End Shift') : isFa ? 'شروع شیفت (Start Shift)' : 'Start Shift'}
              </button>
            </div>

            <form
              onSubmit={handleRequestLeave}
              className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1018] p-4"
            >
              <h4 className="flex items-center gap-2 text-sm font-black text-white">
                <CalendarCheck className="h-4 w-4 text-[#ff7f41]" />
                {isFa ? 'ثبت درخواست مرخصی' : 'Request Leave'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2">
                <select
                  value={leaveForm.leaveType}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, leaveType: e.target.value as LeaveRequestRecord['leave_type'] })
                  }
                  className="rounded-lg border border-white/10 bg-[#06070b] px-2 py-2 text-xs text-white"
                >
                  <option value="ANNUAL">Annual</option>
                  <option value="SICK">Sick</option>
                  <option value="HOURLY">Hourly</option>
                  <option value="UNPAID">Unpaid</option>
                </select>
                <input
                  type="date"
                  value={leaveForm.startDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                  className="rounded-lg border border-white/10 bg-[#06070b] px-2 py-2 text-xs text-white"
                />
                <input
                  type="date"
                  value={leaveForm.endDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                  className="rounded-lg border border-white/10 bg-[#06070b] px-2 py-2 text-xs text-white"
                />
              </div>
              <input
                value={leaveForm.reason}
                onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                placeholder={isFa ? 'توضیحات مرخصی...' : 'Reason for leave...'}
                className="w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                required
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-[#c1552c] py-2 text-xs font-black text-white hover:bg-[#ff7f41]"
              >
                {isFa ? 'ارسال درخواست مرخصی' : 'Submit Leave Request'}
              </button>
            </form>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
              <h4 className="mb-3 text-sm font-black text-white">
                {isFa ? 'سوابق شیفت و اضافه‌کار' : 'Recent Shift Attendance & Overtime'}
              </h4>
              <div className="space-y-2">
                {shifts.map((sh) => (
                  <div
                    key={sh.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#06070b] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-white">{sh.user_name}</span>
                      <span className="mx-2 font-mono text-slate-400">{sh.shift_date}</span>
                    </div>
                    <div className="font-mono text-slate-300">
                      {sh.check_out_at
                        ? `${Math.floor(sh.worked_minutes / 60)}h ${sh.worked_minutes % 60}m (+${sh.overtime_minutes}m OT)`
                        : isFa
                          ? 'در حال کار'
                          : 'CLOCKED IN'}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0d1018] p-4">
              <h4 className="mb-3 text-sm font-black text-white">
                {isFa ? 'درخواست‌های مرخصی' : 'Leave Requests'}
              </h4>
              <div className="space-y-2">
                {leaves.map((lv) => (
                  <div
                    key={lv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#06070b] px-3 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-bold text-white">{lv.user_name}</span> ·{' '}
                      <span className="text-[#ff7f41]">{lv.leave_type}</span> ({lv.start_date} → {lv.end_date})
                      <p className="text-[11px] text-slate-400">{lv.reason}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                        {lv.status}
                      </span>
                      {isManager && lv.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleReviewLeave(lv.id, 'APPROVED')}
                            className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-2 py-1 text-[11px] font-bold text-emerald-300"
                          >
                            <CheckCircle2 className="h-3 w-3" /> OK
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewLeave(lv.id, 'REJECTED')}
                            className="rounded bg-rose-600/20 px-2 py-1 text-[11px] font-bold text-rose-300"
                          >
                            ✕
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
