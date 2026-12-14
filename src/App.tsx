import React, { useState, useEffect, useCallback } from 'react';
import Navigation from './components/Navigation';
import Hero from './components/Hero';
import Manifesto from './components/Manifesto';
import TechStack from './components/TechStack';
import Inventory from './components/Inventory';
import Architects from './components/Architects';
import OpenSource from './components/OpenSource';
import FloatingContact from './components/FloatingContact';
import Footer from './components/Footer';
import PCBBackground from './components/PCBBackground';
import { LoginView } from './modules/auth/LoginView';
import { WorkspaceChrome, type WorkspaceTabItem } from './modules/layout/WorkspaceChrome';
import { WorkbenchView } from './modules/workbench/WorkbenchView';
import { OperationsView } from './modules/operations/OperationsView';
import { ExecutiveView } from './modules/executive/ExecutiveView';
import { VipPortalView } from './modules/vip/VipPortalView';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { AuthProvider, useAuth } from './context/AuthContext';
import { canAccessRoute, getRouteForRole, getRoutePath, hasPermission } from './lib/rbac';
import type { AppRoute } from './types/auth';
import { motion, AnimatePresence } from 'motion/react';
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
} from 'lucide-react';
import { t } from './lib/i18n';
import { telemetry } from './lib/analytics';
import { SpotlightCard, SectionHeading, EASE_EXPO } from './components/MotionPrimitives';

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
        <div className="min-h-screen bg-[#06070b] text-[#fbfbfb] font-sans selection:bg-[#c1552c] selection:text-white relative overflow-x-clip">
          <PCBBackground />
          <div className="scanline" />
          <LoginView
            lang={lang}
            setLang={setLang}
            onBackToIndex={() => navigate('index')}
            onAuthSuccess={(targetRoute) => navigate(targetRoute)}
          />
        </div>
      )}

      {guardedRoute !== 'index' && guardedRoute !== 'login' && currentUser && (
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
        </WorkspaceChrome>
      )}

      {guardedRoute === 'index' && (
        <div className="min-h-screen bg-[#0b0908] text-[#fbfbfb] font-sans selection:bg-[#c1552c] selection:text-white relative overflow-x-clip">
          {/* Structural Overlays */}
          <PCBBackground />
          <div className="scanline" />

          {/* Dynamic Navigation */}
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

          <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-20 relative z-10">
            <Hero
              lang={lang}
              activeProductIndex={activeProductIndex}
              setActiveProductIndex={setActiveProductIndex}
            />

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

            {/* Direct Phone & Gmail Contact Section */}
            <motion.section
              id="contact"
              className="mb-32 relative py-14 px-6 sm:px-12 surface-elevated rounded-sm max-w-5xl mx-auto overflow-hidden shadow-2xl scroll-mt-24 text-start"
              initial={{ opacity: 0, y: 36 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 0.55, ease: EASE_EXPO }}
            >
              <div className="absolute top-0 left-0 w-full h-[2.5px] bg-gradient-to-r from-[#c1552c] via-[#ff7f41] to-[#eab308]" />
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1/2 h-32 bg-[#c1552c]/10 blur-[80px] pointer-events-none" />

              <SectionHeading
                kicker={t('CONTACT_SUB', lang)}
                title={t('CONTACT_TITLE', lang)}
                description={t('CONTACT_DESC', lang)}
                lang={lang}
                className="mb-10"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                {directContacts.map((c) => (
                  <SpotlightCard
                    key={c.id}
                    className="p-6 surface-card rounded-sm relative group flex flex-col justify-between"
                    hoverLift={-4}
                  >
                    <div>
                      <div className="flex items-center gap-3.5 mb-4">
                        <div
                          className="w-12 h-12 rounded-sm flex items-center justify-center font-mono text-base font-bold text-white shadow-md border border-[#c1552c]/40 shrink-0"
                          style={{ backgroundColor: `${c.accent}26` }}
                        >
                          {c.initials}
                        </div>
                        <div>
                          <h3 className="font-display text-base sm:text-lg font-bold text-[#fbfbfb]">
                            {c.name}
                          </h3>
                          <div className="text-xs text-[#ff7f41] font-semibold mt-0.5">{c.role}</div>
                        </div>
                      </div>

                      <p
                        className={`text-xs sm:text-[13px] text-[#c8bcb4] mb-5 font-normal ${
                          isRtl ? 'leading-[1.85]' : 'leading-relaxed'
                        }`}
                      >
                        {c.focus}
                      </p>
                    </div>

                    <div className="space-y-2.5 pt-4 border-t border-white/8 font-mono text-xs">
                      <div className="flex items-center justify-between p-2.5 rounded bg-[#161210] border border-white/6">
                        <div className="flex items-center gap-2" dir="ltr">
                          <Phone className="w-4 h-4 text-[#ff7f41] shrink-0" />
                          <a
                            href={`tel:${c.phone}`}
                            onClick={() => telemetry.track(`call_card_${c.id}`, 'cta')}
                            className="text-[#fbfbfb] hover:text-[#ff7f41] text-xs font-bold font-mono tracking-wider dir-ltr tabular-nums"
                            dir="ltr"
                          >
                            {c.phoneDisplay}
                          </a>
                        </div>
                        <motion.button
                          type="button"
                          onClick={() => handleCopy(c.phoneDisplay, `${c.id}_phone`)}
                          whileTap={{ scale: 0.9 }}
                          className="text-[11px] font-sans font-semibold text-[#8f7e74] hover:text-white px-2.5 py-1 bg-[#1b1714] rounded cursor-pointer transition-colors"
                          title="Copy Phone Number"
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            {copiedId === `${c.id}_phone` ? (
                              <motion.span
                                key="copied"
                                initial={{ scale: 0.8, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.8, opacity: 0 }}
                                className="text-[#ff7f41] flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" /> {isRtl ? 'کپی شد' : 'COPIED'}
                              </motion.span>
                            ) : (
                              <motion.span
                                key="copy"
                                initial={{ scale: 0.8, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.8, opacity: 0 }}
                              >
                                {isRtl ? 'کپی' : 'COPY'}
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </motion.button>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded bg-[#161210] border border-white/6">
                        <div className="flex items-center gap-2 truncate max-w-[230px] sm:max-w-[260px]" dir="ltr">
                          <Mail className="w-4 h-4 text-[#ff7f41] shrink-0" />
                          <a
                            href={`mailto:${c.email}`}
                            onClick={() => telemetry.track(`email_card_${c.id}`, 'cta')}
                            className="text-[#c8bcb4] hover:text-white text-xs truncate font-mono dir-ltr"
                            dir="ltr"
                          >
                            {c.email}
                          </a>
                        </div>
                        <motion.button
                          type="button"
                          onClick={() => handleCopy(c.email, `${c.id}_email`)}
                          whileTap={{ scale: 0.9 }}
                          className="text-[11px] font-sans font-semibold text-[#8f7e74] hover:text-white px-2.5 py-1 bg-[#1b1714] rounded cursor-pointer transition-colors"
                          title="Copy Gmail"
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            {copiedId === `${c.id}_email` ? (
                              <motion.span
                                key="copied"
                                initial={{ scale: 0.8, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.8, opacity: 0 }}
                                className="text-[#ff7f41] flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" /> {isRtl ? 'کپی شد' : 'COPIED'}
                              </motion.span>
                            ) : (
                              <motion.span
                                key="copy"
                                initial={{ scale: 0.8, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.8, opacity: 0 }}
                              >
                                {isRtl ? 'کپی' : 'COPY'}
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </motion.button>
                      </div>
                    </div>
                  </SpotlightCard>
                ))}
              </div>

              <div className="p-4 bg-[#0b0908] border border-[#c1552c]/25 rounded-sm flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-[13px]">
                <div className="flex items-center gap-2.5 text-[#c8bcb4]">
                  <MapPin className="w-4 h-4 text-[#ff7f41] shrink-0" />
                  <span>
                    {isRtl
                      ? 'دفتر مرکزی و آزمایشگاه سیستم‌های نهفته: تهران / کرج'
                      : 'HQ & Embedded Systems Lab: Tehran / Karaj, Iran'}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-[#8f7e74] font-medium">
                    {isRtl ? 'جیمیل سازمانی:' : 'Corporate Gmail:'}
                  </span>
                  <a
                    href="mailto:oxide.embedded@gmail.com"
                    className="text-[#ff7f41] font-bold hover:underline font-mono dir-ltr"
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
