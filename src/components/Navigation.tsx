import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useScroll, useSpring } from 'motion/react';
import OxideLogo from './OxideLogo';
import { t } from '../lib/i18n';
import { PhoneCall, Menu, X, LogIn, LayoutDashboard } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';
import type { UserAccount } from '../types/auth';
import { ROLES } from '../lib/rbac';
import { PWAInstallButton } from './pwa/PWAInstallButton';

interface NavigationProps {
  lang: 'fa' | 'en';
  setLang: (lang: 'fa' | 'en') => void;
  onOpenContact?: () => void;
  onOpenPortal?: () => void;
  currentUser?: UserAccount | null;
}

const NAV_LINKS = [
  { href: '#manifesto', id: 'manifesto', labelKey: 'NAV_MANIFESTO' },
  { href: '#tech', id: 'tech', labelKey: 'NAV_TECH' },
  { href: '#products', id: 'products', labelKey: 'NAV_PRODUCTS' },
  { href: '#architects', id: 'architects', labelKey: 'NAV_ARCHITECTS' },
  { href: '#opensource', id: 'opensource', labelKey: 'NAV_OPENSOURCE' },
];

const Navigation: React.FC<NavigationProps> = ({
  lang,
  setLang,
  onOpenContact,
  onOpenPortal,
  currentUser,
}) => {
  const isRtl = lang === 'fa';
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeRoleMeta = currentUser ? ROLES[currentUser.role] : null;

  // GPU-composited spring scroll progress bar (scaleX — zero layout reflow!)
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 36);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Scroll-spy for smooth shared-element active nav indicator
  useEffect(() => {
    const sectionIds = ['hero', ...NAV_LINKS.map((l) => l.id), 'contact'];
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          const id = visible[0].target.id;
          setActiveSection(id === 'hero' || id === 'contact' ? '' : id);
        }
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: [0, 0.25, 0.5] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const handlePortalClick = () => {
    telemetry.track(currentUser ? 'nav_open_workspace' : 'nav_open_login', 'navigation');
    setMobileMenuOpen(false);
    if (onOpenPortal) onOpenPortal();
  };

  return (
    <header
      className={`fixed top-0 left-0 w-full z-50 transition-all duration-300 ${
        isScrolled
          ? 'bg-[#0b0908]/92 backdrop-blur-2xl border-b border-[#c1552c]/25 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.65)]'
          : 'bg-[#0b0908]/60 backdrop-blur-md border-b border-[#ff7f41]/10 py-4'
      }`}
    >
      {/* Spring GPU Scroll Progress Hairline */}
      <motion.div
        style={{
          scaleX: smoothProgress,
          transformOrigin: isRtl ? 'right center' : 'left center',
        }}
        className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#d9531e] via-[#ff7f41] to-[#eab308] pointer-events-none"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex justify-between items-center gap-6">
        {/* Zone 1: Brand Wordmark */}
        <a
          href="#hero"
          className="flex items-center gap-3 group rounded-sm whitespace-nowrap shrink-0"
          onClick={() => telemetry.track('logo_click', 'navigation')}
        >
          <motion.div
            className="w-9 h-9 relative flex items-center justify-center cursor-pointer"
            whileHover={{ rotate: 180, scale: 1.08 }}
            transition={{ duration: 0.55, ease: EASE_EXPO }}
          >
            <OxideLogo className="w-full h-full drop-shadow-[0_0_12px_rgba(193,85,44,0.55)]" />
          </motion.div>

          <span className="font-mono text-lg sm:text-xl font-bold tracking-tight dir-ltr" dir="ltr">
            <span className="text-[#fbfbfb]">oxide</span>
            <span className="text-[#8f7e74]">-</span>
            <span className="text-[#ff7f41] group-hover:text-[#d9531e] transition-colors duration-200">
              tech
            </span>
          </span>
        </a>

        {/* Zone 2: Desktop Navigation Links with shared-element active underline */}
        <nav className="hidden lg:flex items-center gap-6" aria-label="Primary Navigation">
          {NAV_LINKS.map((link) => {
            const isActive = activeSection === link.id;
            return (
              <a
                key={link.href}
                href={link.href}
                className={`relative py-1.5 font-medium transition-colors duration-200 whitespace-nowrap shrink-0 ${
                  isRtl ? 'text-[13px]' : 'text-xs'
                } ${isActive ? 'text-[#ff7f41]' : 'text-[#c8bcb4] hover:text-[#fbfbfb]'}`}
                onClick={() => telemetry.track(`nav_${link.labelKey}`, 'navigation')}
              >
                {t(link.labelKey, lang)}
                {isActive && (
                  <motion.span
                    layoutId="activeNavUnderline"
                    transition={SPRING_SNAPPY}
                    className="absolute -bottom-0.5 left-0 right-0 h-[2px] bg-gradient-to-r from-[#c1552c] to-[#ff7f41] rounded-full"
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Language Switch + Contact Shortcut + Portal Access */}
        <div className="hidden sm:flex items-center gap-2.5 shrink-0">
          <div
            className="flex items-center p-0.5 bg-[#161210] border border-[#c1552c]/30 rounded-sm"
            role="group"
            aria-label="Language Selector"
          >
            {(['fa', 'en'] as const).map((code) => {
              const selected = lang === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    if (lang !== code) {
                      setLang(code);
                      telemetry.track(`toggle_lang_${code}`, 'navigation');
                    }
                  }}
                  className={`relative px-2.5 py-1 text-xs font-semibold cursor-pointer rounded-xs transition-colors whitespace-nowrap shrink-0 ${
                    selected ? 'text-[#fbfbfb]' : 'text-[#8f7e74] hover:text-[#c8bcb4]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="langTogglePill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 bg-[#c1552c] rounded-xs -z-0"
                    />
                  )}
                  <span className="relative z-10">{code === 'fa' ? 'فا' : 'EN'}</span>
                </button>
              );
            })}
          </div>

          <PWAInstallButton lang={lang} compact />

          <a
            href="#contact"
            onClick={() => {
              telemetry.track('contact_nav_click', 'cta');
              if (onOpenContact) onOpenContact();
            }}
            title={t('NAV_GET_LICENSE', lang)}
            className="h-9 px-3 bg-[#161210] hover:bg-[#1e1815] border border-white/10 hover:border-[#c1552c]/45 text-[#c8bcb4] hover:text-[#fbfbfb] text-xs font-semibold rounded-sm flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <PhoneCall className="w-3.5 h-3.5 text-[#ff7f41]" />
            <span className="hidden xl:inline">{t('NAV_GET_LICENSE', lang)}</span>
          </a>

          <motion.button
            type="button"
            whileHover={{ y: -1.5, transition: SPRING_SNAPPY }}
            whileTap={{ scale: 0.96 }}
            onClick={handlePortalClick}
            className="btn-shimmer h-9 bg-[#c1552c] hover:bg-[#d9531e] text-[#fbfbfb] text-xs font-semibold px-4 transition-shadow duration-200 shadow-[0_6px_20px_-4px_rgba(193,85,44,0.5)] hover:shadow-[0_8px_24px_-4px_rgba(255,127,65,0.65)] cursor-pointer rounded-sm flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            {currentUser && activeRoleMeta ? (
              <>
                <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isRtl
                    ? `پنل ${activeRoleMeta.shortFa}`
                    : `${activeRoleMeta.shortEn} Portal`}
                </span>
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>{isRtl ? 'ورود به پرتال' : 'Portal Login'}</span>
              </>
            )}
          </motion.button>
        </div>

        {/* Mobile Controls */}
        <div className="flex lg:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePortalClick}
            className="sm:hidden bg-[#c1552c] hover:bg-[#d9531e] text-[#fbfbfb] text-xs font-semibold px-3 py-1.5 rounded-sm min-h-[38px] flex items-center gap-1.5 whitespace-nowrap"
          >
            {currentUser ? (
              <LayoutDashboard className="w-3.5 h-3.5" />
            ) : (
              <LogIn className="w-3.5 h-3.5" />
            )}
            <span>{currentUser ? (isRtl ? 'پرتال' : 'Portal') : isRtl ? 'ورود' : 'Login'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'fa' : 'en')}
            className="sm:hidden border border-[#c1552c]/40 text-[#ff7f41] text-xs font-semibold px-3 py-1.5 rounded-sm min-h-[38px] whitespace-nowrap"
          >
            {lang === 'fa' ? 'EN' : 'فا'}
          </button>

          <motion.button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            whileTap={{ scale: 0.92 }}
            className="text-[#c8bcb4] hover:text-white p-2 rounded-sm min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="Toggle Navigation Menu"
          >
            <AnimatePresence mode="wait" initial={false}>
              {mobileMenuOpen ? (
                <motion.span
                  key="close"
                  initial={{ rotate: -90, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={{ rotate: 90, opacity: 0 }}
                  transition={{ duration: 0.16 }}
                >
                  <X className="w-6 h-6" />
                </motion.span>
              ) : (
                <motion.span
                  key="open"
                  initial={{ rotate: 90, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={{ rotate: -90, opacity: 0 }}
                  transition={{ duration: 0.16 }}
                >
                  <Menu className="w-6 h-6" />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            key="mobile-menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE_EXPO }}
            className="lg:hidden surface-elevated border-t-0 px-6 py-5 flex flex-col gap-3.5"
          >
            {NAV_LINKS.map((link, i) => (
              <motion.a
                key={link.href}
                href={link.href}
                initial={{ opacity: 0, x: isRtl ? 14 : -14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.04, ease: EASE_EXPO }}
                onClick={() => setMobileMenuOpen(false)}
                className="text-sm font-medium text-[#c8bcb4] hover:text-[#ff7f41] py-1.5 transition-colors"
              >
                {t(link.labelKey, lang)}
              </motion.a>
            ))}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2 pt-3 border-t border-white/8">
              <button
                type="button"
                onClick={handlePortalClick}
                className="w-full bg-[#c1552c] hover:bg-[#d9531e] text-[#fbfbfb] text-sm font-semibold py-3 rounded-sm text-center shadow-[0_0_15px_rgba(193,85,44,0.45)] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {currentUser && activeRoleMeta ? (
                  <>
                    <LayoutDashboard className="w-4 h-4" />
                    <span>
                      {isRtl
                        ? `ورود به پنل ${activeRoleMeta.shortFa}`
                        : `Open ${activeRoleMeta.shortEn} Portal`}
                    </span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>{isRtl ? 'ورود به پرتال کاربری' : 'Portal Login'}</span>
                  </>
                )}
              </button>

              <a
                href="#contact"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (onOpenContact) onOpenContact();
                }}
                className="w-full bg-[#161210] hover:bg-[#1e1815] border border-[#c1552c]/35 text-[#fbfbfb] text-sm font-semibold py-3 rounded-sm text-center flex items-center justify-center gap-2 transition-colors"
              >
                <PhoneCall className="w-4 h-4 text-[#ff7f41]" />
                <span>{t('NAV_GET_LICENSE', lang)}</span>
              </a>
            </div>
            <div className="flex justify-center pt-1">
              <PWAInstallButton lang={lang} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

export default Navigation;
