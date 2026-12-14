import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { t } from '../lib/i18n';
import { LineChart, Line, ResponsiveContainer, YAxis, Tooltip, XAxis } from 'recharts';
import { Box, Zap, Search, X } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { SpotlightCard, SectionHeading, EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';

interface InventoryProps {
  lang: 'fa' | 'en';
  activeProductIndex: number;
  setActiveProductIndex: (idx: number) => void;
  onSelectProductFor3D?: (idx: number) => void;
}

type CategoryKey = 'all' | 'thermal' | 'edge' | 'control';

const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: { value: number }[] }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#161210] border border-[#c1552c]/45 px-2 py-1 rounded-sm font-mono text-[10px] text-[#fbfbfb] tabular-nums shadow-lg">
        <span>{payload[0].value} W</span>
      </div>
    );
  }
  return null;
};

const Inventory: React.FC<InventoryProps> = ({
  lang,
  activeProductIndex,
  setActiveProductIndex,
  onSelectProductFor3D,
}) => {
  const isRtl = lang === 'fa';
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('all');

  const [liveData, setLiveData] = useState<{ cycle: number; watt: number }[][]>(() =>
    Array.from({ length: 9 }, (_, prodIdx) => {
      const baseWatt = [3.2, 12.5, 45.0, 1.8, 85.0, 120.0, 8.4, 2.1, 15.0][prodIdx];
      return Array.from({ length: 12 }, (_, i) => ({
        cycle: i,
        watt: Number((baseWatt + Math.sin(i + prodIdx) * (baseWatt * 0.15)).toFixed(1)),
      }));
    })
  );

  useEffect(() => {
    const interval = setInterval(() => {
      setLiveData((prevData) =>
        prevData.map((stream, pIdx) => {
          const baseWatt = [3.2, 12.5, 45.0, 1.8, 85.0, 120.0, 8.4, 2.1, 15.0][pIdx];
          const lastCycle = stream[stream.length - 1].cycle;
          const noise = (Math.random() - 0.5) * (baseWatt * 0.2);
          const nextWatt = Math.max(0.5, Number((baseWatt + noise).toFixed(1)));
          return [...stream.slice(1), { cycle: lastCycle + 1, watt: nextWatt }];
        })
      );
    }, 2200);

    return () => clearInterval(interval);
  }, []);

  const categories: { key: CategoryKey; labelFa: string; labelEn: string }[] = [
    { key: 'all', labelFa: 'همه ماژول‌ها', labelEn: 'All Modules' },
    { key: 'control', labelFa: 'کنترل و ایمنی', labelEn: 'Control & Safety' },
    { key: 'thermal', labelFa: 'سامانه‌های حرارتی', labelEn: 'Thermal & Lab' },
    { key: 'edge', labelFa: 'هوش لبه و IIoT', labelEn: 'Edge AI & IIoT' },
  ];

  const products = [
    {
      id: '01',
      category: 'control' as CategoryKey,
      name: t('MOD_01_NAME', lang),
      desc: t('MOD_01_DESC', lang),
      specs: t('MOD_01_SPECS', lang),
      stack: t('MOD_01_STACK', lang),
      tag: 'RTIC v2 · no_std',
      color: '#c1552c',
    },
    {
      id: '02',
      category: 'control' as CategoryKey,
      name: t('MOD_02_NAME', lang),
      desc: t('MOD_02_DESC', lang),
      specs: t('MOD_02_SPECS', lang),
      stack: t('MOD_02_STACK', lang),
      tag: 'CAN-Bus · 60 FPS Slint',
      color: '#ff7f41',
    },
    {
      id: '03',
      category: 'thermal' as CategoryKey,
      name: t('MOD_03_NAME', lang),
      desc: t('MOD_03_DESC', lang),
      specs: t('MOD_03_SPECS', lang),
      stack: t('MOD_03_STACK', lang),
      tag: 'State-Space MPC',
      color: '#eab308',
    },
    {
      id: '04',
      category: 'thermal' as CategoryKey,
      name: t('MOD_04_NAME', lang),
      desc: t('MOD_04_DESC', lang),
      specs: t('MOD_04_SPECS', lang),
      stack: t('MOD_04_STACK', lang),
      tag: 'Dual PT1000 · PID',
      color: '#ff7f41',
    },
    {
      id: '05',
      category: 'thermal' as CategoryKey,
      name: t('MOD_05_NAME', lang),
      desc: t('MOD_05_DESC', lang),
      specs: t('MOD_05_SPECS', lang),
      stack: t('MOD_05_STACK', lang),
      tag: 'Cascade Inverter FOC',
      color: '#d9531e',
    },
    {
      id: '06',
      category: 'control' as CategoryKey,
      name: t('MOD_06_NAME', lang),
      desc: t('MOD_06_DESC', lang),
      specs: t('MOD_06_SPECS', lang),
      stack: t('MOD_06_STACK', lang),
      tag: 'Safety SIL-2 · ISO-13485',
      color: '#c1552c',
    },
    {
      id: '07',
      category: 'edge' as CategoryKey,
      name: t('MOD_07_NAME', lang),
      desc: t('MOD_07_DESC', lang),
      specs: t('MOD_07_SPECS', lang),
      stack: t('MOD_07_STACK', lang),
      tag: 'Edge Vision · 6 TOPS',
      color: '#ff7f41',
    },
    {
      id: '08',
      category: 'edge' as CategoryKey,
      name: t('MOD_08_NAME', lang),
      desc: t('MOD_08_DESC', lang),
      specs: t('MOD_08_SPECS', lang),
      stack: t('MOD_08_STACK', lang),
      tag: 'Embassy · Heap-Free MQTT',
      color: '#eab308',
    },
    {
      id: '09',
      category: 'edge' as CategoryKey,
      name: t('MOD_09_NAME', lang),
      desc: t('MOD_09_DESC', lang),
      specs: t('MOD_09_SPECS', lang),
      stack: t('MOD_09_STACK', lang),
      tag: 'On-Device SLM · 7B',
      color: '#ff7f41',
    },
  ];

  const filteredProducts = products.filter((p) => {
    const matchesCategory = activeCategory === 'all' || p.category === activeCategory;
    if (!matchesCategory) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.stack.toLowerCase().includes(q) ||
      p.desc.toLowerCase().includes(q) ||
      p.tag.toLowerCase().includes(q)
    );
  });

  return (
    <section id="products" className="mb-32 scroll-mt-24">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6 mb-8">
        <SectionHeading
          kicker={t('INV_SUB', lang)}
          title={t('INV_TITLE', lang)}
          lang={lang}
          className="mb-0"
        />

        {/* Search Input */}
        <div className="w-full lg:w-80 relative">
          <Search className="w-4 h-4 text-[#8f7e74] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('INV_SEARCH', lang)}
            className="w-full bg-[#161210]/90 border border-[#c1552c]/30 ps-10 pe-9 py-2.5 rounded-sm text-xs sm:text-[13px] text-[#fbfbfb] placeholder-[#8f7e74] focus:border-[#ff7f41] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[#8f7e74] hover:text-[#fbfbfb] p-1 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Segmented Category Filter with Shared-Element Spring Pill */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#14110f] border border-[#c1552c]/20 rounded-sm mb-8 w-fit">
        {categories.map((cat) => {
          const isActive = activeCategory === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => {
                setActiveCategory(cat.key);
                telemetry.track(`filter_inventory_${cat.key}`, 'cta');
              }}
              className={`relative px-4 py-2 text-xs font-semibold rounded-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive ? 'text-[#fbfbfb]' : 'text-[#8f7e74] hover:text-[#c8bcb4]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="inventoryCategoryPill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 bg-[#c1552c] rounded-xs shadow-[0_4px_16px_-4px_rgba(193,85,44,0.65)]"
                />
              )}
              <span className="relative z-10">{isRtl ? cat.labelFa : cat.labelEn}</span>
            </button>
          );
        })}
      </div>

      {/* Fluid Layout-Animated Product Grid */}
      <motion.div layout className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <AnimatePresence mode="popLayout">
          {filteredProducts.map((prod, idx) => {
            const originalIdx = products.findIndex((p) => p.id === prod.id);
            const isSelected = activeProductIndex === originalIdx;
            const chartData = liveData[originalIdx] || liveData[0];

            return (
              <SpotlightCard
                key={prod.id}
                layout
                initial={{ opacity: 0, scale: 0.96, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{
                  layout: { type: 'spring', stiffness: 360, damping: 32 },
                  duration: 0.4,
                  delay: Math.min((idx % 3) * 0.05, 0.15),
                  ease: EASE_EXPO,
                }}
                hoverLift={-4}
                className={`p-6 rounded-sm flex flex-col justify-between relative overflow-hidden group text-start ${
                  isSelected
                    ? 'surface-elevated border-[#ff7f41] shadow-[0_0_32px_rgba(193,85,44,0.28)]'
                    : 'surface-card'
                }`}
              >
                {/* Top Active / Hover Accent */}
                <div
                  className={`absolute top-0 left-0 w-full h-[2px] transition-opacity duration-300 bg-gradient-to-r from-[#c1552c] via-[#ff7f41] to-[#eab308]/70 ${
                    isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                />

                <div>
                  {/* Clean Unboxed Metadata Header */}
                  <div className="flex items-center justify-between gap-2 mb-3 text-xs">
                    <span className="font-mono font-bold text-[#ff7f41] tabular-nums">
                      {isRtl ? `ماژول ${prod.id}` : `Module ${prod.id}`}
                    </span>
                    <span className="font-mono text-[11px] text-[#8f7e74] dir-ltr" dir="ltr">
                      {prod.tag}
                    </span>
                  </div>

                  {/* Product Name */}
                  <h3
                    className={`font-display text-base sm:text-lg font-bold text-[#fbfbfb] mb-3 group-hover:text-[#ff7f41] transition-colors ${
                      isRtl ? 'leading-[1.45]' : 'leading-snug'
                    }`}
                  >
                    {prod.name}
                  </h3>

                  {/* Description */}
                  <p
                    className={`text-xs sm:text-[13px] text-[#c8bcb4] mb-4 font-normal ${
                      isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                    }`}
                  >
                    {prod.desc}
                  </p>

                  {/* Specifications */}
                  <div className="p-3 rounded-xs bg-[#0b0908]/85 border border-[#c1552c]/18 text-xs text-[#fbfbfb] mb-4">
                    <span className="text-[#ff7f41] font-semibold block mb-1 text-[11px]">
                      {t('INV_SPECS', lang)}
                    </span>
                    <span className={`text-[11px] text-[#c8bcb4] block ${isRtl ? 'leading-[1.8]' : 'font-mono leading-relaxed'}`}>
                      {prod.specs}
                    </span>
                  </div>
                </div>

                <div>
                  {/* Live Power Telemetry Chart */}
                  <div className="mb-4 pt-3 border-t border-white/6">
                    <div className="flex justify-between items-center text-[11px] font-mono text-[#8f7e74] mb-1.5">
                      <span className="flex items-center gap-1.5">
                        <Zap className="w-3 h-3 text-[#ff7f41]" />
                        <span>{isRtl ? 'پروفیل توان مصرفی' : 'Power Profile'}</span>
                      </span>
                      <span className="text-[#eab308] font-bold tabular-nums dir-ltr" dir="ltr">
                        {chartData[chartData.length - 1]?.watt} W
                      </span>
                    </div>

                    <div className="h-16 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData}>
                          <XAxis dataKey="cycle" hide />
                          <YAxis hide domain={['dataMin - 5', 'dataMax + 5']} />
                          <Tooltip content={<CustomTooltip />} />
                          <Line
                            type="monotone"
                            dataKey="watt"
                            stroke={prod.color}
                            strokeWidth={1.85}
                            dot={false}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/6">
                    <span className="font-mono text-[10px] text-[#8f7e74] truncate max-w-[165px] dir-ltr" dir="ltr">
                      {prod.stack}
                    </span>

                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03, transition: SPRING_SNAPPY }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => {
                        setActiveProductIndex(originalIdx);
                        telemetry.track(`project_3d_MOD_${prod.id}`, '3d_interaction');
                        if (onSelectProductFor3D) {
                          onSelectProductFor3D(originalIdx);
                        } else {
                          const heroEl = document.getElementById('hero');
                          heroEl?.scrollIntoView({ behavior: 'smooth' });
                        }
                      }}
                      className={`text-xs font-semibold px-3.5 py-2 rounded-sm transition-colors duration-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-[#c1552c] text-white shadow-[0_0_16px_rgba(193,85,44,0.55)]'
                          : 'border border-[#c1552c]/45 hover:border-[#ff7f41] text-[#ff7f41] hover:bg-[#c1552c]/15'
                      }`}
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>{t('INV_PROJECT_3D', lang)}</span>
                    </motion.button>
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </AnimatePresence>
      </motion.div>

      {/* Clean Empty State */}
      {filteredProducts.length === 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="surface-card p-10 rounded-sm text-center mt-4"
        >
          <p className="text-sm text-[#c8bcb4] mb-4">
            {isRtl
              ? 'ماژولی مطابق با عبارت جستجو شده پیدا نشد.'
              : 'No hardware modules matched your search filter.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveCategory('all');
            }}
            className="px-5 py-2 text-xs font-semibold bg-[#c1552c] hover:bg-[#d9531e] text-white rounded-sm cursor-pointer transition-colors"
          >
            {isRtl ? 'نمایش همه ماژول‌ها' : 'Reset Filters'}
          </button>
        </motion.div>
      )}
    </section>
  );
};

export default Inventory;
