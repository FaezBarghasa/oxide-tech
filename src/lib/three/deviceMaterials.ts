import * as THREE from 'three';

export interface DeviceMaterialLibrary {
  stainless: THREE.MeshPhysicalMaterial;
  stainlessDark: THREE.MeshStandardMaterial;
  chassisObsidian: THREE.MeshStandardMaterial;
  chassisEnamel: THREE.MeshPhysicalMaterial;
  aluminumAnodized: THREE.MeshStandardMaterial;
  copperAccent: THREE.MeshStandardMaterial;
  copperCoil: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  micaInsulator: THREE.MeshStandardMaterial;
  pcbFr4: THREE.MeshStandardMaterial;
  pcbGold: THREE.MeshStandardMaterial;
  icEpoxy: THREE.MeshStandardMaterial;
  terminalGreen: THREE.MeshStandardMaterial;
  relayBlue: THREE.MeshStandardMaterial;
  hepaGrille: THREE.MeshStandardMaterial;
  glassClear: THREE.MeshPhysicalMaterial;
  glassSmoked: THREE.MeshPhysicalMaterial;
  fluidCyan: THREE.MeshPhysicalMaterial;
  uvLed: THREE.MeshStandardMaterial;
  warmLed: THREE.MeshStandardMaterial;
  statusGreenLed: THREE.MeshStandardMaterial;
  statusOrangeLed: THREE.MeshStandardMaterial;
  gaugeDial: THREE.MeshStandardMaterial;
  wireframeOverlay: THREE.MeshBasicMaterial;
  createDisplay: (
    header: string,
    mainValue: string,
    subLine: string,
    accentHex?: string
  ) => THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c8cdd4';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 185 + Math.floor(Math.sin(y * 1.7) * 14 + ((y * 37) % 19) - 9);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makePcbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Matte obsidian-black FR4 solder mask
  ctx.fillStyle = '#101614';
  ctx.fillRect(0, 0, 512, 512);

  // Fine copper trace bus lines
  ctx.strokeStyle = '#1c3b2e';
  ctx.lineWidth = 2;
  for (let i = 24; i < 488; i += 18) {
    ctx.beginPath();
    ctx.moveTo(20, i);
    ctx.lineTo(140, i);
    ctx.lineTo(164, i + (i % 36 === 0 ? 14 : -14));
    ctx.lineTo(350, i + (i % 36 === 0 ? 14 : -14));
    ctx.lineTo(380, i);
    ctx.lineTo(492, i);
    ctx.stroke();
  }

  // Anodized copper/gold ENIG pads & vias
  ctx.fillStyle = '#d4a64a';
  for (let x = 36; x <= 476; x += 28) {
    for (let y = 36; y <= 476; y += 44) {
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(x, y, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d4a64a';
    }
  }

  // White silkscreen border & Oxide-Tech legend
  ctx.strokeStyle = 'rgba(235, 240, 245, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 488, 488);
  ctx.fillStyle = 'rgba(240, 244, 248, 0.72)';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('OXIDE-TECH REV 4.2 · 1500V ISO', 24, 38);
  ctx.font = '12px monospace';
  ctx.fillText('STM32F4 · BT139-800 · RTIC v2', 24, 492);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeHepaGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#242730';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#0b0c10';
  for (let y = 8; y < 256; y += 14) {
    for (let x = 8; x < 256; x += 14) {
      const ox = (Math.floor(y / 14) % 2) * 7;
      ctx.beginPath();
      ctx.arc(x + ox, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makePressureGaugeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f2f3f5';
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Danger zone arc (3.2 - 4.5 BAR)
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 92, -Math.PI * 0.12, Math.PI * 0.25);
  ctx.stroke();

  // Scale ticks
  ctx.strokeStyle = '#18181b';
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI * 0.75 + (i / 20) * Math.PI * 1.5;
    const inner = i % 4 === 0 ? 78 : 88;
    ctx.lineWidth = i % 4 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * inner, 128 + Math.sin(a) * inner);
    ctx.lineTo(128 + Math.cos(a) * 104, 128 + Math.sin(a) * 104);
    ctx.stroke();
  }

  ctx.fillStyle = '#111114';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('BAR', 128, 180);
  ctx.font = '14px monospace';
  ctx.fillText('CLASS-B', 128, 202);

  // Needle at 2.1 BAR
  const needleAngle = Math.PI * 1.45;
  ctx.strokeStyle = '#c1552c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + Math.cos(needleAngle) * 84, 128 + Math.sin(needleAngle) * 84);
  ctx.stroke();

  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(128, 128, 10, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createDeviceMaterials(
  isSoftwareGl: boolean,
  maxAnisotropy: number
): DeviceMaterialLibrary {
  const disposableTextures: THREE.Texture[] = [];
  const disposableMaterials: THREE.Material[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };

  const brushedTex = trackTex(makeBrushedMetalTexture(maxAnisotropy));
  const pcbTex = trackTex(makePcbTexture(maxAnisotropy));
  const hepaTex = trackTex(makeHepaGrilleTexture(maxAnisotropy));
  const gaugeTex = trackTex(makePressureGaugeTexture(maxAnisotropy));

  const stainless = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd7dce3,
      map: brushedTex,
      metalness: 0.88,
      roughness: 0.28,
      clearcoat: 0.15,
      clearcoatRoughness: 0.35,
    })
  );

