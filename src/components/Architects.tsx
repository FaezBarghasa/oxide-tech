import React from 'react';
import { t } from '../lib/i18n';
import { ExternalLink } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { SpotlightCard, SectionHeading, EASE_EXPO } from './MotionPrimitives';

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
        isRtl ? '۲۳ سال سابقه در طراحی سخت‌افزار، شماتیک و بردهای چندلایه' : '23+ Years Hardware Co-Design & EDA Architecture',
        isRtl ? 'طراحی بردهای صنعتی با رعایت کامل استانداردهای EMI/EMC' : 'Full EMI/EMC Compliance & High-Speed Layout',
        isRtl ? 'پیاده‌سازی فریمورک‌های بلادرنگ با RTIC v2 در میکروکنترلرهای STM32' : 'Real-Time Embedded Systems with RTIC v2 on STM32',
        isRtl ? 'مهندسی قابلیت اطمینان و استانداردهای ایمنی عملکردی' : 'Functional Safety & High-Reliability Control',
      ],
      githubUrl: 'https://github.com/MonibMo',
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {leaders.map((leader, i) => (
          <SpotlightCard
            key={leader.initials}
            className="surface-card p-7 sm:p-8 rounded-sm flex flex-col justify-between text-start"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ duration: 0.45, delay: i * 0.08, ease: EASE_EXPO }}
            hoverLift={-2}
          >
            <div>
              {/* Profile Header */}
              <div className="flex items-center justify-between gap-4 mb-6">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-sm flex items-center justify-center font-mono text-base font-bold text-[#f8f8fa] bg-[#18181d] border border-white/12 shrink-0">
                    {leader.initials}
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-bold text-[#f8f8fa]">
                      {leader.name}
                    </h3>
                    <div className="text-xs text-[#ff7f41] font-medium mt-0.5">{leader.role}</div>
                  </div>
                </div>

                <a
                  href={leader.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => telemetry.track(`github_architect_${leader.initials}`, 'opensource_click')}
                  className="w-9 h-9 rounded-sm bg-[#18181d] border border-white/10 hover:border-[#ff7f41]/60 text-[#b8b5be] hover:text-[#f8f8fa] inline-flex items-center justify-center transition-colors duration-150 shrink-0"
                  title="View GitHub Profile"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>

              {/* Bio */}
              <p
                className={`text-xs sm:text-sm text-[#b8b5be] mb-6 font-normal ${
                  isRtl ? 'leading-[1.92]' : 'leading-relaxed'
                }`}
              >
                {leader.bio}
              </p>

              {/* Highlights — Clean typographic list (zero decorative colored dots) */}
              <ul className="mb-6 space-y-2 border-t border-white/8 pt-4">
                {leader.highlights.map((hl, hIdx) => (
                  <li
                    key={hIdx}
                    className={`flex items-baseline gap-2.5 text-xs sm:text-[13px] text-[#d4d1da] ${
                      isRtl ? 'leading-[1.8]' : 'leading-snug'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-[#7e7b86] shrink-0 tabular-nums">
                      0{hIdx + 1}
                    </span>
                    <span>{hl}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Clean Unboxed Specialties */}
            <div
              className="pt-4 border-t border-white/8 text-[11px] font-mono text-[#9e9aa6] leading-relaxed dir-ltr"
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
