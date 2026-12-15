import React from 'react';
import { t } from '../lib/i18n';
import { ExternalLink } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { SpotlightCard, SectionHeading, EASE_EXPO } from './MotionPrimitives';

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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {repos.map((repo, idx) => (
          <SpotlightCard
            key={repo.name}
            className="surface-card p-6 rounded-sm flex flex-col justify-between text-start"
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-30px' }}
            transition={{ duration: 0.4, delay: idx * 0.05, ease: EASE_EXPO }}
            hoverLift={-2}
          >
            <div>
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <span className="text-[#f8f8fa] font-mono text-sm font-bold dir-ltr" dir="ltr">
                  {repo.name}
                </span>
                <span className="text-xs font-mono text-[#ff7f41] font-medium dir-ltr" dir="ltr">
                  {repo.language}
                </span>
              </div>

              <p
                className={`text-xs sm:text-[13.5px] text-[#b8b5be] mb-5 font-normal ${
                  isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                }`}
              >
                {repo.desc}
              </p>
            </div>

            <div className="pt-4 border-t border-white/8 flex items-center justify-between gap-3">
              <div className="font-mono text-[11px] text-[#7e7b86] dir-ltr" dir="ltr">
                {repo.topics.join(' · ')}
              </div>

              <a
                href={repo.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => telemetry.track(`view_repo_${repo.name}`, 'opensource_click')}
                className="h-8 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#d4d1da] hover:text-white hover:bg-[#c1552c] border border-white/12 hover:border-[#c1552c] rounded-sm transition-colors duration-150 whitespace-nowrap shrink-0 active:scale-[0.98]"
              >
                <span>{t('OSS_VIEW_GITHUB', lang)}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </SpotlightCard>
        ))}
      </div>
    </section>
  );
};

export default OpenSource;
