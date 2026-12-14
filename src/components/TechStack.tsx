import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { t } from '../lib/i18n';
import { Cpu, Eye, Radio, MonitorCheck } from 'lucide-react';
import { SpotlightCard, SectionHeading, EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';

interface TechStackProps {
  lang: 'fa' | 'en';
}

const TICKER_LIVE = {
  mcu_clock: ['168.00 MHz', '216.00 MHz'],
  heap_allocs: ['0 BYTES (STATIC)', '0 BYTES (ZERO_ALLOC)'],
  irq_latency: ['12 CYCLES', '11 CYCLES'],
  mqtt_ping: ['18ms', '22ms', '14ms', '19ms'],
  npu_tops: ['6.0 TOPS ACTIVE', '5.8 TOPS ACTIVE'],
  can_load: ['14.2%', '12.8%', '15.1%'],
  redox: ['ONLINE', 'SYNC', 'IPC_ACTIVE'],
};

const TechStack: React.FC<TechStackProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((v) => v + 1), 3000);
    return () => clearInterval(id);
  }, []);

  const lv = (arr: string[]) => arr[tick % arr.length];

  const layers = [
    {
      layerNumEn: '01',
      layerNumFa: '۰۱',
      icon: Cpu,
      title: t('TECH_L1_TITLE', lang),
      desc: t('TECH_L1_DESC', lang),
      chips: ['STM32F4/M7', 'ESP32-S3', 'RTIC v2', 'Embassy', 'no_std', 'PAC/HAL'],
    },
    {
      layerNumEn: '02',
      layerNumFa: '۰۲',
      icon: Eye,
      title: t('TECH_L2_TITLE', lang),
      desc: t('TECH_L2_DESC', lang),
      chips: ['Orange Pi 5', 'YOLOv8', '6 TOPS NPU', 'ONNX Runtime', 'C-FFI', 'Zero-Copy'],
    },
    {
      layerNumEn: '03',
      layerNumFa: '۰۳',
      icon: Radio,
      title: t('TECH_L3_TITLE', lang),
      desc: t('TECH_L3_DESC', lang),
      chips: ['MQTT Heap-Free', 'CAN-Bus', 'RS-485', 'Modbus', 'Wi-Fi Mesh', 'TLS 1.3'],
    },
    {
      layerNumEn: '04',
      layerNumFa: '۰۴',
      icon: MonitorCheck,
      title: t('TECH_L4_TITLE', lang),
      desc: t('TECH_L4_DESC', lang),
      chips: ['Slint UI', 'WebAssembly', 'Tauri v2', 'Framebuffer', 'HW Accel'],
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

  const tickerItems = [
    { label: 'MCU_CLOCK', value: lv(TICKER_LIVE.mcu_clock), color: '#fbfbfb' },
    { label: 'HEAP_ALLOCS', value: lv(TICKER_LIVE.heap_allocs), color: '#eab308' },
    { label: 'IRQ_LATENCY', value: lv(TICKER_LIVE.irq_latency), color: '#fbfbfb' },
    { label: 'MQTT_PING', value: lv(TICKER_LIVE.mqtt_ping), color: '#ff7f41' },
    { label: 'EDGE_VISION_NPU', value: lv(TICKER_LIVE.npu_tops), color: '#fbfbfb' },
    { label: 'CAN_BUS_LOAD', value: lv(TICKER_LIVE.can_load), color: '#fbfbfb' },
    { label: 'REDOX_KERNEL_IPC', value: lv(TICKER_LIVE.redox), color: '#ff7f41' },
  ];

  return (
    <section id="tech" className="mb-32 relative scroll-mt-24">
      <SectionHeading
        kicker={t('TECH_SUB', lang)}
        title={t('TECH_TITLE', lang)}
        description={t('TECH_DESC', lang)}
        lang={lang}
      />

      {/* 4-Layer Architecture Stack with Animated Signal-Flow Bus */}
      <div className="relative mb-8">
        {/* Desktop horizontal copper data-bus trace with traveling luminous pulse */}
        <div
          aria-hidden="true"
          className="hidden lg:block absolute top-11 left-12 right-12 h-[1px] bg-gradient-to-r from-[#c1552c]/30 via-[#ff7f41]/40 to-[#eab308]/30 pointer-events-none overflow-hidden z-0"
        >
          <div className="w-1/4 h-full bg-gradient-to-r from-transparent via-[#ff7f41] to-transparent animate-bus-pulse" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 relative z-10">
          {layers.map((layer, idx) => {
            const Icon = layer.icon;
            return (
              <SpotlightCard
                key={idx}
                className="surface-card p-7 rounded-sm flex flex-col justify-between relative overflow-hidden group text-start"
                initial={{ opacity: 0, y: 28 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.52, delay: idx * 0.08, ease: EASE_EXPO }}
                hoverLift={-5}
              >
                <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-[#c1552c] to-[#ff7f41] opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                <div>
                  {/* Layer Number & Icon */}
                  <div className="flex items-center justify-between mb-5">
                    <span className="font-display text-2xl font-black text-[#c1552c]/65 group-hover:text-[#ff7f41] transition-colors duration-200 tabular-nums">
                      {isRtl ? `لایه ${layer.layerNumFa}` : `Layer ${layer.layerNumEn}`}
                    </span>
                    <motion.div
                      className="p-2.5 rounded-sm bg-[#c1552c]/12 text-[#ff7f41] border border-[#c1552c]/25 group-hover:bg-[#c1552c]/22 transition-colors"
                      whileHover={{ scale: 1.15, rotate: -4 }}
                      transition={SPRING_SNAPPY}
                    >
                      <Icon className="w-5 h-5" />
                    </motion.div>
                  </div>

                  <h3
                    className={`font-display text-base sm:text-lg font-bold text-[#fbfbfb] mb-3 group-hover:text-[#ff7f41] transition-colors ${
                      isRtl ? 'leading-[1.45]' : 'leading-snug'
                    }`}
                  >
                    {layer.title}
                  </h3>
                  <p
                    className={`text-xs sm:text-[13px] text-[#c8bcb4] mb-6 font-normal ${
                      isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                    }`}
                  >
                    {layer.desc}
                  </p>
                </div>

                {/* Clean Unboxed Technical Metadata Line */}
                <div className="pt-4 border-t border-white/8 text-[11px] font-mono text-[#ff7f41]/90 leading-relaxed dir-ltr" dir="ltr">
                  {layer.chips.map((chip, cIdx) => (
                    <React.Fragment key={cIdx}>
                      <span>{chip}</span>
                      {cIdx < layer.chips.length - 1 && (
                        <span className="text-[#8f7e74] mx-1.5" aria-hidden="true">
                          ·
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      </div>

      {/* Core Technology Matrix Line */}
      <motion.div
        className="surface-card px-6 py-4 rounded-sm mb-8 flex flex-wrap gap-x-4 gap-y-2 items-center justify-center text-xs font-mono"
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5, ease: EASE_EXPO }}
      >
        <span className="text-[#ff7f41] font-semibold">
          {isRtl ? 'فناوری‌های کلیدی:' : 'Core Stack:'}
        </span>
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 dir-ltr" dir="ltr">
          {techHighlights.map((item, bIdx) => (
            <React.Fragment key={bIdx}>
              <span className="text-[#fbfbfb] hover:text-[#ff7f41] transition-colors duration-150">
                {item}
              </span>
              {bIdx < techHighlights.length - 1 && (
                <span className="text-[#8f7e74]" aria-hidden="true">
                  /
                </span>
              )}
            </React.Fragment>
          ))}
        </div>
      </motion.div>

      {/* Live Hardware Telemetry Ticker — Explicit dir="ltr" fixes RTL seamless loop! */}
      <div
        dir="ltr"
        className="w-full bg-[#0b0908] border-y border-[#c1552c]/25 py-3 overflow-hidden font-mono text-[11px] text-[#8f7e74] relative"
      >
        <div className="absolute left-0 top-0 bottom-0 w-16 bg-gradient-to-r from-[#0b0908] to-transparent z-10 pointer-events-none" />
        <div className="absolute right-0 top-0 bottom-0 w-16 bg-gradient-to-l from-[#0b0908] to-transparent z-10 pointer-events-none" />

        <div className="ticker-track">
          {[...tickerItems, ...tickerItems].map((item, i) => (
            <span key={i} className="flex items-center gap-1.5 px-6 whitespace-nowrap tabular-nums">
              <span className="text-[#ff7f41]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#8f7e74]">{item.label}:</span>
              <strong style={{ color: item.color }}>{item.value}</strong>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
};

export default TechStack;
