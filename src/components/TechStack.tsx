import React from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import { SpotlightCard, SectionHeading, EASE_EXPO } from './MotionPrimitives';

interface TechStackProps {
  lang: 'fa' | 'en';
}

const TechStack: React.FC<TechStackProps> = ({ lang }) => {
  const isRtl = lang === 'fa';

  const layers = [
    {
      layerNumEn: '01',
      layerNumFa: '۰۱',
      title: t('TECH_L1_TITLE', lang),
      desc: t('TECH_L1_DESC', lang),
      specs: ['STM32F4/M7', 'ESP32-S3', 'RTIC v2', 'Embassy', 'no_std', 'PAC/HAL'],
    },
    {
      layerNumEn: '02',
      layerNumFa: '۰۲',
      title: t('TECH_L2_TITLE', lang),
      desc: t('TECH_L2_DESC', lang),
      specs: ['Orange Pi 5', 'YOLOv8', '6 TOPS NPU', 'ONNX Runtime', 'Zero-Copy DMA'],
    },
    {
      layerNumEn: '03',
      layerNumFa: '۰۳',
      title: t('TECH_L3_TITLE', lang),
      desc: t('TECH_L3_DESC', lang),
      specs: ['Heap-Free MQTT', 'CAN-Bus', 'RS-485', 'Modbus', 'TLS 1.3'],
    },
    {
      layerNumEn: '04',
      layerNumFa: '۰۴',
      title: t('TECH_L4_TITLE', lang),
      desc: t('TECH_L4_DESC', lang),
      specs: ['Slint HMI', 'WebAssembly', 'Tauri v2', 'Framebuffer', 'HW Accel'],
    },
  ];

  const techHighlights = [
    'Rust 2024',
    'RTIC v2',
    'Embassy Async',
    'Slint HMI',
    'YOLOv8 Edge',
    'Redox OS IPC',
    'STM32 Bare-Metal',
    'Zero-Copy DMA',
    'MQTT v5',
    'State-Space MPC',
  ];

  return (
    <section id="tech" className="mb-32 relative scroll-mt-24">
      <SectionHeading
        kicker={t('TECH_SUB', lang)}
        title={t('TECH_TITLE', lang)}
        description={t('TECH_DESC', lang)}
        lang={lang}
      />

      {/* 4-Layer Architecture Stack with Restrained Signal-Flow Hairline */}
      <div className="relative mb-6">
        <div
          aria-hidden="true"
          className="hidden lg:block absolute top-9 left-8 right-8 h-[1px] bg-white/8 pointer-events-none overflow-hidden z-0"
        >
          <div className="w-1/4 h-full bg-gradient-to-r from-transparent via-[#ff7f41]/70 to-transparent animate-bus-pulse" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 relative z-10">
          {layers.map((layer, idx) => (
            <SpotlightCard
              key={layer.layerNumEn}
              className="surface-card p-6 rounded-sm flex flex-col justify-between text-start"
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.42, delay: idx * 0.05, ease: EASE_EXPO }}
              hoverLift={-2}
            >
              <div>
                <div className="font-mono text-xs font-semibold text-[#ff7f41] mb-4 tabular-nums">
                  {isRtl ? `لایه ${layer.layerNumFa}` : `Layer ${layer.layerNumEn}`}
                </div>

                <h3
                  className={`font-display text-base sm:text-lg font-bold text-[#f8f8fa] mb-3 ${
                    isRtl ? 'leading-[1.45]' : 'tracking-tight leading-snug'
                  }`}
                >
                  {layer.title}
                </h3>

                <p
                  className={`text-xs sm:text-[13px] text-[#b8b5be] mb-6 font-normal ${
                    isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                  }`}
                >
                  {layer.desc}
                </p>
              </div>

              <div
                className="pt-4 border-t border-white/8 text-[11px] font-mono text-[#9e9aa6] leading-relaxed dir-ltr"
                dir="ltr"
              >
                {layer.specs.join(' · ')}
              </div>
            </SpotlightCard>
          ))}
        </div>
      </div>

      {/* Quiet Unboxed Core Stack Summary Line (Zero Fake Telemetry Ticker) */}
      <motion.div
        className="pt-5 border-t border-white/8 flex flex-wrap gap-x-4 gap-y-2 items-center justify-between text-xs"
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.35, ease: EASE_EXPO }}
      >
        <span className="text-[#ff7f41] font-medium">
          {isRtl ? 'پشته استاندارد تولید:' : 'Production Core Stack:'}
        </span>
        <div
          className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-[#b8b5be] dir-ltr"
          dir="ltr"
        >
          {techHighlights.map((item, bIdx) => (
            <React.Fragment key={item}>
              <span>{item}</span>
              {bIdx < techHighlights.length - 1 && (
                <span className="text-[#56535e]" aria-hidden="true">
                  /
                </span>
              )}
            </React.Fragment>
          ))}
        </div>
      </motion.div>
    </section>
  );
};

export default TechStack;
