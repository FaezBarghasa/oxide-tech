import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Fingerprint,
  KeyRound,
  UserPlus,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Eye,
  AlertCircle,
  Lock,
  Building2,
  Cpu,
  Smartphone,
} from 'lucide-react';
import OxideLogo from '../../components/OxideLogo';
import { useAuth } from '../../context/AuthContext';
import {
  QUICK_SELECT_PROFILES,
  ROLES,
  VIP_CLIENT_PROFILE,
  getRoutePath,
} from '../../lib/rbac';
import { EASE_EXPO, SPRING_SNAPPY } from '../../components/MotionPrimitives';
import { PWAInstallButton } from '../../components/pwa/PWAInstallButton';
import type { AppRoute } from '../../types/auth';

interface LoginViewProps {
  lang: 'fa' | 'en';
  setLang: (lang: 'fa' | 'en') => void;
  onBackToIndex: () => void;
  onAuthSuccess: (route: AppRoute) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  lang,
  setLang,
  onBackToIndex,
  onAuthSuccess,
}) => {
  const isRtl = lang === 'fa';
  const {
    loginWithCredentials,
    loginWithPasskey,
    loginAsVisitor,
    registerAccount,
    claimAdminPassword,
    bootstrapStatus,
    authLoading,
    webAuthnSupported,
  } = useAuth();

  const [loginTab, setLoginTab] = useState<'team' | 'vip'>('team');
  const [vipMode, setVipMode] = useState<'signin' | 'register'>('signin');

  // Selected profile email (defaults to Karen or Fateh when adminClaimRequired)
  const [selectedEmail, setSelectedEmail] = useState<string>(QUICK_SELECT_PROFILES[0].email);
  const [password, setPassword] = useState('');
  const [showPasswordFallback, setShowPasswordFallback] = useState(true);

  // First-run Super Admin (Fateh) claim form
  const [claimPass, setClaimPass] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');

  // VIP Registration fields
  const [regNameFa, setRegNameFa] = useState('');
  const [regNameEn, setRegNameEn] = useState('');
  const [regDept, setRegDept] = useState('');
  const [regRole, setRegRole] = useState<'vip_client' | 'visitor'>('vip_client');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (bootstrapStatus.adminClaimRequired) {
      setSelectedEmail('fateh@oxide-tech.com');
    }
  }, [bootstrapStatus.adminClaimRequired]);

  const activeProfile =
    loginTab === 'vip'
      ? VIP_CLIENT_PROFILE
      : QUICK_SELECT_PROFILES.find((p) => p.email === selectedEmail) || QUICK_SELECT_PROFILES[0];

  const activeRoleMeta = ROLES[activeProfile.role];
  const targetEmail = loginTab === 'vip' ? selectedEmail : activeProfile.email;

  const handleSelectTeamProfile = (email: string) => {
    setLoginTab('team');
    setSelectedEmail(email);
    setPassword('');
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleSelectVipTab = () => {
    setLoginTab('vip');
    setSelectedEmail(VIP_CLIENT_PROFILE.email);
    setPassword('');
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleBiometricLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const res = await loginWithPasskey(targetEmail);
    if (!res.ok) {
      setErrorMsg(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Biometric login failed');
      if (res.noPasskey) {
        setShowPasswordFallback(true);
      }
      return;
    }
    if (res.redirectRoute) {
      onAuthSuccess(res.redirectRoute);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (claimPass.length < 8) {
      setErrorMsg(
        isRtl
          ? 'رمز عبور مدیر ارشد (فاتح) باید حداقل ۸ کاراکتر باشد.'
          : 'Fateh Super Admin password must be at least 8 characters.'
      );
      return;
    }
    if (claimPass !== claimConfirm) {
      setErrorMsg(isRtl ? 'تکرار رمز عبور مطابقت ندارد.' : 'Passwords do not match.');
      return;
    }
    const res = await claimAdminPassword(claimPass);
    if (!res.ok) {
      setErrorMsg(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Error');
      return;
    }
    if (res.redirectRoute) {
      onAuthSuccess(res.redirectRoute);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (loginTab === 'vip' && vipMode === 'register') {
      const res = await registerAccount({
        fullNameFa: regNameFa || regNameEn,
        fullNameEn: regNameEn || regNameFa,
        email: selectedEmail,
        password,
        role: regRole,
        department: regDept,
      });
      if (!res.ok) {
        setErrorMsg(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Registration failed');
        return;
      }
      if (res.redirectRoute) onAuthSuccess(res.redirectRoute);
      return;
    }

    const res = await loginWithCredentials(targetEmail, password);
    if (!res.ok) {
      setErrorMsg(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Invalid credentials');
      return;
    }
    if (res.redirectRoute) {
      onAuthSuccess(res.redirectRoute);
    }
  };

  const handleGuestVisitor = async () => {
    setErrorMsg(null);
    const res = await loginAsVisitor();
    if (!res.ok) {
      setErrorMsg(isRtl ? res.errorFa || 'خطا' : res.errorEn || 'Failed');
      return;
    }
    if (res.redirectRoute) onAuthSuccess(res.redirectRoute);
  };

  const showFatehClaimBox =
    bootstrapStatus.adminClaimRequired &&
    loginTab === 'team' &&
    activeProfile.role === 'super_admin';

  return (
    <div className="min-h-screen flex flex-col justify-between px-4 sm:px-6 lg:px-8 py-6 bg-[#06070b] relative z-10 text-start">
      {/* Top Bar */}
      <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToIndex}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#c8bcb4] hover:text-[#ff7f41] transition-colors cursor-pointer py-2"
        >
          {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          <span>{isRtl ? 'بازگشت به صفحه اصلی اکساید تک' : 'Back to Oxide Index'}</span>
        </button>

        <div className="flex items-center gap-2.5">
          <PWAInstallButton lang={lang} compact />
          <div className="flex items-center p-0.5 bg-[#12141c] border border-[#c1552c]/30 rounded-sm">
            {(['fa', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-3 py-1 text-xs font-semibold rounded-xs cursor-pointer transition-colors ${
                  lang === code ? 'bg-[#c1552c] text-white' : 'text-[#8f7e74] hover:text-[#c8bcb4]'
                }`}
              >
                {code === 'fa' ? 'فا' : 'EN'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Auth Grid */}
      <div className="max-w-6xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left / Start Column: Persona Selector & Role Dispatcher Info */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_EXPO }}
          className="lg:col-span-6 space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 p-1.5 rounded-sm bg-[#12141c] border border-[#ff7f41]/30 shadow-[0_0_24px_rgba(193,85,44,0.28)]">
              <OxideLogo className="w-full h-full" />
            </div>
            <div>
              <div className="font-mono text-[11px] text-[#ff7f41] font-bold tracking-latin uppercase">
                OXIDE OS · BIOMETRIC PWA SHELL
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#fbfbfb]">
                {isRtl ? 'درگاه ورود بیومتریک کارخانه' : 'Factory Biometric Access Gate'}
              </h1>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-[#c8bcb4] leading-relaxed">
            {isRtl
              ? 'اپلیکیشن قابل نصب روی موبایل (Android / iOS) با احراز هویت اثر انگشت و FaceID و هدایت خودکار به میز کار اختصاصی هر نقش.'
              : 'Installable cyber-industrial PWA with 1-tap Fingerprint / FaceID passkeys and automatic role-based workspace dispatching.'}
          </p>

          {/* Tab Switcher: Factory Team vs VIP OEM Client */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#11131a] border border-white/10 rounded-sm">
            <button
              type="button"
              onClick={() => handleSelectTeamProfile(QUICK_SELECT_PROFILES[0].email)}
              className={`py-2.5 px-3 text-xs font-semibold rounded-xs flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                loginTab === 'team'
                  ? 'bg-[#c1552c] text-white'
                  : 'text-[#8f7e74] hover:text-[#fbfbfb]'
              }`}
            >
              <Cpu className="w-4 h-4" />
              <span>{isRtl ? 'تیم مهندسی و تولید (۶ نفر)' : 'Factory Team (6 Quick Pills)'}</span>
            </button>
            <button
              type="button"
              onClick={handleSelectVipTab}
              className={`py-2.5 px-3 text-xs font-semibold rounded-xs flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                loginTab === 'vip'
                  ? 'bg-[#c1552c] text-white'
                  : 'text-[#8f7e74] hover:text-[#fbfbfb]'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>{isRtl ? 'ورود مشتریان VIP OEM' : 'VIP OEM Client Login'}</span>
            </button>
          </div>

          {loginTab === 'team' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] text-[#8f7e74]">
                <span>
                  {isRtl
                    ? 'انتخاب سریع پرسنل برای ورود با اثر انگشت یا رمز:'
                    : 'Quick-select persona for biometric or password sign-in:'}
                </span>
                <span className="font-mono text-[#ff7f41]">
                  {getRoutePath(activeRoleMeta.workspaceRoute)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {QUICK_SELECT_PROFILES.map((person) => {
                  const isSelected = selectedEmail === person.email;
                  const meta = ROLES[person.role];
                  return (
                    <motion.button
                      key={person.id}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => handleSelectTeamProfile(person.email)}
                      className={`p-3 rounded-sm border text-start cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-[#161923] border-[#ff7f41] shadow-[0_0_20px_rgba(255,127,65,0.2)]'
                          : 'bg-[#0e1017] border-white/8 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span
                          className="font-mono text-[10px] font-bold"
                          style={{ color: meta.accent }}
                        >
                          {meta.code}
                        </span>
                        <span className="font-mono text-[10px] text-[#8f7e74]">
                          {person.employeeCode}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-[#fbfbfb]">
                        {isRtl ? person.fullNameFa : person.fullNameEn}
                      </div>
                      <div className="text-[11px] text-[#8f7e74] mt-0.5 line-clamp-1">
                        {isRtl ? person.badgeFa : person.badgeEn}
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-sm bg-[#0e1017] border border-[#c1552c]/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#ff7f41]">
                  VIP_CLIENT → /vip-portal
                </span>
                <span className="text-[11px] text-[#8f7e74] font-mono">
                  {VIP_CLIENT_PROFILE.email}
                </span>
              </div>
              <p className="text-xs text-[#c8bcb4] leading-relaxed">
                {isRtl
                  ? 'مشتریان قراردادی OEM می‌توانند مستقیم به کاتالوگ اختصاصی کیت‌ها، ثبت سفارش MTS/MTO و رهگیری خط مونتاژ دسترسی داشته باشند.'
                  : 'Authorized VIP OEM partners access private custom kit pricing, live Hybrid MTS/MTO order scheduling, and shipment tracking.'}
              </p>
            </div>
          )}

          {/* Role Guard Dispatcher Summary Card */}
          <div className="p-4 rounded-sm bg-[#0d0f16] border border-white/8 space-y-2.5 text-xs">
            <div className="font-mono text-[11px] text-[#ff7f41] font-bold">
              {isRtl ? 'مسیر خودکار پس از ورود (Role Dispatcher)' : 'Automatic Route Dispatcher & Guards'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#c8bcb4]">
              <div className="p-2 rounded bg-[#131620] border border-white/6">
                <span className="text-[#38bdf8] font-mono font-bold">/workbench</span> —{' '}
                {isRtl ? 'کارن، فاطمه، مرجان (بدون دسترسی مالی/قیمت)' : 'Karen, Fatemeh, Marjan (No pricing/clients)'}
              </div>
              <div className="p-2 rounded bg-[#131620] border border-white/6">
                <span className="text-[#eab308] font-mono font-bold">/ops</span> —{' '}
                {isRtl ? 'فائز و منیب (انبار، BOM، MTS/MTO، RMA)' : 'Faez & Monib (Inventory, Altium BOM, RMA)'}
              </div>
              <div className="p-2 rounded bg-[#131620] border border-white/6">
                <span className="text-[#ff7f41] font-mono font-bold">/executive</span> —{' '}
                {isRtl ? 'فاتح (قیمت CRC +۱۵٪ و تحلیل ۱۴۰۰-۱۴۰۵)' : 'Fateh (CRC +15% Pricing & Visual Analytics)'}
              </div>
              <div className="p-2 rounded bg-[#131620] border border-white/6">
                <span className="text-[#c1552c] font-mono font-bold">/vip-portal</span> —{' '}
                {isRtl ? 'مشتریان OEM و بازدیدکننده مهمان' : 'VIP OEM Clients & Guest Visitors'}
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right / End Column: Biometric + Password / Bootstrap Panel */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: EASE_EXPO }}
          className="lg:col-span-6 bg-[#0d0f16] border border-[#ff7f41]/25 rounded-sm p-6 sm:p-8 shadow-2xl space-y-5"
        >
          {/* Active Persona Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/10">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-xs bg-white/5"
                  style={{ color: activeRoleMeta.accent }}
                >
                  {activeRoleMeta.code}
                </span>
                <span className="font-mono text-xs text-[#8f7e74]">
                  → {getRoutePath(activeRoleMeta.workspaceRoute)}
                </span>
              </div>
              <h2 className="font-display text-xl font-bold text-[#fbfbfb] mt-2">
                {loginTab === 'vip' && vipMode === 'register'
                  ? isRtl
                    ? 'ثبت‌نام حساب VIP OEM'
                    : 'Register VIP OEM Account'
                  : isRtl
                  ? `ورود ${activeProfile.fullNameFa}`
                  : `Sign in as ${activeProfile.fullNameEn}`}
              </h2>
              <p className="font-mono text-xs text-[#8f7e74] mt-0.5 dir-ltr" dir="ltr">
                {targetEmail}
              </p>
            </div>
            <Smartphone className="w-6 h-6 text-[#ff7f41] shrink-0" />
          </div>

          <AnimatePresence>
            {errorMsg && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="p-3 rounded-sm bg-red-500/12 border border-red-500/35 text-red-300 text-xs flex items-start gap-2 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </motion.div>
            )}
            {infoMsg && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs flex items-start gap-2"
              >
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {showFatehClaimBox ? (
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <div className="p-3.5 rounded-sm bg-[#c1552c]/12 border border-[#ff7f41]/40 text-xs text-[#fbfbfb] leading-relaxed">
                <div className="font-bold text-[#ff7f41] mb-1">
                  {isRtl
                    ? 'راه‌اندازی اولیه مدیر ارشد کل (فاتح)'
                    : 'First-Run Executive Admin Setup (Fateh)'}
                </div>
                {isRtl
                  ? 'هیچ گذرواژه سخت‌کدی برای مدیرکل وجود ندارد. رمز عبور اختصاصی خود را یک بار تنظیم کنید تا پنل فاتح فعال شود و سپس اثر انگشت گوشی را ثبت نمایید.'
                  : 'No default admin password exists in code. Claim Fateh’s master password once to initialize the Executive panel, then enroll your phone’s Fingerprint / FaceID.'}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#c8bcb4] mb-1.5">
                  {isRtl ? 'رمز عبور مدیر ارشد (حداقل ۸ کاراکتر)' : 'Executive Password (min 8 chars)'}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={claimPass}
                  onChange={(e) => setClaimPass(e.target.value)}
                  dir="ltr"
                  className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3.5 py-2.5 text-sm font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="••••••••"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#c8bcb4] mb-1.5">
                  {isRtl ? 'تکرار رمز عبور' : 'Confirm Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={claimConfirm}
                  onChange={(e) => setClaimConfirm(e.target.value)}
                  dir="ltr"
                  className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3.5 py-2.5 text-sm font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 bg-[#c1552c] hover:bg-[#d9531e] text-white text-sm font-bold rounded-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {authLoading
                    ? isRtl
                      ? 'در حال راه‌اندازی...'
                      : 'Activating...'
                    : isRtl
                    ? 'فعال‌سازی حساب فاتح و ورود به پنل اجرایی'
                    : 'Activate Fateh & Open /executive'}
                </span>
              </button>
            </form>
          ) : (
            <>
              {/* 1-Tap Phone Fingerprint / FaceID Primary CTA */}
              {!(loginTab === 'vip' && vipMode === 'register') && (
                <div className="space-y-3">
                  <motion.button
                    type="button"
                    whileHover={{ y: -1, transition: SPRING_SNAPPY }}
                    whileTap={{ scale: 0.98 }}
                    onClick={handleBiometricLogin}
                    disabled={authLoading || !webAuthnSupported}
                    className="btn-shimmer w-full py-4 px-5 bg-gradient-to-r from-[#c1552c] to-[#d9531e] hover:from-[#d9531e] hover:to-[#ff7f41] disabled:opacity-50 text-white rounded-sm shadow-[0_8px_28px_-4px_rgba(193,85,44,0.6)] flex items-center justify-center gap-3 cursor-pointer"
                  >
                    <Fingerprint className="w-6 h-6 shrink-0" />
                    <div className="text-start">
                      <div className="text-sm font-bold">
                        {authLoading
                          ? isRtl
                            ? 'در حال تایید سنسور بیومتریک...'
                            : 'Verifying Biometric Sensor...'
                          : isRtl
                          ? 'ورود تک‌لمسی با اثر انگشت / FaceID'
                          : '1-Tap Fingerprint / FaceID Sign-In'}
                      </div>
                      <div className="text-[11px] text-white/80 font-mono">
                        @simplewebauthn · {isRtl ? activeProfile.fullNameFa : activeProfile.fullNameEn}
                      </div>
                    </div>
                  </motion.button>

                  {!webAuthnSupported && (
                    <div className="text-[11px] text-amber-400">
                      {isRtl
                        ? 'مرورگر فعلی از سنسور WebAuthn پشتیبانی نمی‌کند؛ از ورود با رمز عبور استفاده کنید.'
                        : 'WebAuthn sensor unavailable on this browser; use password fallback below.'}
                    </div>
                  )}
                </div>
              )}

              {/* VIP Sign-In vs Register Toggle */}
              {loginTab === 'vip' && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setVipMode('signin')}
                    className={`px-3 py-1.5 rounded-xs font-semibold cursor-pointer ${
                      vipMode === 'signin'
                        ? 'bg-white/12 text-[#ff7f41]'
                        : 'text-[#8f7e74] hover:text-white'
                    }`}
                  >
                    {isRtl ? 'ورود مشتری فعلی' : 'Existing VIP Sign-In'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVipMode('register')}
                    className={`px-3 py-1.5 rounded-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      vipMode === 'register'
                        ? 'bg-white/12 text-[#ff7f41]'
                        : 'text-[#8f7e74] hover:text-white'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'ثبت‌نام شریک جدید' : 'New OEM Account'}</span>
                  </button>
                </div>
              )}

              {/* Password Fallback Toggle / Form */}
              <div className="pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowPasswordFallback((prev) => !prev)}
                  className="text-xs font-semibold text-[#c8bcb4] hover:text-[#ff7f41] flex items-center gap-1.5 mb-3 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {isRtl
                      ? 'ورود جایگزین با رمز عبور (Password Fallback)'
                      : 'Password Fallback Sign-In'}
                  </span>
                </button>

                {(showPasswordFallback || (loginTab === 'vip' && vipMode === 'register')) && (
                  <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
                    {loginTab === 'vip' && vipMode === 'register' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          required
                          value={regNameFa}
                          onChange={(e) => setRegNameFa(e.target.value)}
                          placeholder={isRtl ? 'نام فارسی / شرکت' : 'Company Name (Farsi)'}
                          className="bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
                        />
                        <input
                          type="text"
                          value={regNameEn}
                          onChange={(e) => setRegNameEn(e.target.value)}
                          dir="ltr"
                          placeholder="Company Name (English)"
                          className="bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none dir-ltr"
                        />
                        <input
                          type="text"
                          value={regDept}
                          onChange={(e) => setRegDept(e.target.value)}
                          placeholder={isRtl ? 'حوزه تجهیزات / صنعت' : 'Hardware Domain'}
                          className="bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
                        />
                        <select
                          value={regRole}
                          onChange={(e) =>
                            setRegRole(e.target.value === 'visitor' ? 'visitor' : 'vip_client')
                          }
                          className="bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
                        >
                          <option value="vip_client">
                            {isRtl ? 'مشتری ویژه VIP OEM' : 'VIP OEM Client'}
                          </option>
                          <option value="visitor">
                            {isRtl ? 'بازدیدکننده مهمان' : 'Guest Visitor'}
                          </option>
                        </select>
                      </div>
                    )}

                    {loginTab === 'vip' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                          {isRtl ? 'ایمیل سازمانی' : 'Corporate Email'}
                        </label>
                        <input
                          type="email"
                          required
                          value={selectedEmail}
                          onChange={(e) => setSelectedEmail(e.target.value)}
                          dir="ltr"
                          className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3.5 py-2.5 text-xs font-mono text-white focus:outline-none dir-ltr"
                          placeholder="client@parsmed-lab.ir"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                        {isRtl ? 'رمز عبور' : 'Password'}
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#8f7e74] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          dir="ltr"
                          className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm ps-9 pe-3 py-2.5 text-xs font-mono text-white focus:outline-none dir-ltr"
                          placeholder="••••••••"
                        />
                      </div>
                      {loginTab === 'team' && (
                        <p className="text-[11px] text-[#8f7e74] mt-1.5 leading-relaxed">
                          {isRtl
                            ? 'نکته امنیتی: رمز عبور اعضای تیم پس از اولین ورود فاتح در بخش مدیریت کاربران تنظیم می‌شود و بلافاصله قابل ثبت با اثر انگشت گوشی است.'
                            : 'Security: Team passwords are provisioned by Fateh in Executive User Directory, after which each member can enroll 1-tap phone biometrics.'}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-2.5 px-4 bg-[#161923] hover:bg-[#1e2230] border border-[#ff7f41]/40 text-[#fbfbfb] text-xs font-bold rounded-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <KeyRound className="w-4 h-4 text-[#ff7f41]" />
                      <span>
                        {vipMode === 'register' && loginTab === 'vip'
                          ? isRtl
                            ? 'ایجاد حساب و ورود به پرتال VIP'
                            : 'Create VIP Account & Enter /vip-portal'
                          : isRtl
                          ? 'ورود با رمز عبور'
                          : 'Sign In with Password'}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            </>
          )}

          {/* Guest Visitor Shortcut */}
          <div className="pt-3 border-t border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span className="text-[11px] text-[#8f7e74]">
              {isRtl
                ? 'برای مشاهده کاتالوگ عمومی کیت‌ها و استعلام سریع:'
                : 'Want to inspect public OEM hardware catalog first?'}
            </span>
            <button
              type="button"
              onClick={handleGuestVisitor}
              disabled={authLoading}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#141720] hover:bg-[#1a1e29] border border-white/12 text-[#c8bcb4] hover:text-white text-xs font-semibold rounded-sm cursor-pointer transition-colors shrink-0"
            >
              <Eye className="w-3.5 h-3.5 text-[#ff7f41]" />
              <span>{isRtl ? 'ورود مهمان (/vip-portal)' : 'Guest Pass (/vip-portal)'}</span>
            </button>
          </div>
        </motion.div>
      </div>

      {/* Footer Note */}
      <div className="max-w-6xl w-full mx-auto text-center text-[11px] text-[#8f7e74] font-mono">
        OXIDE TECH · WEBAUTHN FIDO2 · SQLITE STRICT RBAC · DARK CYBER-INDUSTRIAL #06070B
      </div>
    </div>
  );
};
