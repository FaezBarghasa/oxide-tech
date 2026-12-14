import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  FolderKanban,
  Wrench,
  Receipt,
  Package,
  BookOpen,
  History,
  UserCog,
  LogOut,
  Home,
  Menu,
  X,
  CheckCircle2,
  Clock,
  Send,
} from 'lucide-react';
import OxideLogo from '../OxideLogo';
import { useAuth } from '../../context/AuthContext';
import { ROLES, getAccessibleNavItems, hasPermission } from '../../lib/rbac';
import { PortalSection, UserRole } from '../../types/auth';
import UserManagementView from './UserManagementView';
import RoleMatrixView from './RoleMatrixView';
import { SpotlightCard, EASE_EXPO, SPRING_SNAPPY } from '../MotionPrimitives';

interface PortalShellProps {
  lang: 'fa' | 'en';
  setLang: (lang: 'fa' | 'en') => void;
  onGoToIndex: () => void;
  onLoggedOut: () => void;
}

const SECTION_ICONS: Record<PortalSection, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  users: Users,
  roles: ShieldCheck,
  projects: FolderKanban,
  workorders: Wrench,
  finance: Receipt,
  client_orders: Package,
  catalog: BookOpen,
  audit: History,
  profile: UserCog,
};

interface WorkOrderItem {
  id: string;
  boardFa: string;
  boardEn: string;
  assigneeFa: string;
  assigneeEn: string;
  stage: 'queued' | 'in_progress' | 'qa_passed';
  batch: string;
}

interface InvoiceItem {
  id: string;
  clientFa: string;
  clientEn: string;
  projectFa: string;
  projectEn: string;
  amountIrr: string;
  amountUsd: string;
  status: 'paid' | 'pending' | 'proforma';
  date: string;
}

const INITIAL_WORK_ORDERS: WorkOrderItem[] = [
  {
    id: 'WO-408',
    boardFa: 'برد کنترل هود لامینار STM32F407 (مونتاژ SMT + فلش Rust)',
    boardEn: 'Laminar Hood STM32F407 PCB (SMT + Rust no_std Flash)',
    assigneeFa: 'امیرحسین رضایی',
    assigneeEn: 'Amirhossein Rezaei',
    stage: 'in_progress',
    batch: '24 Units',
  },
  {
    id: 'WO-409',
    boardFa: 'کنترلر اتوکلاو پزشکی SIL-2 (تست فشار ۴.۵ بار و کالیبراسیون)',
    boardEn: 'Medical Autoclave SIL-2 Controller (4.5 Bar Burn-In)',
    assigneeFa: 'امیرحسین رضایی',
    assigneeEn: 'Amirhossein Rezaei',
    stage: 'queued',
    batch: '10 Units',
  },
  {
    id: 'WO-405',
    boardFa: 'کنترلر حرارتی State-Space MPC (کالیبراسیون سنسور PT1000)',
    boardEn: 'State-Space MPC Thermal Unit (Dual PT1000 Calibration)',
    assigneeFa: 'امیرحسین رضایی',
    assigneeEn: 'Amirhossein Rezaei',
    stage: 'qa_passed',
    batch: '15 Units',
  },
];

const INITIAL_INVOICES: InvoiceItem[] = [
  {
    id: 'INV-2026-094',
    clientFa: 'آزمایشگاه پارس‌مد (OEM)',
    clientEn: 'ParsMed Lab OEM',
    projectFa: '۲۴ دستگاه برد هود لامینار ISO-5',
    projectEn: '24x ISO-5 Laminar Hood Boards',
    amountIrr: '۴۸۰,۰۰۰,۰۰۰ تومان',
    amountUsd: '$8,400',
    status: 'pending',
    date: '2026-12-13',
  },
  {
    id: 'INV-2026-089',
    clientFa: 'تجهیزات پزشکی آریا زیست',
    clientEn: 'Arya Zist Medical',
    projectFa: '۱۰ سیستم کنترل ایمنی اتوکلاو SIL-2',
    projectEn: '10x Autoclave SIL-2 Safety Controllers',
    amountIrr: '۶۲۰,۰۰۰,۰۰۰ تومان',
    amountUsd: '$11,200',
    status: 'paid',
    date: '2026-12-04',
  },
  {
    id: 'PRO-2026-102',
    clientFa: 'فولاد و اتوماسیون کاوه',
    clientEn: 'Kaveh Industrial Automation',
    projectFa: 'گره بینایی ماشین Edge Vision 6 TOPS',
    projectEn: 'Edge Vision 6 TOPS Inspection Nodes',
    amountIrr: '۳۱۰,۰۰۰,۰۰۰ تومان',
    amountUsd: '$5,600',
    status: 'proforma',
    date: '2026-12-14',
  },
];

