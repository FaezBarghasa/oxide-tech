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
import LoginPage from './components/auth/LoginPage';
import PortalShell from './components/portal/PortalShell';
import { AuthProvider, useAuth } from './context/AuthContext';
import type { AppRoute } from './types/auth';
import { motion, AnimatePresence } from 'motion/react';
import { Phone, Mail, Check, MapPin } from 'lucide-react';
import { t } from './lib/i18n';
import { telemetry } from './lib/analytics';
import { SpotlightCard, SectionHeading, EASE_EXPO } from './components/MotionPrimitives';

function parseHashRoute(): AppRoute {
  const hash = window.location.hash;
  if (hash.startsWith('#/login')) return 'login';
  if (hash.startsWith('#/portal')) return 'portal';
  return 'index';
}

function OxideAppShell() {
  const { currentUser } = useAuth();
  const [lang, setLang] = useState<'fa' | 'en'>('fa');
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute());
  const [activeProductIndex, setActiveProductIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const isRtl = lang === 'fa';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((target: AppRoute) => {
    setRoute(target);
    if (target === 'login') {
      if (window.location.hash !== '#/login') {
        window.location.hash = '#/login';
      }
    } else if (target === 'portal') {
      if (window.location.hash !== '#/portal') {
        window.location.hash = '#/portal';
      }
    } else {
      if (window.location.hash.startsWith('#/')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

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

  // Protected Portal Route (redirect unauthenticated access to Login Gate)
  const effectiveRoute: AppRoute =
    route === 'portal' && !currentUser ? 'login' : route;

  if (effectiveRoute === 'login') {
    return (
      <div className="min-h-screen bg-[#0b0908] text-[#fbfbfb] font-sans selection:bg-[#c1552c] selection:text-white relative overflow-x-clip">
        <PCBBackground />
        <div className="scanline" />
        <LoginPage
          lang={lang}
          setLang={setLang}
          onBackToIndex={() => navigate('index')}
          onAuthSuccess={() => navigate('portal')}
        />
      </div>
    );
  }

  if (effectiveRoute === 'portal' && currentUser) {
    return (
      <div className="min-h-screen bg-[#0b0908] text-[#fbfbfb] font-sans selection:bg-[#c1552c] selection:text-white relative overflow-x-clip">
        <PortalShell
          lang={lang}
          setLang={setLang}
          onGoToIndex={() => navigate('index')}
          onLoggedOut={() => navigate('index')}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0908] text-[#fbfbfb] font-sans selection:bg-[#c1552c] selection:text-white relative overflow-x-clip">
      {/* Structural Overlays */}
      <PCBBackground />
      <div className="scanline" />

      {/* Dynamic Navigation */}
      <Navigation
        lang={lang}
        setLang={setLang}
        currentUser={currentUser}
        onOpenPortal={() => navigate(currentUser ? 'portal' : 'login')}
        onOpenContact={() => {
          const contactEl = document.getElementById('contact');
          contactEl?.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-20 relative z-10">
        {/* Hero Section */}
        <Hero
          lang={lang}
          activeProductIndex={activeProductIndex}
          setActiveProductIndex={setActiveProductIndex}
        />

        {/* 6 Core Pillars Manifesto */}
        <Manifesto lang={lang} />

        {/* 4-Layer Vertical Integration Tech Stack */}
        <TechStack lang={lang} />

        {/* 9-Module Industrial Inventory */}
        <Inventory
          lang={lang}
          activeProductIndex={activeProductIndex}
          setActiveProductIndex={setActiveProductIndex}
          onSelectProductFor3D={handleSelectProductFor3D}
        />

        {/* Meet the Architects (Leadership) */}
        <Architects lang={lang} />

        {/* Open Source Showcase */}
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

          {/* Direct Founders Contact Cards Grid */}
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
                  {/* Phone Call */}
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

                  {/* Gmail Mailto */}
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

          {/* Central Lab & Office Inquiries */}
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

      {/* Floating Quick Direct Dial Tooling */}
      <FloatingContact lang={lang} />

      {/* Footer */}
      <Footer lang={lang} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <OxideAppShell />
    </AuthProvider>
  );
}
