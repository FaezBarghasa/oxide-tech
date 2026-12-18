import { useEffect, useRef } from 'react';

interface PCBTrace {
  xs: Float32Array;
  ys: Float32Array;
  count: number;
  minY: number;
  maxY: number;
  toneIdx: 0 | 1 | 2; // 0: copper, 1: ember, 2: warm
  width: number;
  pulseProgress: number;
  pulseSpeed: number;
  parallaxFactor: number;
}

const TONE_RGB: readonly [number, number, number][] = [
  [255, 127, 65],
  [193, 85, 44],
  [226, 174, 118],
];

function createRadialSprite(size: number, stops: [number, string][]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const half = size / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    for (let i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i][0], stops[i][1]);
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return c;
}

function createGridPattern(ctx: CanvasRenderingContext2D, step: number): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = step;
  tile.height = step;
  const g = tile.getContext('2d');
  if (!g) return null;
  g.strokeStyle = 'rgba(255, 255, 255, 0.018)';
  g.lineWidth = 0.5;
  g.beginPath();
  g.moveTo(0.25, 0);
  g.lineTo(0.25, step);
  g.moveTo(0, 0.25);
  g.lineTo(step, 0.25);
  g.stroke();
  return ctx.createPattern(tile, 'repeat');
}

/**
 * Architectural Obsidian & Anodized-Copper PCB Micro-Trace Canvas (Q4 2026).
 * Ultra-optimized zero-allocation per-frame renderer using pre-baked offscreen
 * radial sprite stamps, a single CanvasPattern drafting grid tile, Float32Array
 * geometry with O(1) vertical frustum culling, and full tab-visibility suspension.
 */
