import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Fingerprint,
  Lock,
  User,
  Phone,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  MessageSquare,
  Send,
} from 'lucide-react';
import OxideLogo from '../../components/OxideLogo';
import { PWAInstallButton } from '../../components/pwa/PWAInstallButton';
import { useAuth } from '../../context/AuthContext';
import type { AppRoute } from '../../types/auth';
import { EASE_EXPO } from '../../components/MotionPrimitives';
import authHardwareHeroImg from '../../assets/images/auth_hardware_hero_1797423050428.webp';

interface LoginViewProps {
  lang: 'fa' | 'en';
  setLang: (lang: 'fa' | 'en') => void;
  onBackToIndex: () => void;
  onAuthSuccess: (targetRoute: AppRoute) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  lang,
  setLang,
  onBackToIndex,
  onAuthSuccess,
}) => {
  const isRtl = lang === 'fa';
  const {
    bootstrapStatus,
    authLoading,
    webAuthnSupported,
    claimAdminPassword,
    loginWithCredentials,
    loginWithPasskey,
    sendSmsVerification,
    verifySmsCode,
  } = useAuth();

  const [heroImgError, setHeroImgError] = useState(false);

  // Private sign-in form (username OR phone number + password — zero user listing)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // First-run Super Admin claim form (zero hardcoded defaults)
  const [claimUsername, setClaimUsername] = useState('');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');

  // Post-login SMS phone verification step (only triggered when require_sms_verification = true)
  const [pendingRoute, setPendingRoute] = useState<AppRoute | null>(null);
  const [smsPhone, setSmsPhone] = useState('');
  const [smsSent, setSmsSent] = useState(false);
  const [smsCode, setSmsCode] = useState('');
  const [smsPreviewCode, setSmsPreviewCode] = useState<string | null>(null);
  const [smsBusy, setSmsBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handlePostAuth = (route: AppRoute, userPhone?: string, phoneVerified?: boolean) => {
    if (bootstrapStatus.requireSmsVerification && !phoneVerified) {
      setPendingRoute(route);
      setSmsPhone(userPhone || '');
      setSmsSent(false);
      setSmsCode('');
      setSmsPreviewCode(null);
      setNotice(
        isRtl
          ? 'ورود با موفقیت انجام شد. طبق سیاست امنیتی سیستم، لطفاً شماره موبایل خود را با کد پیامکی تایید کنید.'
          : 'Signed in successfully. System policy requires 6-digit SMS verification to proceed.'
      );
      return;
    }
    onAuthSuccess(route);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const res = await loginWithCredentials(identifier, password);
    if (!res.ok) {
      setError(
        isRtl
          ? res.errorFa || 'نام کاربری / شماره موبایل یا رمز عبور نادرست است.'
          : res.errorEn || 'Invalid username/phone number or password.'
      );
      return;
    }

    if (res.redirectRoute) {
      handlePostAuth(res.redirectRoute, res.user?.phone, res.user?.phoneVerified);
    }
  };

  const handleBiometricLogin = async () => {
    setError(null);
    setNotice(null);
    if (!identifier.trim()) {
      setError(
        isRtl
          ? 'ابتدا نام کاربری یا شماره موبایل خود را وارد کنید، سپس روی اثر انگشت بزنید.'
          : 'Enter your username or phone number first, then tap Fingerprint / FaceID.'
      );
      return;
    }
    const res = await loginWithPasskey(identifier);
    if (!res.ok) {
      setError(
        isRtl
          ? res.errorFa || 'ورود بیومتریک ناموفق بود.'
          : res.errorEn || 'Biometric sign-in failed.'
      );
      return;
    }
    if (res.redirectRoute) {
      handlePostAuth(res.redirectRoute, res.user?.phone, res.user?.phoneVerified);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (claimPassword.length < 8) {
      setError(
        isRtl
          ? 'رمز عبور مدیر کل باید حداقل ۸ کاراکتر باشد.'
          : 'Admin password must be at least 8 characters.'
      );
      return;
    }
    if (claimPassword !== claimConfirm) {
      setError(isRtl ? 'تکرار رمز عبور مطابقت ندارد.' : 'Passwords do not match.');
      return;
    }
    if (claimUsername.trim().length < 3) {
      setError(
        isRtl
          ? 'نام کاربری مدیر کل باید حداقل ۳ کاراکتر باشد.'
          : 'Admin username must be at least 3 characters.'
      );
      return;
    }
    const res = await claimAdminPassword(
      claimPassword,
      claimUsername.trim(),
      claimPhone.trim() || undefined
    );
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در راه‌اندازی مدیر کل' : res.errorEn || 'Bootstrap failed');
      return;
    }
    if (res.redirectRoute) {
      handlePostAuth(res.redirectRoute, res.user?.phone, res.user?.phoneVerified);
    }
  };

  const handleSendSmsOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSmsBusy(true);
    try {
      const res = await sendSmsVerification(smsPhone, lang);
      if (!res.ok) {
        setError(isRtl ? res.errorFa || 'خطا در ارسال پیامک' : res.errorEn || 'Failed to send SMS');
        return;
      }
      setSmsPhone(res.phone || smsPhone);
      setSmsSent(true);
      setSmsPreviewCode(import.meta.env.DEV ? res.devPreviewCode || null : null);
      setNotice(
        res.sandboxMode
          ? isRtl
            ? 'کد پیامکی ۶ رقمی تولید شد (حالت تست داخلی — درگاه SMS_API_KEY هنوز متصل نشده است).'
            : '6-digit SMS code generated (sandbox mode — configure SMS_API_KEY in server secrets for live carrier delivery).'
          : isRtl
          ? `کد تایید پیامکی به شماره ${res.phone} ارسال شد.`
          : `6-digit verification code sent via SMS to ${res.phone}.`
      );
    } finally {
      setSmsBusy(false);
    }
  };

  const handleVerifySmsOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSmsBusy(true);
    try {
      const res = await verifySmsCode(smsCode);
      if (!res.ok) {
        setError(isRtl ? res.errorFa || 'کد نامعتبر است.' : res.errorEn || 'Invalid SMS code.');
        return;
      }
      if (pendingRoute) {
        onAuthSuccess(pendingRoute);
      }
    } finally {
      setSmsBusy(false);
    }
  };

  const specs = isRtl
    ? [
        { k: 'هسته داده', v: 'SurrealKV بومی' },
        { k: 'احراز هویت', v: 'WebAuthn FIDO2' },
        { k: 'کنترل دسترسی', v: 'تفکیک نقشی RBAC' },
      ]
    : [
        { k: 'Data Engine', v: 'SurrealKV Native' },
        { k: 'Biometrics', v: 'WebAuthn FIDO2' },
        { k: 'Isolation', v: 'Role-Scoped RBAC' },
      ];

  return (
    <div className="oxide-auth min-h-screen w-full relative z-20 grid grid-cols-1 lg:grid-cols-12 items-stretch bg-[#070709] text-[#f5f5f7]">
      {/* Left / Start Column (7 cols): Editorial Hardware Photography & Architecture Showcase */}
      <div className="hidden lg:flex lg:col-span-7 relative flex-col justify-between p-10 xl:p-14 overflow-hidden border-e border-white/[0.075]">
        {/* Full-bleed Studio Hardware Photograph with Measured Contrast Scrim */}
        <div className="absolute inset-0 bg-[#070709]">
          {!heroImgError ? (
            <img
              src={authHardwareHeroImg}
              alt={isRtl ? 'معماری برد صنعتی اکسایدتک' : 'Oxide Tech CNC-anodized industrial embedded controller'}
              referrerPolicy="no-referrer"
              onError={() => setHeroImgError(true)}
              className="w-full h-full object-cover object-center opacity-70"
            />
          ) : (
            <div className="w-full h-full bg-[radial-gradient(circle_at_70%_25%,rgba(255,127,65,0.16),transparent_55%),linear-gradient(160deg,#0f0f14_0%,#070709_100%)]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/55 to-[#070709]/45" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#070709]/70 via-transparent to-[#070709]/60 rtl:bg-gradient-to-l" />
        </div>

        {/* Top Editorial Brand Mark */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToIndex}
            className="inline-flex items-center gap-3 group cursor-pointer"
          >
            <OxideLogo className="w-7 h-7 shrink-0" />
            <span className="font-display text-base font-semibold tracking-tight text-[#f5f5f7] whitespace-nowrap">
              {isRtl ? 'اکسایدتک' : 'Oxide Tech'}
            </span>
          </button>

          <button
            type="button"
            onClick={onBackToIndex}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#b3b1bc] hover:text-[#f5f5f7] transition-colors cursor-pointer whitespace-nowrap"
          >
            {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
            <span>{isRtl ? 'بازگشت به صفحه معرفی' : 'Return to Index'}</span>
          </button>
        </div>

        {/* Bottom Architectural Statement & Specification Ledger */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_EXPO }}
          className="relative z-10 space-y-8 max-w-xl text-start"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-[#a1a0ab]">
              <span className="text-[#ff7f41] font-medium">
                {isRtl ? 'سامانه یکپارچه تولید و مهندسی' : 'Industrial Operations Platform'}
              </span>
              <span aria-hidden="true" className="text-white/25">
                ·
              </span>
              <span className="font-mono text-[11px] text-[#8a8895]">
                {isRtl ? 'تهران / کرج' : 'Tehran / Karaj'}
              </span>
            </div>

            <h2 className="font-display text-3xl xl:text-[2.65rem] font-semibold tracking-tight text-[#f5f5f7] leading-[1.15]">
              {isRtl
                ? 'کنترل دقیق خط تولید، انبار و مالی در یک هسته واحد'
                : 'Precision manufacturing, ledger, and OEM commerce in one unified core.'}
            </h2>

            <p className="text-sm text-[#a8a6b3] leading-relaxed max-w-lg">
              {isRtl
                ? 'دسترسی اختصاصی تیم مهندسی، سرپرستان کارگاه و شرکای OEM با احراز هویت بیومتریک و ایزوله‌سازی کامل نقشی.'
                : 'Dedicated workspace for engineering leads, shop-floor stations, and VIP OEM partners backed by passkey authentication and strict role isolation.'}
            </p>
          </div>

          <div className="grid grid-cols-3 pt-6 border-t border-white/[0.12] gap-6">
            {specs.map((item) => (
              <div key={item.k} className="space-y-1">
                <div className="text-[11px] text-[#8a8895]">{item.k}</div>
                <div className="font-mono text-xs font-medium text-[#f5f5f7]">{item.v}</div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Right / End Column (5 cols): Precision Authentication Surface */}
      <div className="lg:col-span-5 flex flex-col justify-between bg-[#0a0a0e] px-5 sm:px-10 xl:px-14 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:py-9">
        {/* Top Utility Strip */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToIndex}
            className="lg:hidden min-h-[44px] inline-flex items-center gap-2 text-xs font-medium text-[#a1a0ab] hover:text-[#f5f5f7] transition-colors cursor-pointer whitespace-nowrap"
          >
            {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            <span>{isRtl ? 'صفحه اصلی' : 'Index'}</span>
          </button>

          <div className="hidden lg:flex items-center gap-2 text-xs text-[#7c7a86]">
            <span className="font-mono text-[11px]">/login</span>
            <span aria-hidden="true">·</span>
            <span>
              {bootstrapStatus.requireSmsVerification
                ? isRtl
                  ? 'احراز دومرحله‌ای پیامکی فعال'
                  : 'SMS policy active'
                : isRtl
                ? 'ورود مستقیم فعال'
                : 'Direct access'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton lang={lang} compact />
            <button
              type="button"
              onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
              className="ws-btn-ghost min-h-[40px] sm:min-h-0 h-10 sm:h-8 px-3 text-xs font-mono text-[#b3b1bc] hover:text-[#f5f5f7] cursor-pointer whitespace-nowrap"
            >
              {lang === 'fa' ? 'EN' : 'فارسی'}
            </button>
          </div>
        </div>

        {/* Center Authentication Form */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE_EXPO }}
          className="w-full max-w-[400px] mx-auto my-6 sm:my-10 text-start"
        >
          <div className="space-y-2 mb-7 sm:mb-8">
            <div className="lg:hidden flex items-center justify-between pb-4 mb-4 border-b border-white/[0.08]">
              <div className="inline-flex items-center gap-2.5">
                <OxideLogo className="w-7 h-7" />
                <span className="font-display text-sm font-semibold text-[#f5f5f7]">
                  {isRtl ? 'اکسایدتک' : 'Oxide Tech'}
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#ff7f41]">FIDO2 · RBAC</span>
            </div>

            <h1 className="font-display text-2xl sm:text-[1.75rem] font-semibold tracking-tight text-[#f5f5f7]">
              {pendingRoute
                ? isRtl
                  ? 'تایید شماره موبایل'
                  : 'Verify mobile number'
                : bootstrapStatus.adminClaimRequired
                ? isRtl
                  ? 'راه‌اندازی اولیه مدیر کل'
                  : 'Initialize System Admin'
                : isRtl
                ? 'ورود به میز کار اختصاصی'
                : 'Sign in to Oxide-OS'}
            </h1>
            <p className="text-[13px] text-[#8f8d9a] leading-relaxed">
              {pendingRoute
                ? isRtl
                  ? 'کد ۶ رقمی پیامکی را برای تکمیل ورود وارد کنید.'
                  : 'Enter the 6-digit SMS code to complete authentication.'
                : bootstrapStatus.adminClaimRequired
                ? isRtl
                  ? 'نام کاربری و رمز عبور مدیر کل را تنظیم کنید. پس از ثبت این بخش قفل می‌شود.'
                  : 'Claim the System Admin account with your credentials. This setup locks permanently after completion.'
                : isRtl
                ? 'با نام کاربری یا شماره موبایل و رمز عبور یا اثرانگشت وارد شوید.'
                : 'Authenticate with your username or mobile number and password or biometric passkey.'}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="mb-5 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {/* Step 2: Post-Login SMS Phone Verification */}
          {pendingRoute ? (
            <div className="space-y-5">
              {smsPreviewCode && (
                <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{isRtl ? 'کد محیط تست:' : 'Sandbox OTP:'}</span>
                  </span>
                  <span className="font-mono text-base font-semibold tracking-widest text-amber-300 tabular-nums" dir="ltr">
                    {smsPreviewCode}
                  </span>
                </div>
              )}

              <form onSubmit={handleSendSmsOtp} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#b8b6c2]">
                    {isRtl ? 'شماره موبایل' : 'Mobile phone number'}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#6e6d78] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={smsPhone}
                      onChange={(e) => setSmsPhone(e.target.value)}
                      placeholder="09123456789 or +989123456789"
                      className="w-full h-11 bg-[#111116] border border-white/10 ps-10 pe-3.5 text-sm font-mono text-[#f5f5f7] placeholder-[#5e5d68] focus:outline-none dir-ltr"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={smsBusy}
                  className="ws-btn-ghost w-full h-10 px-4 text-xs font-medium text-emerald-300 border-emerald-500/35 hover:border-emerald-400/60 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {smsBusy
                      ? isRtl
                        ? 'در حال ارسال...'
                        : 'Sending...'
                      : smsSent
                      ? isRtl
                        ? 'ارسال مجدد کد ۶ رقمی'
                        : 'Resend 6-digit code'
                      : isRtl
                      ? 'ارسال کد تایید پیامکی'
                      : 'Send 6-digit SMS code'}
                  </span>
                </button>
              </form>

              {smsSent && (
                <form onSubmit={handleVerifySmsOtp} className="space-y-3.5 pt-4 border-t border-white/[0.08]">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#b8b6c2]">
                      {isRtl ? 'کد ۶ رقمی دریافت‌شده' : '6-digit verification code'}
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
                      className="w-full h-11 bg-[#111116] border border-white/10 px-4 text-center font-mono text-lg tracking-[0.4em] text-[#f5f5f7] focus:outline-none dir-ltr tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={smsBusy || smsCode.trim().length < 6}
                    className="ws-btn-primary w-full h-11 px-4 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {isRtl ? 'تایید شماره و ورود به پنل' : 'Verify and continue'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => onAuthSuccess(pendingRoute)}
                className="w-full py-2 text-xs text-[#7c7a86] hover:text-[#f5f5f7] transition-colors cursor-pointer"
              >
                {isRtl
                  ? 'بعداً از داخل پنل تایید می‌کنم — ادامه'
                  : 'Verify later inside workspace — Continue'}
              </button>
            </div>
          ) : bootstrapStatus.adminClaimRequired ? (
            /* First-Run Super Admin Setup */
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#b8b6c2]">
                    {isRtl ? 'نام کاربری مدیر کل' : 'Admin username'}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={claimUsername}
                    onChange={(e) => setClaimUsername(e.target.value)}
                    className="w-full h-11 bg-[#111116] border border-white/10 px-3.5 text-sm font-mono text-[#f5f5f7] placeholder-[#5e5d68] focus:outline-none dir-ltr"
                    placeholder="admin"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#b8b6c2]">
                    {isRtl ? 'شماره موبایل (اختیاری)' : 'Mobile (optional)'}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={claimPhone}
                    onChange={(e) => setClaimPhone(e.target.value)}
                    className="w-full h-11 bg-[#111116] border border-white/10 px-3.5 text-sm font-mono text-[#f5f5f7] placeholder-[#5e5d68] focus:outline-none dir-ltr"
                    placeholder="09123456789"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#b8b6c2]">
                    {isRtl ? 'رمز عبور (حداقل ۸ کاراکتر)' : 'Password (min 8)'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    dir="ltr"
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    className="w-full h-11 bg-[#111116] border border-white/10 px-3.5 text-sm font-mono text-[#f5f5f7] focus:outline-none dir-ltr"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#b8b6c2]">
                    {isRtl ? 'تکرار رمز عبور' : 'Confirm password'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    dir="ltr"
                    value={claimConfirm}
                    onChange={(e) => setClaimConfirm(e.target.value)}
                    className="w-full h-11 bg-[#111116] border border-white/10 px-3.5 text-sm font-mono text-[#f5f5f7] focus:outline-none dir-ltr"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="ws-btn-primary w-full h-11 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {isRtl ? 'فعال‌سازی حساب مدیر کل و ورود' : 'Claim System Admin & Enter'}
                </span>
              </button>
            </form>
          ) : (
            /* Standard Private Sign-In Form — No User Enumeration */
            <div className="space-y-5">
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#b8b6c2]">
                    {isRtl ? 'نام کاربری یا شماره موبایل' : 'Username or mobile number'}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#6e6d78] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      dir="ltr"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={isRtl ? 'username یا 09123456789' : 'username or +989123456789'}
                      className="w-full h-11 bg-[#111116] border border-white/10 ps-10 pe-3.5 text-sm font-mono text-[#f5f5f7] placeholder-[#565560] focus:outline-none dir-ltr"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#b8b6c2]">
                    {isRtl ? 'رمز عبور' : 'Password'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6e6d78] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-11 bg-[#111116] border border-white/10 ps-10 pe-3.5 text-sm font-mono text-[#f5f5f7] placeholder-[#565560] focus:outline-none dir-ltr"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="ws-btn-primary w-full h-11 px-4 text-sm font-semibold cursor-pointer disabled:opacity-50 mt-2"
                >
                  {authLoading
                    ? isRtl
                      ? 'در حال احراز هویت...'
                      : 'Signing in...'
                    : isRtl
                    ? 'ورود به میز کار'
                    : 'Sign in'}
                </button>
              </form>

              {webAuthnSupported && (
                <div className="space-y-4">
                  <div className="relative flex items-center justify-center">
                    <div className="w-full border-t border-white/[0.08]" />
                    <span className="bg-[#0a0a0e] px-3 text-[11px] text-[#6e6d78] shrink-0">
                      {isRtl ? 'یا' : 'or'}
                    </span>
                    <div className="w-full border-t border-white/[0.08]" />
                  </div>

                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={handleBiometricLogin}
                    className="ws-btn-ghost w-full h-11 px-4 text-xs font-medium text-[#d8d6e0] hover:text-[#f5f5f7] inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
                  >
                    <Fingerprint className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {isRtl
                        ? 'ورود سریع با اثر انگشت یا FaceID'
                        : 'Continue with Biometric Passkey'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </motion.div>

        {/* Bottom Quiet Privacy Footer */}
        <div className="pt-5 border-t border-white/[0.075] flex items-center justify-between gap-3 text-[11px] text-[#6e6d78]">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-3.5 h-3.5 text-[#ff7f41] shrink-0" />
            <span className="truncate">
              {isRtl
                ? 'حساب‌های کاربری صرفاً توسط مدیر کل ایجاد می‌شوند.'
                : 'Private access — provisioned exclusively by System Admin.'}
            </span>
          </div>
          <span className="font-mono text-[10px] text-[#52515c] shrink-0 hidden sm:inline">
            Oxide-OS
          </span>
        </div>
      </div>
    </div>
  );
};
