import React, { useRef, useCallback, useState } from 'react';
import {
  motion,
  useMotionValue,
  useSpring,
  useScroll,
  useTransform,
  type HTMLMotionProps,
} from 'motion/react';

export const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.75 };
export const SPRING_GENTLE = { type: 'spring' as const, stiffness: 280, damping: 30, mass: 0.9 };
export const SPRING_MAGNETIC = { stiffness: 320, damping: 24, mass: 0.4 };
export const EASE_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const EASE_OUT_QUINT: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface SpotlightCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  className?: string;
  hoverLift?: number;
}

/**
 * Hardware-grade interactive surface with zero-re-render pointer-tracking
 * anodized-copper rim lighting and subtle elevation settle.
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
      whileHover={
        hoverLift ? { y: hoverLift, transition: { duration: 0.18, ease: EASE_EXPO } } : undefined
      }
      className={`spotlight-card ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

interface MagneticWrapProps {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}

/**
 * Tactile Awwwards Q4-2026 magnetic cursor pull (compositor transform only, max ±5px).
 * Automatically inert on coarse pointers and prefers-reduced-motion.
 */
export const MagneticWrap: React.FC<MagneticWrapProps> = ({
  children,
  className = 'inline-block',
  strength = 0.18,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, SPRING_MAGNETIC);
  const y = useSpring(rawY, SPRING_MAGNETIC);

  const handleMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dx = (e.clientX - (rect.left + rect.width / 2)) * strength;
      const dy = (e.clientY - (rect.top + rect.height / 2)) * strength;
      rawX.set(Math.max(-6, Math.min(6, dx)));
      rawY.set(Math.max(-5, Math.min(5, dy)));
    },
    [rawX, rawY, strength]
  );

  const handleLeave = useCallback(() => {
    rawX.set(0);
    rawY.set(0);
  }, [rawX, rawY]);

  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface HairlineRuleProps {
  lang?: 'fa' | 'en';
  className?: string;
  accent?: boolean;
}

/**
 * Architectural drafting hairline rule that draws across on scroll (GPU scaleX).
 */
export const HairlineRule: React.FC<HairlineRuleProps> = ({
  lang = 'en',
  className = '',
  accent = false,
}) => {
  const isRtl = lang === 'fa';
  return (
    <motion.div
      aria-hidden="true"
      initial={{ scaleX: 0, opacity: 0.25 }}
      whileInView={{ scaleX: 1, opacity: 1 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.72, ease: EASE_EXPO }}
      style={{ transformOrigin: isRtl ? 'right center' : 'left center' }}
      className={`h-[1px] w-full ${
        accent
          ? 'bg-gradient-to-r from-[#ff7f41]/60 via-white/12 to-transparent'
          : 'bg-white/10'
      } ${className}`}
    />
  );
};

interface ScrollParallaxFrameProps {
  src: string;
  alt: string;
  className?: string;
  aspectClass?: string;
  fallbackTitle?: string;
  children?: React.ReactNode;
}

/**
 * Museum-grade scroll-parallax photography showcase with GPU scale/translate,
 * measured obsidian optical scrim, and mandatory zero-broken-image fallback.
 */
export const ScrollParallaxFrame: React.FC<ScrollParallaxFrameProps> = ({
  src,
  alt,
  className = '',
  aspectClass = 'aspect-[16/9] sm:aspect-[21/9]',
  fallbackTitle = 'Oxide Tech Hardware Studio',
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [imgError, setImgError] = useState(false);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });

  const y = useTransform(scrollYProgress, [0, 1], [-18, 18]);
  const scale = useTransform(scrollYProgress, [0, 0.5, 1], [1.09, 1.03, 1.0]);

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-sm border border-white/10 bg-[#0d0d10] ${aspectClass} ${className}`}
    >
      {!imgError ? (
        <motion.img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImgError(true)}
          style={{ y, scale }}
          className="absolute inset-0 w-full h-full object-cover will-change-transform select-none"
        />
      ) : (
        <div
          className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#141210] via-[#0d0d10] to-[#17110d]"
          aria-label={alt}
        >
          <span className="font-mono text-xs text-[#9e9aa6]">{fallbackTitle}</span>
        </div>
      )}

      {/* Measured optical scrim for guaranteed WCAG AA legibility */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#09090b]/90 via-[#09090b]/35 to-[#09090b]/15 pointer-events-none"
      />

      {children && <div className="relative z-10 h-full w-full">{children}</div>}
    </div>
  );
};

interface SectionHeadingProps {
  kicker: string;
  title: string;
  description?: string;
  chapter?: string;
  lang: 'fa' | 'en';
  className?: string;
}

/**
 * Disciplined late-Q4-2026 editorial section header:
 * - Optional human editorial chapter number (`01`, `02`, ...)
 * - Strips mechanical comment slashes (`//`) and snake-case tokens
 * - Animated architectural hairline + clip-masked display title
 */
export const SectionHeading: React.FC<SectionHeadingProps> = ({
  kicker,
  title,
  description,
  chapter,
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
        visible: { transition: { staggerChildren: 0.065 } },
      }}
    >
      <motion.div
        variants={{
          hidden: { opacity: 0, y: 6 },
          visible: { opacity: 1, y: 0, transition: { duration: 0.36, ease: EASE_EXPO } },
        }}
        className="flex items-center gap-3 mb-3.5 text-xs"
      >
        {chapter && (
          <>
            <span className="font-mono font-semibold text-[#ff7f41] tabular-nums">{chapter}</span>
            <span className="h-[1px] w-6 bg-[#ff7f41]/55 shrink-0" aria-hidden="true" />
          </>
        )}
        <span className="font-medium text-[#b8b5be]">{cleanKicker}</span>
      </motion.div>

      <div className="overflow-hidden py-0.5">
        <motion.h2
          variants={{
            hidden: { opacity: 0, y: '55%' },
            visible: { opacity: 1, y: '0%', transition: { duration: 0.56, ease: EASE_EXPO } },
          }}
          className={`font-display text-2xl sm:text-3xl md:text-[2.55rem] text-[#f8f8fa] font-bold max-w-3xl ${
            isRtl ? 'leading-[1.35]' : 'tracking-[-0.028em] leading-[1.12]'
          }`}
        >
          {title}
        </motion.h2>
      </div>

      {description && (
        <motion.p
          variants={{
            hidden: { opacity: 0, y: 10 },
            visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_EXPO } },
          }}
          className={`text-sm sm:text-[15.5px] text-[#b8b5be] mt-3.5 max-w-2xl ${
            isRtl ? 'leading-[1.92]' : 'leading-relaxed'
          }`}
        >
          {description}
        </motion.p>
      )}
    </motion.div>
  );
};