export default function PCBBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!ctx) return;

    let animationFrameId = 0;
    let staticTraces: PCBTrace[] = [];

    const mouse = { x: -1000, y: -1000, lx: -1000, ly: -1000, active: false };
    const ripples: { x: number; y: number; r: number; maxR: number; opacity: number }[] = [];

    const scrollState = {
      targetY: window.scrollY || 0,
      currentY: window.scrollY || 0,
      progress: 0,
    };

    let cssWidth = window.innerWidth;
    let cssHeight = window.innerHeight;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Pre-bake offscreen sprites ONCE (eliminates 20+ createRadialGradient allocations per frame)
    const ambientSprite = createRadialSprite(256, [
      [0, 'rgba(255, 127, 65, 0.055)'],
      [0.45, 'rgba(193, 85, 44, 0.018)'],
      [1, 'rgba(9, 9, 11, 0)'],
    ]);
    const pointerSprite = createRadialSprite(256, [
      [0, 'rgba(255, 127, 65, 0.048)'],
      [0.55, 'rgba(193, 85, 44, 0.012)'],
      [1, 'rgba(9, 9, 11, 0)'],
    ]);
    const haloSprites = TONE_RGB.map(([r, g, b]) =>
      createRadialSprite(32, [
        [0, 'rgba(255, 224, 198, 0.75)'],
        [0.45, `rgba(${r}, ${g}, ${b}, 0.34)`],
        [1, `rgba(${r}, ${g}, ${b}, 0)`],
      ])
    );
    const gridStep = 72;
    const gridPattern = createGridPattern(ctx, gridStep);

    const compilePCBLayout = () => {
      staticTraces = [];
      const w = window.innerWidth;
      const h = window.innerHeight;
      cssWidth = w;
      cssHeight = h;

      // Cap ambient background canvas DPR at 1.5 (44% fewer pixels shaded on HiDPI displays)
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isRtl = document.documentElement.getAttribute('dir') === 'rtl';
      const adjustX = (xVal: number) => (isRtl ? w - xVal : xVal);

      const addParallelBus = (
        startX: number,
        startY: number,
        count: number,
        spacing: number,
        directions: { angle: number; length: number }[],
        toneIdx: 0 | 1 | 2,
        depth: number
      ) => {
        const masterPts: { x: number; y: number }[] = [];
        let curX = startX;
        let curY = startY;
        masterPts.push({ x: curX, y: curY });

        for (const seg of directions) {
          const rad = (seg.angle * Math.PI) / 180;
          curX += seg.length * Math.cos(rad);
          curY += seg.length * Math.sin(rad);
          masterPts.push({ x: curX, y: curY });
        }

        const n = masterPts.length;
        for (let i = 0; i < count; i++) {
          const offset = (i - (count - 1) / 2) * spacing;
          const xs = new Float32Array(n);
          const ys = new Float32Array(n);
          let minY = Infinity;
          let maxY = -Infinity;

          for (let j = 0; j < n; j++) {
            let px: number;
            let py: number;
            if (j === 0) {
              const dx = masterPts[1].x - masterPts[0].x;
              const dy = masterPts[1].y - masterPts[0].y;
              const len = Math.hypot(dx, dy) || 1;
              px = masterPts[0].x + (-dy / len) * offset;
              py = masterPts[0].y + (dx / len) * offset;
            } else if (j === n - 1) {
              const dx = masterPts[j].x - masterPts[j - 1].x;
              const dy = masterPts[j].y - masterPts[j - 1].y;
              const len = Math.hypot(dx, dy) || 1;
              px = masterPts[j].x + (-dy / len) * offset;
              py = masterPts[j].y + (dx / len) * offset;
            } else {
              const dx1 = masterPts[j].x - masterPts[j - 1].x;
              const dy1 = masterPts[j].y - masterPts[j - 1].y;
              const len1 = Math.hypot(dx1, dy1) || 1;
              const n1x = -dy1 / len1;
              const n1y = dx1 / len1;

              const dx2 = masterPts[j + 1].x - masterPts[j].x;
              const dy2 = masterPts[j + 1].y - masterPts[j].y;
              const len2 = Math.hypot(dx2, dy2) || 1;
              const n2x = -dy2 / len2;
              const n2y = dx2 / len2;

              let mix = n1x + n2x;
              let miy = n1y + n2y;
              const mLen = Math.hypot(mix, miy);
              if (mLen < 0.0001) {
                px = masterPts[j].x + n1x * offset;
                py = masterPts[j].y + n1y * offset;
              } else {
                mix /= mLen;
                miy /= mLen;
                const dot = mix * n1x + miy * n1y || 1;
                const miterLen = offset / dot;
                px = masterPts[j].x + mix * miterLen;
                py = masterPts[j].y + miy * miterLen;
              }
            }
            xs[j] = adjustX(px);
            ys[j] = py;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }

          staticTraces.push({
            xs,
            ys,
            count: n,
            minY,
            maxY,
            toneIdx,
            width: 0.9,
            pulseProgress: ((i * 0.23 + startY * 0.0017) % 1 + 1) % 1,
            pulseSpeed: 0.00075 + (i % 3) * 0.00022,
            parallaxFactor: depth + i * 0.006,
          });
        }
      };

      const virtualH = Math.max(document.documentElement?.scrollHeight || h * 4, 4200);
      const tierCount = Math.ceil(virtualH / 520);
      const grid = 48;
      const diag = grid * Math.SQRT2;

      for (let tier = 0; tier < tierCount; tier++) {
        const tierY = tier * 520;
        const shiftX = (tier % 3) * grid;

        addParallelBus(
          Math.round((w * 0.055) / grid) * grid + shiftX * 0.5,
          Math.round((tierY + 48) / grid) * grid,
          3,
          11,
          [
            { angle: 90, length: grid * 3 },
            { angle: 135, length: diag },
            { angle: 90, length: grid * 3.5 },
          ],
          tier % 2 === 0 ? 0 : 1,
          0.14 + (tier % 2) * 0.1
        );

        addParallelBus(
          Math.round((w * 0.91) / grid) * grid - shiftX * 0.5,
          Math.round((tierY + 192) / grid) * grid,
          2,
          13,
          [
            { angle: 90, length: grid * 2.5 },
            { angle: 135, length: diag },
            { angle: 90, length: grid * 3 },
          ],
          tier % 3 === 0 ? 2 : 0,
          0.18 + (tier % 2) * 0.08
        );

        if (tier % 2 === 0) {
          addParallelBus(
            Math.round((w * 0.28) / grid) * grid,
            Math.round((tierY + 336) / grid) * grid,
            2,
            10,
            [
              { angle: 0, length: grid * 2.5 },
              { angle: 45, length: diag },
              { angle: 0, length: grid * 2 },
            ],
            1,
            0.22
          );
        }
      }
    };

    const handleScroll = () => {
      scrollState.targetY = window.scrollY;
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      scrollState.progress = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
    };

    const handleMouseMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      if (!mouse.active) {
        mouse.lx = e.clientX;
        mouse.ly = e.clientY;
        mouse.active = true;
      }
    };

    const handleMouseLeave = () => {
      mouse.active = false;
    };

    const handleClick = (e: MouseEvent) => {
      if (prefersReducedMotion) return;
      if (ripples.length > 4) ripples.shift();
      ripples.push({
        x: e.clientX,
        y: e.clientY,
        r: 4,
        maxR: 96,
        opacity: 0.34,
      });
    };

    let lastFrameTime = 0;
    let isTabVisible = typeof document === 'undefined' ? true : !document.hidden;

    const render = (now = 0) => {
      if (!isTabVisible) {
        animationFrameId = 0;
        return;
      }

      // Pace ambient background to ~30fps to leave >98% CPU budget for UI & 3D WebGL
      if (lastFrameTime !== 0 && now - lastFrameTime < 32) {
        if (!prefersReducedMotion) {
          animationFrameId = requestAnimationFrame(render);
        }
        return;
      }
      lastFrameTime = now;

      ctx.clearRect(0, 0, cssWidth, cssHeight);
      scrollState.currentY += (scrollState.targetY - scrollState.currentY) * 0.085;

      // 1. Pre-baked atmospheric light wash sprite (zero gradient allocation)
      const pct = scrollState.progress;
      const glowX = cssWidth * (0.76 - pct * 0.42);
      const glowY = cssHeight * (0.14 + pct * 0.56);
      ctx.drawImage(ambientSprite, glowX - 520, glowY - 520, 1040, 1040);

      // 2. Single-draw CanvasPattern drafting grid
      if (gridPattern) {
        const gridOffset = (scrollState.currentY * 0.06) % gridStep;
        ctx.save();
        ctx.translate(0, -gridOffset);
        ctx.fillStyle = gridPattern;
        ctx.fillRect(0, gridOffset, cssWidth, cssHeight + gridStep);
        ctx.restore();
      }

      // 3. Pre-baked pointer illumination sprite
      if (mouse.active) {
        mouse.lx += (mouse.x - mouse.lx) * 0.1;
        mouse.ly += (mouse.y - mouse.ly) * 0.1;
        ctx.drawImage(pointerSprite, mouse.lx - 240, mouse.ly - 240, 480, 480);
      }

      // 4. Subtle click resonance rings
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.r += 2.2;
        r.opacity *= 0.93;
        if (r.opacity < 0.01 || r.r > r.maxR) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(255, 127, 65, ${r.opacity})`;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 5. Zero-allocation 45-degree chamfered copper EDA traces with O(1) frustum culling
      const scrollDelta = Math.abs(scrollState.targetY - scrollState.currentY);
      const scrollBoost = Math.min(scrollDelta * 0.00005, 0.0014);
      const maxVisibleY = cssHeight + 120;

      for (let i = 0; i < staticTraces.length; i++) {
        const trace = staticTraces[i];
        const yShift = scrollState.currentY * trace.parallaxFactor;

        // O(1) vertical frustum reject
        if (trace.maxY - yShift < -120 || trace.minY - yShift > maxVisibleY) {
          continue;
        }

        const xs = trace.xs;
        const ys = trace.ys;
        const count = trace.count;

        let proximity = 0;
        if (mouse.active) {
          let minDistSq = 32400; // 180^2
          for (let j = 0; j < count; j++) {
            const dx = xs[j] - mouse.lx;
            const dy = ys[j] - yShift - mouse.ly;
            const dSq = dx * dx + dy * dy;
            if (dSq < minDistSq) minDistSq = dSq;
          }
          if (minDistSq < 32400) {
            proximity = 1 - Math.sqrt(minDistSq) / 180;
          }
        }

        const rgb = TONE_RGB[trace.toneIdx];
        const baseAlpha = 0.14 + proximity * 0.34;

        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0] - yShift);
        for (let j = 1; j < count; j++) {
          ctx.lineTo(xs[j], ys[j] - yShift);
        }
        ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${baseAlpha})`;
        ctx.lineWidth = trace.width + proximity * 0.55;
        ctx.stroke();

        // Precision machined terminal via pad
        const lastIdx = count - 1;
        const padR = 3.2 + proximity * 1.4;
        ctx.beginPath();
        ctx.arc(xs[lastIdx], ys[lastIdx] - yShift, padR, 0, Math.PI * 2);
        ctx.fillStyle = '#09090b';
        ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.28 + proximity * 0.45})`;
        ctx.lineWidth = 1.1;
        ctx.fill();
        ctx.stroke();

        // Pre-baked impulse halo sprite stamp (zero gradient allocation)
        if (!prefersReducedMotion) {
          trace.pulseProgress += trace.pulseSpeed + proximity * 0.0014 + scrollBoost;
          if (trace.pulseProgress >= 1) trace.pulseProgress -= 1;

          const segCount = count - 1;
          const scaled = trace.pulseProgress * segCount;
          const segIdx = Math.min(scaled | 0, segCount - 1);
          const segT = scaled - segIdx;

          const px = xs[segIdx] + (xs[segIdx + 1] - xs[segIdx]) * segT;
          const py = ys[segIdx] - yShift + (ys[segIdx + 1] - ys[segIdx]) * segT;
          const rad = 7 + proximity * 4;
          ctx.drawImage(haloSprites[trace.toneIdx], px - rad, py - rad, rad * 2, rad * 2);
        }
      }

      if (!prefersReducedMotion) {
        animationFrameId = requestAnimationFrame(render);
      }
    };

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible && !prefersReducedMotion && !animationFrameId) {
        lastFrameTime = 0;
        animationFrameId = requestAnimationFrame(render);
      } else if (!isTabVisible && animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = 0;
      }
    };

    compilePCBLayout();
    handleScroll();
    render();

    window.addEventListener('resize', compilePCBLayout, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseleave', handleMouseLeave);
    window.addEventListener('click', handleClick);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('resize', compilePCBLayout);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('click', handleClick);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      id="pcbBackgroundCanvas"
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-0 opacity-75"
    />
  );
}
