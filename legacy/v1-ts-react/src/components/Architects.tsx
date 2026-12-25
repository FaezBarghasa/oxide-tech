import React from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import { ArrowUpRight } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import {
  SpotlightCard,
  SectionHeading,
  ScrollParallaxFrame,
  EASE_EXPO,
} from './MotionPrimitives';
import labOscilloscopeImg from '../assets/images/index_lab_oscilloscope_1797423896416.webp';

interface ArchitectsProps {
  lang: 'fa' | 'en';
}

const Architects: React.FC<ArchitectsProps> = ({ lang }) => {
  const isRtl = lang === 'fa';

  const leaders = [
    {
      name: t('ARCH_MONIB_NAME', lang),
      role: t('ARCH_MONIB_ROLE', lang),
      bio: t('ARCH_MONIB_BIO', lang),
      highlights: [
        isRtl
          ? '۲۳ سال سابقه در طراحی سخت‌افزار، شماتیک و بردهای چندلایه'
          : '23+ Years Hardware Co-Design & EDA Architecture',
        isRtl
          ? 'طراحی بردهای صنعتی با رعایت کامل استانداردهای EMI/EMC'
          : 'Full EMI/EMC Compliance & High-Speed Layout',
        isRtl
          ? 'پیاده‌سازی فریمورک‌های بلادرنگ با RTIC v2 در میکروکنترلرهای STM32'
          : 'Real-Time Embedded Systems with RTIC v2 on STM32',
        isRtl
          ? 'مهندسی قابلیت اطمینان و استانداردهای ایمنی عملکردی'
          : 'Functional Safety & High-Reliability Control',
      ],
      githubUrl: 'https://github.com/MonibMo',
      githubHandle: '@MonibMo',
      initials: 'MM',
      tags: ['STM32', 'PCB EMI/EMC', 'RTIC v2', 'Hardware-Software Co-Design', 'Functional Safety'],
    },
    {
      name: t('ARCH_FAEZ_NAME', lang),
      role: t('ARCH_FAEZ_ROLE', lang),
      bio: t('ARCH_FAEZ_BIO', lang),
      highlights: [
        isRtl
          ? 'توسعه فول‌استک سیستم با Rust (از no_std تا کلود)'
          : 'Full-Stack Rust Systems (no_std to Sovereign Cloud)',
        isRtl
          ? 'پایپلاین‌های DMA کپی-صفر (Zero-Copy) و پروتکل‌های بدون هیپ'
          : 'Zero-Copy DMA Pipelines & Heap-Free Async Protocols',
        isRtl
          ? 'یکپارچه‌سازی هوش مصنوعی لبه (YOLOv8) با رابط‌های کاربری Slint'
          : 'Edge AI (YOLO) & Cross-Platform Slint HMI Integration',
        isRtl
          ? 'پژوهش و توسعه سیستم‌های عامل ریزهسته‌ای (Redox OS)'
          : 'Microkernel OS & Redox IPC Concurrency Research',
      ],
      githubUrl: 'https://github.com/FaezBarghasa',
      githubHandle: '@FaezBarghasa',
      initials: 'FB',
      tags: ['Rust no_std', 'Embassy Async', 'Zero-Copy DMA', 'Slint Framework', 'Edge AI', 'Redox OS'],
    },
  ];

  return (
    <section id="architects" className="mb-20 sm:mb-28 lg:mb-36 scroll-mt-24">
      <SectionHeading
        chapter={isRtl ? '۰۴' : '04'}
        kicker={t('ARCH_SUB', lang)}
        title={t('ARCH_TITLE', lang)}
        description={t('ARCH_DESC', lang)}
        lang={lang}
        className="mb-7 sm:mb-10"
      />

      {/* Documentary Engineering Lab Spread */}
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-50px' }}
        transition={{ duration: 0.6, ease: EASE_EXPO }}
        className="mb-6 sm:mb-8"
      >
        <ScrollParallaxFrame
          src={labOscilloscopeImg}
          alt={
            isRtl
              ? 'میز آزمایشگاه سیستم‌های نهفته اکساید تک با فیکسچر تست سخت‌افزار و اسیلوسکوپ'
              : 'Documentary photograph of the Oxide Tech embedded systems laboratory workbench with copper PCB test fixture and oscilloscope'
          }
          aspectClass="aspect-[4/3] sm:aspect-[16/9] md:aspect-[21/8]"
          fallbackTitle="Tehran / Karaj Embedded Systems Lab"
        >
          <div className="h-full flex flex-col justify-end p-4 sm:p-8 text-start">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3 border-t border-white/15 pt-3.5 sm:pt-4">
              <div>
                <div className="text-xs font-medium text-[#ff7f41] mb-1">
                  {isRtl ? 'آزمایشگاه سیستم‌های نهفته · تهران / کرج' : 'Embedded Systems Lab · Tehran / Karaj'}
                </div>
                <div className="font-display text-sm sm:text-xl font-bold text-[#f8f8fa] max-w-2xl leading-snug">
                  {isRtl
                    ? 'هر برد پیش از تحویل زیر تست عایق، کالیبراسیون دمایی و آزمون بلادرنگ قرار می‌گیرد'
                    : 'Every controller is validated on custom hardware test jigs before OEM shipment'}
                </div>
              </div>
              <div className="font-mono text-[10.5px] sm:text-[11px] text-[#d4d1da] shrink-0">
                {isRtl ? 'تهران / کرج، ایران' : 'Tehran / Karaj, Iran'}
              </div>
            </div>
          </div>
        </ScrollParallaxFrame>
      </motion.div>

      {/* Hairline-Joined 2-Column Leadership Dossier */}
      <div className="index-hairline-matrix rounded-sm overflow-hidden grid grid-cols-1 lg:grid-cols-2 gap-[1px]">
        {leaders.map((leader, i) => (
          <SpotlightCard
            key={leader.initials}
            className="index-matrix-cell p-5 sm:p-9 flex flex-col justify-between text-start"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ duration: 0.48, delay: i * 0.08, ease: EASE_EXPO }}
            hoverLift={0}
          >
            <div>
              {/* Profile Header */}
              <div className="flex items-start justify-between gap-3 sm:gap-4 mb-5 sm:mb-6">
                <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                  <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-sm flex items-center justify-center font-mono text-sm sm:text-base font-bold text-[#f8f8fa] bg-[#16161c] border border-white/12 shrink-0">
                    {leader.initials}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg sm:text-2xl font-bold text-[#f8f8fa] truncate">
                      {leader.name}
                    </h3>
                    <div className="text-xs text-[#ff7f41] font-medium mt-0.5 sm:mt-1">{leader.role}</div>
                  </div>
                </div>

                <a
                  href={leader.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => telemetry.track(`github_architect_${leader.initials}`, 'opensource_click')}
                  className="group min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-9 px-3 rounded-sm bg-[#16161c] border border-white/10 hover:border-[#ff7f41]/60 text-[#b8b5be] hover:text-[#f8f8fa] inline-flex items-center justify-center gap-1.5 text-xs font-mono transition-colors duration-150 shrink-0 dir-ltr"
                  dir="ltr"
                  title="View GitHub Profile"
                >
                  <span className="hidden sm:inline">{leader.githubHandle}</span>
                  <ArrowUpRight className="w-4 h-4 sm:w-3.5 sm:h-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </a>
              </div>

              {/* Bio */}
              <p
                className={`text-xs sm:text-sm text-[#b8b5be] mb-7 font-normal ${
                  isRtl ? 'leading-[1.95]' : 'leading-relaxed'
                }`}
              >
                {leader.bio}
              </p>

              {/* Highlights — Clean hairline-separated numbered credentials */}
              <ul className="mb-7 divide-y divide-white/[0.06] border-y border-white/[0.08]">
                {leader.highlights.map((hl, hIdx) => (
                  <li
                    key={hIdx}
                    className={`py-2.5 flex items-baseline gap-3 text-xs sm:text-[13px] text-[#d4d1da] ${
                      isRtl ? 'leading-[1.82]' : 'leading-snug'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-[#ff7f41] shrink-0 tabular-nums">
                      0{hIdx + 1}
                    </span>
                    <span>{hl}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Clean Unboxed Specialties */}
            <div
              className="text-[11px] font-mono text-[#9e9aa6] leading-relaxed dir-ltr"
              dir="ltr"
            >
              {leader.tags.join(' · ')}
            </div>
          </SpotlightCard>
        ))}
      </div>
    </section>
  );
};

export default Architects;
