import React from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import { ExternalLink } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { SpotlightCard, SectionHeading, EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';

interface ArchitectsProps {
  lang: 'fa' | 'en';
}

const Architects: React.FC<ArchitectsProps> = ({ lang }) => {
  const isRtl = lang === 'fa';

  const highlightVariants = {
    hidden: { opacity: 0, x: isRtl ? 14 : -14 },
    visible: (i: number) => ({
      opacity: 1,
      x: 0,
      transition: { delay: i * 0.055, duration: 0.4, ease: EASE_EXPO },
    }),
  };

  const leaders = [
    {
      name: t('ARCH_MONIB_NAME', lang),
      role: t('ARCH_MONIB_ROLE', lang),
      bio: t('ARCH_MONIB_BIO', lang),
      highlights: [
        isRtl ? '۲۳ سال سابقه در طراحی سخت‌افزار، شماتیک و بردهای چندلایه' : '23+ Years Hardware Co-Design & EDA Architecture',
        isRtl ? 'طراحی بردهای صنعتی با رعایت کامل استانداردهای EMI/EMC' : 'Full EMI/EMC Compliance & High-Speed Layout',
        isRtl ? 'پیاده‌سازی فریمورک‌های بلادرنگ با RTIC v2 در میکروکنترلرهای STM32' : 'Real-Time Embedded Systems with RTIC v2 on STM32',
        isRtl ? 'مهندسی قابلیت اطمینان و استانداردهای ایمنی عملکردی' : 'Functional Safety & High-Reliability Control',
      ],
      githubUrl: 'https://github.com/MonibMo',
      accentColor: '#c1552c',
      initials: 'MM',
      tags: ['STM32', 'PCB EMI/EMC', 'RTIC v2', 'Hardware-Software Co-Design', 'Functional Safety'],
    },
    {
      name: t('ARCH_FAEZ_NAME', lang),
      role: t('ARCH_FAEZ_ROLE', lang),
      bio: t('ARCH_FAEZ_BIO', lang),
      highlights: [
        isRtl ? 'توسعه فول‌استک سیستم با Rust (از no_std تا کلود)' : 'Full-Stack Rust Systems (no_std to Sovereign Cloud)',
        isRtl ? 'پایپلاین‌های DMA کپی-صفر (Zero-Copy) و پروتکل‌های بدون هیپ' : 'Zero-Copy DMA Pipelines & Heap-Free Async Protocols',
        isRtl ? 'یکپارچه‌سازی هوش مصنوعی لبه (YOLOv8) با رابط‌های کاربری Slint' : 'Edge AI (YOLO) & Cross-Platform Slint HMI Integration',
        isRtl ? 'پژوهش و توسعه سیستم‌های عامل ریزهسته‌ای (Redox OS)' : 'Microkernel OS & Redox IPC Concurrency Research',
      ],
      githubUrl: 'https://github.com/FaezBarghasa',
      accentColor: '#ff7f41',
      initials: 'FB',
      tags: ['Rust no_std', 'Embassy Async', 'Zero-Copy DMA', 'Slint Framework', 'Edge AI', 'Redox OS'],
    },
  ];

  return (
    <section id="architects" className="mb-32 scroll-mt-24">
      <SectionHeading
        kicker={t('ARCH_SUB', lang)}
        title={t('ARCH_TITLE', lang)}
        description={t('ARCH_DESC', lang)}
        lang={lang}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {leaders.map((leader, i) => (
          <SpotlightCard
            key={i}
            className="surface-card p-8 rounded-sm relative overflow-hidden group flex flex-col justify-between text-start"
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ duration: 0.55, delay: i * 0.1, ease: EASE_EXPO }}
            hoverLift={-5}
          >
            <div
              className="absolute top-0 left-0 w-full h-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
              style={{ background: `linear-gradient(to right, ${leader.accentColor}, transparent)` }}
            />

            <div>
              {/* Profile Header */}
              <div className="flex items-center justify-between gap-4 mb-6">
                <div className="flex items-center gap-4">
                  <motion.div
                    className="w-14 h-14 rounded-sm flex items-center justify-center font-mono text-xl font-bold text-white border border-[#c1552c]/35 shrink-0"
                    style={{ backgroundColor: `${leader.accentColor}26` }}
                    whileHover={{
                      scale: 1.06,
                      boxShadow: `0 0 0 2px ${leader.accentColor}, 0 0 18px ${leader.accentColor}55`,
                    }}
                    transition={SPRING_SNAPPY}
                  >
                    {leader.initials}
                  </motion.div>
                  <div>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#fbfbfb]">
                      {leader.name}
                    </h3>
                    <div className="text-xs text-[#ff7f41] font-semibold mt-1">{leader.role}</div>
                  </div>
                </div>

                <motion.a
                  href={leader.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => telemetry.track(`github_architect_${leader.initials}`, 'opensource_click')}
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_SNAPPY}
                  className="p-2.5 rounded-sm bg-[#1b1714] hover:bg-[#c1552c] text-[#c8bcb4] hover:text-white transition-colors duration-200 shrink-0"
                  title="View GitHub Profile"
                >
                  <ExternalLink className="w-4 h-4" />
                </motion.a>
              </div>

              {/* Bio */}
              <p
                className={`text-xs sm:text-sm text-[#c8bcb4] mb-6 font-normal ${
                  isRtl ? 'leading-[1.95]' : 'leading-relaxed'
                }`}
              >
                {leader.bio}
              </p>

              {/* Engineering Highlights — RTL-aware stagger with proper Farsi font */}
              <motion.ul
                className="mb-6 space-y-2.5"
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
              >
                {leader.highlights.map((hl, hIdx) => (
                  <motion.li
                    key={hIdx}
                    custom={hIdx}
                    variants={highlightVariants}
                    className={`flex items-start gap-2.5 text-xs sm:text-[13px] text-[#d6cbc4] ${
                      isRtl ? 'leading-[1.75]' : 'leading-snug'
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0 mt-2"
                      style={{ backgroundColor: leader.accentColor }}
                      aria-hidden="true"
                    />
                    <span>{hl}</span>
                  </motion.li>
                ))}
              </motion.ul>
            </div>

            {/* Clean Unboxed Technical Specialties Footer */}
            <div className="pt-5 border-t border-white/8 text-[11px] font-mono text-[#ff7f41]/90 leading-relaxed dir-ltr" dir="ltr">
              {leader.tags.map((tag, tIdx) => (
                <React.Fragment key={tIdx}>
                  <span>{tag}</span>
                  {tIdx < leader.tags.length - 1 && (
                    <span className="text-[#8f7e74] mx-1.5" aria-hidden="true">
                      ·
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </SpotlightCard>
        ))}
      </div>
    </section>
  );
};

export default Architects;
