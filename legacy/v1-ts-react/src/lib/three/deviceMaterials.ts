import * as THREE from 'three';

export interface DeviceMaterialLibrary {
  chassisEnamel: THREE.MeshPhysicalMaterial;
  chassisObsidian: THREE.MeshPhysicalMaterial;
  stainless: THREE.MeshPhysicalMaterial;
  stainlessDark: THREE.MeshPhysicalMaterial;
  aluminumAnodized: THREE.MeshPhysicalMaterial;
  copperAccent: THREE.MeshPhysicalMaterial;
  copperCoil: THREE.MeshPhysicalMaterial;
  brass: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshPhysicalMaterial;
  glassClear: THREE.MeshPhysicalMaterial;
  glassSmoked: THREE.MeshPhysicalMaterial;
  displayGlass: THREE.MeshPhysicalMaterial;
  hepaGrille: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  cableSheath: THREE.MeshStandardMaterial;
  ceramicWhite: THREE.MeshStandardMaterial;
  pcbFr4: THREE.MeshPhysicalMaterial;
  pcbGold: THREE.MeshPhysicalMaterial;
  icEpoxy: THREE.MeshStandardMaterial;
  terminalGreen: THREE.MeshStandardMaterial;
  relayBlue: THREE.MeshStandardMaterial;
  micaInsulator: THREE.MeshStandardMaterial;
  uvLed: THREE.MeshStandardMaterial;
  warmLed: THREE.MeshStandardMaterial;
  statusGreenLed: THREE.MeshStandardMaterial;
  statusOrangeLed: THREE.MeshStandardMaterial;
  statusCyanLed: THREE.MeshStandardMaterial;
  liquidWater: THREE.MeshPhysicalMaterial;
  liquidEmissive: THREE.MeshStandardMaterial;
  gaugeDial: THREE.MeshStandardMaterial;
  turntableDeck: THREE.MeshStandardMaterial;
  cadEdgeMat: THREE.LineBasicMaterial;
  createDisplay: (
    title: string,
    primaryValue: string,
    subtext: string,
    accentHex?: string,
    waveformSeed?: number
  ) => THREE.MeshStandardMaterial;
  dispose: () => void;
}

