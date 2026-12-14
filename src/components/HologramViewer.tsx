import React, { useRef, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { EASE_EXPO } from './MotionPrimitives';

export interface HoloVertex {
  x: number;
  y: number;
  z: number;
}

export interface HoloModel {
  vertices: HoloVertex[];
  lines: number[][];
}

const MODELS: Record<string, HoloModel> = (() => {
  const models: Record<string, HoloModel> = {};

  const createCylinder = (cx: number, cy: number, cz: number, r: number, h: number, segments: number) => {
    const vertices: HoloVertex[] = [];
    const lines: number[][] = [];
    for (let i = 0; i < segments; i++) {
      const theta = (Math.PI * 2 * i) / segments;
      const px = cx + Math.cos(theta) * r;
      const pz = cz + Math.sin(theta) * r;
      vertices.push({ x: px, y: cy, z: pz });
      vertices.push({ x: px, y: cy + h, z: pz });

      const next = (i + 1) % segments;
      lines.push([i * 2, next * 2]);
      lines.push([i * 2 + 1, next * 2 + 1]);
      if (i % 2 === 0) lines.push([i * 2, i * 2 + 1]);
    }
    return { vertices, lines };
  };

  const createBox = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const vertices: HoloVertex[] = [
      { x: x - sx, y: y - sy, z: z - sz },
      { x: x + sx, y: y - sy, z: z - sz },
      { x: x + sx, y: y - sy, z: z + sz },
      { x: x - sx, y: y - sy, z: z + sz },
      { x: x - sx, y: y + sy, z: z - sz },
      { x: x + sx, y: y + sy, z: z - sz },
      { x: x + sx, y: y + sy, z: z + sz },
      { x: x - sx, y: y + sy, z: z + sz },
    ];
    const lines: number[][] = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    return { vertices, lines };
  };

  // 1. BLUE-PILL (STM32 Board)
  const bpVertices: HoloVertex[] = [];
  const bpLines: number[][] = [];
  const pcbW = 34;
  const pcbL = 80;
  bpVertices.push(
    { x: -pcbW, y: -2, z: -pcbL }, { x: pcbW, y: -2, z: -pcbL },
    { x: pcbW, y: -2, z: pcbL }, { x: -pcbW, y: -2, z: pcbL },
    { x: -pcbW, y: 2, z: -pcbL }, { x: pcbW, y: 2, z: -pcbL },
    { x: pcbW, y: 2, z: pcbL }, { x: -pcbW, y: 2, z: pcbL }
  );
  bpLines.push([0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]);

  let vIdx = bpVertices.length;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 18; i++) {
      const z = -pcbL + 8 + i * 4.2;
      const x = side * (pcbW - 3);
      bpVertices.push({ x, y: 2, z }, { x, y: -9, z });
      bpLines.push([vIdx, vIdx + 1]);
      if (i > 0) bpLines.push([vIdx, vIdx - 2]);
      vIdx += 2;
    }
  }

  const mcuW = 14;
  const mIdx = bpVertices.length;
  bpVertices.push(
    { x: 0, y: 2, z: -mcuW }, { x: mcuW, y: 2, z: 0 },
    { x: 0, y: 2, z: mcuW }, { x: -mcuW, y: 2, z: 0 },
    { x: 0, y: 6, z: -mcuW }, { x: mcuW, y: 6, z: 0 },
    { x: 0, y: 6, z: mcuW }, { x: -mcuW, y: 6, z: 0 }
  );
  bpLines.push(
    [mIdx, mIdx + 1], [mIdx + 1, mIdx + 2], [mIdx + 2, mIdx + 3], [mIdx + 3, mIdx],
    [mIdx + 4, mIdx + 5], [mIdx + 5, mIdx + 6], [mIdx + 6, mIdx + 7], [mIdx + 7, mIdx + 4],
    [mIdx, mIdx + 4], [mIdx + 1, mIdx + 5], [mIdx + 2, mIdx + 6], [mIdx + 3, mIdx + 7]
  );
  models['blue-pill'] = { vertices: bpVertices, lines: bpLines };

  // 2. HIGH-RPM MIXER
  const mx = createCylinder(0, -50, 0, 32, 12, 16);
  const mxMotor = createCylinder(0, 15, 0, 22, 35, 12);
  const offset = mx.vertices.length;
  mx.vertices.push(...mxMotor.vertices);
  mxMotor.lines.forEach(([a, b]) => mx.lines.push([a + offset, b + offset]));
  models['mixer'] = mx;

  // 3. BAIN-MARIE & PID CONTROLLER
  const bm = createBox(0, -5, 0, 55, 25, 38);
  const bmTub = createBox(0, 2, 0, 44, 18, 28);
  const offsetBm = bm.vertices.length;
  bm.vertices.push(...bmTub.vertices);
  bmTub.lines.forEach(([a, b]) => bm.lines.push([a + offsetBm, b + offsetBm]));
  models['bain-marie'] = bm;

  // 4. EDGE-VISION (NPU Camera Module)
  const evBox = createBox(0, 0, 0, 40, 40, 25);
  const evLens = createCylinder(0, 0, 25, 18, 16, 16);
  const offsetEv = evBox.vertices.length;
  evBox.vertices.push(...evLens.vertices);
  evLens.lines.forEach(([a, b]) => evBox.lines.push([a + offsetEv, b + offsetEv]));
  models['edge-vision'] = evBox;

  // 5. IOT-MESH (Antenna & S3 Module)
  const iotBox = createBox(0, -10, 0, 35, 15, 30);
  const iotAntenna = createCylinder(25, 5, -15, 3, 50, 8);
  const offsetIot = iotBox.vertices.length;
  iotBox.vertices.push(...iotAntenna.vertices);
  iotAntenna.lines.forEach(([a, b]) => iotBox.lines.push([a + offsetIot, b + offsetIot]));
  models['iot-mesh'] = iotBox;

  // 6. COGNITIVE-CORE (Multi-core NPU Server Block)
  const ccBox = createBox(0, 0, 0, 45, 30, 45);
  const ccHeatsink = createBox(0, 32, 0, 38, 6, 38);
  const offsetCc = ccBox.vertices.length;
  ccBox.vertices.push(...ccHeatsink.vertices);
  ccHeatsink.lines.forEach(([a, b]) => ccBox.lines.push([a + offsetCc, b + offsetCc]));
  models['cognitive-core'] = ccBox;

  return models;
})();

