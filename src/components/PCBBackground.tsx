import { useEffect, useRef } from 'react';

interface PCBTrace {
  points: { x: number; y: number }[];
  tone: 'copper' | 'ember' | 'warm';
  width: number;
  pulseProgress: number;
  pulseSpeed: number;
  parallaxFactor: number;
}

/**
 * Architectural Obsidian & Anodized-Copper PCB Micro-Trace Canvas (Q4 2026).
 * Whisper-quiet EDA 45-degree chamfered copper buses, warm graphite drafting hairlines,
 * scroll-velocity-coupled signal impulses, and soft radial pointer spill.
 * Zero sci-fi HUD clutter, zero cyan/green neon, full prefers-reduced-motion compliance.
 */
export default function PCBBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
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

    const compilePCBLayout = () => {
      staticTraces = [];
      const w = window.innerWidth;
      const h = window.innerHeight;
      cssWidth = w;
      cssHeight = h;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
        tone: PCBTrace['tone'],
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

        for (let i = 0; i < count; i++) {
          const offset = (i - (count - 1) / 2) * spacing;
          const pts: { x: number; y: number }[] = [];

          for (let j = 0; j < masterPts.length; j++) {
            if (j === 0) {
              const dx = masterPts[1].x - masterPts[0].x;
              const dy = masterPts[1].y - masterPts[0].y;
              const len = Math.hypot(dx, dy) || 1;
              pts.push({
                x: masterPts[0].x + (-dy / len) * offset,
                y: masterPts[0].y + (dx / len) * offset,
              });
            } else if (j === masterPts.length - 1) {
              const dx = masterPts[j].x - masterPts[j - 1].x;
              const dy = masterPts[j].y - masterPts[j - 1].y;
              const len = Math.hypot(dx, dy) || 1;
              pts.push({
                x: masterPts[j].x + (-dy / len) * offset,
                y: masterPts[j].y + (dx / len) * offset,
              });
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
                pts.push({ x: masterPts[j].x + n1x * offset, y: masterPts[j].y + n1y * offset });
              } else {
                mix /= mLen;
                miy /= mLen;
                const dot = mix * n1x + miy * n1y || 1;
                const miterLen = offset / dot;
                pts.push({
                  x: masterPts[j].x + mix * miterLen,
                  y: masterPts[j].y + miy * miterLen,
                });
              }
            }
          }

          staticTraces.push({
            points: pts.map((p) => ({ x: adjustX(p.x), y: p.y })),
            tone,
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

        // Left architectural 3-lane bus along viewport margin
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
          tier % 2 === 0 ? 'copper' : 'ember',
          0.14 + (tier % 2) * 0.1
        );

        // Right matched differential pair along viewport margin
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
          tier % 3 === 0 ? 'warm' : 'copper',
          0.18 + (tier % 2) * 0.08
        );

        // Subtle horizontal chapter bridge trace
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
            'ember',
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

    const getToneRgb = (tone: PCBTrace['tone']): [number, number, number] => {
      if (tone === 'copper') return [255, 127, 65];
      if (tone === 'ember') return [193, 85, 44];
      return [226, 174, 118];
    };

    const render = (now = 0) => {
      if (!isTabVisible) {
        animationFrameId = 0;
        return;
      }

      if (lastFrameTime !== 0 && now - lastFrameTime < 30) {
        if (!prefersReducedMotion) {
          animationFrameId = requestAnimationFrame(render);
        }
        return;
      }
      lastFrameTime = now;

      ctx.clearRect(0, 0, cssWidth, cssHeight);
      scrollState.currentY += (scrollState.targetY - scrollState.currentY) * 0.085;

      // 1. Subtle architectural atmospheric light wash tied to scroll chapter
      const pct = scrollState.progress;
      const glowX = cssWidth * (0.76 - pct * 0.42);
      const glowY = cssHeight * (0.14 + pct * 0.56);
      const ambient = ctx.createRadialGradient(glowX, glowY, 20, glowX, glowY, 520);
      ambient.addColorStop(0, 'rgba(255, 127, 65, 0.055)');
      ambient.addColorStop(0.45, 'rgba(193, 85, 44, 0.018)');
      ambient.addColorStop(1, 'rgba(9, 9, 11, 0)');
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      // 2. Whisper-quiet architectural drafting grid (warm graphite, zero neon cyan/green)
      const step = 72;
      const gridOffset = (scrollState.currentY * 0.06) % step;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.017)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (let x = 0; x <= cssWidth; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cssHeight);
      }
      for (let y = -step; y <= cssHeight + step; y += step) {
        const dy = y - gridOffset;
        ctx.moveTo(0, dy);
        ctx.lineTo(cssWidth, dy);
      }
      ctx.stroke();

      // 3. Soft pointer-following ambient copper illumination (no HUD crosshair clutter)
      if (mouse.active) {
        mouse.lx += (mouse.x - mouse.lx) * 0.1;
        mouse.ly += (mouse.y - mouse.ly) * 0.1;
        const spot = ctx.createRadialGradient(mouse.lx, mouse.ly, 0, mouse.lx, mouse.ly, 240);
        spot.addColorStop(0, 'rgba(255, 127, 65, 0.048)');
        spot.addColorStop(0.55, 'rgba(193, 85, 44, 0.012)');
        spot.addColorStop(1, 'rgba(9, 9, 11, 0)');
        ctx.fillStyle = spot;
        ctx.fillRect(mouse.lx - 240, mouse.ly - 240, 480, 480);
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

      // 5. Precision 45-degree chamfered copper EDA traces with scroll-coupled impulses
      const scrollDelta = Math.abs(scrollState.targetY - scrollState.currentY);

      for (let i = 0; i < staticTraces.length; i++) {
        const trace = staticTraces[i];
        const scrolledPts = trace.points.map((pt) => ({
          x: pt.x,
          y: pt.y - scrollState.currentY * trace.parallaxFactor,
        }));

        const onscreen = scrolledPts.some((pt) => pt.y >= -120 && pt.y <= cssHeight + 120);
        if (!onscreen) continue;

        let proximity = 0;
        if (mouse.active) {
          let minDist = 9999;
          for (let j = 0; j < scrolledPts.length; j++) {
            const d = Math.hypot(scrolledPts[j].x - mouse.lx, scrolledPts[j].y - mouse.ly);
            if (d < minDist) minDist = d;
          }
          proximity = Math.max(0, 1 - minDist / 180);
        }

        const [r, g, b] = getToneRgb(trace.tone);
        const baseAlpha = 0.14 + proximity * 0.34;

        ctx.beginPath();
        ctx.moveTo(scrolledPts[0].x, scrolledPts[0].y);
        for (let j = 1; j < scrolledPts.length; j++) {
          ctx.lineTo(scrolledPts[j].x, scrolledPts[j].y);
        }
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${baseAlpha})`;
        ctx.lineWidth = trace.width + proximity * 0.55;
        ctx.stroke();

        // Precision machined terminal via pad
        const end = scrolledPts[scrolledPts.length - 1];
        const padR = 3.2 + proximity * 1.4;
        ctx.beginPath();
        ctx.arc(end.x, end.y, padR, 0, Math.PI * 2);
        ctx.fillStyle = '#09090b';
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.28 + proximity * 0.45})`;
        ctx.lineWidth = 1.1;
        ctx.fill();
        ctx.stroke();

        // Smooth copper signal impulse
        if (!prefersReducedMotion) {
          trace.pulseProgress +=
            trace.pulseSpeed + proximity * 0.0014 + Math.min(scrollDelta * 0.00005, 0.0014);
          if (trace.pulseProgress >= 1) trace.pulseProgress -= 1;

          const segCount = scrolledPts.length - 1;
          const segSpan = 1 / segCount;
          const segIdx = Math.min(Math.floor(trace.pulseProgress / segSpan), segCount - 1);
          const segT = (trace.pulseProgress % segSpan) / segSpan;
          const ptA = scrolledPts[segIdx];
          const ptB = scrolledPts[segIdx + 1];

          if (ptA && ptB) {
            const px = ptA.x + (ptB.x - ptA.x) * segT;
            const py = ptA.y + (ptB.y - ptA.y) * segT;

            const halo = ctx.createRadialGradient(px, py, 0, px, py, 7 + proximity * 4);
            halo.addColorStop(0, `rgba(255, 224, 198, ${0.55 + proximity * 0.35})`);
            halo.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${0.24 + proximity * 0.2})`);
            halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(px, py, 7 + proximity * 4, 0, Math.PI * 2);
            ctx.fill();
          }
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

    window.addEventListener('resize', compilePCBLayout);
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
