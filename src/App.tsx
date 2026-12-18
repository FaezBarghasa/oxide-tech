import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import Navigation from './components/Navigation';
import Hero from './components/Hero';
import FloatingContact from './components/FloatingContact';
import Footer from './components/Footer';
import PCBBackground from './components/PCBBackground';
import type { WorkspaceTabItem } from './modules/layout/WorkspaceChrome';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';

const Manifesto = lazy(() => import('./components/Manifesto'));
const TechStack = lazy(() => import('./components/TechStack'));
const Inventory = lazy(() => import('./components/Inventory'));
const Architects = lazy(() => import('./components/Architects'));
const OpenSource = lazy(() => import('./components/OpenSource'));
const WorkspaceChrome = lazy(() =>
  import('./modules/layout/WorkspaceChrome').then((m) => ({ default: m.WorkspaceChrome }))
);

const LoginView = lazy(() =>
  import('./modules/auth/LoginView').then((m) => ({ default: m.LoginView }))
);
const WorkbenchView = lazy(() =>
  import('./modules/workbench/WorkbenchView').then((m) => ({ default: m.WorkbenchView }))
);
const OperationsView = lazy(() =>
  import('./modules/operations/OperationsView').then((m) => ({ default: m.OperationsView }))
);
const ExecutiveView = lazy(() =>
  import('./modules/executive/ExecutiveView').then((m) => ({ default: m.ExecutiveView }))
);
const VipPortalView = lazy(() =>
  import('./modules/vip/VipPortalView').then((m) => ({ default: m.VipPortalView }))
);

const RouteLoadingFallback: React.FC<{ isRtl: boolean }> = ({ isRtl }) => (
  <div className="min-h-[45vh] flex items-center justify-center p-8 text-xs font-mono text-[#8f7e74]">
    <div className="px-4 py-3 rounded-sm bg-[#0d0f16] border border-white/10 animate-pulse">
      {isRtl ? 'در حال بارگذاری ماژول...' : 'Loading Oxide-OS workspace module...'}
    </div>
  </div>
);
import { AuthProvider, useAuth } from './context/AuthContext';
import { canAccessRoute, getRouteForRole, getRoutePath, hasPermission } from './lib/rbac';
import type { AppRoute } from './types/auth';
import { motion } from 'motion/react';
import {
  Phone,
  Mail,
  Check,
  MapPin,
  Wrench,
  Cpu,
  Package,
  FileSpreadsheet,
  FileText,
  TrendingUp,
  DollarSign,
  Users,
  Shield,
  Settings,
  ShoppingBag,
  Send,
  CheckSquare,
  Clock,
  Warehouse,
  FlaskConical,
  Gauge,
  Banknote,
  Activity,
  Scale,
  History,
  Globe,
  Calculator,
  ShoppingCart,
  Truck,
  BookOpen,
  Link2,
  Bot,
  Fingerprint,
  Factory,
} from 'lucide-react';
import { t } from './lib/i18n';
import { telemetry } from './lib/analytics';
import { SpotlightCard, SectionHeading, HairlineRule, EASE_EXPO } from './components/MotionPrimitives';

function parseLocationRoute(): AppRoute {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();

  const source = hash.startsWith('#/') ? hash.slice(1) : path;
  if (source.startsWith('/login')) return 'login';
  if (source.startsWith('/workbench')) return 'workbench';
  if (source.startsWith('/ops')) return 'ops';
  if (source.startsWith('/executive')) return 'executive';
  if (source.startsWith('/vip-portal')) return 'vip-portal';
  return 'index';
}