interface HologramViewerProps {
  activeProductIndex?: number;
  isPaused?: boolean;
  lang?: 'fa' | 'en';
  modelKey?: string;
  yaw?: number;
  pitch?: number;
  autoRot?: boolean;
  setYaw?: React.Dispatch<React.SetStateAction<number>>;
  setPitch?: React.Dispatch<React.SetStateAction<number>>;
  setAutoRot?: React.Dispatch<React.SetStateAction<boolean>>;
}

const productMetadata = [
  {
    modelKey: 'blue-pill',
    nameEn: 'Laminar Hood Board',
    nameFa: 'برد کنترل هود لامینار',
    stats: { tl: 'FREQ: 168.0 MHz', tr: 'NODE: 0x4B12', bl: 'ISO: CLASS-5', br: 'LATENCY: 98μs' },
  },
  {
    modelKey: 'mixer',
    nameEn: 'Lab Mixer Rotator',
    nameFa: 'میکسر روتاتور آزمایشگاهی',
    stats: { tl: 'CAN-BUS: 1Mbps', tr: 'NODE: 0x82DC', bl: 'SLINT 60FPS', br: 'JITTER: ZERO' },
  },
  {
    modelKey: 'bain-marie',
    nameEn: 'State-Space MPC Thermal',
    nameFa: 'کنترلر حرارتی MPC',
    stats: { tl: 'MPC: STATE-SPACE', tr: 'NODE: 0x51E2', bl: 'KALMAN: ACTIVE', br: 'STABILITY: ±0.01°C' },
  },
  {
    modelKey: 'bain-marie',
    nameEn: 'Industrial Incubator Oven',
    nameFa: 'آون انکوباتور صنعتی',
    stats: { tl: 'TEMP: 250.0°C', tr: 'NODE: 0x9A44', bl: 'DUAL PT1000', br: 'STABILITY: ±0.1°C' },
  },
  {
    modelKey: 'mixer',
    nameEn: 'Refrigerated Incubator',
    nameFa: 'انکوباتور یخچال‌دار',
    stats: { tl: 'COOLING: CASCADE', tr: 'NODE: 0x3F18', bl: 'RANGE: -10..+60°C', br: 'VIBRATION: LOW' },
  },
  {
    modelKey: 'blue-pill',
    nameEn: 'Laboratory Autoclave',
    nameFa: 'کنترلر اتوکلاو پزشکی',
    stats: { tl: 'PRESSURE: 4.5 BAR', tr: 'NODE: 0x7E01', bl: 'SAFETY: SIL-2', br: 'CYCLE: 134°C' },
  },
  {
    modelKey: 'edge-vision',
    nameEn: 'Edge AI Vision Node',
    nameFa: 'گره بینایی ماشین لبه',
    stats: { tl: 'NPU: 6 TOPS', tr: 'NODE: 0x91A0', bl: 'YOLOv8: 12ms', br: 'IPC: ZERO-COPY' },
  },
  {
    modelKey: 'iot-mesh',
    nameEn: 'Wireless IoT Mesh Node',
    nameFa: 'شبکه تله‌متری بی‌سیم',
    stats: { tl: 'MQTT: HEAP-FREE', tr: 'NODE: 0x22EF', bl: 'EMBASSY-NET', br: 'LATENCY: <20ms' },
  },
  {
    modelKey: 'cognitive-core',
    nameEn: 'Cognitive SLM Core',
    nameFa: 'هسته تحلیلگر محلی SLM',
    stats: { tl: 'SLM: 7B QUANT', tr: 'NODE: 0xC099', bl: 'LLAMA-CPP RUST', br: 'STATUS: NOMINAL' },
  },
];