/** Deterministic fast PRNG so procedural maps look crisp and never flicker on reload. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeBrushedMetalMaps(
  baseHex: string,
  streakIntensity: number,
  seed: number,
  anisotropy: number,
  repeatX = 2,
  repeatY = 2
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const rand = mulberry32(seed);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#b0b0b0';
  rCtx.fillRect(0, 0, size, size);

  // Directional brushed grain
  for (let y = 0; y < size; y++) {
    const wave = Math.sin(y * 0.27) * 0.35 + (rand() - 0.5) * 0.65;
    const bright = wave > 0;
    const alpha = Math.abs(wave) * streakIntensity;

    aCtx.fillStyle = bright
      ? `rgba(255,255,255,${alpha.toFixed(3)})`
      : `rgba(0,0,0,${(alpha * 0.9).toFixed(3)})`;
    aCtx.fillRect(0, y, size, 1);

    const bVal = Math.max(0, Math.min(255, Math.round(128 + wave * 64)));
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(0, y, size, 1);

    const rVal = Math.max(90, Math.min(245, Math.round(168 - wave * 42)));
    rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.fillRect(0, y, size, 1);
  }

  // Fine broken horizontal micro-scratches for realistic machined steel
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 24 + rand() * 140;
    const light = rand() > 0.45;
    aCtx.fillStyle = light ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)';
    aCtx.fillRect(x, y, len, 1);
    bCtx.fillStyle = light ? 'rgba(215,215,215,0.22)' : 'rgba(55,55,55,0.22)';
    bCtx.fillRect(x, y, len, 1);
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(albedoCanvas, true),
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
  };
}

function makeBeadBlastedMaps(
  seed: number,
  anisotropy: number,
  repeat = 3
): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 256;
  const rand = mulberry32(seed);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  for (let i = 0; i < size * size; i++) {
    const n = (rand() + rand()) * 0.5;
    const bVal = Math.round(92 + n * 72);
    const rVal = Math.round(140 + n * 70);
    const idx = i * 4;
    bImg.data[idx] = bVal;
    bImg.data[idx + 1] = bVal;
    bImg.data[idx + 2] = bVal;
    bImg.data[idx + 3] = 255;

    rImg.data[idx] = rVal;
    rImg.data[idx + 1] = rVal;
    rImg.data[idx + 2] = rVal;
    rImg.data[idx + 3] = 255;
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const wrap = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    bumpMap: wrap(bumpCanvas),
    roughnessMap: wrap(roughCanvas),
  };
}

function makePerforatedGrilleMaps(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  aCtx.fillStyle = '#2b2f38';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#dcdcdc';
  bCtx.fillRect(0, 0, size, size);

  const stepX = 20;
  const stepY = 18;
  for (let row = 0; row < size / stepY + 1; row++) {
    const offset = row % 2 === 0 ? 0 : stepX * 0.5;
    for (let col = -1; col < size / stepX + 1; col++) {
      const cx = col * stepX + offset;
      const cy = row * stepY;

      // Subtle machined bevel highlight ring
      aCtx.strokeStyle = 'rgba(255,255,255,0.12)';
      aCtx.lineWidth = 1.2;
      aCtx.beginPath();
      aCtx.arc(cx, cy, 6.2, 0, Math.PI * 2);
      aCtx.stroke();

      // Deep dark aperture
      aCtx.fillStyle = '#07080b';
      aCtx.beginPath();
      aCtx.arc(cx, cy, 5.4, 0, Math.PI * 2);
      aCtx.fill();

      // Bump recess
      bCtx.fillStyle = '#181818';
      bCtx.beginPath();
      bCtx.arc(cx, cy, 5.8, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(aCanvas, true),
    bumpMap: configure(bCanvas, false),
  };
}

function makePcbMaps(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  // Deep matte obsidian soldermask base
  aCtx.fillStyle = '#0d1014';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#484848';
  bCtx.fillRect(0, 0, size, size);

  // Soldermask is satin-matte; copper/ENIG traces are low-roughness glossy
  rCtx.fillStyle = '#beBebe'.toLowerCase();
  rCtx.fillRect(0, 0, size, size);

  // Subtle dark copper ground-plane hatch zone
  aCtx.strokeStyle = 'rgba(28, 36, 42, 0.72)';
  aCtx.lineWidth = 2;
  for (let i = 36; i < size - 36; i += 24) {
    aCtx.beginPath();
    aCtx.moveTo(i, 36);
    aCtx.lineTo(i, size - 36);
    aCtx.stroke();
  }

  // Outer perimeter copper guard ring + isolation creepage slot outline
  aCtx.strokeStyle = '#9e5d38';
  aCtx.lineWidth = 4;
  aCtx.strokeRect(22, 22, size - 44, size - 44);
  bCtx.strokeStyle = '#bcbcbc';
  bCtx.lineWidth = 4;
  bCtx.strokeRect(22, 22, size - 44, size - 44);
  rCtx.strokeStyle = '#585858';
  rCtx.lineWidth = 4;
  rCtx.strokeRect(22, 22, size - 44, size - 44);

  // 45-degree routed multi-layer copper traces (both soldermask-tented & ENIG-exposed)
  const drawTrace = (
    pts: [number, number][],
    width: number,
    albedo: string,
    bump: string,
    rough: string
  ) => {
    const traceOn = (ctx: CanvasRenderingContext2D, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    traceOn(aCtx, albedo);
    traceOn(bCtx, bump);
    traceOn(rCtx, rough);
  };

  // Differential signal buses radiating from MCU zone
  for (let i = 0; i < 16; i++) {
    const y0 = 150 + i * 44;
    const bendX = 290 + (i % 5) * 42;
    const bendY = y0 + (i % 2 === 0 ? 34 : -34);
    drawTrace(
      [
        [72, y0],
        [bendX, y0],
        [bendX + 54, bendY],
        [size - 78, bendY],
      ],
      i % 4 === 0 ? 5.5 : 3.2,
      i % 4 === 0 ? '#b86c3e' : '#2c3d38',
      i % 4 === 0 ? '#c8c8c8' : '#8a8a8a',
      i % 4 === 0 ? '#4c4c4c' : '#909090'
    );
  }

  // High-current power rails (BT139 / Relay zone)
  for (let j = 0; j < 6; j++) {
    const x0 = 160 + j * 124;
    drawTrace(
      [
        [x0, 74],
        [x0, 310 + (j % 3) * 58],
        [x0 + 48, 358 + (j % 3) * 58],
        [x0 + 48, size - 74],
      ],
      8,
      '#c87b46',
      '#d8d8d8',
      '#3c3c3c'
    );
  }

  // ENIG Gold stitched ground vias and test points
  for (let gx = 84; gx <= size - 84; gx += 76) {
    for (let gy = 84; gy <= size - 84; gy += 76) {
      if ((gx + gy) % 152 === 0) continue;
      // Gold annular ring
      aCtx.fillStyle = '#d9b15e';
      aCtx.beginPath();
      aCtx.arc(gx, gy, 8, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = '#ebebeb';
      bCtx.beginPath();
      bCtx.arc(gx, gy, 8, 0, Math.PI * 2);
      bCtx.fill();

      rCtx.fillStyle = '#282828';
      rCtx.beginPath();
      rCtx.arc(gx, gy, 8, 0, Math.PI * 2);
      rCtx.fill();

      // Drill hole
      aCtx.fillStyle = '#07080a';
      aCtx.beginPath();
      aCtx.arc(gx, gy, 3.6, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = '#141414';
      bCtx.beginPath();
      bCtx.arc(gx, gy, 3.6, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // Crisp White Industrial Silkscreen Markings (Strictly Authentic Oxide-Tech Labels)
  aCtx.strokeStyle = 'rgba(232, 236, 242, 0.78)';
  aCtx.lineWidth = 2.5;
  aCtx.strokeRect(52, 52, size - 104, size - 104);

  // Optical fiducial marks in opposite corners
  [
    [76, 76],
    [size - 76, size - 76],
  ].forEach(([fx, fy]) => {
    aCtx.strokeStyle = '#d9b15e';
    aCtx.lineWidth = 2;
    aCtx.beginPath();
    aCtx.arc(fx, fy, 14, 0, Math.PI * 2);
    aCtx.stroke();
    aCtx.fillStyle = '#d9b15e';
    aCtx.beginPath();
    aCtx.arc(fx, fy, 5, 0, Math.PI * 2);
    aCtx.fill();
  });

  aCtx.fillStyle = 'rgba(238, 241, 246, 0.88)';
  aCtx.font = '700 26px "JetBrains Mono", monospace';
  aCtx.fillText('OXIDE-TECH // STM32F4 + BT139-800', 110, 102);

  aCtx.fillStyle = 'rgba(255, 146, 84, 0.9)';
  aCtx.font = '600 18px "JetBrains Mono", monospace';
  aCtx.fillText('RUST NO_STD · RTIC v2 · 1500V HIPOT ISO · PT1000', 110, size - 78);

  const configure = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(aCanvas, true),
    bumpMap: configure(bCanvas, false),
    roughnessMap: configure(rCanvas, false),
  };
}

function makePressureGaugeTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Machined metallic dial face
  const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 248);
  grad.addColorStop(0, '#f4f6f9');
  grad.addColorStop(0.84, '#dfe3ea');
  grad.addColorStop(1, '#bcc3ce');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();

  // Outer bezel shadow ring
  ctx.strokeStyle = '#181c22';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, 240, 0, Math.PI * 2);
  ctx.stroke();

  // Operating pressure safe arc (emerald) & sterilization zone (copper) & overpressure (crimson)
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#16a34a';
  ctx.beginPath();
  ctx.arc(cx, cy, 198, Math.PI * 0.78, Math.PI * 1.48);
  ctx.stroke();

  ctx.strokeStyle = '#d9531e';
  ctx.beginPath();
  ctx.arc(cx, cy, 198, Math.PI * 1.48, Math.PI * 1.92);
  ctx.stroke();

  ctx.strokeStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(cx, cy, 198, Math.PI * 1.92, Math.PI * 2.22);
  ctx.stroke();

  // Fine calibration ticks
  for (let i = 0; i <= 50; i++) {
    const angle = Math.PI * 0.78 + (i / 50) * Math.PI * 1.44;
    const isMajor = i % 10 === 0;
    const isMid = i % 5 === 0 && !isMajor;
    const rOuter = 222;
    const rInner = isMajor ? 182 : isMid ? 196 : 206;
    ctx.strokeStyle = i >= 40 ? '#b91c1c' : '#111419';
    ctx.lineWidth = isMajor ? 5 : isMid ? 3 : 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * rInner, cy + Math.sin(angle) * rInner);
    ctx.lineTo(cx + Math.cos(angle) * rOuter, cy + Math.sin(angle) * rOuter);
    ctx.stroke();

    if (isMajor) {
      const label = (i / 10).toFixed(0);
      ctx.fillStyle = '#111419';
      ctx.font = '700 28px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx + Math.cos(angle) * 150, cy + Math.sin(angle) * 150);
    }
  }

  ctx.fillStyle = '#1f252e';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('BAR', cx, cy + 78);
  ctx.fillStyle = '#525b69';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText('OXIDE · CLASS-B', cx, cy + 108);

  // Needle drop shadow + tapered precision pointer pointing at 2.15 BAR
  const needleAngle = Math.PI * 0.78 + (2.15 / 5.0) * Math.PI * 1.44;
  ctx.save();
  ctx.translate(cx + 4, cy + 5);
  ctx.rotate(needleAngle);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.moveTo(-42, -5);
  ctx.lineTo(186, 0);
  ctx.lineTo(-42, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(needleAngle);
  ctx.fillStyle = '#c1552c';
  ctx.beginPath();
  ctx.moveTo(-44, -6);
  ctx.lineTo(188, 0);
  ctx.lineTo(-44, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Center brushed brass cap
  ctx.fillStyle = '#181c22';
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d4a34f';
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function makeTurntableDeckTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Deep machined matte basalt disc gradient
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, 512);
  bg.addColorStop(0, '#18181f');
  bg.addColorStop(0.62, '#111116');
  bg.addColorStop(0.92, '#0c0c10');
  bg.addColorStop(1, '#09090c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle machined concentric rings
  [140, 260, 380, 456, 488].forEach((r, idx) => {
    ctx.strokeStyle =
      idx === 3 ? 'rgba(255, 127, 65, 0.34)' : 'rgba(255, 255, 255, 0.065)';
    ctx.lineWidth = idx === 3 ? 2 : 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Precision 5-degree radial calibration ticks around perimeter
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const isMid = deg % 15 === 0 && !isMajor;
    const r0 = 458;
    const r1 = isMajor ? 482 : isMid ? 474 : 467;
    ctx.strokeStyle = isMajor
      ? 'rgba(255, 127, 65, 0.55)'
      : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = isMajor ? 2.2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * r0, cy + Math.sin(rad) * r0);
    ctx.lineTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
    ctx.stroke();
  }

  // Hairline cross-axes (subtle architectural drafting feel)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - 445, cy);
  ctx.lineTo(cx + 445, cy);
  ctx.moveTo(cx, cy - 445);
  ctx.lineTo(cx, cy + 445);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createDeviceMaterialLibrary(
  isSoftwareGl = false,
  maxAnisotropy = 4
): DeviceMaterialLibrary {
  const disposableTextures: THREE.Texture[] = [];
  const disposableMaterials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  const brushedLight = makeBrushedMetalMaps('#d8dde5', 0.11, 101, aniso, 2, 2);
  const brushedDark = makeBrushedMetalMaps('#464b56', 0.12, 202, aniso, 2, 2);
  const brushedCopper = makeBrushedMetalMaps('#cc6b3d', 0.11, 303, aniso, 2, 2);
  const beadBlasted = makeBeadBlastedMaps(404, aniso, 3);
  const grilleMaps = makePerforatedGrilleMaps(aniso);
  const pcbMaps = makePcbMaps(aniso);
  const gaugeTex = makePressureGaugeTexture(aniso);
  const turntableTex = makeTurntableDeckTexture(aniso);

  [
    brushedLight.map,
    brushedLight.bumpMap,
    brushedLight.roughnessMap,
    brushedDark.map,
    brushedDark.bumpMap,
    brushedDark.roughnessMap,
    brushedCopper.map,
    brushedCopper.bumpMap,
    brushedCopper.roughnessMap,
    beadBlasted.bumpMap,
    beadBlasted.roughnessMap,
    grilleMaps.map,
    grilleMaps.bumpMap,
    pcbMaps.map,
    pcbMaps.bumpMap,
    pcbMaps.roughnessMap,
    gaugeTex,
    turntableTex,
  ].forEach(trackTex);

  const chassisEnamel = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6e8ee,
      metalness: 0.08,
      roughness: 0.28,
      bumpMap: beadBlasted.bumpMap,
      bumpScale: 0.0018,
      clearcoat: 0.45,
      clearcoatRoughness: 0.18,
    })
  );

  const chassisObsidian = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x16171d,
      metalness: 0.56,
      roughness: 0.42,
      bumpMap: beadBlasted.bumpMap,
      bumpScale: 0.0032,
      roughnessMap: beadBlasted.roughnessMap,
      clearcoat: 0.16,
      clearcoatRoughness: 0.34,
    })
  );

  const stainless = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6ebf2,
      map: brushedLight.map,
      bumpMap: brushedLight.bumpMap,
      bumpScale: 0.0045,
      roughnessMap: brushedLight.roughnessMap,
      metalness: 0.94,
      roughness: 0.32,
      anisotropy: isSoftwareGl ? 0 : 0.82,
      clearcoat: 0.1,
      clearcoatRoughness: 0.24,
    })
  );

  const stainlessDark = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x676f7d,
      map: brushedDark.map,
      bumpMap: brushedDark.bumpMap,
      bumpScale: 0.004,
      roughnessMap: brushedDark.roughnessMap,
      metalness: 0.88,
      roughness: 0.38,
      anisotropy: isSoftwareGl ? 0 : 0.65,
    })
  );

  const aluminumAnodized = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x262933,
      metalness: 0.82,
      roughness: 0.34,
      bumpMap: beadBlasted.bumpMap,
      bumpScale: 0.0026,
      roughnessMap: beadBlasted.roughnessMap,
      clearcoat: 0.14,
      clearcoatRoughness: 0.28,
    })
  );

  const copperAccent = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd46a3c,
      map: brushedCopper.map,
      bumpMap: brushedCopper.bumpMap,
      bumpScale: 0.0035,
      roughnessMap: brushedCopper.roughnessMap,
      metalness: 0.92,
      roughness: 0.26,
      anisotropy: isSoftwareGl ? 0 : 0.78,
      clearcoat: 0.28,
      clearcoatRoughness: 0.16,
    })
  );

  const copperCoil = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe28352,
      metalness: 0.96,
      roughness: 0.21,
      anisotropy: isSoftwareGl ? 0 : 0.7,
      clearcoat: 0.18,
      clearcoatRoughness: 0.15,
    })
  );

  const brass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9b05b,
      metalness: 0.94,
      roughness: 0.25,
      anisotropy: isSoftwareGl ? 0 : 0.55,
      clearcoat: 0.12,
      clearcoatRoughness: 0.2,
    })
  );

  const chrome = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f7fc,
      metalness: 0.99,
      roughness: 0.08,
      clearcoat: 0.35,
      clearcoatRoughness: 0.06,
    })
  );

  const glassClear = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdcf0ff,
      metalness: 0.04,
      roughness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.86,
      thickness: 0.14,
      ior: 1.52,
      attenuationColor: new THREE.Color(0xcde6f5),
      attenuationDistance: 1.8,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: isSoftwareGl ? 0.3 : 1.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const glassSmoked = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e2836,
      metalness: 0.08,
      roughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.62,
      thickness: 0.12,
      ior: 1.52,
      attenuationColor: new THREE.Color(0x16202e),
      attenuationDistance: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: isSoftwareGl ? 0.54 : 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const displayGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.05,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.5,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    })
  );

  const hepaGrille = trackMat(
    new THREE.MeshStandardMaterial({
      map: grilleMaps.map,
      bumpMap: grilleMaps.bumpMap,
      bumpScale: 0.012,
      metalness: 0.7,
      roughness: 0.44,
    })
  );

  const rubber = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x141519,
      bumpMap: beadBlasted.bumpMap,
      bumpScale: 0.004,
      metalness: 0.02,
      roughness: 0.88,
    })
  );

  const cableSheath = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d1f26,
      bumpMap: beadBlasted.bumpMap,
      bumpScale: 0.006,
      metalness: 0.12,
      roughness: 0.68,
    })
  );

  const ceramicWhite = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeae5dc,
      metalness: 0.02,
      roughness: 0.72,
    })
  );

  const pcbFr4 = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: pcbMaps.map,
      bumpMap: pcbMaps.bumpMap,
      bumpScale: 0.0065,
      roughnessMap: pcbMaps.roughnessMap,
      metalness: 0.34,
      roughness: 0.48,
      clearcoat: 0.22,
      clearcoatRoughness: 0.26,
    })
  );

  const pcbGold = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xebc265,
      metalness: 0.97,
      roughness: 0.16,
      clearcoat: 0.2,
      clearcoatRoughness: 0.12,
    })
  );

  const icEpoxy = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x17181d,
      bumpMap: beadBlasted.bumpMap,
      bumpScale: 0.002,
      metalness: 0.14,
      roughness: 0.44,
    })
  );

  const terminalGreen = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x19704b,
      metalness: 0.06,
      roughness: 0.42,
    })
  );

  const relayBlue = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c599e,
      metalness: 0.06,
      roughness: 0.34,
    })
  );

  const micaInsulator = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6eaef,
      metalness: 0.12,
      roughness: 0.32,
    })
  );

  const uvLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa2b8ff,
      emissive: 0x6e85ff,
      emissiveIntensity: 1.5,
      roughness: 0.18,
    })
  );

  const warmLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3df,
      emissive: 0xffd7a3,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    })
  );

  const statusGreenLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    })
  );

  const statusOrangeLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff7f41,
      emissive: 0xd9531e,
      emissiveIntensity: 1.85,
      roughness: 0.2,
    })
  );

  const statusCyanLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.65,
      roughness: 0.2,
    })
  );

  const liquidWater = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x56c5e8,
      metalness: 0.02,
      roughness: 0.06,
      transmission: isSoftwareGl ? 0 : 0.78,
      thickness: 0.26,
      ior: 1.333,
      attenuationColor: new THREE.Color(0x2899bf),
      attenuationDistance: 1.0,
      transparent: true,
      opacity: isSoftwareGl ? 0.56 : 0.9,
      depthWrite: false,
    })
  );

  const liquidEmissive = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9531e,
      emissive: 0xc1552c,
      emissiveIntensity: 0.58,
      roughness: 0.18,
      transparent: true,
      opacity: 0.88,
    })
  );

  const gaugeDial = trackMat(
    new THREE.MeshStandardMaterial({
      map: gaugeTex,
      roughness: 0.22,
      metalness: 0.14,
    })
  );

  const turntableDeck = trackMat(
    new THREE.MeshStandardMaterial({
      map: turntableTex,
      roughness: 0.62,
      metalness: 0.42,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
  );

  const cadEdgeMat = trackMat(
    new THREE.LineBasicMaterial({
      color: 0xff7f41,
      transparent: true,
      opacity: 0.58,
    })
  );

  const createDisplay = (
    title: string,
    primaryValue: string,
    subtext: string,
    accentHex = '#ff7f41',
    waveformSeed = 1
  ): THREE.MeshStandardMaterial => {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // Deep obsidian OLED background
    ctx.fillStyle = '#07080c';
    ctx.fillRect(0, 0, w, h);

    // Subtle micro telemetry grid
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x, h - 16);
      ctx.stroke();
    }
    for (let y = 64; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(w - 16, y);
      ctx.stroke();
    }

    // Outer hairline frame + top header bar
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(10, 10, w - 20, 40);

    // Accent bar on left of header
    ctx.fillStyle = accentHex;
    ctx.fillRect(18, 19, 6, 22);

    ctx.fillStyle = '#d4d1da';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(title, 34, 36);

    // Top-right Slint RT badge
    ctx.fillStyle = accentHex;
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('RTIC · OK', w - 22, 35);
    ctx.textAlign = 'left';

    // Large crisp tabular primary readout
    ctx.fillStyle = '#f8f8fa';
    ctx.font = '700 66px "JetBrains Mono", monospace';
    ctx.fillText(primaryValue, 26, 134);

    // Mini real-time PID / telemetry curve along lower half
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    const waveY = 178;
    for (let px = 26; px <= w - 26; px += 8) {
      const tNorm = (px - 26) / (w - 52);
      const y =
        waveY +
        Math.sin(tNorm * Math.PI * 3.5 + waveformSeed * 1.4) * 11 * Math.exp(-tNorm * 1.1) +
        Math.cos(tNorm * Math.PI * 8 + waveformSeed) * 2.5;
      if (px === 26) ctx.moveTo(px, y);
      else ctx.lineTo(px, y);
    }
    ctx.stroke();

    // Subtle divider & footer metadata
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(22, 206);
    ctx.lineTo(w - 22, 206);
    ctx.stroke();

    ctx.fillStyle = '#9e9aa6';
    ctx.font = '600 17px "JetBrains Mono", monospace';
    ctx.fillText(subtext, 26, 232);

    const tex = trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;

    return trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.96,
        roughness: 0.16,
        metalness: 0.08,
      })
    );
  };

  return {
    chassisEnamel,
    chassisObsidian,
    stainless,
    stainlessDark,
    aluminumAnodized,
    copperAccent,
    copperCoil,
    brass,
    chrome,
    glassClear,
    glassSmoked,
    displayGlass,
    hepaGrille,
    rubber,
    cableSheath,
    ceramicWhite,
    pcbFr4,
    pcbGold,
    icEpoxy,
    terminalGreen,
    relayBlue,
    micaInsulator,
    uvLed,
    warmLed,
    statusGreenLed,
    statusOrangeLed,
    statusCyanLed,
    liquidWater,
    liquidEmissive,
    gaugeDial,
    turntableDeck,
    cadEdgeMat,
    createDisplay,
    dispose: () => {
      disposableMaterials.forEach((m) => m.dispose());
      disposableTextures.forEach((t) => t.dispose());
    },
  };
}
