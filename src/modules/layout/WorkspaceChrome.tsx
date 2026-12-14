import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Fingerprint,
  LogOut,
  Home,
  ShieldAlert,
  ArrowLeftRight,
  Trash2,
  Plus,
  X,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  CheckSquare,
} from 'lucide-react';
import OxideLogo from '../../components/OxideLogo';
import { useAuth } from '../../context/AuthContext';
import { ROLES, getRoutePath } from '../../lib/rbac';
import { PWAInstallButton } from '../../components/pwa/PWAInstallButton';
import { TimeTrackerBar } from '../timetracker/TimeTrackerBar';
import { TodoHubView } from '../todos/TodoHubView';
import type { AppRoute } from '../../types/auth';
import { EASE_EXPO } from '../../components/MotionPrimitives';

export interface WorkspaceTabItem {
  id: string;
  labelFa: string;
  labelEn: string;
  icon: React.ReactNode;
  badge?: number | string;
}

interface WorkspaceChromeProps {
  lang: 'fa' | 'en';
  setLang: (lang: 'fa' | 'en') => void;
  route: AppRoute;
  tabs: WorkspaceTabItem[];
  activeTab: string;
  setActiveTab: (id: string) => void;
  onGoToIndex: () => void;
  onNavigateRoute: (route: AppRoute) => void;
  timerRefreshSignal?: number;
  children: React.ReactNode;
}

