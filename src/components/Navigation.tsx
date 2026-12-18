import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useScroll, useSpring } from 'motion/react';
import OxideLogo from './OxideLogo';
import { t } from '../lib/i18n';
import { Menu, X, LogIn, LayoutDashboard } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { EASE_EXPO, SPRING_SNAPPY, MagneticWrap } from './MotionPrimitives';
import type { UserAccount } from '../types/auth';
import { ROLES } from '../lib/rbac';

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
  onOpenPortal,
  currentUser,
}) => {
  const isRtl = lang === 'fa';
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeRoleMeta = currentUser ? ROLES[currentUser.role] : null;

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 24);
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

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
      { rootMargin: '-28% 0px -56% 0px', threshold: [0, 0.25, 0.5] }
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
      className={`fixed top-0 left-0 w-full z-50 transition-[background-color,border-color,backdrop-filter] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isScrolled
          ? 'bg-[#09090b]/88 backdrop-blur-2xl border-b border-white/10'
          : 'bg-gradient-to-b from-[#09090b]/85 via-[#09090b]/45 to-transparent border-b border-white/[0.04]'
      }`}
    >
      {/* Ultra-thin GPU scroll progress hairline */}
      <motion.div
        style={{
          scaleX: smoothProgress,
          transformOrigin: isRtl ? 'right center' : 'left center',
        }}
        className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-[#c1552c] via-[#ff7f41] to-[#ff9c66] pointer-events-none"
      />

      {/* Strict 3-Zone Top Bar Contract separated by gap-8 (56px mobile, 64px desktop) */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 lg:h-16 pt-safe flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#hero"
          className="flex items-center gap-2.5 group whitespace-nowrap shrink-0 min-h-[44px]"
          onClick={() => telemetry.track('logo_click', 'navigation')}
        >
          <OxideLogo className="w-7 h-7 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:rotate-90" />
          <span className="font-mono text-base font-bold tracking-tight dir-ltr" dir="ltr">
            <span className="text-[#f8f8fa] transition-colors group-hover:text-white">oxide</span>
            <span className="text-[#6f6c78]">-</span>
            <span className="text-[#ff7f41]">tech</span>
          </span>
        </a>

        {/* Zone 2: 5 Concise Single-Line Navigation Links */}
        <nav className="hidden lg:flex items-center gap-8" aria-label="Primary Navigation">
          {NAV_LINKS.map((link) => {
            const isActive = activeSection === link.id;
            return (
              <a
                key={link.href}
                href={link.href}
                className={`nav-link relative py-1.5 text-[13px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  isActive ? 'text-[#f8f8fa]' : 'text-[#9e9aa6] hover:text-[#f8f8fa]'
                }`}
                onClick={() => telemetry.track(`nav_${link.labelKey}`, 'navigation')}
              >
                {t(link.labelKey, lang)}
                {isActive && (
                  <motion.span
                    layoutId="activeNavUnderline"
                    transition={SPRING_SNAPPY}
                    className="absolute -bottom-0.5 left-0 right-0 h-[1.5px] bg-[#ff7f41]"
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Quiet Language Switch + Single Magnetic Primary Action */}
        <div className="hidden lg:flex items-center gap-5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = lang === 'fa' ? 'en' : 'fa';
              setLang(next);
              telemetry.track(`toggle_lang_${next}`, 'navigation');
            }}
            className="text-xs font-mono font-medium text-[#9e9aa6] hover:text-[#f8f8fa] transition-colors cursor-pointer whitespace-nowrap shrink-0 px-1.5 py-1"
            aria-label="Switch language"
          >
            {lang === 'fa' ? 'EN' : 'فارسی'}
          </button>

          <MagneticWrap strength={0.16}>
            <button
              type="button"
              onClick={handlePortalClick}
              className="btn-shimmer h-9 px-4 bg-[#c1552c] hover:bg-[#d9531e] text-[#f8f8fa] text-xs font-semibold rounded-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
            >
              {currentUser && activeRoleMeta ? (
                <>
                  <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isRtl ? `پنل ${activeRoleMeta.shortFa}` : `${activeRoleMeta.shortEn} Portal`}
                  </span>
                </>
              ) : (
                <>
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>{isRtl ? 'ورود به پرتال' : 'Portal Login'}</span>
                </>
              )}
            </button>
          </MagneticWrap>
        </div>

        {/* Mobile Controls (compact 56px bar, >=44px touch targets) */}
        <div className="flex lg:hidden items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'fa' : 'en')}
            className="text-xs font-mono text-[#b8b5be] hover:text-white px-2.5 min-h-[44px] min-w-[44px] inline-flex items-center justify-center cursor-pointer whitespace-nowrap"
            aria-label="Switch language"
          >
            {lang === 'fa' ? 'EN' : 'فا'}
          </button>

          <button
            type="button"
            onClick={handlePortalClick}
            className="min-h-[40px] px-3.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
          >
            {currentUser ? <LayoutDashboard className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
            <span>{currentUser ? (isRtl ? 'پرتال' : 'Portal') : isRtl ? 'ورود' : 'Login'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="text-[#b8b5be] hover:text-white w-11 h-11 -me-1 flex items-center justify-center rounded-sm cursor-pointer"
            aria-label="Toggle Navigation Menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer with Click-Outside Backdrop */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div
              key="mobile-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden fixed inset-x-0 top-14 bottom-0 bg-black/65 backdrop-blur-xs z-40"
            />
            <motion.div
              key="mobile-menu"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2, ease: EASE_EXPO }}
              className="lg:hidden relative z-50 bg-[#0d0d11]/98 backdrop-blur-2xl border-b border-white/10 px-5 pt-2 pb-5 flex flex-col"
            >
              {NAV_LINKS.map((link, idx) => (
                <motion.a
                  key={link.href}
                  href={link.href}
                  initial={{ opacity: 0, x: isRtl ? 10 : -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.03, duration: 0.2, ease: EASE_EXPO }}
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[48px] text-[15px] font-medium text-[#d4d1da] hover:text-[#f8f8fa] border-b border-white/[0.06] last:border-b-0 flex items-center justify-between active:bg-white/[0.04] px-1 rounded-sm"
                >
                  <span>{t(link.labelKey, lang)}</span>
                  <span className="font-mono text-[11px] text-[#7e7b86] tabular-nums">
                    0{idx + 1}
                  </span>
                </motion.a>
              ))}

              <div className="pt-4 mt-2 border-t border-white/[0.08] flex items-center gap-2.5">
                <a
                  href="#contact"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex-1 min-h-[44px] px-4 rounded-sm bg-white/[0.04] border border-white/10 text-xs font-medium text-[#e4e2ea] inline-flex items-center justify-center"
                >
                  {isRtl ? 'تماس مستقیم' : 'Direct Contact'}
                </a>
                <button
                  type="button"
                  onClick={handlePortalClick}
                  className="flex-1 min-h-[44px] px-4 rounded-sm bg-[#c1552c] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {currentUser ? <LayoutDashboard className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
                  <span>
                    {currentUser
                      ? isRtl
                        ? 'ورود به پرتال'
                        : 'Open Portal'
                      : isRtl
                      ? 'ورود به سامانه'
                      : 'Portal Login'}
                  </span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
};

export default Navigation;
