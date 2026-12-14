import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldAlert,
  Briefcase,
  Calculator,
  Wrench,
  Building2,
  Eye,
  Lock,
  Mail,
  User,
  ArrowLeft,
  ArrowRight,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  LogIn,
  UserPlus,
  KeyRound,
} from 'lucide-react';
import OxideLogo from '../OxideLogo';
import { useAuth } from '../../context/AuthContext';
import { ROLES, ROLE_ORDER, SEED_USERS } from '../../lib/rbac';
import { UserRole } from '../../types/auth';
import { SpotlightCard, EASE_EXPO, SPRING_SNAPPY } from '../MotionPrimitives';

interface LoginPageProps {
  lang: 'fa' | 'en';
  setLang: (lang: 'fa' | 'en') => void;
  onBackToIndex: () => void;
  onAuthSuccess: () => void;
}

type AuthMode = 'signin' | 'register' | 'visitor';

const ROLE_ICONS: Record<UserRole, React.ComponentType<{ className?: string }>> = {
  admin: ShieldAlert,
  manager: Briefcase,
  accountant: Calculator,
  worker: Wrench,
  client: Building2,
  visitor: Eye,
};

const LoginPage: React.FC<LoginPageProps> = ({
  lang,
  setLang,
  onBackToIndex,
  onAuthSuccess,
}) => {
  const isRtl = lang === 'fa';
  const { loginWithCredentials, loginAsRole, loginAsVisitor, registerAccount } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [selectedRolePreview, setSelectedRolePreview] = useState<UserRole>('admin');

  // Sign-in form state
  const [email, setEmail] = useState('admin@oxide-tech.com');
  const [password, setPassword] = useState('oxide-admin');
  const [showPassword, setShowPassword] = useState(false);

  // Register form state
  const [regName, setRegName] = useState('');
  const [regDept, setRegDept] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState<UserRole>('client');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectRoleCard = (role: UserRole) => {
    setSelectedRolePreview(role);
    setErrorMsg(null);
    const sample = SEED_USERS.find((u) => u.role === role);
    if (sample) {
      setEmail(sample.email);
      setPassword(sample.password);
    }
    if (mode === 'register') {
      setRegRole(role);
    }
  };

  const handleSignInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = loginWithCredentials(email, password);
    if (!res.ok) {
      setErrorMsg(isRtl ? res.errorFa || 'خطا در ورود' : res.errorEn || 'Sign-in failed');
      return;
    }
    onAuthSuccess();
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!regName.trim()) {
      setErrorMsg(isRtl ? 'لطفاً نام و نام خانوادگی خود را وارد کنید.' : 'Please enter your full name.');
      return;
    }
    const res = registerAccount({
      fullNameFa: regName,
      fullNameEn: regName,
      email: regEmail,
      password: regPassword,
      role: regRole,
      departmentFa: regDept || undefined,
      departmentEn: regDept || undefined,
    });
    if (!res.ok) {
      setErrorMsg(isRtl ? res.errorFa || 'خطا در ثبت‌نام' : res.errorEn || 'Registration failed');
      return;
    }
    onAuthSuccess();
  };

  const handleQuickRoleEnter = (role: UserRole) => {
    setErrorMsg(null);
    const res = loginAsRole(role);
    if (!res.ok) {
      setErrorMsg(isRtl ? res.errorFa || 'خطا در ورود سریع' : res.errorEn || 'Quick sign-in failed');
      return;
    }
    onAuthSuccess();
  };

  const handleVisitorEnter = () => {
    setErrorMsg(null);
    loginAsVisitor();
    onAuthSuccess();
  };

  const activeRoleDef = ROLES[selectedRolePreview];

  return (
    <div className="min-h-screen relative z-10 flex flex-col justify-between px-4 sm:px-6 lg:px-8 py-6">
      {/* Top Bar */}
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4 pb-6 border-b border-white/8">
        <button
          type="button"
          onClick={onBackToIndex}
          className="flex items-center gap-3 group cursor-pointer rounded-sm"
        >
          <motion.div
            className="w-9 h-9 flex items-center justify-center"
            whileHover={{ rotate: 180 }}
            transition={{ duration: 0.5, ease: EASE_EXPO }}
          >
            <OxideLogo className="w-full h-full" />
          </motion.div>
          <span className="font-mono text-lg font-bold tracking-tight dir-ltr" dir="ltr">
            <span className="text-[#fbfbfb]">oxide</span>
            <span className="text-[#8f7e74]">-</span>
            <span className="text-[#ff7f41]">tech</span>
          </span>
        </button>

        <div className="flex items-center gap-3">
          {/* Language Switch */}
          <div className="flex items-center p-0.5 bg-[#161210] border border-[#c1552c]/30 rounded-sm">
            {(['fa', 'en'] as const).map((code) => {
              const selected = lang === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`relative px-2.5 py-1 text-xs font-semibold cursor-pointer rounded-xs transition-colors ${
                    selected ? 'text-[#fbfbfb]' : 'text-[#8f7e74] hover:text-[#c8bcb4]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="loginLangPill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 bg-[#c1552c] rounded-xs"
                    />
                  )}
                  <span className="relative z-10">{code === 'fa' ? 'فا' : 'EN'}</span>
                </button>
              );
            })}
          </div>

          <motion.button
            type="button"
            onClick={onBackToIndex}
            whileHover={{ y: -1, transition: SPRING_SNAPPY }}
            whileTap={{ scale: 0.96 }}
            className="border border-white/12 hover:border-[#ff7f41]/60 bg-[#161210]/90 text-[#c8bcb4] hover:text-[#fbfbfb] text-xs font-semibold px-4 py-2 rounded-sm flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
          >
            {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
            <span>{isRtl ? 'بازگشت به صفحه اصلی' : 'Back to Index'}</span>
          </motion.button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="max-w-6xl w-full mx-auto py-10 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Column 1: 6-Role Control Room Access Blueprint */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: EASE_EXPO }}
          className="lg:col-span-7 flex flex-col justify-between text-start"
        >
          <div>
            <div className="flex items-center gap-2.5 text-xs text-[#ff7f41] font-semibold mb-3">
              <span className="h-[1.5px] w-6 bg-[#ff7f41] inline-block" />
              <span>{isRtl ? 'درگاه احراز هویت و کنترل دسترسی' : 'Identity & Role-Based Access Gate'}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#fbfbfb] mb-3">
              {isRtl ? 'پرتال یکپارچه عملیاتی اکساید تک' : 'Oxide Tech Industrial Portal'}
            </h1>
            <p className="text-sm text-[#c8bcb4] max-w-xl mb-7 font-normal leading-relaxed">
              {isRtl
                ? 'زیرساخت کنترل دسترسی شش‌نقشی برای مدیریت پروژه‌های سخت‌افزاری، خط تولید، امور مالی، سفارش‌های کارفرمایان و ارزیابی فنی مهمان.'
                : 'Six-tier role-based operations platform uniting hardware engineering, workshop QA, BOM finance, OEM client tracking, and public catalog evaluation.'}
            </p>

            {/* 6-Role Interactive Grid */}
            <div className="mb-4 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#fbfbfb]">
                {isRtl ? 'نقش‌های تعریف‌شده سامانه (برای پر کردن سریع اطلاعات کلیک کنید):' : 'System Roles (click a role to load credentials):'}
              </span>
              <span className="font-mono text-[11px] text-[#8f7e74] tabular-nums">
                {isRtl ? '۶ سطح دسترسی' : '6 Clearance Tiers'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-6">
              {ROLE_ORDER.map((roleKey, idx) => {
                const def = ROLES[roleKey];
                const Icon = ROLE_ICONS[roleKey];
                const isSelected = selectedRolePreview === roleKey;

                return (
                  <SpotlightCard
                    key={roleKey}
                    onClick={() => handleSelectRoleCard(roleKey)}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: idx * 0.04, ease: EASE_EXPO }}
                    hoverLift={-2}
                    className={`p-4 rounded-sm cursor-pointer transition-all text-start ${
                      isSelected
                        ? 'surface-elevated border-[#ff7f41] shadow-[0_0_24px_rgba(193,85,44,0.22)]'
                        : 'surface-card hover:border-[#c1552c]/45'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-8 h-8 rounded-sm flex items-center justify-center shrink-0 border"
                          style={{
                            backgroundColor: `${def.accent}1a`,
                            borderColor: `${def.accent}45`,
                            color: def.accent,
                          }}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs sm:text-[13px] font-bold text-[#fbfbfb]">
                            {isRtl ? def.titleFa : def.titleEn}
                          </div>
                          <div className="font-mono text-[10px] text-[#8f7e74] dir-ltr" dir="ltr">
                            {def.id} · {def.code}
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-[#c8bcb4] leading-relaxed mb-3">
                      {isRtl ? def.summaryFa : def.summaryEn}
                    </p>

                    <div className="flex items-center justify-between pt-2 border-t border-white/6">
                      <span className="font-mono text-[10px] text-[#8f7e74] tabular-nums">
                        {isRtl ? `${def.permissions.length} مجوز فعال` : `${def.permissions.length} permissions`}
                      </span>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          handleQuickRoleEnter(roleKey);
                        }}
                        className="text-[11px] font-semibold hover:underline cursor-pointer transition-colors"
                        style={{ color: def.accent }}
                      >
                        {isRtl ? 'ورود مستقیم ←' : 'Quick Enter →'}
                      </button>
                    </div>
                  </SpotlightCard>
                );
              })}
            </div>
          </div>

          {/* Selected Role Scope Strip */}
          <div className="p-4 surface-base rounded-sm flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#c8bcb4]">
              <KeyRound className="w-4 h-4 text-[#ff7f41] shrink-0" />
              <span>
                {isRtl
                  ? `نقش انتخاب‌شده: ${activeRoleDef.titleFa}`
                  : `Selected Tier: ${activeRoleDef.titleEn}`}
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#8f7e74] dir-ltr" dir="ltr">
              {SEED_USERS.find((u) => u.role === selectedRolePreview)?.email}
            </span>
          </div>
        </motion.div>

        {/* Column 2: Auth Console */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.1, ease: EASE_EXPO }}
          className="lg:col-span-5 surface-elevated rounded-sm p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden text-start"
        >
          <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#c1552c] via-[#ff7f41] to-[#eab308]" />

          <div>
            {/* Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0b0908] border border-white/8 rounded-sm mb-7">
              {(
                [
                  { id: 'signin', labelFa: 'ورود', labelEn: 'Sign In', icon: LogIn },
                  { id: 'register', labelFa: 'ثبت‌نام', labelEn: 'Register', icon: UserPlus },
                  { id: 'visitor', labelFa: 'مهمان', labelEn: 'Visitor', icon: Eye },
                ] as const
              ).map((tab) => {
                const TabIcon = tab.icon;
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id);
                      setErrorMsg(null);
                    }}
                    className={`relative py-2.5 px-2 text-xs font-semibold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      active ? 'text-[#fbfbfb]' : 'text-[#8f7e74] hover:text-[#c8bcb4]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="authModeTab"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 bg-[#c1552c] rounded-xs"
                      />
                    )}
                    <TabIcon className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10">{isRtl ? tab.labelFa : tab.labelEn}</span>
                  </button>
                );
              })}
            </div>

            {/* Inline Error Alert */}
            <AnimatePresence>
              {errorMsg && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="mb-5 p-3 rounded-sm bg-red-500/10 border border-red-500/40 text-red-300 text-xs flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Auth Mode Forms */}
            <AnimatePresence mode="wait">
              {mode === 'signin' && (
                <motion.form
                  key="signin-form"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25, ease: EASE_EXPO }}
                  onSubmit={handleSignInSubmit}
                  className="space-y-4"
                >
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#fbfbfb] mb-1">
                      {isRtl ? 'ورود به حساب کاربری' : 'Sign In to Workspace'}
                    </h2>
                    <p className="text-xs text-[#8f7e74]">
                      {isRtl
                        ? 'ایمیل سازمانی و رمز عبور خود را وارد کنید یا از کارت‌های نقش کنار صفحه استفاده نمایید.'
                        : 'Enter your Oxide Tech credentials or pick any role card to autofill.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#c8bcb4] mb-1.5">
                      {isRtl ? 'نشانی ایمیل' : 'Email Address'}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8f7e74] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        dir="ltr"
                        className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm ps-10 pe-3.5 py-2.5 text-sm font-mono text-[#fbfbfb] focus:outline-none transition-colors dir-ltr"
                        placeholder="name@oxide-tech.com"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#c8bcb4] mb-1.5">
                      {isRtl ? 'رمز عبور' : 'Password'}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8f7e74] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        dir="ltr"
                        className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm ps-10 pe-10 py-2.5 text-sm font-mono text-[#fbfbfb] focus:outline-none transition-colors dir-ltr"
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-[#8f7e74] hover:text-[#fbfbfb] cursor-pointer"
                        aria-label="Toggle password visibility"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <motion.button
                    type="submit"
                    whileHover={{ y: -1.5, transition: SPRING_SNAPPY }}
                    whileTap={{ scale: 0.98 }}
                    className="btn-shimmer w-full bg-[#c1552c] hover:bg-[#d9531e] text-white font-semibold text-sm py-3 rounded-sm shadow-[0_8px_24px_-6px_rgba(193,85,44,0.65)] cursor-pointer transition-colors mt-2"
                  >
                    {isRtl ? 'ورود به اتاق فرمان' : 'Authenticate & Enter Portal'}
                  </motion.button>
                </motion.form>
              )}

              {mode === 'register' && (
                <motion.form
                  key="register-form"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25, ease: EASE_EXPO }}
                  onSubmit={handleRegisterSubmit}
                  className="space-y-3.5"
                >
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#fbfbfb] mb-1">
                      {isRtl ? 'ایجاد حساب کاربری جدید' : 'Create New Account'}
                    </h2>
                    <p className="text-xs text-[#8f7e74]">
                      {isRtl
                        ? 'نقش کاربری مورد نظر خود را انتخاب کرده و حساب جدید ایجاد کنید.'
                        : 'Select your target role and provision a new account in the workspace.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                      {isRtl ? 'نام و نام خانوادگی' : 'Full Name'}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#8f7e74] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm ps-10 pe-3.5 py-2.5 text-sm text-[#fbfbfb] focus:outline-none transition-colors"
                        placeholder={isRtl ? 'مثلاً: علی محمدی' : 'e.g. Ali Mohammadi'}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                        {isRtl ? 'نقش کاربری' : 'Account Role'}
                      </label>
                      <select
                        value={regRole}
                        onChange={(e) => setRegRole(e.target.value as UserRole)}
                        className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2.5 text-xs font-semibold text-[#fbfbfb] focus:outline-none transition-colors"
                      >
                        {ROLE_ORDER.map((r) => (
                          <option key={r} value={r} className="bg-[#14110f]">
                            {isRtl ? ROLES[r].titleFa : ROLES[r].titleEn}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                        {isRtl ? 'واحد / سازمان' : 'Department / Company'}
                      </label>
                      <input
                        type="text"
                        value={regDept}
                        onChange={(e) => setRegDept(e.target.value)}
                        className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2.5 text-xs text-[#fbfbfb] focus:outline-none transition-colors"
                        placeholder={isRtl ? 'اختیاری' : 'Optional'}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                      {isRtl ? 'نشانی ایمیل' : 'Email Address'}
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      dir="ltr"
                      className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3.5 py-2.5 text-sm font-mono text-[#fbfbfb] focus:outline-none transition-colors dir-ltr"
                      placeholder="user@company.com"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                      {isRtl ? 'رمز عبور (حداقل ۶ کاراکتر)' : 'Password (min 6 chars)'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      dir="ltr"
                      className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3.5 py-2.5 text-sm font-mono text-[#fbfbfb] focus:outline-none transition-colors dir-ltr"
                      placeholder="••••••••"
                    />
                  </div>

                  <motion.button
                    type="submit"
                    whileHover={{ y: -1.5, transition: SPRING_SNAPPY }}
                    whileTap={{ scale: 0.98 }}
                    className="btn-shimmer w-full bg-[#c1552c] hover:bg-[#d9531e] text-white font-semibold text-sm py-3 rounded-sm shadow-[0_8px_24px_-6px_rgba(193,85,44,0.65)] cursor-pointer transition-colors"
                  >
                    {isRtl ? 'ثبت‌نام و ورود به پرتال' : 'Create Account & Enter'}
                  </motion.button>
                </motion.form>
              )}

              {mode === 'visitor' && (
                <motion.div
                  key="visitor-panel"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25, ease: EASE_EXPO }}
                  className="space-y-5"
                >
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#fbfbfb] mb-1.5">
                      {isRtl ? 'ورود سریع بازدیدکننده (مهمان)' : 'Guest Visitor Pass'}
                    </h2>
                    <p className="text-xs text-[#c8bcb4] leading-relaxed">
                      {isRtl
                        ? 'بدون نیاز به ثبت‌نام می‌توانید وارد محیط مهمان شوید، کاتالوگ کامل ماژول‌های صنعتی را بررسی کنید، ماتریس نقش‌ها را ببینید و درخواست مشاوره ثبت کنید.'
                        : 'Explore the portal in read-only visitor clearance without registration. Browse hardware datasheets, review RBAC tiers, and submit custom project inquiries.'}
                    </p>
                  </div>

                  <ul className="space-y-2.5 text-xs text-[#c8bcb4] p-4 rounded-sm bg-[#0b0908] border border-white/8">
                    {[
                      isRtl ? 'دسترسی به کاتالوگ فنی و مشخصات ۹ ماژول سخت‌افزاری' : 'Full access to all 9 hardware module datasheets',
                      isRtl ? 'ثبت درخواست استعلام قیمت و پروژه سفارشی' : 'Submit custom PCB / Rust firmware quote requests',
                      isRtl ? 'مشاهده ساختار ۶ نقشی سامانه بدون دسترسی به داده‌های حساس' : 'Inspect RBAC architecture with strict isolation from private records',
                    ].map((item, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#ff7f41] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <motion.button
                    type="button"
                    onClick={handleVisitorEnter}
                    whileHover={{ y: -1.5, transition: SPRING_SNAPPY }}
                    whileTap={{ scale: 0.98 }}
                    className="btn-shimmer w-full bg-[#c1552c] hover:bg-[#d9531e] text-white font-semibold text-sm py-3 rounded-sm shadow-[0_8px_24px_-6px_rgba(193,85,44,0.65)] cursor-pointer transition-colors"
                  >
                    {isRtl ? 'ورود به عنوان بازدیدکننده' : 'Continue as Guest Visitor'}
                  </motion.button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Local Storage Persistence Footnote */}
          <div className="mt-6 pt-4 border-t border-white/8 text-[11px] text-[#8f7e74] flex items-center justify-between gap-2">
            <span>
              {isRtl
                ? 'ذخیره‌سازی محلی فعال (آماده اتصال به سرور API)'
                : 'Local session store active (backend-ready architecture)'}
            </span>
            <span className="font-mono text-[#ff7f41]">RBAC v1</span>
          </div>
        </motion.div>
      </main>

      <footer className="max-w-6xl w-full mx-auto pt-4 border-t border-white/6 flex items-center justify-between text-xs text-[#8f7e74]">
        <span>{isRtl ? '© ۲۰۲۶ شرکت مهندسی اکساید تک' : '© 2026 Oxide Tech Industrial Systems'}</span>
        <span className="font-mono text-[11px] dir-ltr" dir="ltr">
          oxide-tech · Control Room
        </span>
      </footer>
    </div>
  );
};

export default LoginPage;