  const stainlessDark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f7682,
      map: brushedTex,
      metalness: 0.85,
      roughness: 0.34,
    })
  );

  const chassisObsidian = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1d24,
      metalness: 0.32,
      roughness: 0.62,
    })
  );

  const chassisEnamel = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2e6ec,
      metalness: 0.1,
      roughness: 0.36,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
    })
  );

  const aluminumAnodized = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262932,
      metalness: 0.84,
      roughness: 0.3,
    })
  );

  const copperAccent = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd96332,
      metalness: 0.86,
      roughness: 0.24,
    })
  );

  const copperCoil = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc87444,
      metalness: 0.92,
      roughness: 0.2,
    })
  );

  const brass = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6ae4a,
      metalness: 0.92,
      roughness: 0.22,
    })
  );

  const chrome = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.96,
      roughness: 0.12,
    })
  );

  const rubber = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x14151a,
      metalness: 0.05,
      roughness: 0.9,
    })
  );

  const micaInsulator = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e8eb,
      metalness: 0.08,
      roughness: 0.45,
    })
  );

  const pcbFr4 = trackMat(
    new THREE.MeshStandardMaterial({
      map: pcbTex,
      metalness: 0.22,
      roughness: 0.48,
    })
  );

  const pcbGold = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe3b852,
      metalness: 0.95,
      roughness: 0.18,
    })
  );

  const icEpoxy = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x17181d,
      metalness: 0.12,
      roughness: 0.55,
    })
  );

  const terminalGreen = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x168a4d,
      metalness: 0.08,
      roughness: 0.46,
    })
  );

  const relayBlue = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d68b8,
      metalness: 0.08,
      roughness: 0.4,
    })
  );

  const hepaGrille = trackMat(
    new THREE.MeshStandardMaterial({
      map: hepaTex,
      metalness: 0.55,
      roughness: 0.45,
    })
  );

  const glassClear = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdcf0ff,
      metalness: 0,
      roughness: 0.06,
      transmission: isSoftwareGl ? 0 : 0.86,
      transparent: true,
      opacity: isSoftwareGl ? 0.3 : 1,
      ior: 1.52,
      thickness: 0.18,
      depthWrite: false,
    })
  );

  const glassSmoked = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2a3342,
      metalness: 0.05,
      roughness: 0.1,
      transmission: isSoftwareGl ? 0 : 0.62,
      transparent: true,
      opacity: isSoftwareGl ? 0.42 : 0.88,
      ior: 1.5,
      thickness: 0.14,
      depthWrite: false,
    })
  );

  const fluidCyan = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2ea7d6,
      metalness: 0.04,
      roughness: 0.12,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );

  const uvLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      emissive: 0x93c5fd,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    })
  );

  const warmLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff7ed,
      emissive: 0xffedd5,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    })
  );

  const statusGreenLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 2.0,
      roughness: 0.25,
    })
  );

  const statusOrangeLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff9b66,
      emissive: 0xff6b2b,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    })
  );

  const gaugeDial = trackMat(
    new THREE.MeshStandardMaterial({
      map: gaugeTex,
      roughness: 0.25,
      metalness: 0.05,
    })
  );

  const wireframeOverlay = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff7f41,
      wireframe: true,
      transparent: true,
      opacity: 0.58,
    })
  );

  const createDisplay = (
    header: string,
    mainValue: string,
    subLine: string,
    accentHex = '#ff7f41'
  ): THREE.MeshStandardMaterial => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#07080d';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 496, 240);

    // Header bar
    ctx.fillStyle = 'rgba(255, 127, 65, 0.14)';
    ctx.fillRect(12, 12, 488, 46);
    ctx.fillStyle = '#e4e4e7';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(header, 24, 43);

    // Primary readout
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 74px monospace';
    ctx.fillText(mainValue, 26, 152);

    // Secondary telemetry line
    ctx.fillStyle = '#a1a1aa';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(subLine, 26, 214);

    const tex = trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;

    return trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.1,
      })
    );
  };

  return {
    stainless,
    stainlessDark,
    chassisObsidian,
    chassisEnamel,
    aluminumAnodized,
    copperAccent,
    copperCoil,
    brass,
    chrome,
    rubber,
    micaInsulator,
    pcbFr4,
    pcbGold,
    icEpoxy,
    terminalGreen,
    relayBlue,
    hepaGrille,
    glassClear,
    glassSmoked,
    fluidCyan,
    uvLed,
    warmLed,
    statusGreenLed,
    statusOrangeLed,
    gaugeDial,
    wireframeOverlay,
    createDisplay,
    dispose: () => {
      disposableMaterials.forEach((m) => m.dispose());
      disposableTextures.forEach((t) => t.dispose());
    },
  };
}
