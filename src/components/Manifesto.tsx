import React from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import { SpotlightCard, SectionHeading, EASE_EXPO } from './MotionPrimitives';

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
    <section id="manifesto" className="mb-32 relative scroll-mt-24">
      <SectionHeading
        kicker={t('MAN_SUB', lang)}
        title={t('MAN_TITLE', lang)}
        lang={lang}
      />

      {/* Asymmetric Architectural Bento Grid (2 Marquee 6-col Pillars + 4 Structured 3-col Pillars) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 mb-10">
        {pillars.map((p, i) => (
          <SpotlightCard
            key={p.numEn}
            className={`surface-card rounded-sm text-start flex flex-col justify-between ${
              p.featured ? 'lg:col-span-6 p-7 sm:p-8' : 'lg:col-span-3 p-6'
            }`}
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ duration: 0.42, delay: i * 0.04, ease: EASE_EXPO }}
            hoverLift={-2}
          >
            <div>
              {/* Clean Editorial Index + Unboxed Technical Spec */}
              <div className="flex items-baseline justify-between gap-3 mb-5">
                <span className="font-mono text-xs font-semibold text-[#ff7f41] tabular-nums">
                  {isRtl ? `${p.numFa}.` : `${p.numEn}.`}
                </span>
                <span className="font-mono text-[11px] text-[#7e7b86] truncate dir-ltr" dir="ltr">
                  {p.sub}
                </span>
              </div>

              <h3
                className={`font-display font-bold text-[#f8f8fa] mb-3 ${
                  p.featured ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                } ${isRtl ? 'leading-[1.45]' : 'tracking-tight leading-snug'}`}
              >
                {p.title}
              </h3>

              <p
                className={`text-xs sm:text-[13.5px] text-[#b8b5be] font-normal ${
                  isRtl ? 'leading-[1.92]' : 'leading-relaxed'
                }`}
              >
                {p.desc}
              </p>
            </div>
          </SpotlightCard>
        ))}
      </div>

      {/* Quiet Editorial CTO Statement */}
      <motion.div
        className="pt-6 border-t border-white/8 flex flex-col sm:flex-row sm:items-baseline justify-between gap-3 text-start"
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-40px' }}
        transition={{ duration: 0.4, ease: EASE_EXPO }}
      >
        <p
          className={`text-sm sm:text-[15px] text-[#d4d1da] max-w-3xl font-medium ${
            isRtl ? 'leading-[1.9]' : 'leading-relaxed'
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
