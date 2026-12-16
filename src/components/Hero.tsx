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
import { EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';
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
  const stageParallaxY = useTransform(scrollYProgress, [0, 1], [0, 32]);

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
      className="relative mb-28 pt-10 lg:pt-14 pb-6"
    >
      {/* 12-Column Asymmetric Hardware Split (items-stretch for crisp vertical balance) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
        {/* Left: Editorial Proposition */}
        <motion.div
          key={`hero-copy-${lang}`}
          className="lg:col-span-7 flex flex-col justify-between text-start py-2"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_EXPO }}
        >
          <div>
            {/* Clean Unboxed Architectural Eyebrow */}
            <div className="mb-5 text-xs font-medium text-[#ff7f41]">
              {cleanEyebrow}
            </div>

            {/* Display H1 with Balanced Containment & Masked Kinetic Capability */}
            <h1
              className={`font-display text-[clamp(2.15rem,3.8vw,3.45rem)] text-[#f8f8fa] mb-5 font-extrabold max-w-2xl ${
                isRtl ? 'leading-[1.34]' : 'tracking-[-0.03em] leading-[1.1]'
              }`}
            >
              <span className="block">{t('HERO_TITLE_H1', lang)}</span>
              <span className="block text-[#ff7f41] mt-1">{t('HERO_TITLE_H1_CONT', lang)}</span>
            </h1>

            {/* Crisp Clip-Masked Capability Line (zero blur smudge) */}
            <div className="mb-6 flex items-center gap-3">
              <span className="h-[1px] w-7 bg-[#c1552c] shrink-0" aria-hidden="true" />
              <div className="relative overflow-hidden h-8 flex items-center">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={`${lang}-${wordIndex}`}
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -20, opacity: 0 }}
                    transition={{ duration: 0.32, ease: EASE_EXPO }}
                    className={`block text-lg sm:text-xl font-bold text-copper-kinetic ${
                      isRtl ? 'font-display' : 'font-mono tracking-tight'
                    }`}
                  >
                    {words[wordIndex % words.length]}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>

            {/* Concrete Subtext */}
            <p
              className={`text-[15px] sm:text-base text-[#b8b5be] mb-8 max-w-xl font-normal ${
                isRtl ? 'leading-[1.95]' : 'leading-relaxed'
              }`}
            >
              {t('HERO_SUBTEXT', lang)}
            </p>

            {/* Primary CTA + Quiet Secondary Text Action */}
            <div className="flex flex-wrap items-center gap-5 mb-10">
              <a
                href="#tech"
                onClick={() => telemetry.track('explore_architecture_hero', 'cta')}
                className="btn-shimmer h-11 px-6 bg-[#c1552c] hover:bg-[#d9531e] text-[#f8f8fa] text-xs sm:text-sm font-semibold rounded-sm inline-flex items-center justify-center gap-2.5 group whitespace-nowrap shrink-0"
              >
                <span>{t('HERO_CTA_PRIMARY', lang)}</span>
                {isRtl ? (
                  <ArrowLeft className="w-4 h-4 transition-transform duration-150 group-hover:-translate-x-0.5" />
                ) : (
                  <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                )}
              </a>

              <a
                href="#contact"
                onClick={() => telemetry.track('contact_hero_click', 'cta')}
                className="nav-link py-2 text-xs sm:text-sm font-semibold text-[#d4d1da] hover:text-[#f8f8fa] whitespace-nowrap shrink-0"
              >
                {t('HERO_CTA_SECONDARY', lang)}
              </a>
            </div>
          </div>

          {/* Grounded Quantitative Proof Strip (Adjacent to Proposition) */}
          <div className="pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-5">
            {proofMetrics.map((m, idx) => (
              <div key={idx} className="space-y-1">
                <div className="font-mono text-lg sm:text-xl font-bold text-[#f8f8fa] tabular-nums">
                  {m.value}
                </div>
                <div className="text-xs text-[#9e9aa6] leading-snug">{m.label}</div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Right: Single Precision-Framed 3D Hardware Viewport (Zero Fake Telemetry Cards) */}
        <motion.div
          style={{ y: stageParallaxY }}
          className="lg:col-span-5 flex flex-col"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.08, ease: EASE_EXPO }}
          onMouseEnter={() => setIs3DHovered(true)}
          onMouseLeave={() => setIs3DHovered(false)}
        >
          <div className="flex-1 min-h-[460px] lg:min-h-[520px] rounded-sm bg-[#111114] border border-white/10 flex flex-col overflow-hidden relative">
            {/* Subtle Viewport Top Bar with Prev/Next Controls */}
            <div className="px-3.5 py-2 border-b border-white/8 flex items-center justify-between gap-2 text-[11px] font-mono text-[#7e7b86]">
              <span className="truncate">
                {isRtl ? 'استودیوی سه‌بعدی سخت‌افزار (۱۰ مدل)' : '3D Hardware Studio · 10 Devices'}
              </span>
              <div className="inline-flex items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-1">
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
                    className="p-1 text-[#b8b5be] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
                  >
                    {isRtl ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-label={isRtl ? 'دستگاه بعدی' : 'Next device'}
                    onClick={() => {
                      const next = (activeProductIndex + 1) % DEVICE_CATALOG.length;
                      setActiveProductIndex(next);
                      telemetry.track(`hero_stage_next_${next}`, '3d_interaction');
                    }}
                    className="p-1 border-s border-white/10 text-[#b8b5be] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
                  >
                    {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {/* 3D PBR Studio Canvas (Lazy-loaded so critical UI paints instantly) */}
            <div className="flex-1 relative min-h-[340px]">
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

            {/* 10-Device Interactive Hardware Selector Matrix (Synced 1:1 with Catalog + PCB) */}
            <div className="p-2 border-t border-white/8 bg-[#0c0c0f] grid grid-cols-2 sm:grid-cols-5 gap-1">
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
                    className={`relative py-1.5 px-1.5 rounded-xs text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap truncate text-start ${
                      active ? 'text-[#f8f8fa]' : 'text-[#7e7b86] hover:text-[#d4d1da]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="heroStageModuleActive"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 bg-[#1c1c22] border border-[#ff7f41]/45 rounded-xs"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1 max-w-full">
                      <span className="font-mono text-[9px] text-[#ff7f41] shrink-0">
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

      {/* Editorial CEO Statement Strip (Single hairline, zero nested card clutter) */}
      <div className="mt-10 pt-6 border-t border-white/8 flex flex-col sm:flex-row sm:items-baseline justify-between gap-3 text-start">
        <p
          className={`text-sm sm:text-[15px] text-[#d4d1da] max-w-3xl font-medium ${
            isRtl ? 'leading-[1.9]' : 'leading-relaxed'
          }`}
        >
          “{t('HERO_QUOTE_CEO', lang)}”
        </p>
        <span className="text-xs font-medium text-[#ff7f41] whitespace-nowrap shrink-0">
          — {t('HERO_QUOTE_CEO_AUTHOR', lang)}
        </span>
      </div>
    </section>
  );
};

export default Hero;
