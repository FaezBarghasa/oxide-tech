import React, { useState } from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import {
  SpotlightCard,
  SectionHeading,
  HairlineRule,
  ScrollParallaxFrame,
  EASE_EXPO,
  SPRING_SNAPPY,
} from './MotionPrimitives';
import edgeEnclosureImg from '../assets/images/index_edge_enclosure_1797423893169.webp';

interface TechStackProps {
  lang: 'fa' | 'en';
}

const TechStack: React.FC<TechStackProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const [focusedLayer, setFocusedLayer] = useState<number>(0);

  const layers = [
    {
      layerNumEn: '01',
      layerNumFa: '۰۱',
      stackLabel: 'STM32 · ESP32-S3',
      title: t('TECH_L1_TITLE', lang),
      desc: t('TECH_L1_DESC', lang),
      specs: ['STM32F4/M7', 'ESP32-S3', 'RTIC v2', 'Embassy', 'no_std', 'PAC/HAL'],
    },
    {
      layerNumEn: '02',
      layerNumFa: '۰۲',
      stackLabel: 'Orange Pi · RPi 5',
      title: t('TECH_L2_TITLE', lang),
      desc: t('TECH_L2_DESC', lang),
      specs: ['Orange Pi 5', 'YOLOv8', 'ONNX Runtime', 'Zero-Copy DMA'],
    },
    {
      layerNumEn: '03',
      layerNumFa: '۰۳',
      stackLabel: 'MQTT · CAN · RS-485',
      title: t('TECH_L3_TITLE', lang),
      desc: t('TECH_L3_DESC', lang),
      specs: ['Heap-Free MQTT', 'CAN-Bus', 'RS-485', 'Modbus', 'TLS 1.3'],
    },
    {
      layerNumEn: '04',
      layerNumFa: '۰۴',
      stackLabel: 'Slint · Tauri v2',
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
    <section id="tech" className="mb-20 sm:mb-28 lg:mb-36 relative scroll-mt-24">
      <SectionHeading
        chapter={isRtl ? '۰۲' : '02'}
        kicker={t('TECH_SUB', lang)}
        title={t('TECH_TITLE', lang)}
        description={t('TECH_DESC', lang)}
        lang={lang}
        className="mb-7 sm:mb-10"
      />

      {/* Interactive 4-Layer Architecture Stack with Gliding Copper Signal Path */}
      <div className="relative mb-6 sm:mb-8">
        <div
          aria-hidden="true"
          className="hidden lg:block absolute top-11 left-8 right-8 h-[1px] bg-white/10 pointer-events-none overflow-hidden z-0"
        >
          <div className="w-1/4 h-full bg-gradient-to-r from-transparent via-[#ff7f41]/80 to-transparent animate-bus-pulse" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 relative z-10">
          {layers.map((layer, idx) => {
            const isFocused = focusedLayer === idx;
            return (
              <SpotlightCard
                key={layer.layerNumEn}
                onMouseEnter={() => setFocusedLayer(idx)}
                onClick={() => setFocusedLayer(idx)}
                className={`p-5 sm:p-6 rounded-sm flex flex-col justify-between text-start cursor-pointer transition-colors duration-200 ${
                  isFocused
                    ? 'surface-elevated border-[#ff7f41]/45'
                    : 'surface-card'
                }`}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.45, delay: idx * 0.055, ease: EASE_EXPO }}
                hoverLift={-2}
              >
                <div>
                  {/* Animated top precision beam on active layer */}
                  <div className="relative h-[2px] w-full bg-white/[0.06] mb-4 sm:mb-5 overflow-hidden">
                    {isFocused && (
                      <motion.div
                        layoutId="techLayerActiveBeam"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 bg-[#ff7f41]"
                      />
                    )}
                  </div>

                  <div className="flex items-baseline justify-between gap-2 mb-3.5 sm:mb-4 font-mono text-xs tabular-nums">
                    <span className="font-semibold text-[#ff7f41]">
                      {isRtl ? `لایه ${layer.layerNumFa}` : `Layer ${layer.layerNumEn}`}
                    </span>
                    <span className="text-[11px] text-[#9e9aa6] dir-ltr truncate" dir="ltr">
                      {layer.stackLabel}
                    </span>
                  </div>

                  <h3
                    className={`font-display text-base sm:text-lg font-bold text-[#f8f8fa] mb-2.5 sm:mb-3 ${
                      isRtl ? 'leading-[1.45]' : 'tracking-tight leading-snug'
                    }`}
                  >
                    {layer.title}
                  </h3>

                  <p
                    className={`text-[13px] text-[#b8b5be] mb-5 sm:mb-6 font-normal ${
                      isRtl ? 'leading-[1.92]' : 'leading-relaxed'
                    }`}
                  >
                    {layer.desc}
                  </p>
                </div>

                <div
                  className="pt-3.5 sm:pt-4 border-t border-white/[0.08] text-[11px] font-mono text-[#9e9aa6] leading-relaxed dir-ltr"
                  dir="ltr"
                >
                  {layer.specs.join(' · ')}
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      </div>

      {/* Industrial DIN-Rail Enclosure Visual Showcase (Scroll-Parallax Editorial Frame) */}
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-50px' }}
        transition={{ duration: 0.58, ease: EASE_EXPO }}
        className="mb-7 sm:mb-8"
      >
        <ScrollParallaxFrame
          src={edgeEnclosureImg}
          alt={
            isRtl
              ? 'محفظه آلومینیومی صنعتی ریل DIN اکساید تک با فریم مس آنودایز و نمایشگر OLED'
              : 'CNC-machined matte-obsidian DIN-rail embedded hardware controller enclosure with anodized copper chamfer'
          }
          aspectClass="aspect-[4/3] sm:aspect-[16/9] md:aspect-[21/8]"
          fallbackTitle="DIN-Rail Edge Controller Enclosure"
        >
          <div className="h-full flex flex-col justify-between p-4 sm:p-8 text-start gap-3">
            <div className="max-w-md">
              <div className="font-mono text-[11px] text-[#ff7f41] mb-1 sm:mb-1.5 dir-ltr" dir="ltr">
                {layers[focusedLayer].layerNumEn} · {layers[focusedLayer].stackLabel}
              </div>
              <div className="font-display text-base sm:text-2xl font-bold text-[#f8f8fa] leading-snug">
                {isRtl
                  ? 'یکپارچگی عمودی از سخت‌افزار نهفته تا رابط کاربری بومی Slint'
                  : 'Vertical integration from bare-metal silicon to native Slint HMI'}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-t border-white/15 pt-3 sm:pt-4 text-xs">
              <span className="text-[#d4d1da] text-[11.5px] sm:text-xs">
                {isRtl
                  ? 'طراحی‌شده با Rust no_std، بافرهای DMA بدون کپی و کنترل بلادرنگ صنعتی'
                  : 'Engineered with Rust no_std, zero-copy DMA pipelines, and deterministic real-time control'}
              </span>
              <span className="font-mono text-[10.5px] sm:text-[11px] text-[#ff7f41] dir-ltr" dir="ltr">
                RTIC v2 · Embassy · Slint
              </span>
            </div>
          </div>
        </ScrollParallaxFrame>
      </motion.div>

      {/* Quiet Unboxed Core Stack Summary Line (Zero Fake Telemetry Ticker) */}
      <HairlineRule lang={lang} className="mb-5" />
      <motion.div
        className="flex flex-wrap gap-x-5 gap-y-2 items-center justify-between text-xs"
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.38, ease: EASE_EXPO }}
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
              <span className="hover:text-[#f8f8fa] transition-colors">{item}</span>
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