const HologramViewer: React.FC<HologramViewerProps> = ({
  activeProductIndex = 0,
  isPaused = false,
  lang = 'fa',
  modelKey: modelKeyOverride,
}) => {
  const currentMetadata = productMetadata[activeProductIndex] || productMetadata[0];
  const modelKey = modelKeyOverride || currentMetadata.modelKey;
  const isRtl = lang === 'fa';

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Ref-driven physics state — rock-solid 60fps with ZERO React re-renders per frame!
  const stateRef = useRef({
    yaw: 0.78,
    pitch: 0.36,
    velYaw: 0,
    velPitch: 0,
    isDragging: false,
    prevX: 0,
    prevY: 0,
    autoRot: true,
    isPaused,
    modelKey,
    morphScale: 1,
    scanProgress: 0,
    time: 0,
  });

  const [autoRotUI, setAutoRotUI] = useState(true);

  useEffect(() => {
    stateRef.current.isPaused = isPaused;
  }, [isPaused]);

  // Trigger crisp scale-spring & scan-ring sweep whenever product changes
  useEffect(() => {
    stateRef.current.modelKey = modelKey;
    stateRef.current.morphScale = 0.62;
    stateRef.current.scanProgress = 0;
    stateRef.current.velYaw = 0.045;
  }, [modelKey, activeProductIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = 0;
    let height = 0;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const updateSize = (w: number, h: number) => {
      width = w;
      height = h;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateSize(entry.contentRect.width, entry.contentRect.height);
      }
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) updateSize(rect.width, rect.height);
    }

    const project = (x: number, y: number, z: number, yaw: number, pitch: number, modelScale: number) => {
      const sx = x * modelScale;
      const sy = y * modelScale;
      const sz = z * modelScale;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const x1 = sx * cosY - sz * sinY;
      const z1 = sz * cosY + sx * sinY;

      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const y2 = sy * cosP - z1 * sinP;
      const z2 = z1 * cosP + sy * sinP;

      const fov = 350;
      const distance = 205;
      const scale = fov / (fov + z2 + distance);
      const projX = x1 * scale + width / 2;
      const projY = -y2 * scale + height / 2;

      return { x: projX, y: projY, scale, z: z2 };
    };

    const render = () => {
      if (width === 0 || height === 0) {
        animId = requestAnimationFrame(render);
        return;
      }

      const s = stateRef.current;
      s.time += 0.016;

      // Spring-ease morph scale to 1.0
      s.morphScale += (1 - s.morphScale) * 0.11;
      if (s.scanProgress < 1) {
        s.scanProgress = Math.min(1, s.scanProgress + 0.022);
      }

      // Apply inertial drag velocity + gentle breathing auto-rotation
      if (!s.isDragging) {
        s.yaw += s.velYaw;
        s.pitch = Math.max(-Math.PI / 2 + 0.12, Math.min(Math.PI / 2 - 0.12, s.pitch + s.velPitch));
        s.velYaw *= 0.93;
        s.velPitch *= 0.9;

        if (s.autoRot && !s.isPaused && !prefersReducedMotion) {
          s.yaw += 0.0065;
        }
      }

      ctx.clearRect(0, 0, width, height);

      // Subtle holographic orbital base ring beneath the 3D hardware
      const ringRadius = 92;
      const ringSegments = 36;
      const ringY = -66 + Math.sin(s.time * 1.4) * 2;
      ctx.beginPath();
      for (let i = 0; i <= ringSegments; i++) {
        const angle = (Math.PI * 2 * i) / ringSegments;
        const p = project(Math.cos(angle) * ringRadius, ringY, Math.sin(angle) * ringRadius, s.yaw * 0.4, s.pitch, 1);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgba(255, 127, 65, 0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ascending laser scan ring during model switch
      if (s.scanProgress < 1) {
        const scanY = -70 + s.scanProgress * 140;
        const scanAlpha = Math.sin(s.scanProgress * Math.PI) * 0.75;
        ctx.beginPath();
        for (let i = 0; i <= 32; i++) {
          const angle = (Math.PI * 2 * i) / 32;
          const p = project(Math.cos(angle) * 78, scanY, Math.sin(angle) * 78, s.yaw, s.pitch, s.morphScale);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = `rgba(234, 179, 8, ${scanAlpha})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      const activeModel = MODELS[s.modelKey] || MODELS['blue-pill'];
      const floatOffset = prefersReducedMotion ? 0 : Math.sin(s.time * 1.6) * 4;

      if (activeModel) {
        // Project all vertices once per frame
        const projected = activeModel.vertices.map((v) =>
          project(v.x, v.y + floatOffset, v.z, s.yaw, s.pitch, s.morphScale)
        );

        // Depth-sort lines back-to-front for richer spatial legibility
        const sortedLines = activeModel.lines
          .map(([i1, i2]) => {
            const p1 = projected[i1];
            const p2 = projected[i2];
            return { p1, p2, avgZ: p1 && p2 ? (p1.z + p2.z) * 0.5 : 0 };
          })
          .filter((item) => item.p1 && item.p2 && item.p1.scale > 0 && item.p2.scale > 0)
          .sort((a, b) => b.avgZ - a.avgZ);

        // Draw wireframe edges with depth-aware copper/amber radiance
        for (const { p1, p2 } of sortedLines) {
          const depthRatio = Math.min(1, Math.max(0, (p1.scale + p2.scale) * 0.5 - 0.35) * 1.45);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle =
            depthRatio > 0.72
              ? `rgba(255, 160, 96, ${0.45 + depthRatio * 0.5})`
              : `rgba(255, 127, 65, ${0.22 + depthRatio * 0.65})`;
          ctx.lineWidth = 1.0 + depthRatio * 0.85;
          ctx.stroke();
        }

        // Draw luminous vertices
        for (let i = 0; i < projected.length; i++) {
          const p = projected[i];
          if (p.scale <= 0) continue;
          const pulse = i % 7 === 0 ? 0.55 + 0.45 * Math.sin(s.time * 3.5 + i) : 0.85;
          ctx.fillStyle = i % 7 === 0 ? `rgba(234, 179, 8, ${pulse})` : 'rgba(255, 180, 120, 0.85)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.1, 2.0 * p.scale), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    const s = stateRef.current;
    s.isDragging = true;
    s.autoRot = false;
    s.velYaw = 0;
    s.velPitch = 0;
    s.prevX = e.clientX;
    s.prevY = e.clientY;
    setAutoRotUI(false);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const s = stateRef.current;
    if (!s.isDragging) return;
    const dx = e.clientX - s.prevX;
    const dy = e.clientY - s.prevY;

    s.velYaw = dx * 0.011;
    s.velPitch = dy * 0.011;
    s.yaw += s.velYaw;
    s.pitch = Math.max(-Math.PI / 2 + 0.12, Math.min(Math.PI / 2 - 0.12, s.pitch + s.velPitch));

    s.prevX = e.clientX;
    s.prevY = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    stateRef.current.isDragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const toggleAutoRot = () => {
    const next = !stateRef.current.autoRot;
    stateRef.current.autoRot = next;
    setAutoRotUI(next);
  };

  const resetView = () => {
    stateRef.current.yaw = 0.78;
    stateRef.current.pitch = 0.36;
    stateRef.current.velYaw = 0;
    stateRef.current.velPitch = 0;
    stateRef.current.morphScale = 0.85;
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full border border-[#c1552c]/30 bg-[#0b0908]/92 rounded-lg overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing group select-none shadow-[inset_0_0_45px_rgba(193,85,44,0.12)]"
    >
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#c1552c]/8 pointer-events-none z-10" />

      {/* Technical Corner Readouts (LTR tabular monospace) */}
      <div className="absolute top-3 left-3 font-mono text-[10px] text-[#ff7f41] z-20 bg-[#161210]/85 px-2 py-0.5 rounded border border-[#ff7f41]/20 dir-ltr tabular-nums" dir="ltr">
        {currentMetadata.stats.tl}
      </div>
      <div className="absolute top-3 right-3 font-mono text-[10px] text-[#ff7f41] z-20 bg-[#161210]/85 px-2 py-0.5 rounded border border-[#ff7f41]/20 dir-ltr tabular-nums" dir="ltr">
        {currentMetadata.stats.tr}
      </div>
      <div className="absolute bottom-3 left-3 font-mono text-[10px] text-[#c8bcb4] z-20 bg-[#161210]/85 px-2 py-0.5 rounded border border-white/8 dir-ltr tabular-nums" dir="ltr">
        {currentMetadata.stats.bl}
      </div>

      {/* Active Hardware Model Title */}
      <div className="absolute top-11 left-3 right-3 flex items-center justify-between gap-2 z-30">
        <div className="flex gap-1.5">
          <button
            onClick={toggleAutoRot}
            className={`px-2 py-1 border text-[10px] font-medium cursor-pointer rounded-sm transition-colors whitespace-nowrap ${
              autoRotUI
                ? 'border-[#ff7f41]/50 bg-[#ff7f41]/12 text-[#ff7f41]'
                : 'border-[#8f7e74]/40 bg-transparent text-[#8f7e74]'
            }`}
          >
            {isRtl ? (autoRotUI ? 'چرخش: فعال' : 'چرخش: خاموش') : autoRotUI ? 'AutoRotate: ON' : 'AutoRotate: OFF'}
          </button>
          <button
            onClick={resetView}
            className="px-2 py-1 border border-[#c1552c]/40 hover:bg-[#c1552c]/18 text-[#ff7f41] text-[10px] font-medium cursor-pointer rounded-sm transition-colors whitespace-nowrap"
          >
            {isRtl ? 'بازنشانی نما' : 'Reset View'}
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.span
            key={`${activeProductIndex}-${lang}`}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.28, ease: EASE_EXPO }}
            className="text-[11px] font-semibold text-[#fbfbfb]/90 truncate max-w-[160px]"
          >
            {isRtl ? currentMetadata.nameFa : currentMetadata.nameEn}
          </motion.span>
        </AnimatePresence>
      </div>

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="block w-full h-full touch-none z-10"
        style={{ filter: 'drop-shadow(0 0 14px rgba(255,127,65,0.4))' }}
      />

      {/* Drag Hint */}
      <div className="absolute bottom-11 left-1/2 -translate-x-1/2 text-[10px] text-[#8f7e74] opacity-75 pointer-events-none group-hover:opacity-100 transition-opacity whitespace-nowrap">
        {isRtl ? 'برای چرخش سه‌بعدی بکشید' : 'DRAG TO ROTATE 3D MODEL'}
      </div>
    </div>
  );
};

export default HologramViewer;
