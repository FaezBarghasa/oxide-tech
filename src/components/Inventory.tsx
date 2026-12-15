import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { t } from '../lib/i18n';
import { Box, Search, X } from 'lucide-react';
import { telemetry } from '../lib/analytics';
import { SpotlightCard, SectionHeading, EASE_EXPO, SPRING_SNAPPY } from './MotionPrimitives';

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
      nominalPower: '3.2 W',
    },
    {
      id: '02',
      category: 'control' as CategoryKey,
      name: t('MOD_02_NAME', lang),
      desc: t('MOD_02_DESC', lang),
      specs: t('MOD_02_SPECS', lang),
      stack: t('MOD_02_STACK', lang),
      tag: 'CAN-Bus · 60 FPS Slint',
      nominalPower: '12.5 W',
    },
    {
      id: '03',
      category: 'thermal' as CategoryKey,
      name: t('MOD_03_NAME', lang),
      desc: t('MOD_03_DESC', lang),
      specs: t('MOD_03_SPECS', lang),
      stack: t('MOD_03_STACK', lang),
      tag: 'State-Space MPC',
      nominalPower: '45.0 W',
    },
    {
      id: '04',
      category: 'thermal' as CategoryKey,
      name: t('MOD_04_NAME', lang),
      desc: t('MOD_04_DESC', lang),
      specs: t('MOD_04_SPECS', lang),
      stack: t('MOD_04_STACK', lang),
      tag: 'Dual PT1000 · PID',
      nominalPower: '1.8 W',
    },
    {
      id: '05',
      category: 'thermal' as CategoryKey,
      name: t('MOD_05_NAME', lang),
      desc: t('MOD_05_DESC', lang),
      specs: t('MOD_05_SPECS', lang),
      stack: t('MOD_05_STACK', lang),
      tag: 'Cascade Inverter FOC',
      nominalPower: '85.0 W',
    },
    {
      id: '06',
      category: 'control' as CategoryKey,
      name: t('MOD_06_NAME', lang),
      desc: t('MOD_06_DESC', lang),
      specs: t('MOD_06_SPECS', lang),
      stack: t('MOD_06_STACK', lang),
      tag: 'Safety SIL-2 · ISO-13485',
      nominalPower: '120.0 W',
    },
    {
      id: '07',
      category: 'edge' as CategoryKey,
      name: t('MOD_07_NAME', lang),
      desc: t('MOD_07_DESC', lang),
      specs: t('MOD_07_SPECS', lang),
      stack: t('MOD_07_STACK', lang),
      tag: 'Edge Vision · 6 TOPS',
      nominalPower: '8.4 W',
    },
    {
      id: '08',
      category: 'edge' as CategoryKey,
      name: t('MOD_08_NAME', lang),
      desc: t('MOD_08_DESC', lang),
      specs: t('MOD_08_SPECS', lang),
      stack: t('MOD_08_STACK', lang),
      tag: 'Embassy · Heap-Free MQTT',
      nominalPower: '2.1 W',
    },
    {
      id: '09',
      category: 'edge' as CategoryKey,
      name: t('MOD_09_NAME', lang),
      desc: t('MOD_09_DESC', lang),
      specs: t('MOD_09_SPECS', lang),
      stack: t('MOD_09_STACK', lang),
      tag: 'On-Device SLM · 7B',
      nominalPower: '15.0 W',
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
      {/* Header & Search */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6 mb-7">
        <SectionHeading
          kicker={t('INV_SUB', lang)}
          title={t('INV_TITLE', lang)}
          lang={lang}
          className="mb-0"
        />

        <div className="w-full lg:w-76 relative">
          <Search className="w-4 h-4 text-[#7e7b86] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('INV_SEARCH', lang)}
            className="w-full h-10 bg-[#111114] border border-white/10 ps-10 pe-9 rounded-sm text-xs sm:text-[13px] text-[#f8f8fa] placeholder-[#7e7b86] focus:border-[#ff7f41] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[#7e7b86] hover:text-[#f8f8fa] p-1 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Functional Segmented Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111114] border border-white/8 rounded-sm mb-8 w-fit">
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
              className={`relative px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive ? 'text-[#f8f8fa]' : 'text-[#7e7b86] hover:text-[#d4d1da]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="inventoryCategoryPill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 bg-[#1e1e24] border border-white/10 rounded-xs"
                />
              )}
              <span className="relative z-10">{isRtl ? cat.labelFa : cat.labelEn}</span>
            </button>
          );
        })}
      </div>

      {/* Single-Elevation Hardware Catalog Grid (Zero Nested Boxes / Zero Fake Random Sparklines) */}
      <motion.div layout className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <AnimatePresence mode="popLayout">
          {filteredProducts.map((prod, idx) => {
            const originalIdx = products.findIndex((p) => p.id === prod.id);
            const isSelected = activeProductIndex === originalIdx;

            return (
              <SpotlightCard
                key={prod.id}
                layout
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{
                  layout: { type: 'spring', stiffness: 380, damping: 34 },
                  duration: 0.3,
                  delay: Math.min((idx % 3) * 0.04, 0.12),
                  ease: EASE_EXPO,
                }}
                hoverLift={-2}
                className={`p-6 rounded-sm flex flex-col justify-between text-start ${
                  isSelected
                    ? 'surface-elevated border-[#ff7f41]/65'
                    : 'surface-card'
                }`}
              >
                <div>
                  {/* Clean Unboxed Metadata Row */}
                  <div className="flex items-center justify-between gap-2 mb-3 text-xs">
                    <span className="font-mono font-semibold text-[#ff7f41] tabular-nums">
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
                    className={`text-xs sm:text-[13px] text-[#b8b5be] mb-5 font-normal ${
                      isRtl ? 'leading-[1.9]' : 'leading-relaxed'
                    }`}
                  >
                    {prod.desc}
                  </p>
                </div>

                <div className="space-y-4">
                  {/* Hairline-Separated Hardware Specifications (No Nested Box) */}
                  <div className="pt-3.5 border-t border-white/8 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="text-[#7e7b86] font-medium">{t('INV_SPECS', lang)}</span>
                      <span className="font-mono text-[#d4d1da] font-semibold tabular-nums dir-ltr" dir="ltr">
                        {prod.nominalPower}
                      </span>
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
                  <div className="pt-3.5 border-t border-white/8 flex items-center justify-between gap-3">
                    <span className="font-mono text-[10px] text-[#7e7b86] truncate max-w-[160px] dir-ltr" dir="ltr">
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
                      className={`h-8 px-3 rounded-sm text-xs font-medium transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] ${
                        isSelected
                          ? 'bg-[#c1552c] text-white'
                          : 'border border-white/14 hover:border-[#ff7f41] text-[#d4d1da] hover:text-[#ff7f41]'
                      }`}
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>{t('INV_PROJECT_3D', lang)}</span>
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
        <div className="surface-card p-10 rounded-sm text-center mt-4">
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
            className="h-9 px-4 text-xs font-semibold bg-[#c1552c] hover:bg-[#d9531e] text-white rounded-sm cursor-pointer transition-colors"
          >
            {isRtl ? 'نمایش همه ماژول‌ها' : 'Reset Filters'}
          </button>
        </div>
      )}
    </section>
  );
};

export default Inventory;
