import React from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import { ArrowUpRight } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { SectionHeading, HairlineRule, EASE_EXPO } from './MotionPrimitives';

interface OpenSourceProps {
  lang: 'fa' | 'en';
}

const OpenSource: React.FC<OpenSourceProps> = ({ lang }) => {
  const isRtl = lang === 'fa';

  const repos = [
    {
      idx: '01',
      name: 'mqtt-async-embedded',
      desc: isRtl
        ? 'کلاینت فوق سبک، ناهمگام و بدون هیپ (Zero-Alloc) پروتکل MQTT v5 برای تارگت‌های no_std میکروکنترلری (STM32 & ESP32).'
        : 'Lightweight zero-allocation async MQTT v5 client for bare-metal embedded targets with Embassy integration.',
      language: 'Rust',
      topics: ['no_std', 'IIoT', 'Embassy'],
      repoUrl: 'https://github.com/FaezBarghasa/mqtt-async-embedded',
    },
    {
      idx: '02',
      name: 'Rotary_Library',
      desc: isRtl
        ? 'کتابخانه صنعتی انکودر روتاری با الگوریتم حذف نویز تماسی (Debounce) و پردازش بلادرنگ پالس‌ها.'
        : 'Industrial-grade rotary encoder quadrature decoding engine with hardware debounce filters.',
      language: 'C++ / Rust',
      topics: ['Rotary', 'Quadrature', 'DSP'],
      repoUrl: 'https://github.com/MonibMo/Rotary_Library',
    },
    {
      idx: '03',
      name: 'r_klipp',
      desc: isRtl
        ? 'ابزار خط فرمان با کارایی بالا برای مدیریت بافر کلیپ‌بورد در سرورهای لینوکسی و محیط‌های توسعه توزیع‌شده.'
        : 'Fast native clipboard bridge daemon and CLI utility engineered in Rust for Wayland & headless sessions.',
      language: 'Rust',
      topics: ['CLI', 'Linux', 'IPC'],
      repoUrl: 'https://github.com/FaezBarghasa/r_klipp',
    },
    {
      idx: '04',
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
    <section id="opensource" className="mb-20 sm:mb-28 lg:mb-36 scroll-mt-24">
      <SectionHeading
        chapter={isRtl ? '۰۵' : '05'}
        kicker={t('OSS_SUB', lang)}
        title={t('OSS_TITLE', lang)}
        description={t('OSS_DESC', lang)}
        lang={lang}
        className="mb-7 sm:mb-10"
      />

      {/* Swiss Editorial Directory Ledger (Breaks card-grid repetition with tactile horizontal rows) */}
      <HairlineRule lang={lang} accent />
      <div className="divide-y divide-white/[0.08] border-b border-white/[0.1]">
        {repos.map((repo, idx) => (
          <motion.a
            key={repo.name}
            href={repo.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => telemetry.track(`view_repo_${repo.name}`, 'opensource_click')}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-30px' }}
            transition={{ duration: 0.42, delay: idx * 0.05, ease: EASE_EXPO }}
            className="group grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-6 items-baseline py-5 sm:py-6 px-3 sm:px-5 -mx-3 sm:-mx-5 rounded-sm transition-colors duration-200 hover:bg-white/[0.025] active:bg-white/[0.045] text-start"
          >
            {/* Col 1: Index + Monospace Repo Name */}
            <div className="lg:col-span-4 flex items-baseline gap-4">
              <span className="font-mono text-xs text-[#7e7b86] group-hover:text-[#ff7f41] transition-colors tabular-nums shrink-0">
                {repo.idx}
              </span>
              <span
                className="font-mono text-sm sm:text-base font-bold text-[#f8f8fa] group-hover:text-[#ff7f41] transition-colors dir-ltr"
                dir="ltr"
              >
                {repo.name}
              </span>
            </div>

            {/* Col 2: Description & Unboxed Topics */}
            <div className="lg:col-span-6 space-y-1.5">
              <p
                className={`text-xs sm:text-[13.5px] text-[#b8b5be] group-hover:text-[#d4d1da] transition-colors font-normal ${
                  isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                }`}
              >
                {repo.desc}
              </p>
              <div className="font-mono text-[11px] text-[#7e7b86] dir-ltr" dir="ltr">
                {repo.topics.join(' · ')}
              </div>
            </div>

            {/* Col 3: Language + Sliding Copper Arrow Affordance */}
            <div className="lg:col-span-2 flex items-center justify-between lg:justify-end gap-4">
              <span className="font-mono text-xs text-[#ff7f41] font-medium dir-ltr" dir="ltr">
                {repo.language}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#9e9aa6] group-hover:text-[#f8f8fa] transition-colors whitespace-nowrap shrink-0">
                <span className="lg:hidden">{t('OSS_VIEW_GITHUB', lang)}</span>
                <ArrowUpRight className="w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#ff7f41]" />
              </span>
            </div>
          </motion.a>
        ))}
      </div>
    </section>
  );
};

export default OpenSource;
