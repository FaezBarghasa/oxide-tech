import React, { useRef, useCallback } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';

export const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 420, damping: 28, mass: 0.8 };
export const SPRING_GENTLE = { type: 'spring' as const, stiffness: 280, damping: 26, mass: 0.9 };
export const EASE_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface SpotlightCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  className?: string;
  hoverLift?: number;
}

/**
 * Hardware-grade interactive card with pointer-tracking anodized-copper
 * rim lighting and spring elevation. Uses CSS custom properties directly on
 * the DOM node so pointer tracking triggers zero React re-renders.
 */
export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  children,
  className = '',
  hoverLift = -4,
  onMouseMove,
  ...rest
}) => {
  const cardRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const el = cardRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
        el.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
      }
      if (onMouseMove) onMouseMove(e);
    },
    [onMouseMove]
  );

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      whileHover={hoverLift ? { y: hoverLift, transition: SPRING_SNAPPY } : undefined}
      className={`spotlight-card ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

interface SectionHeadingProps {
  kicker: string;
  title: string;
  description?: string;
  lang: 'fa' | 'en';
  className?: string;
}

/**
 * Choreographed section header with masked kinetic title reveal and
 * RTL-aware drawing copper hairline rule.
 */
export const SectionHeading: React.FC<SectionHeadingProps> = ({
  kicker,
  title,
  description,
  lang,
  className = 'mb-14',
}) => {
  const isRtl = lang === 'fa';
  // Clean leading comment slashes if present in translation strings
  const cleanKicker = kicker.replace(/^\/\/\s*/, '');

  return (
    <motion.div
      className={`text-start ${className}`}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-70px' }}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: 0.08 } },
      }}
    >
      <motion.span
        variants={{
          hidden: { opacity: 0, x: isRtl ? 14 : -14 },
          visible: { opacity: 1, x: 0, transition: { duration: 0.45, ease: EASE_EXPO } },
        }}
        className={`text-xs font-semibold text-[#ff7f41] block mb-2.5 ${
          isRtl ? 'font-sans' : 'font-mono uppercase tracking-[0.14em]'
        }`}
      >
        {cleanKicker}
      </motion.span>

      <div className="overflow-hidden py-1">
        <motion.h2
          variants={{
            hidden: { opacity: 0, y: '65%' },
            visible: { opacity: 1, y: '0%', transition: { duration: 0.6, ease: EASE_EXPO } },
          }}
          className={`font-display text-3xl sm:text-4xl md:text-5xl text-[#fbfbfb] font-extrabold ${
            isRtl ? 'leading-[1.35]' : 'tracking-tight leading-[1.15]'
          }`}
        >
          {title}
        </motion.h2>
      </div>

      {description && (
        <motion.p
          variants={{
            hidden: { opacity: 0, y: 12 },
            visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_EXPO } },
          }}
          className={`text-sm sm:text-[15px] text-[#c8bcb4] mt-3 max-w-2xl ${
            isRtl ? 'leading-[1.9] font-normal' : 'leading-relaxed font-normal'
          }`}
        >
          {description}
        </motion.p>
      )}

      <motion.div
        variants={{
          hidden: { scaleX: 0, opacity: 0 },
          visible: { scaleX: 1, opacity: 1, transition: { duration: 0.65, ease: EASE_EXPO } },
        }}
        style={{ transformOrigin: isRtl ? 'right center' : 'left center' }}
        className="h-[2px] w-24 bg-gradient-to-r from-[#c1552c] via-[#ff7f41] to-[#eab308]/60 mt-4 rounded-full"
      />
    </motion.div>
  );
};
