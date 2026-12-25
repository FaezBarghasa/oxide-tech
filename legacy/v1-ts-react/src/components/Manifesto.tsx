import React from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import {
  SpotlightCard,
  SectionHeading,
  HairlineRule,
  ScrollParallaxFrame,
  EASE_EXPO,
} from './MotionPrimitives';
import siliconMacroImg from '../assets/images/index_manifesto_silicon_1797423891823.webp';

interface ManifestoProps {
  lang: 'fa' | 'en';
}

const Manifesto: React.FC<ManifestoProps> = ({ lang }) => {
  const isRtl = lang === 'fa';

  const pillars = [
    {
      numFa: '۰۱',
      numEn: '01',
      title: t('MAN_P1_TITLE', lang),
      sub: t('MAN_P1_SUB', lang),
      desc: t('MAN_P1_DESC', lang),
      featured: true,
    },
    {
      numFa: '۰۲',
      numEn: '02',
      title: t('MAN_P2_TITLE', lang),
      sub: t('MAN_P2_SUB', lang),
      desc: t('MAN_P2_DESC', lang),
      featured: true,
    },
    {
      numFa: '۰۳',
      numEn: '03',
      title: t('MAN_P3_TITLE', lang),
      sub: t('MAN_P3_SUB', lang),
      desc: t('MAN_P3_DESC', lang),
      featured: false,
    },
    {
      numFa: '۰۴',
      numEn: '04',
      title: t('MAN_P4_TITLE', lang),
      sub: t('MAN_P4_SUB', lang),
      desc: t('MAN_P4_DESC', lang),
      featured: false,
    },
    {
      numFa: '۰۵',
      numEn: '05',
      title: t('MAN_P5_TITLE', lang),
      sub: t('MAN_P5_SUB', lang),
      desc: t('MAN_P5_DESC', lang),
      featured: false,
    },
    {
      numFa: '۰۶',
      numEn: '06',
      title: t('MAN_P6_TITLE', lang),
      sub: t('MAN_P6_SUB', lang),
      desc: t('MAN_P6_DESC', lang),
      featured: false,
    },
  ];

  return (
    <section id="manifesto" className="mb-20 sm:mb-28 lg:mb-36 relative scroll-mt-24">
      <SectionHeading
        chapter={isRtl ? '۰۱' : '01'}
        kicker={t('MAN_SUB', lang)}
        title={t('MAN_TITLE', lang)}
        lang={lang}
        className="mb-7 sm:mb-10"
      />

      {/* Scroll-Parallax Architectural Silicon Visual Interlude */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-60px' }}
        transition={{ duration: 0.6, ease: EASE_EXPO }}
        className="mb-6 sm:mb-8"
      >
        <ScrollParallaxFrame
          src={siliconMacroImg}
          alt={
            isRtl
              ? 'نمای ماکرو برد ۶ لایه صنعتی اکساید تک با باس‌بار مس آنودایز شده'
              : 'Macro studio photograph of Oxide Tech 6-layer matte-black industrial PCB with brushed copper busbars'
          }
          aspectClass="aspect-[4/3] sm:aspect-[16/9] md:aspect-[21/8]"
          fallbackTitle="6-Layer STM32 Industrial Substrate"
        >
          <div className="h-full flex flex-col justify-end p-4 sm:p-8 text-start">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3 border-t border-white/15 pt-3.5 sm:pt-4">
              <div>
                <div className="text-xs font-medium text-[#ff7f41] mb-1">
                  {isRtl ? 'طراحی سخت‌افزار و فریمورک' : 'Hardware & Firmware Co-Design'}
                </div>
                <div className="font-display text-sm sm:text-xl font-bold text-[#f8f8fa] max-w-xl leading-snug">
                  {isRtl
                    ? 'طراحی شماتیک و بردهای چندلایه در Altium همگام با فریمورک no_std در Rust'
                    : 'Altium multi-layer PCB architecture engineered alongside deterministic no_std Rust firmware'}
                </div>
              </div>
              <div
                className="font-mono text-[10.5px] sm:text-[11px] text-[#d4d1da] whitespace-nowrap shrink-0 dir-ltr"
                dir="ltr"
              >
                Altium PCB · Rust no_std · EMI/EMC
              </div>
            </div>
          </div>
        </ScrollParallaxFrame>
      </motion.div>

      {/* Shared 1px Hairline Architectural Bento Matrix (Zero Doubled Borders) */}
      <div className="index-hairline-matrix rounded-sm overflow-hidden grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-[1px] mb-9 sm:mb-12">
        {pillars.map((p, i) => (
          <SpotlightCard
            key={p.numEn}
            className={`index-matrix-cell text-start flex flex-col justify-between ${
              p.featured ? 'lg:col-span-6 p-5 sm:p-9' : 'lg:col-span-3 p-5 sm:p-7'
            }`}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ duration: 0.46, delay: i * 0.045, ease: EASE_EXPO }}
            hoverLift={0}
          >
            <div>
              {/* Clean Editorial Index + Unboxed Technical Spec */}
              <div className="flex items-baseline justify-between gap-3 mb-6">
                <span className="font-mono text-sm font-semibold text-[#ff7f41] tabular-nums">
                  {isRtl ? `${p.numFa}.` : `${p.numEn}.`}
                </span>
                <span className="font-mono text-[11px] text-[#7e7b86] truncate dir-ltr" dir="ltr">
                  {p.sub}
                </span>
              </div>

              <h3
                className={`font-display font-bold text-[#f8f8fa] mb-3.5 ${
                  p.featured ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                } ${isRtl ? 'leading-[1.45]' : 'tracking-tight leading-snug'}`}
              >
                {p.title}
              </h3>

              <p
                className={`text-xs sm:text-[13.5px] text-[#b8b5be] font-normal ${
                  isRtl ? 'leading-[1.95]' : 'leading-relaxed'
                }`}
              >
                {p.desc}
              </p>
            </div>
          </SpotlightCard>
        ))}
      </div>

      {/* Quiet Editorial CTO Statement */}
      <HairlineRule lang={lang} className="mb-7" />
      <motion.div
        className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4 text-start"
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-40px' }}
        transition={{ duration: 0.45, ease: EASE_EXPO }}
      >
        <p
          className={`text-sm sm:text-base text-[#e4e2ea] max-w-3xl font-medium ${
            isRtl ? 'leading-[1.92]' : 'leading-relaxed'
          }`}
        >
          “{t('MAN_QUOTE_CTO', lang)}”
        </p>
        <span className="text-xs font-medium text-[#ff7f41] whitespace-nowrap shrink-0">
          — {t('MAN_QUOTE_CTO_AUTHOR', lang)}
        </span>
      </motion.div>
    </section>
  );
};

export default Manifesto;
