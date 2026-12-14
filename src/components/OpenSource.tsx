import React from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import { GitBranch, ExternalLink } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { SpotlightCard, SectionHeading, EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';

interface OpenSourceProps {
  lang: 'fa' | 'en';
}

const OpenSource: React.FC<OpenSourceProps> = ({ lang }) => {
  const isRtl = lang === 'fa';

  const repos = [
    {
      name: 'mqtt-async-embedded',
      desc: isRtl
        ? 'کلاینت فوق سبک، ناهمگام و بدون هیپ (Zero-Alloc) پروتکل MQTT v5 برای تارگت‌های no_std میکروکنترلری (STM32 & ESP32).'
        : 'Lightweight zero-allocation async MQTT v5 client for bare-metal embedded targets with Embassy integration.',
      language: 'Rust',
      topics: ['no_std', 'IIoT', 'Embassy'],
      repoUrl: 'https://github.com/FaezBarghasa/mqtt-async-embedded',
    },
    {
      name: 'Rotary_Library',
      desc: isRtl
        ? 'کتابخانه صنعتی انکودر روتاری با الگوریتم حذف نویز تماسی (Debounce) و پردازش بلادرنگ پالس‌ها.'
        : 'Industrial-grade rotary encoder quadrature decoding engine with hardware debounce filters.',
      language: 'C++ / Rust',
      topics: ['Rotary', 'Quadrature', 'DSP'],
      repoUrl: 'https://github.com/MonibMo/Rotary_Library',
    },
    {
      name: 'r_klipp',
      desc: isRtl
        ? 'ابزار خط فرمان با کارایی بالا برای مدیریت بافر کلیپ‌بورد در سرورهای لینوکسی و محیط‌های توسعه توزیع‌شده.'
        : 'Fast native clipboard bridge daemon and CLI utility engineered in Rust for Wayland & headless sessions.',
      language: 'Rust',
      topics: ['CLI', 'Linux', 'IPC'],
      repoUrl: 'https://github.com/FaezBarghasa/r_klipp',
    },
    {
      name: 'omid',
      desc: isRtl
        ? 'موتور بهینه‌سازی و تحلیل بلادرنگ تله‌متری با قابلیت اتصال مستقیم به پایگاه‌های داده صنعتی.'
        : 'High-throughput industrial telemetry engine designed for low-latency operational data ingestion.',
      language: 'Rust',
      topics: ['Telemetry', 'Stream', 'Analytics'],
      repoUrl: 'https://github.com/FaezBarghasa/omid',
    },
  ];

  return (
    <section id="opensource" className="mb-32 scroll-mt-24">
      <SectionHeading
        kicker={t('OSS_SUB', lang)}
        title={t('OSS_TITLE', lang)}
        description={t('OSS_DESC', lang)}
        lang={lang}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {repos.map((repo, idx) => (
          <SpotlightCard
            key={idx}
            className="surface-card p-7 rounded-sm flex flex-col justify-between group text-start relative overflow-hidden"
            initial={{ opacity: 0, y: 26 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-30px' }}
            transition={{ duration: 0.5, delay: idx * 0.07, ease: EASE_EXPO }}
            hoverLift={-5}
          >
            <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-[#c1552c] to-[#ff7f41] opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

            <div>
              {/* Header */}
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 text-[#ff7f41] font-mono text-sm font-bold dir-ltr" dir="ltr">
                  <GitBranch className="w-4 h-4 text-[#c1552c]" />
                  <span>{repo.name}</span>
                </div>

                <span className="text-xs font-mono text-[#eab308] font-semibold dir-ltr" dir="ltr">
                  {repo.language}
                </span>
              </div>

              {/* Description */}
              <p
                className={`text-xs sm:text-sm text-[#c8bcb4] mb-6 font-normal ${
                  isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                }`}
              >
                {repo.desc}
              </p>
            </div>

            {/* Footer */}
            <div className="pt-4 border-t border-white/8 flex items-center justify-between gap-3">
              <div className="font-mono text-[11px] text-[#8f7e74] dir-ltr" dir="ltr">
                {repo.topics.join(' · ')}
              </div>

              <motion.a
                href={repo.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => telemetry.track(`view_repo_${repo.name}`, 'opensource_click')}
                whileHover={{ y: -1.5, transition: SPRING_SNAPPY }}
                whileTap={{ scale: 0.95 }}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#ff7f41] hover:text-white hover:bg-[#c1552c] border border-[#c1552c]/40 hover:border-[#c1552c] px-4 py-2 rounded-sm transition-colors duration-200 whitespace-nowrap shrink-0"
              >
                <span>{t('OSS_VIEW_GITHUB', lang)}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </motion.a>
            </div>
          </SpotlightCard>
        ))}
      </div>
    </section>
  );
};

export default OpenSource;
