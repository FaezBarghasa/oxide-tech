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
  Command,
  Globe,
  LayoutGrid,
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

interface NavGroup {
  key: string;
  titleFa: string;
  titleEn: string;
  items: WorkspaceTabItem[];
}

const ROUTE_TITLES: Record<AppRoute, { fa: string; en: string }> = {
  index: { fa: 'صفحه معرفی', en: 'Index' },
  login: { fa: 'ورود', en: 'Sign In' },
  executive: { fa: 'فرماندهی اجرایی', en: 'Executive' },
  ops: { fa: 'عملیات تولید', en: 'Operations' },
  workbench: { fa: 'ایستگاه کارگاه', en: 'Workbench' },
  'vip-portal': { fa: 'پرتال VIP OEM', en: 'VIP Portal' },
};

function groupWorkspaceTabs(route: AppRoute, tabs: WorkspaceTabItem[]): NavGroup[] {
  if (tabs.length <= 6 || route === 'vip-portal' || route === 'workbench') {
    return [{ key: 'primary', titleFa: 'ماژول‌ها', titleEn: 'Workspace', items: tabs }];
  }

  const overviewIds = new Set(['analytics', 'telemetry', 'todos', 'predictions', 'copilot']);
  const productionIds = new Set(['buffer', 'mes', 'wms', 'stores', 'projects', 'mrp', 'sops', 'logistics', 'vendor']);
  const commercialIds = new Set(['pricing', 'crc', 'crm', 'cms', 'sales', 'accounting', 'finance', 'timesheet']);

  const groups: NavGroup[] = [
    { key: 'overview', titleFa: 'نمای کلان و هوشمند', titleEn: 'Overview & Telemetry', items: [] },
    { key: 'production', titleFa: 'تولید، انبار و تامین', titleEn: 'Manufacturing & Supply', items: [] },
    { key: 'commercial', titleFa: 'تجاری، قیمت‌گذاری و مالی', titleEn: 'Commercial & Ledger', items: [] },
    { key: 'governance', titleFa: 'حاکمیت و سیستم', titleEn: 'System & Governance', items: [] },
  ];

  tabs.forEach((tab) => {
    if (overviewIds.has(tab.id)) groups[0].items.push(tab);
    else if (productionIds.has(tab.id)) groups[1].items.push(tab);
    else if (commercialIds.has(tab.id)) groups[2].items.push(tab);
    else groups[3].items.push(tab);
  });

  return groups.filter((g) => g.items.length > 0);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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
  const navGroups = useMemo(() => groupWorkspaceTabs(route, tabs), [route, tabs]);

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

  const userInitials = getInitials(currentUser.fullNameEn || currentUser.username);

  const renderSidebarContent = (collapsed: boolean, onSelectTab?: () => void) => (
    <div className="flex flex-col h-full bg-[#0a0a0d] select-none">
      {/* Brand Row (Single-Element Wordmark) */}
      <div className="h-14 px-4 border-b border-white/[0.075] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onGoToIndex}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
          title={isRtl ? 'بازگشت به صفحه معرفی اکسایدتک' : 'Return to Oxide Tech Index'}
        >
          <OxideLogo className="w-6 h-6 shrink-0" />
          {!collapsed && (
            <span className="font-display text-[15px] font-semibold tracking-tight text-[#f5f5f7] whitespace-nowrap truncate">
              {isRtl ? 'اکسایدتک' : 'Oxide-OS'}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="hidden lg:inline-flex w-7 h-7 items-center justify-center rounded-md text-[#6e6d78] hover:text-[#f5f5f7] hover:bg-white/[0.05] transition-colors cursor-pointer shrink-0"
          title={collapsed ? (isRtl ? 'باز کردن نوار کناری' : 'Expand sidebar') : (isRtl ? 'جمع کردن نوار کناری' : 'Collapse sidebar')}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Super Admin Workspace Switcher */}
      {canSwitchPreviewRole && !collapsed && (
        <div className="px-3.5 pt-3.5 pb-3 border-b border-white/[0.06]">
          <div className="ws-segmented grid grid-cols-2 gap-1">
            {(
              [
                { r: 'executive', fa: 'اجرایی', en: 'Executive' },
                { r: 'ops', fa: 'عملیات', en: 'Operations' },
                { r: 'workbench', fa: 'کارگاه', en: 'Workbench' },
                { r: 'vip-portal', fa: 'VIP', en: 'VIP Portal' },
              ] as const
            ).map((item) => (
              <button
                key={item.r}
                type="button"
                onClick={() => {
                  onNavigateRoute(item.r);
                  if (onSelectTab) onSelectTab();
                }}
                className={`h-7 px-2 text-[11px] font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap truncate ${
                  route === item.r
                    ? 'bg-[#c1552c] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                    : 'text-[#84828f] hover:text-[#f5f5f7] hover:bg-white/[0.04]'
                }`}
              >
                {isRtl ? item.fa : item.en}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Chapter-Grouped Vertical Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Workspace Modules">
        {navGroups.map((group) => (
          <div key={group.key} className="space-y-1">
            {!collapsed && navGroups.length > 1 && (
              <div className="px-2.5 pb-1 text-[11px] font-medium text-[#64636e]">
                {isRtl ? group.titleFa : group.titleEn}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((tab) => {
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
                    className={`relative w-full min-h-[44px] lg:min-h-0 lg:h-9 px-2.5 rounded-lg text-[13px] font-medium flex items-center gap-2.5 transition-colors duration-150 cursor-pointer ${
                      collapsed ? 'justify-center' : 'justify-between'
                    } ${
                      active
                        ? 'text-[#f5f5f7] bg-white/[0.065]'
                        : 'text-[#9694a2] hover:text-[#f5f5f7] hover:bg-white/[0.035]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="workspaceActiveRail"
                        transition={SPRING_SNAPPY}
                        className="absolute start-0 top-2 bottom-2 w-[2.5px] bg-[#ff7f41] rounded-full"
                      />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={active ? 'text-[#ff7f41] shrink-0' : 'text-[#6e6d78] shrink-0'}>
                        {tab.icon}
                      </span>
                      {!collapsed && (
                        <span className="truncate whitespace-nowrap">
                          {isRtl ? tab.labelFa : tab.labelEn}
                        </span>
                      )}
                    </span>
                    {!collapsed && tab.badge !== undefined && (
                      <span className="font-mono text-[11px] text-[#ff7f41] tabular-nums shrink-0">
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Account & Security Footer */}
      <div className="p-3.5 border-t border-white/[0.075] space-y-3 shrink-0 bg-[#08080b]">
        {!collapsed && (
          <div className="flex items-center gap-2.5 px-0.5">
            <div className="w-8 h-8 rounded-lg bg-[#15151b] border border-white/10 flex items-center justify-center font-mono text-[11px] font-semibold text-[#f5f5f7] shrink-0">
              {userInitials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[#f5f5f7] truncate">
                {isRtl ? currentUser.fullNameFa : currentUser.fullNameEn}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#7c7a86] truncate">
                <span className="truncate">{isRtl ? roleMeta.titleFa : roleMeta.titleEn}</span>
              </div>
            </div>
          </div>
        )}

        <div className={`flex items-center gap-1.5 ${collapsed ? 'flex-col' : 'justify-between'}`}>
          <button
            type="button"
            onClick={() => {
              setSmsPhone(currentUser.phone || '');
              setSmsMsg(null);
              setSmsSent(false);
              setSmsPreviewCode(null);
              setShowSmsModal(true);
            }}
            className={`h-8 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer border whitespace-nowrap ${
              currentUser.phoneVerified
                ? 'bg-[#111116] border-white/[0.08] text-emerald-400 hover:border-emerald-500/40'
                : 'bg-[#111116] border-amber-500/35 text-amber-300 hover:border-amber-400/60'
            }`}
            title={isRtl ? 'تایید پیامکی شماره موبایل' : 'SMS Phone Verification'}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>{currentUser.phoneVerified ? 'SMS' : isRtl ? 'تایید' : 'Verify'}</span>}
          </button>

          {currentUser.role !== 'visitor' && (
            <button
              type="button"
              onClick={() => {
                setPasskeyMsg(null);
                setShowPasskeyModal(true);
              }}
              className="h-8 px-2.5 rounded-md bg-[#111116] border border-white/[0.08] hover:border-white/20 text-[#a8a6b3] hover:text-[#f5f5f7] text-[11px] font-mono inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              title={isRtl ? 'مدیریت اثر انگشت' : 'Biometric Passkeys'}
            >
              <Fingerprint className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              {!collapsed && <span className="tabular-nums">{webAuthnCredentials.length}</span>}
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="h-8 px-2.5 rounded-md bg-[#111116] border border-white/[0.08] hover:border-red-500/45 text-[#8a8895] hover:text-red-300 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            title={isRtl ? 'خروج' : 'Sign Out'}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>{isRtl ? 'خروج' : 'Exit'}</span>}
          </button>
        </div>
      </div>
    </div>
  );

  const routeLabel = isRtl ? ROUTE_TITLES[route].fa : ROUTE_TITLES[route].en;
  const tabLabel = activeTabItem
    ? isRtl
      ? activeTabItem.labelFa
      : activeTabItem.labelEn
    : isRtl
    ? roleMeta.titleFa
    : roleMeta.titleEn;

  return (
    <div className="oxide-ws oxide-ws-canvas min-h-screen flex flex-col">
      {/* Super Admin Role Preview Notice */}
      {isAdminPreview && (
        <div className="bg-[#c1552c]/12 border-b border-[#ff7f41]/30 px-4 sm:px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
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
            className="ws-btn-primary h-7 px-3 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3 h-3" />
            <span>{isRtl ? 'بازگشت به مدیر کل' : 'Return to Executive'}</span>
          </button>
        </div>
      )}

      {/* Desktop App Shell: Collapsible Sidebar + Editorial Breadcrumb Top Bar + Main Canvas */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Persistent Sidebar */}
        <aside
          className={`hidden lg:block shrink-0 border-e border-white/[0.075] sticky top-0 h-screen transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            sidebarCollapsed ? 'w-[68px]' : 'w-[264px]'
          }`}
        >
          {renderSidebarContent(sidebarCollapsed)}
        </aside>

        {/* Main Viewport Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* 56px Single-Row Contextual Breadcrumb Top Bar */}
          <header className="sticky top-0 z-30 h-14 pt-safe bg-[#070709]/88 backdrop-blur-xl border-b border-white/[0.075] px-3 sm:px-7 flex items-center justify-between gap-3 sm:gap-6">
            {/* Start: Mobile Menu + Breadcrumb Trail */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden w-10 h-10 -ms-1 flex items-center justify-center rounded-lg text-[#a1a0ab] hover:text-[#f5f5f7] hover:bg-white/[0.05] cursor-pointer shrink-0"
                aria-label="Open Workspace Menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px] min-w-0">
                <span className="text-[#7c7a86] hidden sm:inline whitespace-nowrap shrink-0">
                  {routeLabel}
                </span>
                <span aria-hidden="true" className="text-white/20 hidden sm:inline shrink-0">
                  /
                </span>
                <span className="font-medium text-[#f5f5f7] truncate">{tabLabel}</span>
              </nav>
            </div>

            {/* End: Command Palette + Quick To-Do + Language Switch */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setCmdOpen(true);
                  setCmdQuery('');
                  setCmdIndex(0);
                }}
                className="ws-btn-ghost min-h-[40px] sm:min-h-0 h-10 sm:h-9 px-2.5 sm:px-3 text-xs text-[#9694a2] hover:text-[#f5f5f7] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                title={isRtl ? 'جستجو و پرش سریع (Ctrl+K)' : 'Quick Jump Command Palette (Cmd+K)'}
              >
                <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#7c7a86]" />
                <span className="hidden md:inline">{isRtl ? 'پرش سریع...' : 'Jump to...'}</span>
                <kbd
                  className="hidden sm:inline-flex items-center gap-0.5 font-mono text-[10px] text-[#7c7a86] bg-[#070709] border border-white/10 px-1.5 py-0.5 rounded dir-ltr"
                  dir="ltr"
                >
                  <Command className="w-2.5 h-2.5" />K
                </kbd>
              </button>

              {currentUser.role !== 'visitor' && (
                <button
                  type="button"
                  onClick={() => setShowTodoDrawer(true)}
                  className="ws-btn-ghost min-h-[40px] sm:min-h-0 h-10 sm:h-9 px-2.5 sm:px-3 text-xs font-medium text-[#d4d2dd] hover:text-[#f5f5f7] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  aria-label={isRtl ? 'کارها' : 'Tasks'}
                >
                  <CheckSquare className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#ff7f41]" />
                  <span className="hidden sm:inline">{isRtl ? 'کارها' : 'Tasks'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
                className="ws-btn-ghost min-h-[40px] sm:min-h-0 h-10 sm:h-9 px-2.5 sm:px-3 text-xs font-mono text-[#a1a0ab] hover:text-[#f5f5f7] cursor-pointer whitespace-nowrap shrink-0"
              >
                {lang === 'fa' ? 'EN' : 'فا'}
              </button>
            </div>
          </header>

          {/* Main Content Canvas (Generous clearance for Mobile Bottom Dock + Chronometer) */}
          <main className="flex-1 w-full max-w-[1440px] mx-auto px-3.5 sm:px-7 lg:px-9 py-5 sm:py-8 pb-36 lg:pb-24 text-start overflow-x-clip">
            {children}
          </main>
        </div>
      </div>

      {/* Floating Precision Chronometer Dock (Lifts cleanly above Mobile Bottom Dock) */}
      <TimeTrackerBar lang={lang} refreshSignal={timerRefreshSignal} />

      {/* Mobile Thumb-Zone Fixed Bottom Navigation Dock (<= 60px + safe-area) */}
      <nav
        aria-label={isRtl ? 'ناوبری سریع موبایل' : 'Mobile Quick Navigation'}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 oxide-mobile-dock pb-safe"
      >
        <div className="grid grid-cols-5 h-[58px] px-1">
          {tabs.slice(0, 4).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-w-0 px-1 cursor-pointer transition-colors ${
                  active ? 'text-[#ff7f41]' : 'text-[#84828f] active:text-[#f5f5f7]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobileDockActiveBar"
                    transition={SPRING_SNAPPY}
                    className="absolute top-0 inset-x-3 h-[2px] bg-[#ff7f41] rounded-b-full"
                  />
                )}
                <span className="shrink-0">{tab.icon}</span>
                <span className="text-[10px] font-medium leading-none truncate max-w-full">
                  {isRtl ? tab.labelFa : tab.labelEn}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className={`relative flex flex-col items-center justify-center gap-1 min-w-0 px-1 cursor-pointer transition-colors ${
              mobileNavOpen || !tabs.slice(0, 4).some((t) => t.id === activeTab)
                ? 'text-[#ff7f41]'
                : 'text-[#84828f] active:text-[#f5f5f7]'
            }`}
            aria-label={isRtl ? 'همه ماژول‌ها' : 'All Modules'}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-medium leading-none truncate max-w-full">
              {isRtl ? 'ماژول‌ها' : 'Modules'}
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile Slide-Up Bottom Sheet Module Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-black/75 backdrop-blur-xs">
            <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.24, ease: EASE_EXPO }}
              className="w-full max-h-[86vh] rounded-t-2xl border-t border-white/12 bg-[#0a0a0d] overflow-hidden flex flex-col shadow-[0_-24px_64px_-12px_rgba(0,0,0,0.9)] pb-safe"
            >
              {/* Tactile Sheet Drag Handle & Close Trigger */}
              <div className="flex items-center justify-between px-4 pt-3 pb-1 shrink-0 bg-[#0a0a0d]">
                <span className="w-9" aria-hidden="true" />
                <span className="w-10 h-1 rounded-full bg-white/20" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="w-9 h-9 flex items-center justify-center rounded-md text-[#9694a2] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                  aria-label="Close Menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto">
                {renderSidebarContent(false, () => setMobileNavOpen(false))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop Command Palette (Cmd+K / Ctrl+K) */}
      <AnimatePresence>
        {cmdOpen && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/75 backdrop-blur-sm"
            onClick={() => setCmdOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -6 }}
              transition={{ duration: 0.16, ease: EASE_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg ws-modal overflow-hidden text-start"
            >
              <div className="flex items-center gap-3 px-4 h-13 border-b border-white/[0.08]">
                <Search className="w-4 h-4 text-[#7c7a86] shrink-0" />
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
                  placeholder={isRtl ? 'نام ماژول، صفحه یا ابزار را تایپ کنید...' : 'Search modules, workspaces, or actions...'}
                  className="flex-1 bg-transparent text-sm text-[#f5f5f7] placeholder-[#6e6d78] focus:outline-none focus:shadow-none"
                />
                <kbd className="font-mono text-[10px] text-[#7c7a86] border border-white/10 px-1.5 py-0.5 rounded">
                  ESC
                </kbd>
              </div>

              <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
                {filteredCommands.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#7c7a86]">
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
                        className={`w-full px-3 py-2.5 rounded-lg text-xs flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#c1552c]/18 text-[#f5f5f7]'
                            : 'text-[#a8a6b3] hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className={selected ? 'text-[#ff7f41]' : 'text-[#7c7a86]'}>
                            {item.icon}
                          </span>
                          <span className="truncate font-medium">
                            {isRtl ? item.labelFa : item.labelEn}
                          </span>
                        </span>
                        <span className="text-[11px] text-[#6e6d78] shrink-0">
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
          <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ x: isRtl ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '-100%' : '100%' }}
              transition={{ duration: 0.22, ease: EASE_EXPO }}
              className="w-full max-w-2xl h-full bg-[#0a0a0d] border-s border-white/[0.09] flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <CheckSquare className="w-4 h-4 text-[#ff7f41]" />
                  <span className="font-display text-sm font-semibold text-[#f5f5f7]">
                    {isRtl ? 'کشوی سریع کارهای هوشمند' : 'Smart Task Drawer'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTodoDrawer(false)}
                  className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-md text-[#8a8895] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 text-start">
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
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16, ease: EASE_EXPO }}
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto ws-modal p-5 sm:p-6 space-y-5 text-start"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  <h3 className="font-display text-base font-semibold text-[#f5f5f7]">
                    {isRtl ? 'تایید شماره موبایل با پیامک' : 'SMS Phone Verification'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSmsModal(false)}
                  className="w-10 h-10 -me-2 flex items-center justify-center rounded-md text-[#7c7a86] hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-[#a1a0ab] flex items-center justify-between py-2.5 border-y border-white/[0.08]">
                <span>{isRtl ? 'وضعیت فعلی:' : 'Current status:'}</span>
                <span className={currentUser.phoneVerified ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                  {currentUser.phoneVerified
                    ? isRtl
                      ? `تاییدشده (${currentUser.phone})`
                      : `Verified (${currentUser.phone})`
                    : isRtl
                    ? 'تایید نشده'
                    : 'Not verified'}
                </span>
              </div>

              {smsMsg && (
                <div
                  className={`p-3 rounded-lg text-xs flex items-start gap-2 border ${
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
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center justify-between">
                  <span>{isRtl ? 'کد محیط تست:' : 'Sandbox OTP:'}</span>
                  <span className="font-mono text-base font-semibold tracking-widest text-amber-300 tabular-nums" dir="ltr">
                    {smsPreviewCode}
                  </span>
                </div>
              )}

              <form onSubmit={handleSendSms} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#b8b6c2] mb-1.5">
                    {isRtl ? 'شماره موبایل' : 'Mobile phone number'}
                  </label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={smsPhone}
                    onChange={(e) => setSmsPhone(e.target.value)}
                    placeholder="09123456789 or +989123456789"
                    className="w-full h-10 bg-[#09090c] border border-white/12 px-3 text-xs font-mono text-white focus:outline-none dir-ltr"
                  />
                </div>
                <button
                  type="submit"
                  disabled={smsBusy}
                  className="ws-btn-ghost w-full h-10 px-4 border-emerald-500/35 text-emerald-300 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {smsBusy
                    ? isRtl
                      ? 'در حال ارسال...'
                      : 'Sending...'
                    : isRtl
                    ? 'ارسال کد ۶ رقمی پیامکی'
                    : 'Send 6-digit SMS code'}
                </button>
              </form>

              {smsSent && (
                <form onSubmit={handleVerifySms} className="space-y-3 pt-3 border-t border-white/[0.08]">
                  <div>
                    <label className="block text-xs font-medium text-[#b8b6c2] mb-1.5">
                      {isRtl ? 'کد ۶ رقمی دریافت‌شده' : 'Enter 6-digit SMS code'}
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
                      className="w-full h-11 bg-[#09090c] border border-white/12 px-3 text-center font-mono text-base tracking-[0.35em] text-white focus:outline-none dir-ltr tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={smsBusy || smsCode.trim().length < 6}
                    className="ws-btn-primary w-full h-10 px-4 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {isRtl ? 'تایید نهایی شماره موبایل' : 'Confirm SMS code'}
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
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16, ease: EASE_EXPO }}
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto ws-modal p-5 sm:p-6 space-y-5 text-start"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Fingerprint className="w-4 h-4 text-[#ff7f41]" />
                  <h3 className="font-display text-base font-semibold text-[#f5f5f7]">
                    {isRtl ? 'مدیریت اثر انگشت و FaceID' : 'Device Biometric Passkeys'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasskeyModal(false)}
                  className="w-10 h-10 -me-2 flex items-center justify-center rounded-md text-[#7c7a86] hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-[#a1a0ab] leading-relaxed">
                {isRtl
                  ? 'با ثبت سنسور بیومتریک گوشی یا لپ‌تاپ فعلی، دفعه بعد در صفحه ورود فقط با یک لمس وارد میز کار خود می‌شوید.'
                  : 'Enroll this phone or workstation’s Fingerprint / FaceID to unlock 1-tap sign-in on future visits.'}
              </p>

              {passkeyMsg && (
                <div
                  className={`p-3 rounded-lg text-xs flex items-start gap-2 border ${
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
                  <label className="block text-xs font-medium text-[#b8b6c2] mb-1.5">
                    {isRtl ? 'نام دستگاه (اختیاری)' : 'Device label'}
                  </label>
                  <input
                    type="text"
                    value={passkeyLabel}
                    onChange={(e) => setPasskeyLabel(e.target.value)}
                    className="w-full h-10 bg-[#09090c] border border-white/12 px-3 text-xs text-white focus:outline-none"
                    placeholder="Galaxy A54 / iPhone 15"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading || !webAuthnSupported}
                  className="ws-btn-primary w-full h-10 px-4 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {authLoading
                      ? isRtl
                        ? 'در انتظار سنسور...'
                        : 'Waiting for biometric prompt...'
                      : isRtl
                      ? 'ثبت اثر انگشت / FaceID این دستگاه'
                      : 'Enroll this device passkey'}
                  </span>
                </button>
              </form>

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <div className="text-xs font-medium text-[#7c7a86]">
                  {isRtl ? 'دستگاه‌های ثبت‌شده' : 'Enrolled devices'}
                </div>
                {webAuthnCredentials.length === 0 ? (
                  <div className="text-xs text-[#6e6d78] py-2">
                    {isRtl ? 'هنوز کلید بیومتریکی ثبت نشده است.' : 'No passkeys registered yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.07] max-h-44 overflow-y-auto">
                    {webAuthnCredentials.map((cred) => (
                      <div
                        key={cred.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-[#f5f5f7] truncate">{cred.label}</div>
                            <div className="font-mono text-[11px] text-[#7c7a86]">
                              {cred.deviceType} · {new Date(cred.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteWebAuthnCredential(cred.id)}
                          className="p-1.5 text-[#7c7a86] hover:text-red-400 cursor-pointer"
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
