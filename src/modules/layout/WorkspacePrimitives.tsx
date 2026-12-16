import React, { useState } from 'react';
import { motion } from 'motion/react';
import { EASE_EXPO } from '../../components/MotionPrimitives';

export interface EditorialHeaderAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
}

interface EditorialPageHeaderProps {
  kicker: string;
  title: string;
  subtitle?: string;
  metaItems?: string[];
  actions?: React.ReactNode;
  visualSrc?: string;
  visualAlt?: string;
  children?: React.ReactNode;
}

/**
 * Late-Q4-2026 Awwwards Editorial Workspace Header
 * - Quiet unboxed metadata with typographic `·` separators (zero pill clutter)
 * - Balanced display typography (`text-wrap: balance`, no all-caps shouting)
 * - Optional studio photography backdrop with measured optical scrim (>= 4.5:1 contrast)
 */
export const EditorialPageHeader: React.FC<EditorialPageHeaderProps> = ({
  kicker,
  title,
  subtitle,
  metaItems,
  actions,
  visualSrc,
  visualAlt = 'Oxide Industrial Hardware',
  children,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_EXPO }}
      className="relative overflow-hidden ws-panel"
    >
      {visualSrc && !imgFailed && (
        <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
          <img
            src={visualSrc}
            alt={visualAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center opacity-30 scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0e0e12] via-[#0e0e12]/88 to-[#0e0e12]/55 rtl:bg-gradient-to-l" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0e0e12] via-transparent to-[#0e0e12]/40" />
        </div>
      )}

      <div className="relative z-10 px-5 sm:px-7 py-6 sm:py-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#8f8d9a]">
              <span className="font-medium text-[#ff7f41]">{kicker}</span>
              {metaItems &&
                metaItems.map((item, idx) => (
                  <React.Fragment key={idx}>
                    <span aria-hidden="true" className="text-white/20">
                      ·
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">{item}</span>
                  </React.Fragment>
                ))}
            </div>

            <h1 className="font-display text-2xl sm:text-[1.75rem] font-semibold tracking-tight text-[#f5f5f7] leading-tight">
              {title}
            </h1>

            {subtitle && (
              <p className="text-xs sm:text-[13px] text-[#a1a0ab] leading-relaxed max-w-xl">
                {subtitle}
              </p>
            )}
          </div>

          {actions && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
          )}
        </div>

        {children && <div className="mt-5 pt-5 border-t border-white/[0.075]">{children}</div>}
      </div>
    </motion.section>
  );
};

export interface LedgerMetricItem {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  tone?: 'default' | 'positive' | 'warning' | 'danger' | 'accent';
  progressPct?: number;
}

const TONE_TEXT: Record<NonNullable<LedgerMetricItem['tone']>, string> = {
  default: 'text-[#f5f5f7]',
  positive: 'text-emerald-400',
  warning: 'text-amber-400',
  danger: 'text-red-400',
  accent: 'text-[#ff7f41]',
};

/**
 * Hairline-Divided Metric Ledger Strip
 * Replaces cluttered individual floating stat boxes with one architectural horizontal ledger.
 */
export const MetricLedgerStrip: React.FC<{
  items: LedgerMetricItem[];
  columns?: 3 | 4;
}> = ({ items, columns = 4 }) => {
  const gridCols =
    columns === 3
      ? 'grid-cols-1 sm:grid-cols-3'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  return (
    <div
      className={`ws-ledger-strip grid ${gridCols} divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-white/[0.075]`}
    >
      {items.map((item, idx) => (
        <div key={idx} className="px-5 py-4 flex flex-col justify-between gap-2">
          <div className="text-xs text-[#8a8895] font-medium">{item.label}</div>
          <div
            className={`font-mono text-xl sm:text-2xl font-semibold tracking-tight tabular-nums ${
              TONE_TEXT[item.tone || 'default']
            }`}
          >
            {item.value}
          </div>
          {typeof item.progressPct === 'number' && (
            <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#c1552c] to-[#ff7f41] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, item.progressPct))}%` }}
              />
            </div>
          )}
          {item.detail && (
            <div className="font-mono text-[11px] text-[#7c7a86] tabular-nums">{item.detail}</div>
          )}
        </div>
      ))}
    </div>
  );
};
