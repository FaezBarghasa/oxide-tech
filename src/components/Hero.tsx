import React, { useState, useEffect, useRef } from 'react';
import HologramViewer from './HologramViewer';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useSpring,
  useTransform,
  useScroll,
} from 'motion/react';
import { t } from '../lib/i18n';
import { Cpu, Activity, ArrowRight, ArrowLeft, MessageSquareQuote, Pause, RotateCw } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';

interface HeroProps {
  lang: 'fa' | 'en';
  activeProductIndex: number;
  setActiveProductIndex: (idx: number) => void;
  onConsultationClick?: () => void;
}

const staggerContainer = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.09, delayChildren: 0.06 } },
};

const fadeInUp = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE_EXPO } },
};

const TELEMETRY_CYCLES = {
  yolo: ['12ms', '9ms', '14ms', '11ms'],
  dma: ['OK', 'SYNC', 'BURST', 'OK'],
  mqtt: ['100%', '98.4%', '100%', '99.7%'],
};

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
  const [telIdx, setTelIdx] = useState(0);

  // Smooth scroll parallax on the 3D telemetry stage
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });
  const stageParallaxY = useTransform(scrollYProgress, [0, 1], [0, 56]);

  // Tactile 3D pointer tilt on hologram container
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const tiltX = useSpring(useTransform(pointerY, [-0.5, 0.5], [5, -5]), { stiffness: 220, damping: 24 });
  const tiltY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-6, 6]), { stiffness: 220, damping: 24 });

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerX.set((e.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handleStageMouseLeave = () => {
    setIs3DHovered(false);
    pointerX.set(0);
    pointerY.set(0);
  };

  // Smooth kinetic word rotation (never breaks Farsi cursive ligatures!)
  useEffect(() => {
    setWordIndex(0);
  }, [lang]);

  useEffect(() => {
    const id = setInterval(() => {
      setWordIndex((prev) => (prev + 1) % words.length);
    }, WORD_CYCLE_MS);
    return () => clearInterval(id);
  }, [words.length, lang]);

  // Live telemetry cycling
  useEffect(() => {
    const id = setInterval(() => setTelIdx((i) => (i + 1) % TELEMETRY_CYCLES.yolo.length), 2600);
    return () => clearInterval(id);
  }, []);

  const cleanStatus = t('HERO_STATUS', lang).replace(/^\[|\]$/g, '').replace(/\/\//g, '·').trim();

  return (
    <section
      ref={sectionRef}
      id="hero"
      className="min-h-[85vh] flex flex-col justify-center relative mb-28 pt-20 lg:pt-16 pb-12"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        {/* Pitch & Technical Copy */}
        <motion.div
          key={`hero-copy-${lang}`}
          className="lg:col-span-7 z-10 flex flex-col items-start text-start"
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
        >
          {/* Architectural Eyebrow (Clean unboxed metadata) */}
          <motion.div
            variants={fadeInUp}
            className={`mb-5 flex items-center gap-2.5 text-xs text-[#ff7f41] font-medium ${
              isRtl ? 'font-sans' : 'font-mono tracking-[0.12em] uppercase'
            }`}
          >
            <span className="h-[1.5px] w-6 bg-[#ff7f41] inline-block shrink-0" />
            <span>{cleanStatus}</span>
          </motion.div>

          {/* Main H1 — Masked Split-Line Kinetic Reveal */}
          <h1
            className={`font-display text-3xl sm:text-4xl md:text-5xl lg:text-[3.35rem] text-[#fbfbfb] mb-6 font-extrabold ${
              isRtl ? 'leading-[1.36]' : 'tracking-tight leading-[1.12]'
            }`}
          >
            <span className="block overflow-hidden py-0.5">
              <motion.span
                className="block"
                initial={{ y: '100%', opacity: 0 }}
                animate={{ y: '0%', opacity: 1 }}
                transition={{ duration: 0.65, ease: EASE_EXPO }}
              >
                {t('HERO_TITLE_H1', lang)}
              </motion.span>
            </span>

            <span className="block overflow-hidden py-0.5">
              <motion.span
                className="block text-[#ff7f41]"
                initial={{ y: '100%', opacity: 0 }}
                animate={{ y: '0%', opacity: 1 }}
                transition={{ duration: 0.65, delay: 0.1, ease: EASE_EXPO }}
              >
                {t('HERO_TITLE_H1_CONT', lang)}
              </motion.span>
            </span>

            {/* Kinetic Capability Morph Slot (Farsi-ligature safe!) */}
            <motion.div
              variants={fadeInUp}
              className="mt-4 inline-flex flex-col items-start min-h-[2.6rem] sm:min-h-[3.1rem]"
            >
              <div className="relative overflow-hidden py-1">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={`${lang}-${wordIndex}`}
                    initial={{ y: 22, opacity: 0, filter: 'blur(6px)' }}
                    animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
                    exit={{ y: -22, opacity: 0, filter: 'blur(6px)' }}
                    transition={{ duration: 0.45, ease: EASE_EXPO }}
                    className={`block text-xl sm:text-2xl md:text-3xl font-bold text-copper-kinetic ${
                      isRtl ? 'font-display' : 'font-mono tracking-tight'
                    }`}
                  >
                    {words[wordIndex % words.length]}
                  </motion.span>
                </AnimatePresence>
              </div>
              {/* Animated Cycle Timing Hairline */}
              <div className="w-44 h-[1.5px] bg-white/10 rounded-full overflow-hidden mt-1">
                <motion.div
                  key={`bar-${lang}-${wordIndex}`}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: WORD_CYCLE_MS / 1000, ease: 'linear' }}
                  style={{ transformOrigin: isRtl ? 'right center' : 'left center' }}
                  className="h-full w-full bg-gradient-to-r from-[#c1552c] via-[#ff7f41] to-[#eab308]"
                />
              </div>
            </motion.div>
          </h1>

          {/* Sub-text — Optical weight 400 for crisp dark-mode Farsi legibility */}
          <motion.p
            variants={fadeInUp}
            className={`text-sm sm:text-base text-[#c8bcb4] mb-8 max-w-2xl font-normal ${
              isRtl ? 'leading-[1.95]' : 'leading-relaxed'
            }`}
          >
            {t('HERO_SUBTEXT', lang)}
          </motion.p>

          {/* CEO Quote Panel (Clean full-hairline elevated surface, no thick left bar) */}
          <motion.div
            variants={fadeInUp}
            whileHover={{ y: -2, transition: SPRING_SNAPPY }}
            className="mb-8 p-5 rounded-sm surface-elevated max-w-2xl text-start relative group"
          >
            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-sm bg-[#c1552c]/12 text-[#ff7f41] shrink-0 mt-0.5">
                <MessageSquareQuote className="w-4 h-4" />
              </div>
              <div>
                <p
                  className={`text-xs sm:text-sm text-[#fbfbfb] font-medium mb-2 ${
                    isRtl ? 'leading-[1.9] not-italic' : 'italic leading-relaxed'
                  }`}
                >
                  {t('HERO_QUOTE_CEO', lang)}
                </p>
                <div className="text-xs text-[#ff7f41] font-semibold">
                  — {t('HERO_QUOTE_CEO_AUTHOR', lang)}
                </div>
              </div>
            </div>
          </motion.div>

          {/* Action CTAs */}
          <motion.div variants={fadeInUp} className="flex flex-wrap gap-4 items-center w-full sm:w-auto">
            <motion.a
              href="#tech"
              onClick={() => telemetry.track('explore_architecture_hero', 'cta')}
              whileHover={{ y: -2, transition: SPRING_SNAPPY }}
              whileTap={{ scale: 0.97 }}
              className="btn-shimmer w-full sm:w-auto bg-[#c1552c] hover:bg-[#d9531e] text-[#fbfbfb] px-7 py-3.5 text-xs sm:text-sm font-semibold hover:shadow-[0_10px_28px_-6px_rgba(255,127,65,0.55)] transition-shadow duration-200 rounded-sm flex items-center justify-center gap-2.5 group whitespace-nowrap shrink-0"
            >
              <span>{t('HERO_CTA_PRIMARY', lang)}</span>
              {isRtl ? (
                <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform duration-200" />
              ) : (
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-200" />
              )}
            </motion.a>

            <motion.a
              href="#contact"
              onClick={() => telemetry.track('contact_hero_click', 'cta')}
              whileHover={{ y: -2, transition: SPRING_SNAPPY }}
              whileTap={{ scale: 0.97 }}
              className="w-full sm:w-auto border border-[#c1552c]/50 hover:border-[#ff7f41] text-[#ff7f41] hover:text-[#fbfbfb] hover:bg-[#c1552c]/15 px-7 py-3.5 text-xs sm:text-sm font-semibold transition-colors duration-200 rounded-sm text-center whitespace-nowrap shrink-0"
            >
              {t('HERO_CTA_SECONDARY', lang)}
            </motion.a>
          </motion.div>
        </motion.div>

        {/* Right 3D Interactive Telemetry Model */}
        <motion.div
          style={{ y: stageParallaxY, perspective: 1100 }}
          className="lg:col-span-5 relative flex flex-col items-center justify-center min-h-[460px]"
          initial={{ opacity: 0, scale: 0.94, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.16, ease: EASE_EXPO }}
          onMouseEnter={() => setIs3DHovered(true)}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={handleStageMouseLeave}
        >
          {/* Ambient Copper Halo */}
          <motion.div
            animate={{ opacity: is3DHovered ? 0.24 : 0.14, scale: is3DHovered ? 1.05 : 1 }}
            transition={{ duration: 0.5, ease: EASE_EXPO }}
            className="absolute inset-0 bg-[#c1552c] blur-[95px] rounded-full pointer-events-none"
          />

          {/* Live Telemetry Readout — YOLO inference */}
          <div className="absolute -top-4 right-2 sm:right-4 z-20 surface-elevated px-3 py-2 rounded-sm flex items-center gap-2 dir-ltr" dir="ltr">
            <span className="w-1.5 h-1.5 rounded-full bg-[#eab308]" />
            <span className="font-mono text-[10px] text-[#8f7e74]">YOLO:</span>
            <div className="overflow-hidden h-4 flex items-center min-w-[34px]">
              <AnimatePresence mode="wait">
                <motion.span
                  key={`yolo-${telIdx}`}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -10, opacity: 0 }}
                  transition={{ duration: 0.26, ease: EASE_EXPO }}
                  className="font-mono text-[10px] text-[#eab308] font-bold tabular-nums"
                >
                  {TELEMETRY_CYCLES.yolo[telIdx]}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>

          {/* Live Telemetry Readout — DMA */}
          <div className="absolute top-1/3 -left-3 sm:-left-5 z-20 surface-elevated px-3 py-2 rounded-sm flex items-center gap-2 dir-ltr" dir="ltr">
            <Cpu className="w-3.5 h-3.5 text-[#ff7f41]" />
            <span className="font-mono text-[10px] text-[#8f7e74]">DMA:</span>
            <div className="overflow-hidden h-4 flex items-center min-w-[36px]">
              <AnimatePresence mode="wait">
                <motion.span
                  key={`dma-${telIdx}`}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -10, opacity: 0 }}
                  transition={{ duration: 0.26, ease: EASE_EXPO }}
                  className="font-mono text-[10px] text-[#ff7f41] font-bold tabular-nums"
                >
                  {TELEMETRY_CYCLES.dma[telIdx]}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>

          {/* Live Telemetry Readout — MQTT Heap */}
          <div className="absolute -bottom-4 left-4 z-20 surface-elevated px-3 py-2 rounded-sm flex items-center gap-2 dir-ltr" dir="ltr">
            <Activity className="w-3.5 h-3.5 text-[#c1552c]" />
            <span className="font-mono text-[10px] text-[#8f7e74]">HEAP_FREE:</span>
            <div className="overflow-hidden h-4 flex items-center min-w-[38px]">
              <AnimatePresence mode="wait">
                <motion.span
                  key={`mqtt-${telIdx}`}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -10, opacity: 0 }}
                  transition={{ duration: 0.26, ease: EASE_EXPO }}
                  className="font-mono text-[10px] text-[#fbfbfb] font-bold tabular-nums"
                >
                  {TELEMETRY_CYCLES.mqtt[telIdx]}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>

          {/* Core Hologram 3D Canvas with spring tilt */}
          <motion.div
            style={{ rotateX: tiltX, rotateY: tiltY, transformStyle: 'preserve-3d' }}
            className="relative z-10 w-full h-[440px] flex items-center justify-center rounded-xl bg-[#14110f]/70 border border-[#ff7f41]/18 backdrop-blur-sm p-3 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]"
          >
            <HologramViewer
              activeProductIndex={activeProductIndex}
              isPaused={is3DHovered}
              lang={lang}
            />

            {/* Viewport Rotation Indicator */}
            <div className="absolute bottom-5 right-5 text-[10px] font-mono text-[#8f7e74] bg-[#0b0908]/90 px-2.5 py-1 rounded border border-white/8 flex items-center gap-1.5 pointer-events-none z-30">
              {is3DHovered ? (
                <>
                  <Pause className="w-3 h-3 text-[#ff7f41]" />
                  <span>{isRtl ? 'متوقف' : 'PAUSED'}</span>
                </>
              ) : (
                <>
                  <RotateCw className="w-3 h-3 text-[#ff7f41] animate-spin-slow" />
                  <span>{isRtl ? 'چرخش خودکار' : 'AUTO-ROTATE'}</span>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
};

export default Hero;
