import React, { useRef, useCallback } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';

export const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.75 };
export const SPRING_GENTLE = { type: 'spring' as const, stiffness: 300, damping: 28, mass: 0.85 };
export const EASE_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface SpotlightCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  className?: string;
  hoverLift?: number;
}

/**
 * Hardware-grade interactive surface with zero-re-render pointer-tracking
 * anodized-copper rim lighting. Restrained lift keeps layout crisp and grounded.
 */
export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  children,
  className = '',
  hoverLift = -2,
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
      whileHover={hoverLift ? { y: hoverLift, transition: { duration: 0.18, ease: EASE_EXPO } } : undefined}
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
 * Disciplined editorial section header:
 * - Strips mechanical comment slashes (`//`) and snake-case tokens
 * - Clean unboxed kicker, balanced display headline, crisp hairline rule
 */
export const SectionHeading: React.FC<SectionHeadingProps> = ({
  kicker,
  title,
  description,
  lang,
  className = 'mb-12',
}) => {
  const isRtl = lang === 'fa';
  const cleanKicker = kicker
    .replace(/^\/\/\s*/, '')
    .replace(/^\[|\]$/g, '')
    .replace(/_/g, ' ')
    .trim();

  return (
    <motion.div
      className={`text-start ${className}`}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-60px' }}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: 0.06 } },
      }}
    >
      <motion.span
        variants={{
          hidden: { opacity: 0, y: 6 },
          visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE_EXPO } },
        }}
        className="text-xs font-medium text-[#ff7f41] block mb-2.5"
      >
        {cleanKicker}
      </motion.span>

      <div className="overflow-hidden py-0.5">
        <motion.h2
          variants={{
            hidden: { opacity: 0, y: '45%' },
            visible: { opacity: 1, y: '0%', transition: { duration: 0.48, ease: EASE_EXPO } },
          }}
          className={`font-display text-2xl sm:text-3xl md:text-[2.35rem] text-[#f8f8fa] font-bold max-w-3xl ${
            isRtl ? 'leading-[1.36]' : 'tracking-[-0.025em] leading-[1.14]'
          }`}
        >
          {title}
        </motion.h2>
      </div>

      {description && (
        <motion.p
          variants={{
            hidden: { opacity: 0, y: 8 },
            visible: { opacity: 1, y: 0, transition: { duration: 0.42, ease: EASE_EXPO } },
          }}
          className={`text-sm sm:text-[15px] text-[#b8b5be] mt-3 max-w-2xl ${
            isRtl ? 'leading-[1.9]' : 'leading-relaxed'
          }`}
        >
          {description}
        </motion.p>
      )}
    </motion.div>
  );
};
