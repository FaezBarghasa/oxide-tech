import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { t } from '../lib/i18n';
import { Box, Search, X, ArrowUpRight } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import {
  SpotlightCard,
  SectionHeading,
  EASE_EXPO,
  SPRING_SNAPPY,
} from './MotionPrimitives';

interface InventoryProps {
  lang: 'fa' | 'en';
  activeProductIndex: number;
  setActiveProductIndex: (idx: number) => void;
  onSelectProductFor3D?: (idx: number) => void;
}

type CategoryKey = 'all' | 'thermal' | 'edge' | 'control';

const Inventory: React.FC<InventoryProps> = ({
  lang,
  activeProductIndex,
  setActiveProductIndex,
  onSelectProductFor3D,
}) => {
  const isRtl = lang === 'fa';
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('all');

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
    },
    {
      id: '02',
      category: 'control' as CategoryKey,
      name: t('MOD_02_NAME', lang),
      desc: t('MOD_02_DESC', lang),
      specs: t('MOD_02_SPECS', lang),
      stack: t('MOD_02_STACK', lang),
      tag: 'CAN-Bus · 60 FPS Slint',
    },
    {
      id: '03',
      category: 'thermal' as CategoryKey,
      name: t('MOD_03_NAME', lang),
      desc: t('MOD_03_DESC', lang),
      specs: t('MOD_03_SPECS', lang),
      stack: t('MOD_03_STACK', lang),
      tag: 'State-Space MPC',
    },
    {
      id: '04',
      category: 'thermal' as CategoryKey,
      name: t('MOD_04_NAME', lang),
      desc: t('MOD_04_DESC', lang),
      specs: t('MOD_04_SPECS', lang),
      stack: t('MOD_04_STACK', lang),
      tag: 'Dual PT1000 · PID',
    },
    {
      id: '05',
      category: 'thermal' as CategoryKey,
      name: t('MOD_05_NAME', lang),
      desc: t('MOD_05_DESC', lang),
      specs: t('MOD_05_SPECS', lang),
      stack: t('MOD_05_STACK', lang),
      tag: 'Cascade Inverter FOC',
    },
    {
      id: '06',
      category: 'control' as CategoryKey,
      name: t('MOD_06_NAME', lang),
      desc: t('MOD_06_DESC', lang),
      specs: t('MOD_06_SPECS', lang),
      stack: t('MOD_06_STACK', lang),
      tag: 'Safety SIL-2 · ISO-13485',
    },
    {
      id: '07',
      category: 'edge' as CategoryKey,
      name: t('MOD_07_NAME', lang),
      desc: t('MOD_07_DESC', lang),
      specs: t('MOD_07_SPECS', lang),
      stack: t('MOD_07_STACK', lang),
      tag: 'Edge Vision · 6 TOPS',
    },
    {
      id: '08',
      category: 'edge' as CategoryKey,
      name: t('MOD_08_NAME', lang),
      desc: t('MOD_08_DESC', lang),
      specs: t('MOD_08_SPECS', lang),
      stack: t('MOD_08_STACK', lang),
      tag: 'Embassy · Heap-Free MQTT',
    },
    {
      id: '09',
      category: 'edge' as CategoryKey,
      name: t('MOD_09_NAME', lang),
      desc: t('MOD_09_DESC', lang),
      specs: t('MOD_09_SPECS', lang),
      stack: t('MOD_09_STACK', lang),
      tag: 'On-Device SLM · 7B',
    },
  ];

  const getCategoryCount = (key: CategoryKey) =>
    key === 'all' ? products.length : products.filter((p) => p.category === key).length;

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
    <section id="products" className="mb-20 sm:mb-28 lg:mb-36 scroll-mt-24">
      {/* Header & Precision Search Field */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-5 sm:gap-6 mb-6 sm:mb-8">
        <SectionHeading
          chapter={isRtl ? '۰۳' : '03'}
          kicker={t('INV_SUB', lang)}
          title={t('INV_TITLE', lang)}
          lang={lang}
          className="mb-0"
        />

        <div className="w-full lg:w-80 relative">
          <Search className="w-4 h-4 text-[#7e7b86] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('INV_SEARCH', lang)}
            className="w-full h-11 sm:h-10 bg-[#0e0e12] border border-white/10 ps-10 pe-11 sm:pe-9 rounded-sm text-base sm:text-[13px] text-[#f8f8fa] placeholder-[#7e7b86] focus:border-[#ff7f41] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute end-1 sm:end-2 top-1/2 -translate-y-1/2 text-[#7e7b86] hover:text-[#f8f8fa] w-10 h-10 sm:w-7 sm:h-7 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Functional Segmented Filter Rail (Horizontal Snap on Mobile) + Tabular Result Count */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
        <div className="w-full sm:w-fit overflow-x-auto no-scrollbar snap-x snap-mandatory">
          <div className="inline-flex flex-nowrap items-center gap-1 p-1 bg-[#0e0e12] border border-white/[0.09] rounded-sm min-w-max">
            {categories.map((cat) => {
              const isActive = activeCategory === cat.key;
              const count = getCategoryCount(cat.key);
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat.key);
                    telemetry.track(`filter_inventory_${cat.key}`, 'cta');
                  }}
                  className={`relative snap-start min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2 ${
                    isActive ? 'text-[#f8f8fa]' : 'text-[#8c8996] hover:text-[#d4d1da]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="inventoryCategoryPill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 bg-[#1a1a21] border border-white/12 rounded-xs"
                    />
                  )}
                  <span className="relative z-10">{isRtl ? cat.labelFa : cat.labelEn}</span>
                  <span
                    className={`relative z-10 font-mono text-[10px] tabular-nums ${
                      isActive ? 'text-[#ff7f41]' : 'text-[#63606c]'
                    }`}
                  >
                    0{count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="font-mono text-[11px] text-[#7e7b86] tabular-nums shrink-0">
          {isRtl
            ? `نمایش ${filteredProducts.length} از ${products.length} ماژول`
            : `Showing 0${filteredProducts.length} / 0${products.length} modules`}
        </div>
      </div>

      {/* Single-Elevation Hardware Catalog Grid with Smooth Layout Physics */}
      <motion.div layout className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
        <AnimatePresence mode="popLayout">
          {filteredProducts.map((prod, idx) => {
            const originalIdx = products.findIndex((p) => p.id === prod.id);
            const isSelected = activeProductIndex === originalIdx;

            return (
              <SpotlightCard
                key={prod.id}
                layout
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{
                  layout: { type: 'spring', stiffness: 380, damping: 34 },
                  duration: 0.34,
                  delay: Math.min((idx % 3) * 0.045, 0.14),
                  ease: EASE_EXPO,
                }}
                hoverLift={-2}
                className={`p-5 sm:p-6 rounded-sm flex flex-col justify-between text-start relative overflow-hidden ${
                  isSelected
                    ? 'surface-elevated border-[#ff7f41]/55'
                    : 'surface-card'
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-0 right-0 h-[2px] bg-[#ff7f41]"
                  />
                )}

                <div>
                  {/* Clean Unboxed Metadata Row */}
                  <div className="flex items-baseline justify-between gap-2 mb-3.5 sm:mb-4 text-xs">
                    <span className="font-mono font-semibold text-[#ff7f41] tabular-nums shrink-0">
                      {isRtl ? `ماژول ${prod.id}` : `Module ${prod.id}`}
                    </span>
                    <span className="font-mono text-[11px] text-[#7e7b86] dir-ltr truncate" dir="ltr">
                      {prod.tag}
                    </span>
                  </div>

                  {/* Product Title */}
                  <h3
                    className={`font-display text-base sm:text-lg font-bold text-[#f8f8fa] mb-2.5 ${
                      isRtl ? 'leading-[1.45]' : 'tracking-tight leading-snug'
                    }`}
                  >
                    {prod.name}
                  </h3>

                  {/* Description */}
                  <p
                    className={`text-[13px] text-[#b8b5be] mb-5 sm:mb-6 font-normal ${
                      isRtl ? 'leading-[1.92]' : 'leading-relaxed'
                    }`}
                  >
                    {prod.desc}
                  </p>
                </div>

                <div className="space-y-4">
                  {/* Hairline-Separated Hardware Specifications */}
                  <div className="pt-3.5 border-t border-white/[0.08] space-y-1.5">
                    <div className="text-[11px] text-[#7e7b86] font-medium">
                      {t('INV_SPECS', lang)}
                    </div>
                    <p
                      className={`text-[11px] text-[#9e9aa6] ${
                        isRtl ? 'leading-[1.8]' : 'font-mono leading-relaxed'
                      }`}
                    >
                      {prod.specs}
                    </p>
                  </div>

                  {/* Footer Action Row */}
                  <div className="pt-3.5 border-t border-white/[0.08] flex items-center justify-between gap-3">
                    <span
                      className="font-mono text-[10px] text-[#7e7b86] truncate max-w-[150px] sm:max-w-[160px] dir-ltr"
                      dir="ltr"
                    >
                      {prod.stack}
                    </span>

                    <button
                      type="button"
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
                      className={`min-h-[44px] sm:min-h-0 sm:h-8 px-3.5 sm:px-3 rounded-sm text-xs font-medium transition-all duration-150 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] group ${
                        isSelected
                          ? 'bg-[#c1552c] text-white'
                          : 'border border-white/14 hover:border-[#ff7f41] text-[#d4d1da] hover:text-[#ff7f41]'
                      }`}
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>{t('INV_PROJECT_3D', lang)}</span>
                      <ArrowUpRight className="w-3 h-3 opacity-60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </button>
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </AnimatePresence>
      </motion.div>

      {/* Clean Empty State */}
      {filteredProducts.length === 0 && (
        <div className="surface-card p-8 sm:p-10 rounded-sm text-center mt-4">
          <p className="text-sm text-[#b8b5be] mb-4">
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
            className="min-h-[44px] sm:min-h-0 sm:h-9 px-5 sm:px-4 text-xs font-semibold bg-[#c1552c] hover:bg-[#d9531e] text-white rounded-sm cursor-pointer transition-colors"
          >
            {isRtl ? 'نمایش همه ماژول‌ها' : 'Reset Filters'}
          </button>
        </div>
      )}
    </section>
  );
};

export default Inventory;
