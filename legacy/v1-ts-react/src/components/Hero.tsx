import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import {
  motion,
  AnimatePresence,
  useScroll,
  useTransform,
} from 'motion/react';
import { t } from '../lib/i18n';
import {
  ArrowRight,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pause,
  RotateCw,
} from 'lucide-react';
import { telemetry } from '../lib/analytics';
import {
  EASE_EXPO,
  SPRING_SNAPPY,
  MagneticWrap,
  HairlineRule,
} from './MotionPrimitives';
import { DEVICE_CATALOG } from '../lib/three/deviceCatalog';

const HologramViewer = lazy(() => import('./HologramViewer'));

interface HeroProps {
  lang: 'fa' | 'en';
  activeProductIndex: number;
  setActiveProductIndex: (idx: number) => void;
  onConsultationClick?: () => void;
}

const WORD_CYCLE_MS = 3400;

const Hero: React.FC<HeroProps> = ({
  lang,
  activeProductIndex,
  setActiveProductIndex,
}) => {
  const isRtl = lang === 'fa';
  const sectionRef = useRef<HTMLElement>(null);

  const words = [
    t('Rust', lang),
    t('Silicon', lang),
    t('Safety', lang),
    t('Reliability', lang),
  ];

  const [wordIndex, setWordIndex] = useState(0);
  const [is3DHovered, setIs3DHovered] = useState(false);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });
  const stageParallaxY = useTransform(scrollYProgress, [0, 1], [0, 36]);
  const copyParallaxY = useTransform(scrollYProgress, [0, 1], [0, -14]);

  useEffect(() => {
    setWordIndex(0);
  }, [lang]);

  useEffect(() => {
    const id = setInterval(() => {
      setWordIndex((prev) => (prev + 1) % words.length);
    }, WORD_CYCLE_MS);
    return () => clearInterval(id);
  }, [words.length, lang]);

  const cleanEyebrow = t('HERO_STATUS', lang)
    .replace(/^\[|\]$/g, '')
    .replace(/\/\//g, '·')
    .trim();

  const activeDevice = DEVICE_CATALOG[activeProductIndex] || DEVICE_CATALOG[0];

  const proofMetrics = [
    {
      value: isRtl ? '+۲۳ سال' : '23+ yrs',
      label: isRtl ? 'طراحی برد و EMI/EMC صنعتی' : 'Industrial PCB & EMI/EMC Design',
    },
    {
      value: isRtl ? '۰ بایت' : '0 bytes',
      label: isRtl ? 'تخصیص هیپ در فریمورک Rust no_std' : 'Dynamic Heap Allocation in Rust no_std',
    },
    {
      value: '1500V',
      label: isRtl ? 'تست عایق Hipot و کالیبراسیون ۳۷°/۱۰۰°' : 'Hipot Isolation & 37°/100°C Calibration',
    },
  ];

  return (
    <section
      ref={sectionRef}
      id="hero"
      className="relative mb-16 sm:mb-24 lg:mb-28 pt-2 sm:pt-8 lg:pt-12 pb-4 sm:pb-6"
    >
      {/* 12-Column Asymmetric Hardware Editorial Split (items-stretch for crisp vertical balance) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        {/* Left: Editorial Proposition with Clip-Masked Kinetic Choreography */}
        <motion.div
          key={`hero-copy-${lang}`}
          style={{ y: copyParallaxY }}
          className="lg:col-span-7 flex flex-col justify-between text-start py-1"
          initial="hidden"
          animate="visible"
          variants={{
            hidden: {},
            visible: { transition: { staggerChildren: 0.08 } },
          }}
        >
          <div>
            {/* Clean Unboxed Architectural Eyebrow with Drawing Copper Rule */}
            <motion.div
              variants={{
                hidden: { opacity: 0, y: 8 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE_EXPO } },
              }}
              className="mb-4 sm:mb-6 flex items-center gap-3 text-xs font-medium text-[#ff7f41]"
            >
              <motion.span
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.6, ease: EASE_EXPO }}
                style={{ transformOrigin: isRtl ? 'right center' : 'left center' }}
                className="h-[1px] w-7 sm:w-8 bg-[#ff7f41] shrink-0"
                aria-hidden="true"
              />
              <span>{cleanEyebrow}</span>
            </motion.div>

            {/* Monumental Display H1 with Razor-Sharp Line-Mask Reveals */}
            <h1
              className={`font-display text-[clamp(2rem,8.2vw,3.75rem)] text-[#f8f8fa] mb-5 sm:mb-6 font-extrabold max-w-2xl ${
                isRtl ? 'leading-[1.32]' : 'tracking-[-0.035em] leading-[1.06]'
              }`}
            >
              <span className="block overflow-hidden py-0.5">
                <motion.span
                  className="block"
                  variants={{
                    hidden: { y: '105%', opacity: 0 },
                    visible: {
                      y: '0%',
                      opacity: 1,
                      transition: { duration: 0.62, ease: EASE_EXPO },
                    },
                  }}
                >
                  {t('HERO_TITLE_H1', lang)}
                </motion.span>
              </span>
              <span className="block overflow-hidden py-0.5 mt-0.5">
                <motion.span
                  className="block text-[#ff7f41]"
                  variants={{
                    hidden: { y: '105%', opacity: 0 },
                    visible: {
                      y: '0%',
                      opacity: 1,
                      transition: { duration: 0.68, delay: 0.06, ease: EASE_EXPO },
                    },
                  }}
                >
                  {t('HERO_TITLE_H1_CONT', lang)}
                </motion.span>
              </span>
            </h1>

            {/* Crisp Clip-Masked Capability Line + Active Cycle Indicator */}
            <motion.div
              variants={{
                hidden: { opacity: 0, y: 10 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_EXPO } },
              }}
              className="mb-5 sm:mb-7 flex items-center gap-3.5"
            >
              <span className="font-mono text-[11px] text-[#7e7b86] tabular-nums shrink-0">
                0{(wordIndex % words.length) + 1} / 0{words.length}
              </span>
              <span className="h-[1px] w-6 bg-white/15 shrink-0" aria-hidden="true" />
              <div className="relative overflow-hidden h-8 flex items-center">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={`${lang}-${wordIndex}`}
                    initial={{ y: 24, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -24, opacity: 0 }}
                    transition={{ duration: 0.36, ease: EASE_EXPO }}
                    className={`block text-base sm:text-xl font-bold text-copper-kinetic ${
                      isRtl ? 'font-display' : 'font-mono tracking-tight'
                    }`}
                  >
                    {words[wordIndex % words.length]}
                  </motion.span>
                </AnimatePresence>
              </div>
            </motion.div>

            {/* Concrete Engineering Value Proposition */}
            <motion.p
              variants={{
                hidden: { opacity: 0, y: 12 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.48, ease: EASE_EXPO } },
              }}
              className={`text-[14.5px] sm:text-base text-[#b8b5be] mb-7 sm:mb-9 max-w-xl font-normal ${
                isRtl ? 'leading-[1.95]' : 'leading-relaxed'
              }`}
            >
              {t('HERO_SUBTEXT', lang)}
            </motion.p>

            {/* Single Magnetic Primary CTA + Quiet Secondary Text Action */}
            <motion.div
              variants={{
                hidden: { opacity: 0, y: 12 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.48, ease: EASE_EXPO } },
              }}
              className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3.5 sm:gap-6 mb-9 sm:mb-12"
            >
              <MagneticWrap strength={0.18} className="w-full sm:w-auto">
                <a
                  href="#tech"
                  onClick={() => telemetry.track('explore_architecture_hero', 'cta')}
                  className="btn-shimmer w-full sm:w-auto min-h-[48px] px-7 bg-[#c1552c] hover:bg-[#d9531e] text-[#f8f8fa] text-sm font-semibold rounded-sm inline-flex items-center justify-center gap-3 group whitespace-nowrap shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_32px_-12px_rgba(193,85,44,0.65)]"
                >
                  <span>{t('HERO_CTA_PRIMARY', lang)}</span>
                  {isRtl ? (
                    <ArrowLeft className="w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-x-1" />
                  ) : (
                    <ArrowRight className="w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1" />
                  )}
                </a>
              </MagneticWrap>

              <a
                href="#contact"
                onClick={() => telemetry.track('contact_hero_click', 'cta')}
                className="nav-link min-h-[44px] inline-flex items-center justify-center sm:justify-start py-2 text-sm font-semibold text-[#d4d1da] hover:text-[#f8f8fa] whitespace-nowrap shrink-0 border border-white/10 sm:border-0 rounded-sm sm:rounded-none"
              >
                {t('HERO_CTA_SECONDARY', lang)}
              </a>
            </motion.div>
          </div>

          {/* Grounded Quantitative Proof Ledger (Hairline-Divided, Zero Cards-Within-Cards) */}
          <motion.div
            variants={{
              hidden: { opacity: 0, y: 14 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.52, ease: EASE_EXPO } },
            }}
            className="pt-5 sm:pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rtl:sm:divide-x-reverse"
          >
            {proofMetrics.map((m, idx) => (
              <div
                key={idx}
                className={`${
                  idx === 0
                    ? 'pb-4 sm:pb-0 sm:pe-6'
                    : idx === 1
                    ? 'py-4 sm:py-0 sm:px-6'
                    : 'pt-4 sm:pt-0 sm:ps-6'
                } space-y-1`}
              >
                <div className="font-mono text-xl sm:text-2xl font-bold text-[#f8f8fa] tabular-nums tracking-tight">
                  {m.value}
                </div>
                <div className="text-xs text-[#9e9aa6] leading-snug">{m.label}</div>
              </div>
            ))}
          </motion.div>
        </motion.div>

        {/* Right: Machined Anodized 3D Hardware Studio Viewport */}
        <motion.div
          style={{ y: stageParallaxY }}
          className="lg:col-span-5 flex flex-col"
          initial={{ opacity: 0, y: 20, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.65, delay: 0.12, ease: EASE_EXPO }}
          onMouseEnter={() => setIs3DHovered(true)}
          onMouseLeave={() => setIs3DHovered(false)}
        >
          <div className="studio-frame flex-1 min-h-[370px] sm:min-h-[470px] lg:min-h-[540px] rounded-sm flex flex-col overflow-hidden relative">
            {/* Subtle Machined Top Header with Live Active Hardware Readout */}
            <div className="px-3.5 sm:px-4 py-2 sm:py-2.5 border-b border-white/[0.08] bg-[#0b0b0e]/90 flex items-center justify-between gap-2 text-[11px] font-mono text-[#9e9aa6]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[#ff7f41] font-semibold shrink-0 tabular-nums">
                  {activeDevice.code}
                </span>
                <span className="text-white/20 shrink-0" aria-hidden="true">
                  /
                </span>
                <span className="truncate text-[#d4d1da]">
                  {isRtl ? activeDevice.nameFa : activeDevice.nameEn}
                </span>
              </div>

              <div className="inline-flex items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-1 text-[10px] text-[#7e7b86]">
                  {is3DHovered ? (
                    <>
                      <Pause className="w-3 h-3 text-[#ff7f41]" />
                      <span className="hidden sm:inline">{isRtl ? 'متوقف' : 'Paused'}</span>
                    </>
                  ) : (
                    <>
                      <RotateCw className="w-3 h-3 text-[#ff7f41] animate-spin-slow" />
                      <span className="hidden sm:inline">{isRtl ? 'چرخش' : 'Orbit'}</span>
                    </>
                  )}
                </span>
                <div className="inline-flex items-center border border-white/10 rounded-xs overflow-hidden">
                  <button
                    type="button"
                    aria-label={isRtl ? 'دستگاه قبلی' : 'Previous device'}
                    onClick={() => {
                      const prev =
                        (activeProductIndex - 1 + DEVICE_CATALOG.length) %
                        DEVICE_CATALOG.length;
                      setActiveProductIndex(prev);
                      telemetry.track(`hero_stage_prev_${prev}`, '3d_interaction');
                    }}
                    className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center text-[#b8b5be] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
                  >
                    {isRtl ? <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-label={isRtl ? 'دستگاه بعدی' : 'Next device'}
                    onClick={() => {
                      const next = (activeProductIndex + 1) % DEVICE_CATALOG.length;
                      setActiveProductIndex(next);
                      telemetry.track(`hero_stage_next_${next}`, '3d_interaction');
                    }}
                    className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center border-s border-white/10 text-[#b8b5be] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
                  >
                    {isRtl ? <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {/* 3D PBR Studio Canvas with Subtle Ambient Copper Rim Backdrop */}
            <div className="flex-1 relative min-h-[250px] sm:min-h-[350px] bg-[radial-gradient(ellipse_at_50%_58%,rgba(255,127,65,0.085),rgba(13,13,16,0.2)_58%,transparent_80%)]">
              {/* Delicate 7px corner drafting marks */}
              <span aria-hidden="true" className="pointer-events-none absolute top-3 start-3 w-2 h-2 border-t border-s border-white/20 z-10" />
              <span aria-hidden="true" className="pointer-events-none absolute top-3 end-3 w-2 h-2 border-t border-e border-white/20 z-10" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-3 start-3 w-2 h-2 border-b border-s border-white/20 z-10" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-3 end-3 w-2 h-2 border-b border-e border-white/20 z-10" />

              <div className="absolute inset-0">
                <Suspense
                  fallback={
                    <div className="w-full h-full flex items-center justify-center bg-[#0d0d11] text-[11px] font-mono text-[#7e7b86]">
                      {isRtl ? 'بارگذاری موتور سه‌بعدی...' : 'Initializing 3D PBR Stage...'}
                    </div>
                  }
                >
                  <HologramViewer
                    activeProductIndex={activeProductIndex}
                    isPaused={is3DHovered}
                    lang={lang}
                  />
                </Suspense>
              </div>
            </div>

            {/* 10-Device Interactive Hardware Selector: Horizontal Snap Rail on Mobile, 5-Col Matrix on Tablet+ */}
            <div className="p-2 border-t border-white/[0.08] bg-[#0a0a0d] flex overflow-x-auto snap-x snap-mandatory no-scrollbar sm:grid sm:grid-cols-5 gap-1.5 sm:gap-1">
              {DEVICE_CATALOG.map((mod) => {
                const active = activeProductIndex === mod.index;
                return (
                  <button
                    key={mod.code}
                    type="button"
                    title={isRtl ? mod.nameFa : mod.nameEn}
                    onClick={() => {
                      setActiveProductIndex(mod.index);
                      telemetry.track(`hero_stage_select_${mod.code}`, '3d_interaction');
                    }}
                    className={`relative shrink-0 snap-start min-h-[38px] sm:min-h-0 py-1.5 px-3 sm:px-2 rounded-xs text-[11px] sm:text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap truncate text-start ${
                      active ? 'text-[#f8f8fa]' : 'text-[#7e7b86] hover:text-[#d4d1da]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="heroStageModuleActive"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 bg-[#1a1a20] border border-[#ff7f41]/50 rounded-xs"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5 max-w-full">
                      <span className="font-mono text-[9.5px] sm:text-[9px] text-[#ff7f41] shrink-0 tabular-nums">
                        {mod.code}
                      </span>
                      <span className="truncate">{isRtl ? mod.shortFa : mod.shortEn}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Editorial CEO Statement Spread with Animated Drafting Hairline */}
      <div className="mt-10 sm:mt-14">
        <HairlineRule lang={lang} accent className="mb-6 sm:mb-7" />
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.48, ease: EASE_EXPO }}
          className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3 sm:gap-4 text-start"
        >
          <p
            className={`text-sm sm:text-base text-[#e4e2ea] max-w-3xl font-medium ${
              isRtl ? 'leading-[1.95]' : 'leading-relaxed'
            }`}
          >
            “{t('HERO_QUOTE_CEO', lang)}”
          </p>
          <span className="text-xs font-medium text-[#ff7f41] whitespace-nowrap shrink-0">
            — {t('HERO_QUOTE_CEO_AUTHOR', lang)}
          </span>
        </motion.div>
      </div>
    </section>
  );
};

export default Hero;
