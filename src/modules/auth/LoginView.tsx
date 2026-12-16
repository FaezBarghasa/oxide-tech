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

  // Private sign-in form (username OR phone number + password — zero user listing!)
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
            ? `کد پیامکی ۶ رقمی تولید شد (حالت تست داخلی — درگاه SMS_API_KEY هنوز متصل نشده است).`
            : `6-digit SMS code generated (sandbox mode — configure SMS_API_KEY in server secrets for live carrier delivery).`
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

  return (
    <div className="min-h-screen flex flex-col justify-between py-6 px-4 sm:px-6 lg:px-8 relative z-10">
      {/* Top Bar */}
      <div className="max-w-4xl w-full mx-auto flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToIndex}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#c8bcb4] hover:text-white transition-colors cursor-pointer"
        >
          {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          <span>{isRtl ? 'بازگشت به صفحه اصلی' : 'Back to Oxide Index'}</span>
        </button>

        <div className="flex items-center gap-2">
          <PWAInstallButton lang={lang} compact />
          <button
            type="button"
            onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
            className="px-3 py-1.5 bg-[#12141c] border border-white/10 hover:border-[#ff7f41]/50 text-[#c8bcb4] hover:text-white text-xs font-semibold rounded-sm cursor-pointer transition-colors"
          >
            {lang === 'fa' ? 'EN' : 'فارسی'}
          </button>
        </div>
      </div>

      {/* Main Auth Container */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_EXPO }}
        className="max-w-md w-full mx-auto my-8"
      >
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 p-2 rounded-sm bg-[#111114] border border-white/10 mb-3">
            <OxideLogo className="w-full h-full" />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#f8f8fa]">
            {isRtl ? 'ورود امن به سامانه اکسیدتک' : 'Oxide Tech Private Access'}
          </h1>
          <p className="text-xs sm:text-sm text-[#7e7b86] mt-1.5">
            {isRtl
              ? bootstrapStatus.requireSmsVerification
                ? 'ورود با نام کاربری یا شماره موبایل و رمز عبور · تایید پیامکی (SMS) فعال'
                : 'ورود اختصاصی با نام کاربری یا شماره موبایل و رمز عبور / اثرانگشت'
              : bootstrapStatus.requireSmsVerification
              ? 'Username or Phone + Password · SMS Verification Enabled'
              : 'Private authentication via Username / Phone + Password or Biometrics'}
          </p>
        </div>

        {/* Step 2: Post-Login SMS Phone Verification */}
        {pendingRoute ? (
          <div className="p-6 rounded-sm bg-[#0d1018] border border-emerald-500/35 shadow-2xl space-y-5 text-start">
            <div className="flex items-center gap-2.5">
              <MessageSquare className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'تایید شماره موبایل با پیامک (SMS)' : 'SMS Phone Number Verification'}
                </h2>
                <p className="text-[11px] text-[#8f7e74]">
                  {isRtl
                    ? 'شماره موبایل خود را تایید کنید تا ورود پیامکی و امنیتی شما فعال شود.'
                    : 'Verify your mobile number via 6-digit OTP to activate full phone security.'}
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-sm bg-red-500/12 border border-red-500/35 text-red-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            {smsPreviewCode && (
              <div className="p-3 rounded-sm bg-amber-500/12 border border-amber-500/35 text-amber-200 text-xs flex items-center justify-between gap-2">
                <span>
                  {isRtl ? 'کد پیامک تست (محیط توسعه):' : 'Sandbox SMS OTP Code:'}
                </span>
                <span className="font-mono text-base font-bold tracking-widest text-amber-300" dir="ltr">
                  {smsPreviewCode}
                </span>
              </div>
            )}

            <form onSubmit={handleSendSmsOtp} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#c8bcb4] mb-1.5">
                  {isRtl ? 'شماره موبایل' : 'Mobile Phone Number'}
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#8f7e74] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={smsPhone}
                    onChange={(e) => setSmsPhone(e.target.value)}
                    placeholder="09123456789 or +989123456789"
                    className="w-full bg-[#06070b] border border-white/15 focus:border-emerald-400 rounded-sm ps-9 pe-3 py-2.5 text-sm font-mono text-white focus:outline-none dir-ltr"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={smsBusy}
                className="w-full py-2.5 px-4 bg-[#17202b] hover:bg-[#1f2c3b] border border-emerald-500/40 text-emerald-300 text-xs font-bold rounded-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {smsBusy
                    ? isRtl
                      ? 'در حال ارسال پیامک...'
                      : 'Sending SMS...'
                    : smsSent
                    ? isRtl
                      ? 'ارسال مجدد کد ۶ رقمی پیامکی'
                      : 'Resend 6-Digit SMS Code'
                    : isRtl
                    ? 'ارسال کد تایید پیامکی (SMS)'
                    : 'Send 6-Digit SMS Verification Code'}
                </span>
              </button>
            </form>

            {smsSent && (
              <form onSubmit={handleVerifySmsOtp} className="space-y-3 pt-3 border-t border-white/10">
                <div>
                  <label className="block text-xs font-semibold text-[#c8bcb4] mb-1.5">
                    {isRtl ? 'کد ۶ رقمی پیامک‌شده' : 'Enter 6-Digit SMS Code'}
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
                    className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-white focus:outline-none dir-ltr"
                  />
                </div>
                <button
                  type="submit"
                  disabled={smsBusy || smsCode.trim().length < 6}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold rounded-sm cursor-pointer"
                >
                  {isRtl ? 'تایید شماره و ورود به پنل' : 'Verify Phone & Enter Workspace'}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => onAuthSuccess(pendingRoute)}
              className="w-full py-2 text-[11px] text-[#8f7e74] hover:text-[#fbfbfb] cursor-pointer"
            >
              {isRtl
                ? 'بعداً در نوار بالا تایید می‌کنم — ورود به میز کار'
                : 'Verify later from workspace header — Continue now'}
            </button>
          </div>
        ) : bootstrapStatus.adminClaimRequired ? (
          /* First-Run Super Admin Setup */
          <form
            onSubmit={handleClaimAdmin}
            className="p-6 rounded-sm bg-[#0d1018] border border-[#ff7f41]/45 shadow-2xl space-y-4 text-start"
          >
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-[#ff7f41] shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                  {isRtl ? 'راه‌اندازی اولیه حساب مدیر کل (Admin)' : 'First-Run System Admin Setup'}
                </h2>
                <p className="text-[11px] text-[#8f7e74]">
                  {isRtl
                    ? 'نام کاربری، شماره موبایل و رمز عبور مدیر کل را تعیین کنید. این صفحه پس از ثبت قفل می‌شود.'
                    : 'Claim the System Admin account with your username, mobile number, and password.'}
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-sm bg-red-500/12 border border-red-500/35 text-red-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'نام کاربری ادمین' : 'Admin Username'}
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={claimUsername}
                  onChange={(e) => setClaimUsername(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-white focus:outline-none dir-ltr"
                  placeholder="admin_username"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'شماره موبایل (اختیاری)' : 'Mobile Phone (Optional)'}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-white focus:outline-none dir-ltr"
                  placeholder="09123456789"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'رمز عبور (حداقل ۸ کاراکتر)' : 'Password (min 8 chars)'}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  dir="ltr"
                  value={claimPassword}
                  onChange={(e) => setClaimPassword(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-white focus:outline-none dir-ltr"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
                  {isRtl ? 'تکرار رمز عبور' : 'Confirm Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  dir="ltr"
                  value={claimConfirm}
                  onChange={(e) => setClaimConfirm(e.target.value)}
                  className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-white focus:outline-none dir-ltr"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 px-4 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm cursor-pointer disabled:opacity-50"
            >
              {isRtl ? 'فعال‌سازی حساب مدیر کل و ورود' : 'Claim System Admin & Enter Panel'}
            </button>
          </form>
        ) : (
          /* Standard Private Sign-In Form — No User Enumeration */
          <div className="p-6 rounded-sm surface-card space-y-5 text-start">
            {error && (
              <div className="p-3 rounded-sm bg-red-500/12 border border-red-500/35 text-red-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#c8bcb4] mb-1.5">
                  {isRtl ? 'نام کاربری یا شماره موبایل' : 'Username or Phone Number'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#8f7e74] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={isRtl ? 'username یا 09123456789' : 'username or +989123456789'}
                    className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm ps-9 pe-3 py-2.5 text-sm font-mono text-white placeholder-[#5e524b] focus:outline-none dir-ltr"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#c8bcb4] mb-1.5">
                  {isRtl ? 'رمز عبور' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8f7e74] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm ps-9 pe-3 py-2.5 text-sm font-mono text-white placeholder-[#5e524b] focus:outline-none dir-ltr"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="btn-shimmer w-full h-10 px-4 bg-[#c1552c] hover:bg-[#d9531e] disabled:opacity-50 text-white text-sm font-semibold rounded-sm cursor-pointer transition-colors"
              >
                {authLoading
                  ? isRtl
                    ? 'در حال احراز هویت...'
                    : 'Authenticating...'
                  : isRtl
                  ? 'ورود به میز کار'
                  : 'Sign In'}
              </button>
            </form>

            {webAuthnSupported && (
              <div className="pt-4 border-t border-white/8">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleBiometricLogin}
                  className="w-full h-10 px-4 bg-[#18181d] hover:bg-[#202027] border border-white/12 hover:border-emerald-500/45 text-[#d4d1da] hover:text-emerald-300 text-xs font-medium rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Fingerprint className="w-4 h-4 text-emerald-400" />
                  <span>
                    {isRtl
                      ? 'ورود سریع با اثر انگشت / FaceID'
                      : 'Sign In with Biometric Passkey'}
                  </span>
                </button>
              </div>
            )}

            <div className="pt-4 border-t border-white/8 flex items-start gap-2 text-[11px] text-[#7e7b86]">
              <ShieldCheck className="w-4 h-4 text-[#ff7f41] shrink-0 mt-0.5" />
              <span>
                {isRtl
                  ? 'حساب‌های کاربری به صورت کاملاً محرمانه و صرفاً توسط مدیر کل ایجاد و مدیریت می‌شوند.'
                  : 'Accounts are strictly private and provisioned exclusively by the System Admin.'}
              </span>
            </div>
          </div>
        )}
      </motion.div>

      <div className="text-center text-[11px] font-mono text-[#56535e]">
        Oxide Tech Industrial OS
      </div>
    </div>
  );
};