export const WorkspaceChrome: React.FC<WorkspaceChromeProps> = ({
  lang,
  setLang,
  route,
  tabs,
  activeTab,
  setActiveTab,
  onGoToIndex,
  onNavigateRoute,
  timerRefreshSignal = 0,
  children,
}) => {
  const isRtl = lang === 'fa';
  const {
    currentUser,
    effectiveRole,
    isAdminPreview,
    canSwitchPreviewRole,
    switchAdminPreviewRole,
    logout,
    webAuthnSupported,
    webAuthnCredentials,
    registerPasskey,
    deleteWebAuthnCredential,
    sendSmsVerification,
    verifySmsCode,
    authLoading,
  } = useAuth();

  const [showPasskeyModal, setShowPasskeyModal] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState('Workstation Phone Fingerprint');
  const [passkeyMsg, setPasskeyMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [showSmsModal, setShowSmsModal] = useState(false);
  const [smsPhone, setSmsPhone] = useState(currentUser?.phone || '');
  const [smsCode, setSmsCode] = useState('');
  const [smsSent, setSmsSent] = useState(false);
  const [smsPreviewCode, setSmsPreviewCode] = useState<string | null>(null);
  const [smsBusy, setSmsBusy] = useState(false);
  const [smsMsg, setSmsMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showTodoDrawer, setShowTodoDrawer] = useState(false);

  if (!currentUser || !effectiveRole) return null;

  const roleMeta = ROLES[effectiveRole];

  const handleEnrollPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasskeyMsg(null);
    const res = await registerPasskey(passkeyLabel);
    if (res.ok) {
      setPasskeyMsg({
        ok: true,
        text: isRtl
          ? 'اثر انگشت / FaceID روی این دستگاه با موفقیت ثبت شد!'
          : 'Biometric passkey enrolled successfully for 1-tap login!',
      });
    } else {
      setPasskeyMsg({
        ok: false,
        text: isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Enrollment failed',
      });
    }
  };

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmsMsg(null);
    setSmsBusy(true);
    try {
      const res = await sendSmsVerification(smsPhone, lang);
      if (!res.ok) {
        setSmsMsg({ ok: false, text: isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Failed to send SMS' });
        return;
      }
      setSmsPhone(res.phone || smsPhone);
      setSmsSent(true);
      setSmsPreviewCode(res.devPreviewCode || null);
      setSmsMsg({
        ok: true,
        text: res.sandboxMode
          ? isRtl
            ? 'کد تایید ۶ رقمی در حالت تست داخلی ایجاد شد (برای ارسال واقعی SMS_API_KEY را در تنظیمات سرور وارد کنید).'
            : '6-digit code generated in local sandbox mode (set SMS_API_KEY in server env for live SMS).'
          : isRtl
          ? `کد تایید پیامکی به شماره ${res.phone} ارسال شد.`
          : `6-digit verification SMS sent to ${res.phone}.`,
      });
    } finally {
      setSmsBusy(false);
    }
  };

  const handleVerifySms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmsMsg(null);
    setSmsBusy(true);
    try {
      const res = await verifySmsCode(smsCode);
      if (!res.ok) {
        setSmsMsg({ ok: false, text: isRtl ? res.errorFa || 'کد نامعتبر است' : res.errorEn || 'Invalid code' });
        return;
      }
      setSmsCode('');
      setSmsSent(false);
      setSmsPreviewCode(null);
      setSmsMsg({
        ok: true,
        text: isRtl ? 'شماره موبایل شما با موفقیت تایید شد!' : 'Phone number verified via SMS!',
      });
    } finally {
      setSmsBusy(false);
    }
  };

  const handleReturnToExecutive = async () => {
    const res = await switchAdminPreviewRole('super_admin');
    if (res.ok) {
      onNavigateRoute('executive');
    }
  };

  const handleLogout = async () => {
    await logout();
    onNavigateRoute('login');
  };

  return (
    <div className="min-h-screen bg-[#06070b] text-[#fbfbfb] flex flex-col">
      {/* Admin Role Preview Banner */}
      {isAdminPreview && (
        <div className="bg-[#c1552c]/20 border-b border-[#ff7f41]/45 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#ff7f41] font-semibold">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {isRtl
                ? `حالت پیش‌نمایش نقش مدیر کل: در حال مشاهده فضای ${roleMeta.titleFa}`
                : `Super Admin Role Preview: Viewing ${roleMeta.titleEn}`}
            </span>
          </div>
          <button
            type="button"
            onClick={handleReturnToExecutive}
            className="px-3 py-1 bg-[#c1552c] hover:bg-[#d9531e] text-white font-semibold rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{isRtl ? 'بازگشت به پنل مدیر کل (/executive)' : 'Return to Admin Panel (/executive)'}</span>
          </button>
        </div>
      )}

      {/* Top Cyber-Industrial Bar */}
      <header className="sticky top-0 z-40 bg-[#0b0d14]/92 backdrop-blur-xl border-b border-white/10 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Identity & Active Route */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onGoToIndex}
              className="w-9 h-9 p-1 rounded-sm bg-[#121520] border border-[#c1552c]/35 shrink-0 cursor-pointer hover:border-[#ff7f41]"
              title={isRtl ? 'صفحه اصلی' : 'Oxide Index'}
            >
              <OxideLogo className="w-full h-full" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display text-sm sm:text-base font-bold text-[#fbfbfb] truncate">
                  {isRtl ? currentUser.fullNameFa : currentUser.fullNameEn}
                </span>
                <span
                  className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-xs bg-white/5"
                  style={{ color: roleMeta.accent }}
                >
                  {roleMeta.code}
                </span>
                <span className="hidden sm:inline font-mono text-[11px] text-[#8f7e74]">
                  @{currentUser.username} · {getRoutePath(route)}
                </span>
              </div>
              <div className="text-[11px] text-[#8f7e74] truncate">
                {isRtl ? currentUser.departmentFa : currentUser.departmentEn}
              </div>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Persistent Smart To-Do Quick Drawer Button */}
            {currentUser.role !== 'visitor' && (
              <button
                type="button"
                onClick={() => setShowTodoDrawer(true)}
                className="h-9 px-3 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors border bg-[#121520] hover:bg-[#1a1e2e] border-[#ff7f41]/40 text-[#ff7f41]"
                title={isRtl ? 'کشوی سریع کارها (To-Do)' : 'Smart To-Do Quick Drawer'}
              >
                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">{isRtl ? 'کارها (To-Do)' : 'To-Do'}</span>
              </button>
            )}

            {/* SMS Phone Verification Status Button */}
            <button
              type="button"
              onClick={() => {
                setSmsPhone(currentUser.phone || '');
                setSmsMsg(null);
                setSmsSent(false);
                setSmsPreviewCode(null);
                setShowSmsModal(true);
              }}
              className={`h-9 px-3 rounded-sm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors border ${
                currentUser.phoneVerified
                  ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-300'
                  : 'bg-amber-500/12 hover:bg-amber-500/20 border-amber-500/40 text-amber-300'
              }`}
              title={isRtl ? 'تایید پیامکی شماره موبایل' : 'SMS Phone Verification'}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">
                {currentUser.phoneVerified
                  ? isRtl
                    ? 'موبایل تاییدشد'
                    : 'SMS Verified'
                  : isRtl
                  ? 'تایید موبایل (SMS)'
                  : 'Verify SMS'}
              </span>
            </button>

            {currentUser.role !== 'visitor' && (
              <button
                type="button"
                onClick={() => {
                  setPasskeyMsg(null);
                  setShowPasskeyModal(true);
                }}
                className="h-9 px-3 bg-[#121520] hover:bg-[#1a1e2e] border border-emerald-500/35 text-emerald-300 text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Fingerprint className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">
                  {isRtl
                    ? `اثر انگشت (${webAuthnCredentials.length})`
                    : `Passkeys (${webAuthnCredentials.length})`}
                </span>
                <span className="md:hidden font-mono">{webAuthnCredentials.length}</span>
              </button>
            )}

            <PWAInstallButton lang={lang} compact />

            {/* Full Workspace Switcher for Super Admin (available on all viewports) */}
            {canSwitchPreviewRole && (
              <div className="flex items-center gap-1 p-0.5 bg-[#121520] border border-[#ff7f41]/30 rounded-sm overflow-x-auto">
                {(
                  [
                    { r: 'executive', lbl: '/executive' },
                    { r: 'ops', lbl: '/ops' },
                    { r: 'workbench', lbl: '/workbench' },
                    { r: 'vip-portal', lbl: '/vip-portal' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.r}
                    type="button"
                    onClick={() => onNavigateRoute(item.r)}
                    className={`px-2 py-1 font-mono text-[11px] rounded-xs cursor-pointer transition-colors whitespace-nowrap ${
                      route === item.r
                        ? 'bg-[#c1552c] text-white font-bold'
                        : 'text-[#8f7e74] hover:text-white'
                    }`}
                  >
                    {item.lbl}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
              className="h-9 px-2.5 bg-[#121520] border border-white/10 hover:border-[#ff7f41]/40 text-[#c8bcb4] text-xs font-semibold rounded-sm cursor-pointer"
            >
              {lang === 'fa' ? 'EN' : 'فا'}
            </button>

            <button
              type="button"
              onClick={onGoToIndex}
              className="h-9 px-2.5 bg-[#121520] border border-white/10 hover:border-white/30 text-[#c8bcb4] hover:text-white text-xs rounded-sm inline-flex items-center gap-1.5 cursor-pointer"
              title={isRtl ? 'صفحه اصلی' : 'Index Page'}
            >
              <Home className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isRtl ? 'خانه' : 'Index'}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="h-9 px-3 bg-red-500/10 hover:bg-red-500/20 border border-red-500/35 text-red-300 text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isRtl ? 'خروج' : 'Sign Out'}</span>
            </button>
          </div>
        </div>

        {/* Workspace Tab Navigation Strip (Mobile-Friendly Horizontal Scroll) */}
        {tabs.length > 0 && (
          <div className="max-w-7xl mx-auto mt-3 pt-2.5 border-t border-white/6 flex items-center gap-1.5 overflow-x-auto pb-1">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-sm text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#c1552c] text-white shadow-[0_4px_16px_rgba(193,85,44,0.45)]'
                      : 'bg-[#11141e] text-[#c8bcb4] hover:text-white border border-white/8'
                  }`}
                >
                  {tab.icon}
                  <span>{isRtl ? tab.labelFa : tab.labelEn}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs ${
                        active ? 'bg-black/25 text-white' : 'bg-[#c1552c]/25 text-[#ff7f41]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Workspace Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 text-start">
        {children}
      </main>

      {/* Persistent Clockify-Grade Bottom Time Tracker Bar */}
      <TimeTrackerBar lang={lang} refreshSignal={timerRefreshSignal} />

      {/* Slide-Over Persistent Smart To-Do Quick Drawer */}
      <AnimatePresence>
        {showTodoDrawer && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
            <motion.div
              initial={{ x: isRtl ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '-100%' : '100%' }}
              transition={{ duration: 0.25, ease: EASE_EXPO }}
              className="w-full max-w-2xl h-full bg-[#090b10] border-s border-white/15 flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
                <div className="flex items-center gap-2 text-[#ff7f41]">
                  <CheckSquare className="w-5 h-5" />
                  <span className="font-display text-sm font-bold text-white">
                    {isRtl ? 'کشوی سریع کارهای هوشمند (Smart To-Do)' : 'Smart To-Do Quick Drawer'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTodoDrawer(false)}
                  className="p-1.5 rounded-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 text-start">
                <TodoHubView lang={lang} />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SMS Phone Number Verification Modal */}
      <AnimatePresence>
        {showSmsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2, ease: EASE_EXPO }}
              className="w-full max-w-md bg-[#0e1017] border border-emerald-500/35 rounded-sm p-6 space-y-4 shadow-2xl text-start"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-emerald-400" />
                  <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                    {isRtl ? 'تایید شماره موبایل با پیامک (SMS)' : 'SMS Phone Number Verification'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSmsModal(false)}
                  className="text-[#8f7e74] hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-[#c8bcb4] flex items-center justify-between p-2.5 rounded-sm bg-[#131620] border border-white/8">
                <span>{isRtl ? 'وضعیت فعلی:' : 'Current Status:'}</span>
                <span className={currentUser.phoneVerified ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                  {currentUser.phoneVerified
                    ? isRtl
                      ? `تاییدشده (${currentUser.phone})`
                      : `Verified (${currentUser.phone})`
                    : isRtl
                    ? 'تایید نشده'
                    : 'Not Verified'}
                </span>
              </div>

              {smsMsg && (
                <div
                  className={`p-3 rounded-sm text-xs flex items-start gap-2 border ${
                    smsMsg.ok
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                      : 'bg-red-500/12 border-red-500/35 text-red-300'
                  }`}
                >
                  {smsMsg.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{smsMsg.text}</span>
                </div>
              )}

              {smsPreviewCode && (
                <div className="p-3 rounded-sm bg-amber-500/12 border border-amber-500/35 text-amber-200 text-xs flex items-center justify-between">
                  <span>{isRtl ? 'کد پیامک محیط تست:' : 'Sandbox SMS OTP:'}</span>
                  <span className="font-mono text-base font-bold tracking-widest text-amber-300" dir="ltr">
                    {smsPreviewCode}
                  </span>
                </div>
              )}

              <form onSubmit={handleSendSms} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'شماره موبایل (ایران یا بین‌المللی)' : 'Mobile Phone Number'}
                  </label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={smsPhone}
                    onChange={(e) => setSmsPhone(e.target.value)}
                    placeholder="09123456789 or +989123456789"
                    className="w-full bg-[#06070b] border border-white/15 focus:border-emerald-400 rounded-sm px-3 py-2 text-xs font-mono text-white focus:outline-none dir-ltr"
                  />
                </div>
                <button
                  type="submit"
                  disabled={smsBusy}
                  className="w-full py-2 px-4 bg-[#17202b] hover:bg-[#1f2c3b] border border-emerald-500/40 text-emerald-300 text-xs font-bold rounded-sm cursor-pointer disabled:opacity-50"
                >
                  {smsBusy
                    ? isRtl
                      ? 'در حال ارسال...'
                      : 'Sending...'
                    : isRtl
                    ? 'ارسال کد ۶ رقمی پیامکی'
                    : 'Send 6-Digit SMS Code'}
                </button>
              </form>

              {smsSent && (
                <form onSubmit={handleVerifySms} className="space-y-3 pt-3 border-t border-white/10">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                      {isRtl ? 'کد ۶ رقمی دریافت‌شده' : 'Enter 6-Digit SMS Code'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      dir="ltr"
                      value={smsCode}
                      onChange={(e) => setSmsCode(e.target.value)}
                      placeholder="123456"
                      className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-center font-mono text-base tracking-[0.35em] text-white focus:outline-none dir-ltr"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={smsBusy || smsCode.trim().length < 6}
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold rounded-sm cursor-pointer"
                  >
                    {isRtl ? 'تایید نهایی شماره موبایل' : 'Confirm SMS Code'}
                  </button>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Biometric Passkey Enrollment Modal */}
      <AnimatePresence>
        {showPasskeyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2, ease: EASE_EXPO }}
              className="w-full max-w-md bg-[#0e1017] border border-[#ff7f41]/35 rounded-sm p-6 space-y-5 shadow-2xl text-start"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Fingerprint className="w-5 h-5 text-[#ff7f41]" />
                  <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                    {isRtl ? 'مدیریت اثر انگشت و FaceID' : 'Device Biometric Passkeys'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasskeyModal(false)}
                  className="text-[#8f7e74] hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-[#c8bcb4] leading-relaxed">
                {isRtl
                  ? 'با ثبت سنسور بیومتریک گوشی یا لپ‌تاپ فعلی، دفعه بعد در صفحه ورود فقط با یک لمس وارد میز کار خود می‌شوید.'
                  : 'Enroll this phone or workstation’s Fingerprint / FaceID to unlock 1-tap sign-in on future visits.'}
              </p>

              {passkeyMsg && (
                <div
                  className={`p-3 rounded-sm text-xs flex items-start gap-2 border ${
                    passkeyMsg.ok
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                      : 'bg-red-500/12 border-red-500/35 text-red-300'
                  }`}
                >
                  {passkeyMsg.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{passkeyMsg.text}</span>
                </div>
              )}

              <form onSubmit={handleEnrollPasskey} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                    {isRtl ? 'نام دستگاه (اختیاری)' : 'Device Label'}
                  </label>
                  <input
                    type="text"
                    value={passkeyLabel}
                    onChange={(e) => setPasskeyLabel(e.target.value)}
                    className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
                    placeholder="Galaxy A54 / iPhone 15"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading || !webAuthnSupported}
                  className="w-full py-2.5 px-4 bg-[#c1552c] hover:bg-[#d9531e] disabled:opacity-50 text-white text-xs font-bold rounded-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {authLoading
                      ? isRtl
                        ? 'در انتظار سنسور...'
                        : 'Waiting for biometric prompt...'
                      : isRtl
                      ? 'ثبت اثر انگشت / FaceID این دستگاه'
                      : 'Enroll This Device Passkey'}
                  </span>
                </button>
              </form>

              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="text-[11px] font-mono text-[#8f7e74]">
                  {isRtl ? 'دستگاه‌های ثبت‌شده:' : 'Enrolled Devices:'}
                </div>
                {webAuthnCredentials.length === 0 ? (
                  <div className="text-xs text-[#8f7e74] py-2">
                    {isRtl ? 'هنوز کلید بیومتریکی ثبت نشده است.' : 'No passkeys registered yet.'}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {webAuthnCredentials.map((cred) => (
                      <div
                        key={cred.id}
                        className="p-2.5 rounded-sm bg-[#131620] border border-white/8 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-semibold text-[#fbfbfb] truncate">{cred.label}</div>
                            <div className="font-mono text-[10px] text-[#8f7e74]">
                              {cred.deviceType} · {new Date(cred.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteWebAuthnCredential(cred.id)}
                          className="p-1.5 text-[#8f7e74] hover:text-red-400 cursor-pointer"
                          title={isRtl ? 'حذف کلید' : 'Remove passkey'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

