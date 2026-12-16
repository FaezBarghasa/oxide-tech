import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  ChevronRight,
  ChevronLeft,
  Command,
  Globe,
} from 'lucide-react';
import OxideLogo from '../../components/OxideLogo';
import { useAuth } from '../../context/AuthContext';
import { ROLES, getRoutePath } from '../../lib/rbac';
import { TimeTrackerBar } from '../timetracker/TimeTrackerBar';
import { TodoHubView } from '../todos/TodoHubView';
import type { AppRoute } from '../../types/auth';
import { EASE_EXPO, SPRING_SNAPPY } from '../../components/MotionPrimitives';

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

interface CommandItem {
  id: string;
  groupFa: string;
  groupEn: string;
  labelFa: string;
  labelEn: string;
  hint?: string;
  icon: React.ReactNode;
  action: () => void;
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

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdIndex, setCmdIndex] = useState(0);
  const cmdInputRef = useRef<HTMLInputElement>(null);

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

  // Global Cmd+K / Ctrl+K shortcut for instant desktop navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
        setCmdQuery('');
        setCmdIndex(0);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (cmdOpen) {
      setTimeout(() => cmdInputRef.current?.focus(), 30);
    }
  }, [cmdOpen]);

  const roleMeta = effectiveRole ? ROLES[effectiveRole] : null;
  const activeTabItem = tabs.find((t) => t.id === activeTab) ?? tabs[0];

  const commandItems = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = tabs.map((tab) => ({
      id: `tab:${tab.id}`,
      groupFa: 'ماژول‌های این فضای کاری',
      groupEn: 'Workspace Modules',
      labelFa: tab.labelFa,
      labelEn: tab.labelEn,
      hint: tab.id,
      icon: tab.icon,
      action: () => {
        setActiveTab(tab.id);
        setCmdOpen(false);
      },
    }));

    if (canSwitchPreviewRole) {
      (
        [
          { r: 'executive' as AppRoute, fa: 'پنل مدیر کل (/executive)', en: 'Executive Panel (/executive)' },
          { r: 'ops' as AppRoute, fa: 'پنل عملیات (/ops)', en: 'Operations Panel (/ops)' },
          { r: 'workbench' as AppRoute, fa: 'میز کارگاه (/workbench)', en: 'Workshop Bench (/workbench)' },
          { r: 'vip-portal' as AppRoute, fa: 'پرتال مشتریان VIP (/vip-portal)', en: 'VIP OEM Portal (/vip-portal)' },
        ] as const
      ).forEach((ws) => {
        list.push({
          id: `route:${ws.r}`,
          groupFa: 'تغییر فضای کاری',
          groupEn: 'Switch Workspace',
          labelFa: ws.fa,
          labelEn: ws.en,
          hint: getRoutePath(ws.r),
          icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
          action: () => {
            onNavigateRoute(ws.r);
            setCmdOpen(false);
          },
        });
      });
    }

    if (currentUser && currentUser.role !== 'visitor') {
      list.push(
        {
          id: 'action:todo',
          groupFa: 'ابزارهای سریع',
          groupEn: 'Quick Actions',
          labelFa: 'باز کردن کشوی کارهای هوشمند (To-Do)',
          labelEn: 'Open Smart To-Do Drawer',
          icon: <CheckSquare className="w-3.5 h-3.5" />,
          action: () => {
            setShowTodoDrawer(true);
            setCmdOpen(false);
          },
        },
        {
          id: 'action:passkey',
          groupFa: 'ابزارهای سریع',
          groupEn: 'Quick Actions',
          labelFa: 'مدیریت اثر انگشت و FaceID',
          labelEn: 'Manage Biometric Passkeys',
          icon: <Fingerprint className="w-3.5 h-3.5" />,
          action: () => {
            setPasskeyMsg(null);
            setShowPasskeyModal(true);
            setCmdOpen(false);
          },
        }
      );
    }

    list.push(
      {
        id: 'action:sms',
        groupFa: 'ابزارهای سریع',
        groupEn: 'Quick Actions',
        labelFa: 'تایید پیامکی شماره موبایل (SMS)',
        labelEn: 'SMS Phone Verification',
        icon: <Smartphone className="w-3.5 h-3.5" />,
        action: () => {
          setSmsPhone(currentUser?.phone || '');
          setSmsMsg(null);
          setSmsSent(false);
          setSmsPreviewCode(null);
          setShowSmsModal(true);
          setCmdOpen(false);
        },
      },
      {
        id: 'action:lang',
        groupFa: 'ابزارهای سریع',
        groupEn: 'Quick Actions',
        labelFa: 'تغییر زبان رابط به English',
        labelEn: 'Switch Interface Language to فارسی',
        icon: <Globe className="w-3.5 h-3.5" />,
        action: () => {
          setLang(lang === 'fa' ? 'en' : 'fa');
          setCmdOpen(false);
        },
      },
      {
        id: 'action:index',
        groupFa: 'ابزارهای سریع',
        groupEn: 'Quick Actions',
        labelFa: 'بازگشت به صفحه معرفی اکساید تک',
        labelEn: 'Return to Public Landing Page',
        icon: <Home className="w-3.5 h-3.5" />,
        action: () => {
          onGoToIndex();
          setCmdOpen(false);
        },
      }
    );

    return list;
  }, [tabs, canSwitchPreviewRole, currentUser, lang, onNavigateRoute, onGoToIndex, setActiveTab, setLang]);

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return commandItems;
    return commandItems.filter(
      (c) =>
        c.labelFa.toLowerCase().includes(q) ||
        c.labelEn.toLowerCase().includes(q) ||
        (c.hint && c.hint.toLowerCase().includes(q))
    );
  }, [commandItems, cmdQuery]);

  if (!currentUser || !effectiveRole || !roleMeta) return null;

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
      setSmsPreviewCode(import.meta.env.DEV ? res.devPreviewCode || null : null);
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

  const renderSidebarContent = (collapsed: boolean, onSelectTab?: () => void) => (
    <div className="flex flex-col h-full bg-[#0c0c0f]">
      {/* Brand Row */}
      <div className="h-13 px-3.5 border-b border-white/8 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onGoToIndex}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
          title={isRtl ? 'صفحه اصلی اکساید تک' : 'Oxide Tech Index'}
        >
          <OxideLogo className="w-6 h-6 shrink-0" />
          {!collapsed && (
            <span className="font-mono text-sm font-bold tracking-tight truncate dir-ltr" dir="ltr">
              <span className="text-[#f8f8fa]">oxide</span>
              <span className="text-[#ff7f41]">-os</span>
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="hidden lg:inline-flex w-7 h-7 items-center justify-center rounded-xs text-[#7e7b86] hover:text-[#f8f8fa] hover:bg-white/5 transition-colors cursor-pointer shrink-0"
          title={collapsed ? (isRtl ? 'باز کردن نوار کناری' : 'Expand sidebar') : (isRtl ? 'جمع کردن نوار کناری' : 'Collapse sidebar')}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Super Admin Workspace Switcher */}
      {canSwitchPreviewRole && !collapsed && (
        <div className="px-3 pt-3 pb-2 border-b border-white/6">
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#09090b] border border-white/8 rounded-sm">
            {(
              [
                { r: 'executive', lbl: 'Executive' },
                { r: 'ops', lbl: 'Operations' },
                { r: 'workbench', lbl: 'Workbench' },
                { r: 'vip-portal', lbl: 'VIP Portal' },
              ] as const
            ).map((item) => (
              <button
                key={item.r}
                type="button"
                onClick={() => {
                  onNavigateRoute(item.r);
                  if (onSelectTab) onSelectTab();
                }}
                className={`py-1 px-1.5 font-mono text-[10px] rounded-xs cursor-pointer transition-colors whitespace-nowrap truncate ${
                  route === item.r
                    ? 'bg-[#c1552c] text-white font-semibold'
                    : 'text-[#7e7b86] hover:text-[#f8f8fa]'
                }`}
              >
                {item.lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Vertical Navigation Modules */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5" aria-label="Workspace Modules">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                if (onSelectTab) onSelectTab();
              }}
              title={collapsed ? (isRtl ? tab.labelFa : tab.labelEn) : undefined}
              className={`relative w-full h-9 px-2.5 rounded-sm text-xs font-medium flex items-center gap-2.5 transition-colors duration-150 cursor-pointer ${
                collapsed ? 'justify-center' : 'justify-between'
              } ${
                active
                  ? 'text-[#f8f8fa] bg-white/[0.07]'
                  : 'text-[#9e9aa6] hover:text-[#f8f8fa] hover:bg-white/[0.035]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="workspaceActiveRail"
                  transition={SPRING_SNAPPY}
                  className="absolute start-0 top-1.5 bottom-1.5 w-[2.5px] bg-[#ff7f41] rounded-full"
                />
              )}
              <span className="flex items-center gap-2.5 min-w-0">
                <span className={active ? 'text-[#ff7f41] shrink-0' : 'text-[#7e7b86] shrink-0'}>
                  {tab.icon}
                </span>
                {!collapsed && (
                  <span className="truncate whitespace-nowrap">
                    {isRtl ? tab.labelFa : tab.labelEn}
                  </span>
                )}
              </span>
              {!collapsed && tab.badge !== undefined && (
                <span className="font-mono text-[10px] text-[#ff7f41] tabular-nums shrink-0">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Account & Security Footer */}
      <div className="p-3 border-t border-white/8 space-y-2.5 shrink-0">
        {!collapsed && (
          <div className="px-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#f8f8fa] truncate">
                {isRtl ? currentUser.fullNameFa : currentUser.fullNameEn}
              </span>
              <span className="font-mono text-[10px] font-semibold shrink-0" style={{ color: roleMeta.accent }}>
                {roleMeta.code}
              </span>
            </div>
            <div className="text-[11px] font-mono text-[#7e7b86] truncate">
              @{currentUser.username}
            </div>
          </div>
        )}

        <div className={`flex items-center gap-1 ${collapsed ? 'flex-col' : 'justify-between'}`}>
          <button
            type="button"
            onClick={() => {
              setSmsPhone(currentUser.phone || '');
              setSmsMsg(null);
              setSmsSent(false);
              setSmsPreviewCode(null);
              setShowSmsModal(true);
            }}
            className={`h-8 px-2 rounded-xs text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
              currentUser.phoneVerified
                ? 'bg-[#111114] border-white/8 text-emerald-400 hover:border-emerald-500/40'
                : 'bg-[#111114] border-amber-500/35 text-amber-300 hover:border-amber-400'
            }`}
            title={isRtl ? 'تایید پیامکی شماره موبایل' : 'SMS Phone Verification'}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>{currentUser.phoneVerified ? 'SMS' : (isRtl ? 'تایید' : 'Verify')}</span>}
          </button>

          {currentUser.role !== 'visitor' && (
            <button
              type="button"
              onClick={() => {
                setPasskeyMsg(null);
                setShowPasskeyModal(true);
              }}
              className="h-8 px-2 rounded-xs bg-[#111114] border border-white/8 hover:border-white/20 text-[#b8b5be] hover:text-[#f8f8fa] text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer transition-colors"
              title={isRtl ? 'مدیریت اثر انگشت' : 'Biometric Passkeys'}
            >
              <Fingerprint className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              {!collapsed && <span className="tabular-nums">{webAuthnCredentials.length}</span>}
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="h-8 px-2 rounded-xs bg-[#111114] border border-white/8 hover:border-red-500/45 text-[#9e9aa6] hover:text-red-300 text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
            title={isRtl ? 'خروج' : 'Sign Out'}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>{isRtl ? 'خروج' : 'Out'}</span>}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#09090b] text-[#f8f8fa] flex flex-col">
      {/* Super Admin Role Preview Notice */}
      {isAdminPreview && (
        <div className="bg-[#c1552c]/15 border-b border-[#ff7f41]/35 px-4 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#ff7f41] font-medium">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isRtl
                ? `پیش‌نمایش نقش مدیر کل: ${roleMeta.titleFa}`
                : `Admin Preview Mode: ${roleMeta.titleEn}`}
            </span>
          </div>
          <button
            type="button"
            onClick={handleReturnToExecutive}
            className="px-2.5 py-1 bg-[#c1552c] hover:bg-[#d9531e] text-white text-[11px] font-semibold rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeftRight className="w-3 h-3" />
            <span>{isRtl ? 'بازگشت به مدیر کل' : 'Return to Executive'}</span>
          </button>
        </div>
      )}

      {/* Desktop App Shell: Collapsible Sidebar + Breadcrumb Header + Main Viewport */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Persistent Sidebar */}
        <aside
          className={`hidden lg:block shrink-0 border-e border-white/8 sticky top-0 h-screen transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            sidebarCollapsed ? 'w-16' : 'w-[252px]'
          }`}
        >
          {renderSidebarContent(sidebarCollapsed)}
        </aside>

        {/* Main Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Razor-Sharp 52px Single-Row Breadcrumb Top Bar */}
          <header className="sticky top-0 z-30 h-13 bg-[#09090b]/92 backdrop-blur-md border-b border-white/8 px-4 sm:px-6 flex items-center justify-between gap-4">
            {/* Left/Start: Mobile Drawer Trigger + Contextual Breadcrumb */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden w-9 h-9 -ms-1.5 flex items-center justify-center rounded-sm text-[#b8b5be] hover:text-white cursor-pointer shrink-0"
                aria-label="Open Workspace Menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
                <span className="text-[#7e7b86] font-mono hidden sm:inline whitespace-nowrap">
                  {getRoutePath(route)}
                </span>
                <span className="text-[#56535e] hidden sm:inline">
                  {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </span>
                <span className="font-semibold text-[#f8f8fa] truncate">
                  {activeTabItem ? (isRtl ? activeTabItem.labelFa : activeTabItem.labelEn) : roleMeta.titleEn}
                </span>
              </nav>
            </div>

            {/* Right/End: Command Palette + Quick To-Do + Language */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setCmdOpen(true);
                  setCmdQuery('');
                  setCmdIndex(0);
                }}
                className="h-8 px-2.5 bg-[#111114] hover:bg-[#18181d] border border-white/10 rounded-sm text-xs text-[#9e9aa6] hover:text-[#f8f8fa] inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                title={isRtl ? 'جستجو و پرش سریع (Ctrl+K)' : 'Quick Jump Command Palette (Cmd+K)'}
              >
                <Search className="w-3.5 h-3.5 text-[#7e7b86]" />
                <span className="hidden md:inline">{isRtl ? 'پرش سریع...' : 'Jump to...'}</span>
                <kbd className="hidden sm:inline-flex items-center gap-0.5 font-mono text-[10px] text-[#7e7b86] bg-[#09090b] border border-white/10 px-1.5 py-0.5 rounded-xs dir-ltr" dir="ltr">
                  <Command className="w-2.5 h-2.5" />K
                </kbd>
              </button>

              {currentUser.role !== 'visitor' && (
                <button
                  type="button"
                  onClick={() => setShowTodoDrawer(true)}
                  className="h-8 px-2.5 bg-[#111114] hover:bg-[#18181d] border border-white/10 hover:border-[#ff7f41]/45 text-[#d4d1da] hover:text-[#ff7f41] text-xs font-medium rounded-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-[#ff7f41]" />
                  <span className="hidden sm:inline">{isRtl ? 'کارها' : 'To-Do'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
                className="h-8 px-2.5 bg-[#111114] hover:bg-[#18181d] border border-white/10 text-[#9e9aa6] hover:text-[#f8f8fa] text-xs font-mono rounded-sm cursor-pointer transition-colors whitespace-nowrap"
              >
                {lang === 'fa' ? 'EN' : 'فا'}
              </button>
            </div>
          </header>

          {/* Main Content Canvas */}
          <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 text-start">
            {children}
          </main>
        </div>
      </div>

      {/* Persistent Bottom Time Tracker Bar */}
      <TimeTrackerBar lang={lang} refreshSignal={timerRefreshSignal} />

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex bg-black/70 backdrop-blur-xs">
            <motion.div
              initial={{ x: isRtl ? '100%' : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '100%' : '-100%' }}
              transition={{ duration: 0.2, ease: EASE_EXPO }}
              className="w-72 max-w-[85vw] h-full border-e border-white/10 relative"
            >
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="absolute top-2.5 end-2.5 z-10 w-8 h-8 flex items-center justify-center rounded-xs text-[#9e9aa6] hover:text-white cursor-pointer"
                aria-label="Close Menu"
              >
                <X className="w-4 h-4" />
              </button>
              {renderSidebarContent(false, () => setMobileNavOpen(false))}
            </motion.div>
            <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
          </div>
        )}
      </AnimatePresence>

      {/* Desktop Command Palette (Cmd+K / Ctrl+K) */}
      <AnimatePresence>
        {cmdOpen && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/70 backdrop-blur-xs"
            onClick={() => setCmdOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -6 }}
              transition={{ duration: 0.16, ease: EASE_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg surface-modal rounded-sm overflow-hidden text-start"
            >
              <div className="flex items-center gap-2.5 px-4 h-12 border-b border-white/10">
                <Search className="w-4 h-4 text-[#7e7b86] shrink-0" />
                <input
                  ref={cmdInputRef}
                  type="text"
                  value={cmdQuery}
                  onChange={(e) => {
                    setCmdQuery(e.target.value);
                    setCmdIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setCmdIndex((i) => Math.min(filteredCommands.length - 1, i + 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setCmdIndex((i) => Math.max(0, i - 1));
                    } else if (e.key === 'Enter' && filteredCommands[cmdIndex]) {
                      e.preventDefault();
                      filteredCommands[cmdIndex].action();
                    }
                  }}
                  placeholder={isRtl ? 'نام ماژول، صفحه یا ابزار را تایپ کنید...' : 'Type a module, workspace, or action...'}
                  className="flex-1 bg-transparent text-sm text-[#f8f8fa] placeholder-[#7e7b86] focus:outline-none"
                />
                <kbd className="font-mono text-[10px] text-[#7e7b86] border border-white/10 px-1.5 py-0.5 rounded-xs">
                  ESC
                </kbd>
              </div>

              <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
                {filteredCommands.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#7e7b86]">
                    {isRtl ? 'موردی یافت نشد.' : 'No matching commands.'}
                  </div>
                ) : (
                  filteredCommands.map((item, idx) => {
                    const selected = idx === cmdIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setCmdIndex(idx)}
                        onClick={item.action}
                        className={`w-full px-3 py-2.5 rounded-xs text-xs flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#c1552c]/20 text-[#f8f8fa]'
                            : 'text-[#b8b5be] hover:bg-white/5'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className={selected ? 'text-[#ff7f41]' : 'text-[#7e7b86]'}>
                            {item.icon}
                          </span>
                          <span className="truncate font-medium">
                            {isRtl ? item.labelFa : item.labelEn}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-[#7e7b86] shrink-0">
                          {isRtl ? item.groupFa : item.groupEn}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Slide-Over Persistent Smart To-Do Quick Drawer */}
      <AnimatePresence>
        {showTodoDrawer && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
            <motion.div
              initial={{ x: isRtl ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '-100%' : '100%' }}
              transition={{ duration: 0.22, ease: EASE_EXPO }}
              className="w-full max-w-2xl h-full bg-[#0c0c0f] border-s border-white/10 flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
                <div className="flex items-center gap-2 text-[#ff7f41]">
                  <CheckSquare className="w-4 h-4" />
                  <span className="font-display text-sm font-bold text-[#f8f8fa]">
                    {isRtl ? 'کشوی سریع کارهای هوشمند (To-Do)' : 'Smart To-Do Quick Drawer'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTodoDrawer(false)}
                  className="p-1.5 rounded-xs text-[#9e9aa6] hover:text-white cursor-pointer"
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
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16, ease: EASE_EXPO }}
              className="w-full max-w-md surface-modal rounded-sm p-6 space-y-4 text-start"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  <h3 className="font-display text-base font-bold text-[#f8f8fa]">
                    {isRtl ? 'تایید شماره موبایل با پیامک (SMS)' : 'SMS Phone Number Verification'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSmsModal(false)}
                  className="text-[#7e7b86] hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-[#b8b5be] flex items-center justify-between py-2.5 border-y border-white/8">
                <span>{isRtl ? 'وضعیت فعلی:' : 'Current Status:'}</span>
                <span className={currentUser.phoneVerified ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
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
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/10 border-red-500/30 text-red-300'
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
                <div className="p-3 rounded-sm bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center justify-between">
                  <span>{isRtl ? 'کد پیامک محیط تست:' : 'Sandbox SMS OTP:'}</span>
                  <span className="font-mono text-base font-bold tracking-widest text-amber-300" dir="ltr">
                    {smsPreviewCode}
                  </span>
                </div>
              )}

              <form onSubmit={handleSendSms} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#b8b5be] mb-1">
                    {isRtl ? 'شماره موبایل (ایران یا بین‌المللی)' : 'Mobile Phone Number'}
                  </label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={smsPhone}
                    onChange={(e) => setSmsPhone(e.target.value)}
                    placeholder="09123456789 or +989123456789"
                    className="w-full h-9 bg-[#09090b] border border-white/12 focus:border-emerald-400 rounded-sm px-3 text-xs font-mono text-white focus:outline-none dir-ltr"
                  />
                </div>
                <button
                  type="submit"
                  disabled={smsBusy}
                  className="w-full h-9 px-4 bg-[#18181d] hover:bg-[#222229] border border-emerald-500/35 text-emerald-300 text-xs font-semibold rounded-sm cursor-pointer disabled:opacity-50 transition-colors"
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
                    <label className="block text-[11px] font-medium text-[#b8b5be] mb-1">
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
                      className="w-full h-10 bg-[#09090b] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 text-center font-mono text-base tracking-[0.35em] text-white focus:outline-none dir-ltr"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={smsBusy || smsCode.trim().length < 6}
                    className="w-full h-9 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-sm cursor-pointer transition-colors"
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
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16, ease: EASE_EXPO }}
              className="w-full max-w-md surface-modal rounded-sm p-6 space-y-5 text-start"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Fingerprint className="w-4 h-4 text-[#ff7f41]" />
                  <h3 className="font-display text-base font-bold text-[#f8f8fa]">
                    {isRtl ? 'مدیریت اثر انگشت و FaceID' : 'Device Biometric Passkeys'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasskeyModal(false)}
                  className="text-[#7e7b86] hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-[#b8b5be] leading-relaxed">
                {isRtl
                  ? 'با ثبت سنسور بیومتریک گوشی یا لپ‌تاپ فعلی، دفعه بعد در صفحه ورود فقط با یک لمس وارد میز کار خود می‌شوید.'
                  : 'Enroll this phone or workstation’s Fingerprint / FaceID to unlock 1-tap sign-in on future visits.'}
              </p>

              {passkeyMsg && (
                <div
                  className={`p-3 rounded-sm text-xs flex items-start gap-2 border ${
                    passkeyMsg.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/10 border-red-500/30 text-red-300'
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
                  <label className="block text-[11px] font-medium text-[#b8b5be] mb-1">
                    {isRtl ? 'نام دستگاه (اختیاری)' : 'Device Label'}
                  </label>
                  <input
                    type="text"
                    value={passkeyLabel}
                    onChange={(e) => setPasskeyLabel(e.target.value)}
                    className="w-full h-9 bg-[#09090b] border border-white/12 focus:border-[#ff7f41] rounded-sm px-3 text-xs text-white focus:outline-none"
                    placeholder="Galaxy A54 / iPhone 15"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading || !webAuthnSupported}
                  className="w-full h-9 px-4 bg-[#c1552c] hover:bg-[#d9531e] disabled:opacity-50 text-white text-xs font-semibold rounded-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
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

              <div className="space-y-2 pt-3 border-t border-white/10">
                <div className="text-[11px] font-mono text-[#7e7b86]">
                  {isRtl ? 'دستگاه‌های ثبت‌شده:' : 'Enrolled Devices:'}
                </div>
                {webAuthnCredentials.length === 0 ? (
                  <div className="text-xs text-[#7e7b86] py-2">
                    {isRtl ? 'هنوز کلید بیومتریکی ثبت نشده است.' : 'No passkeys registered yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-white/8 max-h-44 overflow-y-auto">
                    {webAuthnCredentials.map((cred) => (
                      <div
                        key={cred.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-[#f8f8fa] truncate">{cred.label}</div>
                            <div className="font-mono text-[10px] text-[#7e7b86]">
                              {cred.deviceType} · {new Date(cred.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteWebAuthnCredential(cred.id)}
                          className="p-1.5 text-[#7e7b86] hover:text-red-400 cursor-pointer"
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