function OxideAppShell() {
  const { currentUser, effectiveRole, pendingTimerCount, syncPendingTimers } = useAuth();
  const [lang, setLang] = useState<'fa' | 'en'>('fa');
  const [route, setRoute] = useState<AppRoute>(() => parseLocationRoute());
  const [activeTab, setActiveTab] = useState<string>('analytics');
  const [timerRefreshSignal, setTimerRefreshSignal] = useState<number>(0);
  const [activeProductIndex, setActiveProductIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const isRtl = lang === 'fa';
  const bumpTimerSignal = useCallback(() => setTimerRefreshSignal((n) => n + 1), []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseLocationRoute());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  const navigate = useCallback((target: AppRoute) => {
    setRoute(target);
    const nextPath = getRoutePath(target);
    if (window.location.pathname !== nextPath || window.location.hash.startsWith('#/')) {
      window.history.pushState(null, '', nextPath);
    }

    if (target === 'workbench') setActiveTab('timer');
    else if (target === 'ops') setActiveTab('buffer');
    else if (target === 'executive') setActiveTab('analytics');
    else if (target === 'vip-portal') setActiveTab('catalog');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Role Route Guard: redirect unauthenticated or unauthorized routes cleanly
  const guardedRoute: AppRoute = (() => {
    if (route === 'index' || route === 'login') return route;
    if (!currentUser || !effectiveRole) return 'login';
    if (!canAccessRoute(effectiveRole, route, currentUser.customPermissions)) {
      return getRouteForRole(effectiveRole);
    }
    return route;
  })();

  useEffect(() => {
    if (
      guardedRoute === 'ops' &&
      effectiveRole &&
      !hasPermission(effectiveRole, 'ops:inventory', currentUser?.customPermissions)
    ) {
      setActiveTab('accounting');
    }
  }, [guardedRoute, effectiveRole, currentUser?.customPermissions]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    telemetry.track(`direct_copy_${id}`, 'cta');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSelectProductFor3D = (idx: number) => {
    setActiveProductIndex(idx);
    const heroEl = document.getElementById('hero');
    heroEl?.scrollIntoView({ behavior: 'smooth' });
  };

  const directContacts = [
    {
      id: 'monib',
      name: isRtl ? 'منیب مختاری' : 'Monib Mokhtari',
      role: isRtl ? 'مدیرعامل و معمار سیستم‌های نهفته' : 'CEO & Embedded Systems Architect',
      focus: isRtl
        ? 'طراحی سخت‌افزار، معماری بردهای صنعتی و قراردادهای ایمنی'
        : 'Hardware Co-Design, Industrial PCB & Safety Architecture',
      phone: '+989123069848',
      phoneDisplay: '+98 912 3069 848',
      email: 'monib.mokhtari85@gmail.com',
      accent: '#c1552c',
      initials: 'MM',
    },
    {
      id: 'faez',
      name: isRtl ? 'فائز برق‌آسا' : 'Faez Barghasa',
      role: isRtl ? 'مدیر ارشد فناوری (CTO) و مهندس سیستم' : 'CTO & Lead Systems Engineer',
      focus: isRtl
        ? 'توسعه هسته Rust no_std، پایپلاین‌های Zero-Copy و هوش لبه‌ای'
        : 'Rust no_std, Zero-Copy DMA & Edge AI Deployment',
      phone: '+989355085393',
      phoneDisplay: '+98 935 5085 393',
      email: 'faez.barghasa.org@gmail.com',
      accent: '#ff7f41',
      initials: 'FB',
    },
  ];

  const getTabsForRoute = (r: AppRoute): WorkspaceTabItem[] => {
    if (r === 'workbench') {
      return [
        {
          id: 'timer',
          labelFa: 'کارگاه، تایمر و تریاژ ۳-اخطاره',
          labelEn: 'Workbench & 3-Strike QC',
          icon: <Wrench className="w-3.5 h-3.5" />,
        },
        {
          id: 'mes',
          labelFa: 'مدیریت تولید پیشرفته (MES)',
          labelEn: 'Production MES & OEE',
          icon: <Factory className="w-3.5 h-3.5" />,
        },
        {
          id: 'todos',
          labelFa: 'کارهای امروز (To-Do)',
          labelEn: 'Smart To-Do Hub',
          icon: <CheckSquare className="w-3.5 h-3.5" />,
        },
        {
          id: 'timesheet',
          labelFa: 'تایم‌شیت و کارمزد',
          labelEn: 'Timesheet & Wages',
          icon: <Clock className="w-3.5 h-3.5" />,
        },
        {
          id: 'sops',
          labelFa: 'راهنمای تصویری SOP و پین‌اوت',
          labelEn: 'Visual SOPs & Pinouts',
          icon: <BookOpen className="w-3.5 h-3.5" />,
        },
        {
          id: 'attendance',
          labelFa: 'شیفت بیومتریک و کالیبراسیون',
          labelEn: 'Shift Check-In & Calib',
          icon: <Fingerprint className="w-3.5 h-3.5" />,
        },
      ];
    }
    if (r === 'ops') {
      const canOps = effectiveRole
        ? hasPermission(effectiveRole, 'ops:inventory', currentUser?.customPermissions)
        : false;
      const canFinance = effectiveRole
        ? hasPermission(effectiveRole, 'finance:view', currentUser?.customPermissions)
        : false;
      const items: WorkspaceTabItem[] = [
        {
          id: 'todos',
          labelFa: 'کارها (To-Do)',
          labelEn: 'To-Do Hub',
          icon: <CheckSquare className="w-3.5 h-3.5" />,
        },
      ];
      if (canOps) {
        items.push(
          {
            id: 'buffer',
            labelFa: 'بافر ۱۰۰ بردی MTS/MTO',
            labelEn: 'MTS/MTO Buffer',
            icon: <Cpu className="w-3.5 h-3.5" />,
          },
          {
            id: 'mes',
            labelFa: 'مدیریت تولید پیشرفته (MES)',
            labelEn: 'Production MES & OEE',
            icon: <Factory className="w-3.5 h-3.5" />,
          },
          {
            id: 'wms',
            labelFa: 'انبار ۷-گانه WMS',
            labelEn: '7-Warehouse WMS',
            icon: <Warehouse className="w-3.5 h-3.5" />,
          },
          {
            id: 'stores',
            labelFa: 'خرید بسته ۱۰۰–۵۰۰',
            labelEn: '100-500 Pack POs',
            icon: <Package className="w-3.5 h-3.5" />,
          },
          {
            id: 'projects',
            labelFa: 'پروژه R&D و Altium PLM',
            labelEn: 'R&D & Altium PLM',
            icon: <FlaskConical className="w-3.5 h-3.5" />,
          },
          {
            id: 'mrp',
            labelFa: 'ظرفیت MRP و شبیه‌ساز',
            labelEn: 'MRP & What-If',
            icon: <Gauge className="w-3.5 h-3.5" />,
          },
          {
            id: 'sales',
            labelFa: 'SLA فروش VIP و RMA',
            labelEn: 'VIP SLA & RMA',
            icon: <Banknote className="w-3.5 h-3.5" />,
          },
          {
            id: 'predictions',
            labelFa: 'پیش‌بینی مصرف انبار',
            labelEn: 'Burn-Rate Forecast',
            icon: <Activity className="w-3.5 h-3.5" />,
          },
          {
            id: 'crm',
            labelFa: 'فروش OEM و CRM',
            labelEn: 'OEM CRM Pipeline',
            icon: <Users className="w-3.5 h-3.5" />,
          },
          {
            id: 'cms',
            labelFa: 'استودیو CMS و SEO',
            labelEn: 'Bilingual CMS',
            icon: <Globe className="w-3.5 h-3.5" />,
          },
          {
            id: 'logistics',
            labelFa: 'لجستیک و پیام‌رسان‌ها',
            labelEn: 'Comms & Logistics',
            icon: <Truck className="w-3.5 h-3.5" />,
          },
          {
            id: 'sops',
            labelFa: 'دستورالعمل تصویری SOP',
            labelEn: 'Visual SOPs',
            icon: <BookOpen className="w-3.5 h-3.5" />,
          },
          {
            id: 'vendor',
            labelFa: 'استعلام تامین‌کننده و کالیبراسیون',
            labelEn: 'Vendor RFQs & HR',
            icon: <Link2 className="w-3.5 h-3.5" />,
          },
          {
            id: 'copilot',
            labelFa: 'دستیار AI و تله‌متری IoT',
            labelEn: 'AI Copilot & IoT',
            icon: <Bot className="w-3.5 h-3.5" />,
          }
        );
      }
      if (canFinance) {
        items.push(
          {
            id: 'accounting',
            labelFa: 'حسابداری دوبل و حقوق',
            labelEn: 'GL Accounting & Payroll',
            icon: <Scale className="w-3.5 h-3.5" />,
          },
          {
            id: 'finance',
            labelFa: 'فاکتورها',
            labelEn: 'Invoices',
            icon: <FileText className="w-3.5 h-3.5" />,
          }
        );
      }
      items.push({
        id: 'timesheet',
        labelFa: 'تایم‌شیت و حضور زنده',
        labelEn: 'Timesheet & Presence',
        icon: <Clock className="w-3.5 h-3.5" />,
      });
      return items;
    }
    if (r === 'executive') {
      return [
        {
          id: 'analytics',
          labelFa: 'هوش تجاری ۶-بُعدی فاتح',
          labelEn: '6-View Executive BI',
          icon: <TrendingUp className="w-3.5 h-3.5" />,
        },
        {
          id: 'telemetry',
          labelFa: 'تله‌متری زنده توان و دما',
          labelEn: 'Live Power & Thermal',
          icon: <Activity className="w-3.5 h-3.5" />,
        },
        {
          id: 'mes',
          labelFa: 'مدیریت تولید پیشرفته (MES)',
          labelEn: 'Production MES & OEE',
          icon: <Factory className="w-3.5 h-3.5" />,
        },
        {
          id: 'pricing',
          labelFa: 'موتور قیمت پویا (طلا/دلار)',
          labelEn: 'Dynamic Macro Pricing',
          icon: <Calculator className="w-3.5 h-3.5" />,
        },
        {
          id: 'crc',
          labelFa: 'قیمت‌گذاری CRC +۱۵٪',
          labelEn: 'CRC +15% Proposals',
          icon: <DollarSign className="w-3.5 h-3.5" />,
        },
        {
          id: 'crm',
          labelFa: 'فروش OEM و CRM',
          labelEn: 'OEM CRM Pipeline',
          icon: <Users className="w-3.5 h-3.5" />,
        },
        {
          id: 'cms',
          labelFa: 'استودیو CMS و SEO',
          labelEn: 'Bilingual CMS',
          icon: <Globe className="w-3.5 h-3.5" />,
        },
        {
          id: 'accounting',
          labelFa: 'حسابداری دوبل و حقوق',
          labelEn: 'GL & Payroll Ledger',
          icon: <Scale className="w-3.5 h-3.5" />,
        },
        {
          id: 'predictions',
          labelFa: 'پیش‌بینی انبار و تورم',
          labelEn: 'Warehouse Forecasts',
          icon: <Activity className="w-3.5 h-3.5" />,
        },
        {
          id: 'todos',
          labelFa: 'کارهای فاتح (To-Do)',
          labelEn: 'To-Do Hub',
          icon: <CheckSquare className="w-3.5 h-3.5" />,
        },
        {
          id: 'users',
          labelFa: 'کاربران و بیومتریک',
          labelEn: 'Users & Passkeys',
          icon: <Users className="w-3.5 h-3.5" />,
        },
        {
          id: 'roles',
          labelFa: 'ماتریس RBAC',
          labelEn: 'RBAC Matrix',
          icon: <Shield className="w-3.5 h-3.5" />,
        },
        {
          id: 'copilot',
          labelFa: 'دستیار AI و تله‌متری IoT',
          labelEn: 'AI Copilot & IoT',
          icon: <Bot className="w-3.5 h-3.5" />,
        },
        {
          id: 'logistics',
          labelFa: 'لجستیک و پیام‌رسان‌ها',
          labelEn: 'Comms & Logistics',
          icon: <Truck className="w-3.5 h-3.5" />,
        },
        {
          id: 'vendor',
          labelFa: 'استعلام RFQ و کالیبراسیون',
          labelEn: 'Vendor RFQs & HR',
          icon: <Link2 className="w-3.5 h-3.5" />,
        },
        {
          id: 'settings',
          labelFa: 'مرکز کنترل سیستم',
          labelEn: 'System Control',
          icon: <Settings className="w-3.5 h-3.5" />,
        },
        {
          id: 'audit',
          labelFa: 'ممیزی امنیت',
          labelEn: 'Audit Trail',
          icon: <History className="w-3.5 h-3.5" />,
        },
      ];
    }
    if (r === 'vip-portal') {
      return [
        {
          id: 'catalog',
          labelFa: 'کاتالوگ و پیکربندی OEM',
          labelEn: 'OEM Variant Catalog',
          icon: <ShoppingBag className="w-3.5 h-3.5" />,
        },
        {
          id: 'cart',
          labelFa: 'سبد خرید B2B و تسویه',
          labelEn: 'B2B Cart & Checkout',
          icon: <ShoppingCart className="w-3.5 h-3.5" />,
        },
        {
          id: 'orders',
          labelFa: 'سفارش‌ها و وضعیت SLA',
          labelEn: 'My Orders & SLA',
          icon: <Package className="w-3.5 h-3.5" />,
        },
        {
          id: 'inquiries',
          labelFa: 'استعلام مهندسی',
          labelEn: 'Quote Inquiries',
          icon: <Send className="w-3.5 h-3.5" />,
        },
      ];
    }
    return [];
  };

  return (
    <>
      <OfflineIndicator
        lang={lang}
        pendingTimerCount={pendingTimerCount}
        onRetrySync={() => void syncPendingTimers()}
      />

      {guardedRoute === 'login' && (
        <div className="min-h-screen bg-[#09090b] text-[#f8f8fa] font-sans selection:bg-[#c1552c] selection:text-white relative overflow-x-clip">
          <PCBBackground />
          <Suspense fallback={<RouteLoadingFallback isRtl={lang === 'fa'} />}>
            <LoginView
              lang={lang}
              setLang={setLang}
              onBackToIndex={() => navigate('index')}
              onAuthSuccess={(targetRoute) => navigate(targetRoute)}
            />
          </Suspense>
        </div>
      )}

      {guardedRoute !== 'index' && guardedRoute !== 'login' && currentUser && (
        <Suspense fallback={<RouteLoadingFallback isRtl={lang === 'fa'} />}>
          <WorkspaceChrome
            lang={lang}
            setLang={setLang}
            route={guardedRoute}
            tabs={getTabsForRoute(guardedRoute)}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            onGoToIndex={() => navigate('index')}
            onNavigateRoute={navigate}
            timerRefreshSignal={timerRefreshSignal}
          >
            <Suspense fallback={<RouteLoadingFallback isRtl={lang === 'fa'} />}>
              {guardedRoute === 'workbench' && (
                <WorkbenchView
                  lang={lang}
                  activeTab={activeTab}
                  onTimerStarted={bumpTimerSignal}
                />
              )}
              {guardedRoute === 'ops' && (
                <OperationsView
                  lang={lang}
                  activeTab={activeTab}
                  setActiveTab={setActiveTab}
                  onTimerStarted={bumpTimerSignal}
                />
              )}
              {guardedRoute === 'executive' && (
                <ExecutiveView
                  lang={lang}
                  activeTab={activeTab}
                  onNavigateRoute={navigate}
                  onTimerStarted={bumpTimerSignal}
                />
              )}
              {guardedRoute === 'vip-portal' && (
                <VipPortalView lang={lang} activeTab={activeTab} />
              )}
            </Suspense>
          </WorkspaceChrome>
        </Suspense>
      )}

      {guardedRoute === 'index' && (
        <div className="min-h-screen bg-[#09090b] text-[#f8f8fa] font-sans selection:bg-[#c1552c] selection:text-white relative overflow-x-clip index-film-grain">
          {/* Architectural Obsidian & Copper PCB Micro-Trace Canvas */}
          <PCBBackground />

          {/* Clean 3-Zone Navigation */}
          <Navigation
            lang={lang}
            setLang={setLang}
            currentUser={currentUser}
            onOpenPortal={() =>
              navigate(
                currentUser && effectiveRole ? getRouteForRole(effectiveRole) : 'login'
              )
            }
            onOpenContact={() => {
              const contactEl = document.getElementById('contact');
              contactEl?.scrollIntoView({ behavior: 'smooth' });
            }}
          />

          <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 sm:pt-28 pb-24 relative z-10">
            <Hero
              lang={lang}
              activeProductIndex={activeProductIndex}
              setActiveProductIndex={setActiveProductIndex}
            />

            <Suspense fallback={<div className="min-h-[40vh]" aria-hidden="true" />}>
              <Manifesto lang={lang} />
              <TechStack lang={lang} />

              <Inventory
                lang={lang}
                activeProductIndex={activeProductIndex}
                setActiveProductIndex={setActiveProductIndex}
                onSelectProductFor3D={handleSelectProductFor3D}
              />

              <Architects lang={lang} />
              <OpenSource lang={lang} />
            </Suspense>

            {/* Direct Phone & Gmail Contact Section (Late-Q4-2026 Hairline Editorial Spread) */}
            <motion.section
              id="contact"
              className="mb-16 sm:mb-20 relative pt-4 scroll-mt-24 text-start"
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.48, ease: EASE_EXPO }}
            >
              <HairlineRule lang={lang} accent className="mb-10 sm:mb-12" />

              <SectionHeading
                chapter={isRtl ? '۰۶' : '06'}
                kicker={t('CONTACT_SUB', lang)}
                title={t('CONTACT_TITLE', lang)}
                description={t('CONTACT_DESC', lang)}
                lang={lang}
                className="mb-8 sm:mb-10"
              />

              <div className="index-hairline-matrix rounded-sm overflow-hidden grid grid-cols-1 md:grid-cols-2 gap-[1px] mb-8">
                {directContacts.map((c) => (
                  <SpotlightCard
                    key={c.id}
                    className="index-matrix-cell p-5 sm:p-8 flex flex-col justify-between min-w-0"
                    hoverLift={0}
                  >
                    <div>
                      <div className="flex items-center gap-4 mb-5">
                        <div className="w-12 h-12 rounded-sm flex items-center justify-center font-mono text-sm font-bold text-[#f8f8fa] bg-[#16161c] border border-white/12 shrink-0">
                          {c.initials}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-lg sm:text-xl font-bold text-[#f8f8fa] truncate">
                            {c.name}
                          </h3>
                          <div className="text-xs text-[#ff7f41] font-medium mt-0.5">{c.role}</div>
                        </div>
                      </div>

                      <p
                        className={`text-xs sm:text-[13.5px] text-[#b8b5be] mb-6 font-normal ${
                          isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                        }`}
                      >
                        {c.focus}
                      </p>
                    </div>

                    <div className="divide-y divide-white/[0.08] border-t border-white/[0.08] font-mono text-xs">
                      <div className="flex items-center justify-between gap-2 py-2">
                        <div className="flex items-center gap-2.5 min-w-0" dir="ltr">
                          <Phone className="w-3.5 h-3.5 text-[#ff7f41] shrink-0" />
                          <a
                            href={`tel:${c.phone}`}
                            onClick={() => telemetry.track(`call_card_${c.id}`, 'cta')}
                            className="text-[#f8f8fa] hover:text-[#ff7f41] text-xs font-semibold font-mono dir-ltr tabular-nums transition-colors min-h-[40px] inline-flex items-center truncate"
                            dir="ltr"
                          >
                            {c.phoneDisplay}
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(c.phoneDisplay, `${c.id}_phone`)}
                          className="text-[11px] font-sans font-medium text-[#7e7b86] hover:text-white px-3 min-h-[40px] shrink-0 cursor-pointer transition-colors"
                          title="Copy Phone Number"
                        >
                          {copiedId === `${c.id}_phone` ? (
                            <span className="text-[#ff7f41] inline-flex items-center gap-1">
                              <Check className="w-3 h-3" /> {isRtl ? 'کپی شد' : 'Copied'}
                            </span>
                          ) : (
                            <span>{isRtl ? 'کپی' : 'Copy'}</span>
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 py-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1" dir="ltr">
                          <Mail className="w-3.5 h-3.5 text-[#ff7f41] shrink-0" />
                          <a
                            href={`mailto:${c.email}`}
                            onClick={() => telemetry.track(`email_card_${c.id}`, 'cta')}
                            className="text-[#b8b5be] hover:text-white text-xs truncate font-mono dir-ltr transition-colors min-h-[40px] inline-flex items-center"
                            dir="ltr"
                          >
                            {c.email}
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(c.email, `${c.id}_email`)}
                          className="text-[11px] font-sans font-medium text-[#7e7b86] hover:text-white px-3 min-h-[40px] shrink-0 cursor-pointer transition-colors"
                          title="Copy Gmail"
                        >
                          {copiedId === `${c.id}_email` ? (
                            <span className="text-[#ff7f41] inline-flex items-center gap-1">
                              <Check className="w-3 h-3" /> {isRtl ? 'کپی شد' : 'Copied'}
                            </span>
                          ) : (
                            <span>{isRtl ? 'کپی' : 'Copy'}</span>
                          )}
                        </button>
                      </div>
                    </div>
                  </SpotlightCard>
                ))}
              </div>

              <div className="pt-5 border-t border-white/[0.08] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs sm:text-[13px]">
                <div className="flex items-center gap-2.5 text-[#b8b5be]">
                  <MapPin className="w-4 h-4 text-[#ff7f41] shrink-0" />
                  <span>
                    {isRtl
                      ? 'دفتر مرکزی و آزمایشگاه سیستم‌های نهفته: تهران / کرج'
                      : 'HQ & Embedded Systems Lab: Tehran / Karaj, Iran'}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="text-[#7e7b86] font-medium">
                    {isRtl ? 'جیمیل سازمانی:' : 'Corporate Gmail:'}
                  </span>
                  <a
                    href="mailto:oxide.embedded@gmail.com"
                    className="nav-link text-[#ff7f41] font-semibold font-mono dir-ltr"
                    dir="ltr"
                  >
                    oxide.embedded@gmail.com
                  </a>
                </div>
              </div>
            </motion.section>
          </main>

          <FloatingContact lang={lang} />
          <Footer lang={lang} />
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <OxideAppShell />
    </AuthProvider>
  );
}