const PortalShell: React.FC<PortalShellProps> = ({
  lang,
  setLang,
  onGoToIndex,
  onLoggedOut,
}) => {
  const isRtl = lang === 'fa';
  const { currentUser, users, auditLogs, logout, updateCurrentProfile } = useAuth();

  const [activeSection, setActiveSection] = useState<PortalSection>(() =>
    currentUser ? ROLES[currentUser.role].defaultSection : 'overview'
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Interactive operational demo state
  const [workOrders, setWorkOrders] = useState<WorkOrderItem[]>(INITIAL_WORK_ORDERS);
  const [invoices, setInvoices] = useState<InvoiceItem[]>(INITIAL_INVOICES);
  const [quoteText, setQuoteText] = useState('');
  const [quoteSent, setQuoteSent] = useState(false);

  // Profile editor state
  const [profNameFa, setProfNameFa] = useState(currentUser?.fullNameFa || '');
  const [profNameEn, setProfNameEn] = useState(currentUser?.fullNameEn || '');
  const [profDept, setProfDept] = useState(isRtl ? currentUser?.departmentFa || '' : currentUser?.departmentEn || '');
  const [profPhone, setProfPhone] = useState(currentUser?.phone || '');
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    const allowed = getAccessibleNavItems(currentUser.role).map((i) => i.id);
    if (!allowed.includes(activeSection)) {
      setActiveSection(ROLES[currentUser.role].defaultSection);
    }
    setProfNameFa(currentUser.fullNameFa);
    setProfNameEn(currentUser.fullNameEn);
    setProfDept(isRtl ? currentUser.departmentFa : currentUser.departmentEn);
    setProfPhone(currentUser.phone || '');
  }, [currentUser, activeSection, isRtl]);

  if (!currentUser) return null;

  const roleDef = ROLES[currentUser.role];
  const navItems = getAccessibleNavItems(currentUser.role);
  const currentNavMeta = navItems.find((i) => i.id === activeSection) || navItems[0];

  const handleSignOut = () => {
    logout();
    onLoggedOut();
  };

  const advanceWorkOrder = (id: string) => {
    setWorkOrders((prev) =>
      prev.map((wo) => {
        if (wo.id !== id) return wo;
        const nextStage =
          wo.stage === 'queued'
            ? 'in_progress'
            : wo.stage === 'in_progress'
            ? 'qa_passed'
            : 'queued';
        return { ...wo, stage: nextStage };
      })
    );
  };

  const markInvoicePaid = (id: string) => {
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === id ? { ...inv, status: 'paid' } : inv))
    );
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateCurrentProfile({
      fullNameFa: profNameFa,
      fullNameEn: profNameEn,
      departmentFa: isRtl ? profDept : currentUser.departmentFa,
      departmentEn: !isRtl ? profDept : currentUser.departmentEn,
      phone: profPhone,
    });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2600);
  };

  const handleQuoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteText.trim()) return;
    setQuoteSent(true);
    setQuoteText('');
    setTimeout(() => setQuoteSent(false), 3500);
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full justify-between">
      <div>
        {/* Brand Lockup */}
        <div className="px-5 py-5 border-b border-white/8 flex items-center justify-between">
          <button
            type="button"
            onClick={onGoToIndex}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <OxideLogo className="w-8 h-8" />
            <span className="font-mono text-base font-bold dir-ltr" dir="ltr">
              <span className="text-[#fbfbfb]">oxide</span>
              <span className="text-[#8f7e74]">-</span>
              <span className="text-[#ff7f41]">os</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            className="lg:hidden text-[#8f7e74] hover:text-white p-1"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Active Role Identity Card */}
        <div className="p-4 border-b border-white/8">
          <div className="p-3.5 rounded-sm bg-[#0b0908] border border-white/8 text-start">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-mono text-[10px] font-bold" style={{ color: roleDef.accent }}>
                {roleDef.code}
              </span>
              <span className="font-mono text-[10px] text-[#8f7e74] tabular-nums">
                {currentUser.employeeCode}
              </span>
            </div>
            <div className="text-sm font-bold text-[#fbfbfb] truncate">
              {isRtl ? currentUser.fullNameFa : currentUser.fullNameEn}
            </div>
            <div className="text-[11px] font-medium mt-0.5 truncate" style={{ color: roleDef.accent }}>
              {isRtl ? roleDef.titleFa : roleDef.titleEn}
            </div>
          </div>
        </div>

        {/* Role-Filtered Navigation Links */}
        <nav className="p-3 space-y-1" aria-label="Workspace Modules">
          {navItems.map((item) => {
            const Icon = SECTION_ICONS[item.id];
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileSidebarOpen(false);
                }}
                className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-sm text-xs font-semibold transition-colors cursor-pointer text-start ${
                  isActive
                    ? 'text-[#fbfbfb]'
                    : 'text-[#8f7e74] hover:text-[#fbfbfb] hover:bg-white/[0.03]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="portalActiveSidebar"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 bg-[#c1552c]/20 border border-[#c1552c]/45 rounded-sm"
                  />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 relative z-10 ${
                    isActive ? 'text-[#ff7f41]' : 'text-[#8f7e74]'
                  }`}
                />
                <span className="relative z-10 truncate">
                  {isRtl ? item.labelFa : item.labelEn}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Controls */}
      <div className="p-4 border-t border-white/8 space-y-2">
        <button
          type="button"
          onClick={onGoToIndex}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-sm text-xs font-medium text-[#c8bcb4] hover:text-white hover:bg-white/[0.04] cursor-pointer transition-colors"
        >
          <Home className="w-4 h-4 text-[#ff7f41]" />
          <span>{isRtl ? 'بازگشت به صفحه معرفی (Index)' : 'Public Index Page'}</span>
        </button>

        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-sm text-xs font-medium text-red-300 hover:text-red-200 hover:bg-red-500/10 cursor-pointer transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>{isRtl ? 'خروج از حساب' : 'Sign Out'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex relative z-10 bg-[#0b0908]/95">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-[#110e0c] border-e border-white/8 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileSidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-black/70 z-40 lg:hidden"
            />
            <motion.aside
              initial={{ x: isRtl ? '100%' : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '100%' : '-100%' }}
              transition={{ duration: 0.25, ease: EASE_EXPO }}
              className="fixed top-0 bottom-0 start-0 w-72 bg-[#110e0c] border-e border-white/10 z-50 lg:hidden"
            >
              <SidebarContent />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-30 bg-[#0b0908]/90 backdrop-blur-xl border-b border-white/8 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 rounded-sm border border-white/10 text-[#c8bcb4] hover:text-white"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Breadcrumb Trail */}
            <div className="flex items-center gap-2 text-xs truncate">
              <span className="text-[#8f7e74] hidden sm:inline">
                {isRtl ? 'پرتال اکساید تک' : 'Oxide Portal'}
              </span>
              <span className="text-[#8f7e74] hidden sm:inline">/</span>
              <span className="font-semibold text-[#fbfbfb] truncate">
                {isRtl ? currentNavMeta.labelFa : currentNavMeta.labelEn}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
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
                        layoutId="portalLangPill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 bg-[#c1552c] rounded-xs"
                      />
                    )}
                    <span className="relative z-10">{code === 'fa' ? 'فا' : 'EN'}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setActiveSection('roles')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#161210] border border-white/10 hover:border-[#ff7f41]/50 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
              style={{ color: roleDef.accent }}
            >
              <span>{isRtl ? roleDef.shortFa : roleDef.shortEn}</span>
              <span className="text-[#8f7e74]">·</span>
              <span className="font-mono text-[10px] text-[#8f7e74]">{roleDef.code}</span>
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeSection}-${currentUser.role}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: EASE_EXPO }}
            >
              {/* 1. OVERVIEW */}
              {activeSection === 'overview' && (
                <div className="space-y-6 text-start">
                  <div className="surface-elevated p-6 rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold mb-1" style={{ color: roleDef.accent }}>
                        {isRtl ? `${roleDef.titleFa} · ${roleDef.code}` : `${roleDef.titleEn} · ${roleDef.code}`}
                      </div>
                      <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#fbfbfb]">
                        {isRtl
                          ? `خوش آمدید، ${currentUser.fullNameFa}`
                          : `Welcome back, ${currentUser.fullNameEn}`}
                      </h1>
                      <p className="text-xs sm:text-sm text-[#c8bcb4] mt-1.5 max-w-2xl">
                        {isRtl ? roleDef.summaryFa : roleDef.summaryEn}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSection('roles')}
                      className="px-4 py-2.5 text-xs font-semibold border border-[#c1552c]/50 hover:border-[#ff7f41] text-[#ff7f41] hover:bg-[#c1552c]/15 rounded-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
                    >
                      {isRtl ? 'مشاهده ماتریس ۶ نقش' : 'Inspect 6-Role Matrix'}
                    </button>
                  </div>

                  {/* KPI Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      {
                        labelFa: 'کل حساب‌های ثبت‌شده',
                        labelEn: 'Registered Accounts',
                        val: String(users.length),
                        subFa: 'در ۶ سطح دسترسی',
                        subEn: 'Across 6 RBAC roles',
                      },
                      {
                        labelFa: 'مجوزهای فعال شما',
                        labelEn: 'Active Permissions',
                        val: `${roleDef.permissions.length} / 15`,
                        subFa: roleDef.code,
                        subEn: roleDef.code,
                      },
                      {
                        labelFa: 'دستورات کار باز',
                        labelEn: 'Active Work Orders',
                        val: String(workOrders.filter((w) => w.stage !== 'qa_passed').length),
                        subFa: 'خط مونتاژ SMT و تست',
                        subEn: 'SMT Assembly & QA',
                      },
                      {
                        labelFa: 'رویدادهای ممیزی اخیر',
                        labelEn: 'Audit Events Logged',
                        val: String(auditLogs.length),
                        subFa: 'ذخیره‌شده در نشست محلی',
                        subEn: 'Recorded in audit trail',
                      },
                    ].map((kpi, i) => (
                      <SpotlightCard key={i} className="surface-card p-5 rounded-sm" hoverLift={-3}>
                        <div className="text-xs text-[#8f7e74] mb-2">
                          {isRtl ? kpi.labelFa : kpi.labelEn}
                        </div>
                        <div className="font-mono text-2xl font-bold text-[#fbfbfb] tabular-nums">
                          {kpi.val}
                        </div>
                        <div className="text-[11px] text-[#ff7f41] mt-1">
                          {isRtl ? kpi.subFa : kpi.subEn}
                        </div>
                      </SpotlightCard>
                    ))}
                  </div>

                  {/* Accessible Modules Quick Launcher */}
                  <div>
                    <h2 className="text-sm font-bold text-[#fbfbfb] mb-3">
                      {isRtl ? 'ماژول‌های مجاز برای نقش شما' : 'Authorized Workspace Modules'}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {navItems
                        .filter((item) => item.id !== 'overview')
                        .map((item) => {
                          const Icon = SECTION_ICONS[item.id];
                          return (
                            <SpotlightCard
                              key={item.id}
                              onClick={() => setActiveSection(item.id)}
                              className="surface-card p-5 rounded-sm cursor-pointer flex items-center justify-between gap-3 group"
                              hoverLift={-3}
                            >
                              <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-sm bg-[#c1552c]/12 text-[#ff7f41] border border-[#c1552c]/25">
                                  <Icon className="w-4 h-4" />
                                </div>
                                <span className="text-sm font-semibold text-[#fbfbfb] group-hover:text-[#ff7f41] transition-colors">
                                  {isRtl ? item.labelFa : item.labelEn}
                                </span>
                              </div>
                              <span className="text-xs text-[#8f7e74] group-hover:text-[#ff7f41]">
                                {isRtl ? '←' : '→'}
                              </span>
                            </SpotlightCard>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}

              {/* 2. USER MANAGEMENT */}
              {activeSection === 'users' && <UserManagementView lang={lang} />}

              {/* 3. ROLES & PERMISSIONS MATRIX */}
              {activeSection === 'roles' && (
                <RoleMatrixView
                  lang={lang}
                  onRoleSwitched={(role: UserRole) => setActiveSection(ROLES[role].defaultSection)}
                />
              )}

              {/* 4. PROJECTS */}
              {activeSection === 'projects' && (
                <div className="space-y-5 text-start">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
                      {isRtl ? 'پروژه‌های مهندسی سخت‌افزار و فریمورک' : 'Active Hardware & Firmware Projects'}
                    </h2>
                    <p className="text-xs text-[#8f7e74] mt-1">
                      {isRtl
                        ? 'پایش پیشرفت بردهای صنعتی، فریمورک Rust no_std و تست‌های انطباق EMI/EMC.'
                        : 'Track multi-layer PCB milestones, Rust no_std firmware releases, and EMI/EMC verification.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      {
                        code: 'PRJ-2026-01',
                        titleFa: 'هود لامینار ISO-5 (سری جدید STM32F407)',
                        titleEn: 'ISO-5 Laminar Hood Controller Rev.C',
                        leadFa: 'منیب مختاری',
                        leadEn: 'Monib Mokhtari',
                        progress: 82,
                        stageFa: 'تست EMI و تولید سری اول',
                        stageEn: 'EMI Testing & Pilot Batch',
                      },
                      {
                        code: 'PRJ-2026-02',
                        titleFa: 'کنترلر ایمنی اتوکلاو پزشکی SIL-2',
                        titleEn: 'Medical Autoclave SIL-2 Safety Firmware',
                        leadFa: 'فائز برق‌آسا',
                        leadEn: 'Faez Barghasa',
                        progress: 64,
                        stageFa: 'بازبینی ماشین حالت RTIC v2',
                        stageEn: 'RTIC v2 State-Machine Audit',
                      },
                      {
                        code: 'PRJ-2026-03',
                        titleFa: 'گره بازرسی بصری Edge Vision 6 TOPS',
                        titleEn: 'Edge Vision 6 TOPS Inspection Node',
                        leadFa: 'فائز برق‌آسا',
                        leadEn: 'Faez Barghasa',
                        progress: 91,
                        stageFa: 'آماده تحویل به کارفرما',
                        stageEn: 'Ready for OEM Handover',
                      },
                      {
                        code: 'PRJ-2026-04',
                        titleFa: 'کنترلر حرارتی State-Space MPC',
                        titleEn: 'State-Space MPC Thermal Chamber',
                        leadFa: 'منیب مختاری',
                        leadEn: 'Monib Mokhtari',
                        progress: 45,
                        stageFa: 'طراحی شماتیک دوگانه PT1000',
                        stageEn: 'Dual PT1000 Front-End Layout',
                      },
                    ].map((prj) => (
                      <SpotlightCard key={prj.code} className="surface-card p-5 rounded-sm space-y-3" hoverLift={-3}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-[#ff7f41] font-bold">{prj.code}</span>
                          <span className="font-mono text-[#eab308] font-bold tabular-nums">
                            {prj.progress}%
                          </span>
                        </div>
                        <h3 className="font-display text-base font-bold text-[#fbfbfb]">
                          {isRtl ? prj.titleFa : prj.titleEn}
                        </h3>
                        <div className="w-full h-1.5 bg-[#0b0908] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#c1552c] to-[#ff7f41]"
                            style={{ width: `${prj.progress}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#8f7e74] pt-1">
                          <span>{isRtl ? prj.stageFa : prj.stageEn}</span>
                          <span>{isRtl ? `مسئول: ${prj.leadFa}` : `Lead: ${prj.leadEn}`}</span>
                        </div>
                      </SpotlightCard>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. WORK ORDERS (Worker / Manager / Admin) */}
              {activeSection === 'workorders' && (
                <div className="space-y-5 text-start">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
                      {isRtl ? 'دستورات کار کارگاه و آزمایشگاه QA' : 'Workshop Work Orders & QA Queue'}
                    </h2>
                    <p className="text-xs text-[#8f7e74] mt-1">
                      {isRtl
                        ? 'وضعیت هر دستور کار مونتاژ، فلش فریمور یا تست پایداری را به‌روزرسانی کنید.'
                        : 'Update live assembly, Rust firmware flashing, and burn-in calibration stages.'}
                    </p>
                  </div>

                  <div className="space-y-3">
                    {workOrders.map((wo) => (
                      <div
                        key={wo.id}
                        className="surface-card p-5 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center gap-2.5 text-xs mb-1">
                            <span className="font-mono font-bold text-[#ff7f41]">{wo.id}</span>
                            <span className="text-[#8f7e74]">·</span>
                            <span className="font-mono text-[#c8bcb4]">{wo.batch}</span>
                          </div>
                          <div className="text-sm font-bold text-[#fbfbfb]">
                            {isRtl ? wo.boardFa : wo.boardEn}
                          </div>
                          <div className="text-xs text-[#8f7e74] mt-1">
                            {isRtl ? `کارشناس مسئول: ${wo.assigneeFa}` : `Assigned: ${wo.assigneeEn}`}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`text-xs font-semibold flex items-center gap-1.5 ${
                              wo.stage === 'qa_passed'
                                ? 'text-emerald-400'
                                : wo.stage === 'in_progress'
                                ? 'text-[#eab308]'
                                : 'text-[#8f7e74]'
                            }`}
                          >
                            {wo.stage === 'qa_passed' ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <Clock className="w-4 h-4" />
                            )}
                            <span>
                              {wo.stage === 'qa_passed'
                                ? isRtl
                                  ? 'تایید QA شد'
                                  : 'QA Passed'
                                : wo.stage === 'in_progress'
                                ? isRtl
                                  ? 'در حال اجرا'
                                  : 'In Progress'
                                : isRtl
                                ? 'در صف تولید'
                                : 'Queued'}
                            </span>
                          </span>

                          <button
                            type="button"
                            onClick={() => advanceWorkOrder(wo.id)}
                            className="px-3.5 py-2 text-xs font-semibold border border-[#c1552c]/50 hover:border-[#ff7f41] text-[#ff7f41] hover:bg-[#c1552c]/15 rounded-sm cursor-pointer transition-colors whitespace-nowrap"
                          >
                            {isRtl ? 'مرحله بعد' : 'Advance Stage'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 6. FINANCE & BOM LEDGER (Accountant / Manager / Admin) */}
              {activeSection === 'finance' && (
                <div className="space-y-5 text-start">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
                      {isRtl ? 'امور مالی، فاکتورها و بهای تمام‌شده BOM' : 'Finance, Invoices & BOM Ledger'}
                    </h2>
                    <p className="text-xs text-[#8f7e74] mt-1">
                      {isRtl
                        ? 'مدیریت صورت‌حساب‌های OEM، پیش‌فاکتورهای سخت‌افزاری و تسویه قراردادها.'
                        : 'Track OEM manufacturing invoices, hardware proformas, and settlement records.'}
                    </p>
                  </div>

                  <div className="surface-card rounded-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-white/10 bg-[#14110f] text-[#8f7e74]">
                            <th className="py-3 px-4 text-start">{isRtl ? 'شماره سند' : 'Document'}</th>
                            <th className="py-3 px-4 text-start">{isRtl ? 'کارفرما و شرح' : 'Client & Scope'}</th>
                            <th className="py-3 px-4 text-start">{isRtl ? 'مبلغ' : 'Amount'}</th>
                            <th className="py-3 px-4 text-start">{isRtl ? 'وضعیت' : 'Status'}</th>
                            {hasPermission(currentUser.role, 'finance:manage') && (
                              <th className="py-3 px-4 text-end">{isRtl ? 'اقدام' : 'Action'}</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/6">
                          {invoices.map((inv) => (
                            <tr key={inv.id} className="hover:bg-white/[0.02]">
                              <td className="py-3.5 px-4 font-mono text-[#ff7f41] font-bold whitespace-nowrap">
                                <div>{inv.id}</div>
                                <div className="text-[10px] text-[#8f7e74] font-normal">{inv.date}</div>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="font-semibold text-[#fbfbfb]">
                                  {isRtl ? inv.clientFa : inv.clientEn}
                                </div>
                                <div className="text-[11px] text-[#8f7e74]">
                                  {isRtl ? inv.projectFa : inv.projectEn}
                                </div>
                              </td>
                              <td className="py-3.5 px-4 font-mono font-bold text-[#fbfbfb] whitespace-nowrap tabular-nums">
                                {isRtl ? inv.amountIrr : inv.amountUsd}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap font-semibold">
                                <span
                                  className={
                                    inv.status === 'paid'
                                      ? 'text-emerald-400'
                                      : inv.status === 'pending'
                                      ? 'text-amber-400'
                                      : 'text-sky-400'
                                  }
                                >
                                  {inv.status === 'paid'
                                    ? isRtl
                                      ? 'تسویه شده'
                                      : 'Paid'
                                    : inv.status === 'pending'
                                    ? isRtl
                                      ? 'در انتظار پرداخت'
                                      : 'Pending'
                                    : isRtl
                                    ? 'پیش‌فاکتور'
                                    : 'Proforma'}
                                </span>
                              </td>
                              {hasPermission(currentUser.role, 'finance:manage') && (
                                <td className="py-3.5 px-4 text-end whitespace-nowrap">
                                  {inv.status !== 'paid' ? (
                                    <button
                                      type="button"
                                      onClick={() => markInvoicePaid(inv.id)}
                                      className="px-3 py-1.5 text-[11px] font-semibold bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 rounded-xs cursor-pointer transition-colors"
                                    >
                                      {isRtl ? 'ثبت تسویه' : 'Mark Paid'}
                                    </button>
                                  ) : (
                                    <span className="text-[11px] text-[#8f7e74]">—</span>
                                  )}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* 7. CLIENT ORDERS */}
              {activeSection === 'client_orders' && (
                <div className="space-y-5 text-start">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
                      {isRtl ? 'سفارش‌های سخت‌افزاری و وضعیت گارانتی' : 'My Hardware Orders & Deployed Units'}
                    </h2>
                    <p className="text-xs text-[#8f7e74] mt-1">
                      {isRtl
                        ? 'پیگیری زنده مراحل ساخت PCB، آزمون فریمور Rust و وضعیت تحویل محموله‌ها.'
                        : 'Live fabrication milestones, firmware QA verification, and warranty registry for your orders.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <SpotlightCard className="surface-card p-6 rounded-sm space-y-3" hoverLift={-3}>
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-[#ff7f41] font-bold">ORD-2026-094</span>
                        <span className="text-[#eab308]">75%</span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#fbfbfb]">
                        {isRtl ? '۲۴ عدد برد کنترل هود لامینار ISO-5' : '24x ISO-5 Laminar Hood Boards'}
                      </h3>
                      <p className="text-xs text-[#c8bcb4]">
                        {isRtl
                          ? 'مرحله فعلی: فلش فریمور RTIC v2 و تست ۴۸ ساعته پایداری سنسور فشار.'
                          : 'Current stage: RTIC v2 firmware flashing & 48-hour differential sensor burn-in.'}
                      </p>
                      <div className="w-full h-1.5 bg-[#0b0908] rounded-full overflow-hidden">
                        <div className="h-full w-3/4 bg-gradient-to-r from-[#c1552c] to-[#ff7f41]" />
                      </div>
                    </SpotlightCard>

                    <SpotlightCard className="surface-card p-6 rounded-sm space-y-3" hoverLift={-3}>
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-emerald-400 font-bold">ORD-2026-061</span>
                        <span className="text-emerald-400">{isRtl ? 'تحویل‌شده' : 'Delivered'}</span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#fbfbfb]">
                        {isRtl ? '۸ عدد کنترلر حرارتی State-Space MPC' : '8x State-Space MPC Thermal Controllers'}
                      </h3>
                      <p className="text-xs text-[#c8bcb4]">
                        {isRtl
                          ? 'گارانتی صنعتی فعال تا آذر ۱۴۰۷ · پشتیبانی مستقیم تیم مهندسی.'
                          : 'Active industrial warranty through Dec 2028 · Direct engineering support enabled.'}
                      </p>
                    </SpotlightCard>
                  </div>
                </div>
              )}

              {/* 8. CATALOG & QUOTE INQUIRY (Visitor + All Roles) */}
              {activeSection === 'catalog' && (
                <div className="space-y-6 text-start">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
                      {isRtl ? 'کاتالوگ فنی و ثبت درخواست استعلام' : 'Hardware Catalog & Quote Inquiry'}
                    </h2>
                    <p className="text-xs text-[#8f7e74] mt-1">
                      {isRtl
                        ? 'دسترسی سریع به خلاصه فنی ماژول‌ها و ارسال مستقیم نیازسنجی پروژه به تیم اکساید تک.'
                        : 'Review module specs and submit custom embedded hardware or Rust firmware project inquiries.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {[
                      { code: 'MOD-01', nameFa: 'برد کنترل هود لامینار', nameEn: 'Laminar Airflow Controller', spec: 'STM32F407 · <500μs' },
                      { code: 'MOD-03', nameFa: 'کنترلر حرارتی State-Space MPC', nameEn: 'State-Space MPC Thermal', spec: '±0.01°C · Dual PT1000' },
                      { code: 'MOD-07', nameFa: 'گره بینایی ماشین Edge Vision', nameEn: 'Edge AI Vision Node', spec: '6 TOPS NPU · YOLOv8' },
                    ].map((m) => (
                      <SpotlightCard key={m.code} className="surface-card p-5 rounded-sm" hoverLift={-3}>
                        <div className="font-mono text-[11px] text-[#ff7f41] font-bold mb-1.5">{m.code}</div>
                        <div className="font-display text-sm font-bold text-[#fbfbfb] mb-1">
                          {isRtl ? m.nameFa : m.nameEn}
                        </div>
                        <div className="font-mono text-[11px] text-[#8f7e74] dir-ltr" dir="ltr">
                          {m.spec}
                        </div>
                      </SpotlightCard>
                    ))}
                  </div>

                  <form onSubmit={handleQuoteSubmit} className="surface-elevated p-6 rounded-sm space-y-4">
                    <div className="text-sm font-bold text-[#fbfbfb]">
                      {isRtl ? 'ثبت درخواست مشاوره فنی / پیش‌فاکتور' : 'Request Technical Consultation / Quote'}
                    </div>
                    {quoteSent && (
                      <div className="p-3 rounded-sm bg-emerald-500/10 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {isRtl
                            ? 'درخواست شما با موفقیت ثبت شد. تیم مهندسی در کوتاه‌ترین زمان با شما تماس می‌گیرد.'
                            : 'Your inquiry has been logged. Our engineering team will reach out shortly.'}
                        </span>
                      </div>
                    )}
                    <textarea
                      rows={3}
                      value={quoteText}
                      onChange={(e) => setQuoteText(e.target.value)}
                      placeholder={
                        isRtl
                          ? 'مشخصات دستگاه، تیراژ مورد نیاز یا نیازمندی‌های سخت‌افزاری/نرم‌افزاری خود را بنویسید...'
                          : 'Describe your target hardware, batch volume, or embedded Rust requirements...'
                      }
                      className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm p-3 text-xs text-[#fbfbfb] placeholder-[#8f7e74] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="btn-shimmer bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold px-5 py-2.5 rounded-sm inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'ارسال درخواست به تیم فنی' : 'Submit Inquiry'}</span>
                    </button>
                  </form>
                </div>
              )}

              {/* 9. SECURITY AUDIT LOG */}
              {activeSection === 'audit' && (
                <div className="space-y-5 text-start">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
                      {isRtl ? 'گزارش ممیزی و رویدادهای امنیتی' : 'Security & Operations Audit Trail'}
                    </h2>
                    <p className="text-xs text-[#8f7e74] mt-1">
                      {isRtl
                        ? 'ثبت خودکار تمامی ورودها، تغییرات نقش کاربری و عملیات حساس در سیستم.'
                        : 'Immutable timeline of authentications, RBAC mutations, and administrative actions.'}
                    </p>
                  </div>

                  <div className="surface-card rounded-sm divide-y divide-white/6">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-[#fbfbfb]">
                            {isRtl ? log.actionFa : log.actionEn}
                          </div>
                          <div className="text-[11px] text-[#8f7e74] mt-0.5 flex flex-wrap items-center gap-2">
                            <span>{log.actorName}</span>
                            <span>·</span>
                            <span style={{ color: ROLES[log.actorRole].accent }}>
                              {isRtl ? ROLES[log.actorRole].shortFa : ROLES[log.actorRole].shortEn}
                            </span>
                            <span>·</span>
                            <span className="font-mono dir-ltr" dir="ltr">
                              {log.target}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-[#8f7e74] tabular-nums dir-ltr shrink-0" dir="ltr">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 10. PROFILE & SECURITY */}
              {activeSection === 'profile' && (
                <div className="space-y-5 text-start max-w-2xl">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
                      {isRtl ? 'تنظیمات حساب کاربری' : 'Account & Profile Settings'}
                    </h2>
                    <p className="text-xs text-[#8f7e74] mt-1">
                      {isRtl
                        ? 'مشخصات نمایشی و اطلاعات تماس خود را در سامانه به‌روزرسانی کنید.'
                        : 'Update your workspace identity and contact information.'}
                    </p>
                  </div>

                  <form onSubmit={handleSaveProfile} className="surface-elevated p-6 rounded-sm space-y-4">
                    {profileSaved && (
                      <div className="p-3 rounded-sm bg-emerald-500/10 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{isRtl ? 'تغییرات پروفایل ذخیره شد.' : 'Profile changes saved.'}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                          {isRtl ? 'نام فارسی' : 'Name (Farsi)'}
                        </label>
                        <input
                          type="text"
                          value={profNameFa}
                          onChange={(e) => setProfNameFa(e.target.value)}
                          className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-[#fbfbfb] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                          {isRtl ? 'نام انگلیسی' : 'Name (English)'}
                        </label>
                        <input
                          type="text"
                          value={profNameEn}
                          onChange={(e) => setProfNameEn(e.target.value)}
                          dir="ltr"
                          className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-[#fbfbfb] focus:outline-none dir-ltr"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                          {isRtl ? 'واحد / سازمان' : 'Department / Org'}
                        </label>
                        <input
                          type="text"
                          value={profDept}
                          onChange={(e) => setProfDept(e.target.value)}
                          className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-[#fbfbfb] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#c8bcb4] mb-1">
                          {isRtl ? 'شماره تماس' : 'Phone'}
                        </label>
                        <input
                          type="text"
                          value={profPhone}
                          onChange={(e) => setProfPhone(e.target.value)}
                          dir="ltr"
                          className="w-full bg-[#0b0908] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-[#fbfbfb] focus:outline-none dir-ltr"
                        />
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-between">
                      <span className="font-mono text-xs text-[#8f7e74] dir-ltr" dir="ltr">
                        {currentUser.email}
                      </span>
                      <button
                        type="submit"
                        className="btn-shimmer bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold px-5 py-2.5 rounded-sm cursor-pointer"
                      >
                        {isRtl ? 'ذخیره تغییرات' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};

export default PortalShell;
