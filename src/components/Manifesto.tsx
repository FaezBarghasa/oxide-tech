import React from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import {
  ShieldCheck,
  Cpu,
  Network,
  Terminal,
  Layers,
  HardDrive,
  Quote,
} from 'lucide-react';
import { SpotlightCard, SectionHeading, EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';

interface ManifestoProps {
  lang: 'fa' | 'en';
}

const Manifesto: React.FC<ManifestoProps> = ({ lang }) => {
  const isRtl = lang === 'fa';

  const pillars = [
    { icon: ShieldCheck, numFa: '۰۱', numEn: '01', title: t('MAN_P1_TITLE', lang), sub: t('MAN_P1_SUB', lang), desc: t('MAN_P1_DESC', lang) },
    { icon: Cpu,         numFa: '۰۲', numEn: '02', title: t('MAN_P2_TITLE', lang), sub: t('MAN_P2_SUB', lang), desc: t('MAN_P2_DESC', lang) },
    { icon: Network,     numFa: '۰۳', numEn: '03', title: t('MAN_P3_TITLE', lang), sub: t('MAN_P3_SUB', lang), desc: t('MAN_P3_DESC', lang) },
    { icon: Terminal,    numFa: '۰۴', numEn: '04', title: t('MAN_P4_TITLE', lang), sub: t('MAN_P4_SUB', lang), desc: t('MAN_P4_DESC', lang) },
    { icon: Layers,      numFa: '۰۵', numEn: '05', title: t('MAN_P5_TITLE', lang), sub: t('MAN_P5_SUB', lang), desc: t('MAN_P5_DESC', lang) },
    { icon: HardDrive,   numFa: '۰۶', numEn: '06', title: t('MAN_P6_TITLE', lang), sub: t('MAN_P6_SUB', lang), desc: t('MAN_P6_DESC', lang) },
  ];

  return (
    <section id="manifesto" className="mb-32 relative scroll-mt-24">
      <SectionHeading
        kicker={t('MAN_SUB', lang)}
        title={t('MAN_TITLE', lang)}
        lang={lang}
      />

      {/* 3x2 Grid of Copper-Spotlight Engineering Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
        {pillars.map((p, i) => {
          const Icon = p.icon;
          return (
            <SpotlightCard
              key={i}
              className="surface-card p-8 group relative overflow-hidden text-start rounded-sm"
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.52, delay: i * 0.06, ease: EASE_EXPO }}
              hoverLift={-5}
            >
              {/* Top Accent Line */}
              <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-[#c1552c] via-[#ff7f41] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

              {/* Editorial Index & Icon */}
              <div className="flex items-center justify-between mb-6">
                <span className="text-sm font-display font-bold text-[#8f7e74] group-hover:text-[#ff7f41] transition-colors tabular-nums">
                  {isRtl ? p.numFa : p.numEn}.
                </span>
                <motion.div
                  className="p-2.5 rounded-sm bg-[#c1552c]/10 border border-[#c1552c]/25 text-[#ff7f41] group-hover:bg-[#c1552c]/20 transition-colors"
                  whileHover={{ scale: 1.14, rotate: 4 }}
                  transition={SPRING_SNAPPY}
                >
                  <Icon className="w-5 h-5" strokeWidth={1.75} />
                </motion.div>
              </div>

              {/* Title & Technical Subtitle */}
              <h3
                className={`font-display text-lg sm:text-xl text-[#fbfbfb] mb-1.5 font-bold group-hover:text-[#ff7f41] transition-colors duration-200 ${
                  isRtl ? 'leading-[1.45]' : 'tracking-tight'
                }`}
              >
                {p.title}
              </h3>
              <div className="text-xs font-mono text-[#eab308] mb-3.5 dir-ltr" dir="ltr">
                {p.sub}
              </div>

              {/* Description */}
              <p
                className={`text-xs sm:text-sm text-[#c8bcb4] font-normal ${
                  isRtl ? 'leading-[1.95]' : 'leading-relaxed'
                }`}
              >
                {p.desc}
              </p>
            </SpotlightCard>
          );
        })}
      </div>

      {/* CTO Quote Callout */}
      <motion.div
        className="surface-elevated p-6 sm:p-7 rounded-sm flex flex-col sm:flex-row items-center justify-between gap-4 max-w-4xl mx-auto text-center sm:text-start"
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: true, margin: '-40px' }}
        transition={{ duration: 0.55, ease: EASE_EXPO }}
        whileHover={{ y: -2, transition: SPRING_SNAPPY }}
      >
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-sm bg-[#c1552c]/15 text-[#ff7f41] shrink-0 border border-[#c1552c]/25">
            <Quote className="w-5 h-5" />
          </div>
          <div>
            <div
              className={`text-sm sm:text-base font-semibold text-[#fbfbfb] ${
                isRtl ? 'leading-[1.85] not-italic' : 'italic'
              }`}
            >
              {t('MAN_QUOTE_CTO', lang)}
            </div>
            <div className="text-xs text-[#ff7f41] mt-1.5 font-semibold">
              — {t('MAN_QUOTE_CTO_AUTHOR', lang)}
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
};

export default Manifesto;
