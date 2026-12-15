import * as THREE from 'three';
import { DeviceMaterialLibrary } from './deviceMaterials';

export interface DeviceCatalogEntry {
  index: number;
  code: string;
  key: string;
  nameFa: string;
  nameEn: string;
  shortFa: string;
  shortEn: string;
  specTag: string;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
}

export interface ExplodePart {
  obj: THREE.Object3D;
  basePos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
}

export interface AnimatedPart {
  obj: THREE.Object3D;
  kind: 'spinZ' | 'spinY' | 'orbitPlatform';
  speed: number;
  radius?: number;
  basePos?: THREE.Vector3;
}

export interface BuiltDevice {
  group: THREE.Group;
  disposables: THREE.BufferGeometry[];
  explodeParts: ExplodePart[];
  animatedParts: AnimatedPart[];
}

export const DEVICE_CATALOG: DeviceCatalogEntry[] = [
  {
    index: 0,
    code: '01',
    key: 'laminar_hood',
    nameFa: 'هود لامینار جریان خطی ISO-5',
    nameEn: 'ISO-5 Laminar Flow Hood',
    shortFa: 'هود لامینار',
    shortEn: 'Laminar Hood',
    specTag: 'HEPA H14 · 0.45 m/s · RTIC v2',
    cameraPos: [3.1, 2.25, 3.65],
    cameraTarget: [0, 1.05, 0],
  },
  {
    index: 1,
    code: '02',
    key: 'lab_mixer',
    nameFa: 'میکسر و شیکر اربیتال دقیق آزمایشگاهی',
    nameEn: 'Precision Orbital Lab Mixer',
    shortFa: 'میکسر روتاتور',
    shortEn: 'Orbital Mixer',
    specTag: 'BLDC FOC · 1200 RPM · CAN-Bus',
    cameraPos: [2.75, 2.05, 3.05],
    cameraTarget: [0, 0.72, 0],
  },
  {
    index: 2,
    code: '03',
    key: 'bain_marie',
    nameFa: 'حمام حرارتی بن‌ماری State-Space MPC',
    nameEn: 'State-Space MPC Bain-Marie Bath',
    shortFa: 'حمام بن‌ماری',
    shortEn: 'Thermal Bath',
    specTag: '±0.05°C · PT1000 · Copper Coil',
    cameraPos: [2.95, 2.15, 3.15],
    cameraTarget: [0, 0.65, 0],
  },
  {
    index: 3,
    code: '04',
    key: 'incubator_oven',
    nameFa: 'آون و انکوباتور صنعتی ۲۵۰ درجه',
    nameEn: '250°C Precision Incubator Oven',
    shortFa: 'آون انکوباتور',
    shortEn: 'Precision Oven',
    specTag: '250°C · Dual PT1000 · Forced Air',
    cameraPos: [3.05, 2.15, 3.45],
    cameraTarget: [0, 0.98, 0],
  },
  {
    index: 4,
    code: '05',
    key: 'refrigerated_incubator',
    nameFa: 'انکوباتور بیولوژیکی یخچال‌دار کسکید',
    nameEn: 'Refrigerated Cascade Incubator',
    shortFa: 'انکوباتور یخچال‌دار',
    shortEn: 'Chilled Incubator',
    specTag: '-10..+60°C · Cascade Inverter',
    cameraPos: [3.2, 2.35, 3.7],
    cameraTarget: [0, 1.15, 0],
  },
  {
    index: 5,
    code: '06',
    key: 'class_b_autoclave',
    nameFa: 'اتوکلاو استریلیزاسیون پزشکی کلاس B',
    nameEn: 'Class-B Medical Steam Autoclave',
    shortFa: 'اتوکلاو کلاس B',
    shortEn: 'Class-B Autoclave',
    specTag: 'SIL-2 · 134°C · 4.5 BAR Vessel',
    cameraPos: [3.25, 2.05, 3.25],
    cameraTarget: [0, 0.92, 0],
  },
  {
    index: 6,
    code: '07',
    key: 'edge_vision_node',
    nameFa: 'گره هوشمند بینایی ماشین Edge AI',
    nameEn: 'Edge AI Vision Inspection Node',
    shortFa: 'بینایی ماشین AI',
    shortEn: 'Edge Vision AI',
    specTag: '6 TOPS NPU · C-Mount · GigE M12',
    cameraPos: [2.55, 1.65, 2.85],
    cameraTarget: [0, 0.68, 0],
  },
  {
    index: 7,
    code: '08',
    key: 'iiot_mesh_gateway',
    nameFa: 'دروازه تله‌متری بی‌سیم صنعتی IIoT',
    nameEn: 'IIoT Wireless Mesh Telemetry Gateway',
    shortFa: 'دروازه IIoT',
    shortEn: 'IIoT Gateway',
    specTag: 'STM32 + ESP32-S3 · DIN-Rail · RS-485',
    cameraPos: [2.7, 1.95, 2.95],
    cameraTarget: [0, 0.72, 0],
  },
  {
    index: 8,
    code: '09',
    key: 'slm_edge_server',
    nameFa: 'سرور تحلیلگر شناختی محلی 2U SLM',
    nameEn: '2U Local SLM Edge Server Core',
    shortFa: 'سرور لبه SLM',
    shortEn: '2U SLM Server',
    specTag: '7B Quant · 4× NVMe · Dual SFP+',
    cameraPos: [3.15, 1.9, 3.15],
    cameraTarget: [0, 0.55, 0],
  },
  {
    index: 9,
    code: '10',
    key: 'stm32_controller_pcb',
    nameFa: 'برد کنترلر صنعتی STM32F4 + BT139',
    nameEn: 'Oxide-Tech STM32F4 + BT139 PCB',
    shortFa: 'برد STM32+BT139',
    shortEn: 'STM32 + BT139 PCB',
    specTag: 'FR4 ENIG · 1500V Hipot · Mica ISO',
    cameraPos: [2.35, 1.95, 2.45],
    cameraTarget: [0, 0.35, 0],
  },
];

interface BuilderCtx {
  disposables: THREE.BufferGeometry[];
  explodeParts: ExplodePart[];
  animatedParts: AnimatedPart[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  addMesh: (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos?: [number, number, number],
    rot?: [number, number, number],
    options?: {
      castShadow?: boolean;
      receiveShadow?: boolean;
      renderOrder?: number;
      explode?: [number, number, number];
    }
  ) => THREE.Mesh;
  addGroup: (
    parent: THREE.Object3D,
    pos?: [number, number, number],
    rot?: [number, number, number],
    explode?: [number, number, number]
  ) => THREE.Group;
  registerExplode: (obj: THREE.Object3D, offset: [number, number, number]) => void;
}

function createBuilderCtx(): BuilderCtx {
  const disposables: THREE.BufferGeometry[] = [];
  const explodeParts: ExplodePart[] = [];
  const animatedParts: AnimatedPart[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const registerExplode = (obj: THREE.Object3D, offset: [number, number, number]) => {
    explodeParts.push({
      obj,
      basePos: obj.position.clone(),
      explodeOffset: new THREE.Vector3(offset[0], offset[1], offset[2]),
    });
  };

  const addMesh: BuilderCtx['addMesh'] = (
    parent,
    geo,
    mat,
    pos = [0, 0, 0],
    rot = [0, 0, 0],
    options = {}
  ) => {
    trackGeo(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    const isTransparent = (mat as THREE.MeshPhysicalMaterial).transparent === true;
    mesh.castShadow = options.castShadow ?? !isTransparent;
    mesh.receiveShadow = options.receiveShadow ?? !isTransparent;
    if (options.renderOrder !== undefined) {
      mesh.renderOrder = options.renderOrder;
    } else if (isTransparent) {
      mesh.renderOrder = 4;
    }
    parent.add(mesh);
    if (options.explode) {
      registerExplode(mesh, options.explode);
    }
    return mesh;
  };

  const addGroup: BuilderCtx['addGroup'] = (
    parent,
    pos = [0, 0, 0],
    rot = [0, 0, 0],
    explode
  ) => {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(g);
    if (explode) {
      registerExplode(g, explode);
    }
    return g;
  };

  return {
    disposables,
    explodeParts,
    animatedParts,
    trackGeo,
    addMesh,
    addGroup,
    registerExplode,
  };
}

/** Shared sub-assembly: 4 rubber leveling feet under a footprint (width W, depth D, foot height H) */
function addRubberFeet(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  w: number,
  d: number,
  footH = 0.06,
  radius = 0.065
) {
  const dx = w * 0.5 - radius * 1.5;
  const dz = d * 0.5 - radius * 1.5;
  const corners: [number, number][] = [
    [-dx, -dz],
    [dx, -dz],
    [-dx, dz],
    [dx, dz],
  ];
  corners.forEach(([x, z]) => {
    ctx.addMesh(
      parent,
      new THREE.CylinderGeometry(radius * 0.85, radius, footH, 16),
      mats.rubber,
      [x, footH * 0.5, z]
    );
  });
}

/** Shared sub-assembly: multi-blade axial fan rotor spinning around Z axis */
function addAxialFan(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  radius: number,
  pos: [number, number, number],
  speed = 4.2,
  bladeCount = 7
): THREE.Group {
  const housing = ctx.addGroup(parent, pos);
  // Shroud ring
  ctx.addMesh(
    housing,
    new THREE.TorusGeometry(radius, radius * 0.1, 10, 28),
    mats.aluminumAnodized
  );
  // Rotating impeller
  const rotor = ctx.addGroup(housing);
  ctx.addMesh(
    rotor,
    new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, radius * 0.22, 16),
    mats.chassisObsidian,
    [0, 0, 0],
    [Math.PI / 2, 0, 0]
  );
  for (let i = 0; i < bladeCount; i++) {
    const a = (i / bladeCount) * Math.PI * 2;
    const pivot = ctx.addGroup(rotor, [0, 0, 0], [0, 0, a]);
    ctx.addMesh(
      pivot,
      new THREE.BoxGeometry(radius * 0.64, radius * 0.22, radius * 0.045),
      mats.stainlessDark,
      [radius * 0.52, 0, 0],
      [0.42, 0, 0]
    );
  }
  ctx.animatedParts.push({ obj: rotor, kind: 'spinZ', speed });
  return housing;
}

/** Shared sub-assembly: finned anodized aluminum heatsink */
function addFinnedHeatsink(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  w: number,
  h: number,
  d: number,
  finCount: number,
  pos: [number, number, number],
  mat: THREE.Material = mats.aluminumAnodized
): THREE.Group {
  const hs = ctx.addGroup(parent, pos);
  // Baseplate
  ctx.addMesh(hs, new THREE.BoxGeometry(w, h * 0.22, d), mat, [0, h * 0.11, 0]);
  const finThick = (w / finCount) * 0.38;
  for (let i = 0; i < finCount; i++) {
    const x = -w * 0.5 + (w / (finCount - 1)) * i;
    ctx.addMesh(
      hs,
      new THREE.BoxGeometry(finThick, h * 0.78, d),
      mat,
      [x, h * 0.61, 0]
    );
  }
  return hs;
}

/** Shared sub-assembly: Borosilicate Erlenmeyer flask with LatheGeometry + internal cyan liquid */
function addErlenmeyerFlask(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  scale: number,
  pos: [number, number, number],
  explodeOffset?: [number, number, number]
): THREE.Group {
  const g = ctx.addGroup(parent, pos, [0, 0, 0], explodeOffset);
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.24 * scale, 0),
    new THREE.Vector2(0.255 * scale, 0.03 * scale),
    new THREE.Vector2(0.082 * scale, 0.38 * scale),
    new THREE.Vector2(0.078 * scale, 0.54 * scale),
    new THREE.Vector2(0.098 * scale, 0.57 * scale),
    new THREE.Vector2(0.088 * scale, 0.58 * scale),
  ];
  ctx.addMesh(g, new THREE.LatheGeometry(pts, 28), mats.glassClear, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });

  // Liquid volume inside
  const liquidPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.015 * scale),
    new THREE.Vector2(0.225 * scale, 0.015 * scale),
    new THREE.Vector2(0.165 * scale, 0.16 * scale),
    new THREE.Vector2(0.001, 0.16 * scale),
  ];
  ctx.addMesh(g, new THREE.LatheGeometry(liquidPts, 24), mats.fluidCyan, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 3,
  });

  // Stainless clamp collar around lower cone
  ctx.addMesh(
    g,
    new THREE.TorusGeometry(0.235 * scale, 0.014 * scale, 8, 24),
    mats.stainless,
    [0, 0.05 * scale, 0],
    [Math.PI / 2, 0, 0]
  );
  return g;
}

/* -------------------------------------------------------------------------- */
/* 01: ISO-5 Laminar Flow Hood                                                */
/* -------------------------------------------------------------------------- */
function buildLaminarFlowHood(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // Grounded tubular steel bench stand
  const legH = 0.72;
  const legPositions: [number, number][] = [
    [-0.86, -0.5],
    [0.86, -0.5],
    [-0.86, 0.46],
    [0.86, 0.46],
  ];
  legPositions.forEach(([x, z]) => {
    ctx.addMesh(root, new THREE.BoxGeometry(0.07, legH, 0.07), mats.chassisObsidian, [x, legH * 0.5 + 0.04, z]);
    ctx.addMesh(root, new THREE.CylinderGeometry(0.05, 0.055, 0.04, 14), mats.rubber, [x, 0.02, z]);
  });
  // Cross stretchers
  ctx.addMesh(root, new THREE.BoxGeometry(1.76, 0.05, 0.05), mats.chassisObsidian, [0, 0.24, -0.5]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.05, 0.05, 0.96), mats.chassisObsidian, [-0.86, 0.24, -0.02]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.05, 0.05, 0.96), mats.chassisObsidian, [0.86, 0.24, -0.02]);

  // Main work deck apron + stainless sterile work surface
  const deckY = 0.78;
  ctx.addMesh(root, new THREE.BoxGeometry(1.88, 0.14, 1.12), mats.chassisObsidian, [0, deckY, 0]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.74, 0.04, 0.96), mats.stainless, [0, deckY + 0.09, -0.02]);
  // Front perforated air-intake grille slot
  ctx.addMesh(root, new THREE.BoxGeometry(1.72, 0.025, 0.14), mats.hepaGrille, [0, deckY + 0.092, 0.46]);
  // Copper front armrest rail
  ctx.addMesh(root, new THREE.BoxGeometry(1.88, 0.032, 0.045), mats.copperAccent, [0, deckY + 0.085, 0.56]);

  // Rear vertical stainless chamber wall + side pillars
  ctx.addMesh(root, new THREE.BoxGeometry(1.84, 1.16, 0.12), mats.chassisEnamel, [0, deckY + 0.65, -0.52]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.66, 0.92, 0.03), mats.stainless, [0, deckY + 0.58, -0.45]);
  // Side frames + tempered glass side windows
  [-0.9, 0.9].forEach((sideX) => {
    ctx.addMesh(root, new THREE.BoxGeometry(0.07, 1.12, 0.14), mats.chassisObsidian, [sideX, deckY + 0.63, -0.46]);
    ctx.addMesh(root, new THREE.BoxGeometry(0.06, 0.98, 0.06), mats.chassisObsidian, [sideX, deckY + 0.56, 0.36], [-0.14, 0, 0]);
    ctx.addMesh(root, new THREE.BoxGeometry(0.025, 0.84, 0.76), mats.glassClear, [sideX, deckY + 0.56, -0.04], [0, 0, 0], {
      castShadow: false,
      renderOrder: 4,
    });
  });

  // Interior sample Petri dishes + UV/LED bar
  [-0.36, 0.05, 0.42].forEach((px, i) => {
    ctx.addMesh(root, new THREE.CylinderGeometry(0.11, 0.11, 0.028, 22), mats.glassClear, [px, deckY + 0.125, -0.08 + i * 0.05]);
  });
  ctx.addMesh(root, new THREE.CylinderGeometry(0.024, 0.024, 1.48, 12), mats.uvLed, [0, deckY + 1.05, -0.26], [0, 0, Math.PI / 2]);

  // Angled Front Tempered Borosilicate Sash (lifts forward & up on Explode)
  const sashGroup = ctx.addGroup(root, [0, deckY + 0.66, 0.42], [-0.14, 0, 0], [0, 0.25, 0.55]);
  ctx.addMesh(sashGroup, new THREE.BoxGeometry(1.74, 0.68, 0.024), mats.glassClear, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });
  // Bottom chrome sash lift handle
  ctx.addMesh(sashGroup, new THREE.BoxGeometry(1.76, 0.036, 0.042), mats.stainlessDark, [0, -0.34, 0.015]);
  ctx.addMesh(sashGroup, new THREE.CylinderGeometry(0.016, 0.016, 0.44, 12), mats.chrome, [0, -0.34, 0.075], [0, 0, Math.PI / 2]);

  // Internal Pleated HEPA H14 Filter Cartridge (revealed on Explode)
  const hepaCartridge = ctx.addGroup(root, [0, deckY + 1.18, -0.04], [0, 0, 0], [0, 0.42, 0]);
  ctx.addMesh(hepaCartridge, new THREE.BoxGeometry(1.62, 0.15, 0.82), mats.aluminumAnodized);
  ctx.addMesh(hepaCartridge, new THREE.BoxGeometry(1.54, 0.16, 0.74), mats.hepaGrille);
  // Twin centrifugal blower motors above HEPA
  addAxialFan(ctx, hepaCartridge, mats, 0.22, [-0.42, 0.16, 0], 5.2);
  addAxialFan(ctx, hepaCartridge, mats, 0.22, [0.42, 0.16, 0], -5.2);

  // Upper Plenum Hood Housing + Angled Oxide-Tech Slint Control Bezel (lifts higher on Explode)
  const plenum = ctx.addGroup(root, [0, deckY + 1.32, 0], [0, 0, 0], [0, 0.85, 0]);
  ctx.addMesh(plenum, new THREE.BoxGeometry(1.9, 0.34, 1.14), mats.chassisEnamel);
  // Front obsidian header band
  ctx.addMesh(plenum, new THREE.BoxGeometry(1.91, 0.24, 0.06), mats.chassisObsidian, [0, 0.02, 0.56]);
  ctx.addMesh(plenum, new THREE.BoxGeometry(1.91, 0.03, 0.065), mats.copperAccent, [0, -0.11, 0.56]);
  // Top exhaust grille
  ctx.addMesh(plenum, new THREE.BoxGeometry(1.36, 0.03, 0.62), mats.hepaGrille, [0, 0.18, -0.08]);

  // Slint HMI Display on upper front bezel
  const hmiMat = mats.createDisplay('OXIDE ISO-5 · HEPA H14', '0.45 m/s', 'UV: ON · 245 Pa · RTIC', '#ff7f41');
  ctx.addMesh(plenum, new THREE.BoxGeometry(0.56, 0.19, 0.02), hmiMat, [0.54, 0.02, 0.595]);
  ctx.addMesh(plenum, new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12), mats.statusGreenLed, [-0.74, 0.02, 0.59], [Math.PI / 2, 0, 0]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 02: Precision Orbital Lab Mixer & Flask Shaker                             */
/* -------------------------------------------------------------------------- */
function buildLabMixer(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addRubberFeet(ctx, root, mats, 1.54, 1.38, 0.065, 0.07);

  // Sculpted beveled base chassis via ExtrudeGeometry (side profile extruded along X)
  const shape = new THREE.Shape();
  shape.moveTo(-0.72, 0);
  shape.lineTo(0.72, 0);
  shape.lineTo(0.72, 0.16);
  shape.lineTo(0.46, 0.42);
  shape.lineTo(-0.68, 0.42);
  shape.lineTo(-0.72, 0.34);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  extrudeGeo.center();
  // Rotate so X is width (1.56), Y is height, Z is front-to-back (+Z sloped face)
  ctx.addMesh(root, extrudeGeo, mats.chassisObsidian, [0, 0.275, 0], [0, -Math.PI / 2, 0]);

  // Copper accent side trim rails
  [-0.81, 0.81].forEach((x) => {
    ctx.addMesh(root, new THREE.BoxGeometry(0.028, 0.05, 1.32), mats.copperAccent, [x, 0.24, -0.02]);
  });

  // Sloped front control panel (Slint OLED + Chrome Rotary Encoder + 3 tactile buttons)
  const panel = ctx.addGroup(root, [0, 0.31, 0.62], [-0.78, 0, 0]);
  const dispMat = mats.createDisplay('OXIDE ORBITAL · FOC', '1200 RPM', 'T: 45:00 · CAN-BUS OK', '#ff7f41');
  ctx.addMesh(panel, new THREE.BoxGeometry(0.68, 0.22, 0.022), dispMat, [-0.26, 0, 0]);

  // Knurled rotary encoder dial
  ctx.addMesh(panel, new THREE.CylinderGeometry(0.088, 0.095, 0.05, 24), mats.chrome, [0.34, 0, 0.028], [Math.PI / 2, 0, 0]);
  ctx.addMesh(panel, new THREE.CylinderGeometry(0.068, 0.068, 0.065, 24), mats.aluminumAnodized, [0.34, 0, 0.036], [Math.PI / 2, 0, 0]);
  ctx.addMesh(panel, new THREE.BoxGeometry(0.015, 0.055, 0.015), mats.copperAccent, [0.34, 0.03, 0.07]);

  // Tactile buttons
  [0.56, 0.66].forEach((bx, idx) => {
    ctx.addMesh(
      panel,
      new THREE.CylinderGeometry(0.026, 0.026, 0.03, 14),
      idx === 0 ? mats.statusGreenLed : mats.statusOrangeLed,
      [bx, 0, 0.018],
      [Math.PI / 2, 0, 0]
    );
  });

  // Internal BLDC Eccentric Drive Motor (revealed on Explode)
  const bldcDrive = ctx.addGroup(root, [0, 0.47, -0.08], [0, 0, 0], [0, 0.16, 0]);
  ctx.addMesh(bldcDrive, new THREE.CylinderGeometry(0.24, 0.24, 0.12, 24), mats.copperCoil);
  ctx.addMesh(bldcDrive, new THREE.CylinderGeometry(0.07, 0.07, 0.2, 16), mats.chrome, [0.06, 0.08, 0]);

  // Orbital Stainless Shaker Deck (orbits smoothly in XZ & lifts on Explode)
  const deckGroup = ctx.addGroup(root, [0, 0.56, -0.08], [0, 0, 0], [0, 0.45, 0]);
  ctx.animatedParts.push({
    obj: deckGroup,
    kind: 'orbitPlatform',
    speed: 4.5,
    radius: 0.035,
    basePos: deckGroup.position.clone(),
  });
  ctx.addMesh(deckGroup, new THREE.BoxGeometry(1.48, 0.055, 1.12), mats.stainless);
  // Anti-slip rubber mat
  ctx.addMesh(deckGroup, new THREE.BoxGeometry(1.38, 0.016, 1.02), mats.rubber, [0, 0.034, 0]);
  // Perimeter guard rails
  ctx.addMesh(deckGroup, new THREE.CylinderGeometry(0.016, 0.016, 1.46, 12), mats.chrome, [0, 0.15, -0.52], [0, 0, Math.PI / 2]);
  ctx.addMesh(deckGroup, new THREE.CylinderGeometry(0.016, 0.016, 1.46, 12), mats.chrome, [0, 0.15, 0.52], [0, 0, Math.PI / 2]);
  [-0.7, 0.7].forEach((rx) => {
    [-0.52, 0.52].forEach((rz) => {
      ctx.addMesh(deckGroup, new THREE.CylinderGeometry(0.016, 0.016, 0.14, 12), mats.chrome, [rx, 0.085, rz]);
    });
  });

  // 4 Borosilicate Erlenmeyer Flasks in stainless spring clamps
  const flaskCoords: [number, number][] = [
    [-0.36, -0.24],
    [0.36, -0.24],
    [-0.36, 0.24],
    [0.36, 0.24],
  ];
  flaskCoords.forEach(([fx, fz], idx) => {
    addErlenmeyerFlask(ctx, deckGroup, mats, 0.92, [fx, 0.044, fz], [fx * 0.45, 0.38 + (idx % 2) * 0.1, fz * 0.45]);
  });

  return root;
}

/* -------------------------------------------------------------------------- */
/* 03: State-Space MPC Precision Bain-Marie Water Bath                        */
/* -------------------------------------------------------------------------- */
function buildBainMarieBath(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addRubberFeet(ctx, root, mats, 1.66, 1.24, 0.06, 0.065);

  // Outer double-walled insulated bath cabinet
  ctx.addMesh(root, new THREE.BoxGeometry(1.74, 0.74, 1.28), mats.chassisEnamel, [0, 0.43, 0]);
  // Dark obsidian base skirt + copper collar
  ctx.addMesh(root, new THREE.BoxGeometry(1.78, 0.14, 1.32), mats.chassisObsidian, [0, 0.13, 0]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.78, 0.045, 1.32), mats.stainless, [0, 0.81, 0]);

  // Recessed deep stainless inner tank cavity walls
  ctx.addMesh(root, new THREE.BoxGeometry(1.48, 0.04, 0.98), mats.stainlessDark, [0, 0.48, -0.02]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.48, 0.34, 0.03), mats.stainless, [0, 0.65, -0.5]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.48, 0.34, 0.03), mats.stainless, [0, 0.65, 0.46]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.03, 0.34, 0.96), mats.stainless, [-0.73, 0.65, -0.02]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.03, 0.34, 0.96), mats.stainless, [0.73, 0.65, -0.02]);

  // Coiled Copper Immersion Heater Element inside tank (TubeGeometry)
  const coilPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const x = -0.58 + u * 1.16;
    const z = Math.sin(u * Math.PI * 6) * 0.32 - 0.02;
    coilPts.push(new THREE.Vector3(x, 0.56, z));
  }
  const heaterCurve = new THREE.CatmullRomCurve3(coilPts);
  ctx.addMesh(root, new THREE.TubeGeometry(heaterCurve, 64, 0.024, 10, false), mats.copperCoil, [0, 0, 0], [0, 0, 0], {
    explode: [0, 0.25, 0],
  });

  // Stainless PT1000 Precision Immersion Probe
  ctx.addMesh(root, new THREE.CylinderGeometry(0.018, 0.018, 0.32, 12), mats.chrome, [0.58, 0.66, -0.34]);
  ctx.addMesh(root, new THREE.CylinderGeometry(0.036, 0.036, 0.06, 12), mats.brass, [0.58, 0.82, -0.34]);

  // Thermal Water Volume
  ctx.addMesh(root, new THREE.BoxGeometry(1.42, 0.24, 0.91), mats.fluidCyan, [0, 0.63, -0.02], [0, 0, 0], {
    castShadow: false,
    renderOrder: 3,
  });

  // Perforated False-Bottom Stainless Rack (lifts slightly on Explode)
  ctx.addMesh(root, new THREE.BoxGeometry(1.4, 0.018, 0.88), mats.hepaGrille, [0, 0.62, -0.02], [0, 0, 0], {
    explode: [0, 0.38, 0],
  });

  // Concentric Stepped Stainless Lid & Ring Deck (lifts on Explode)
  const lidDeck = ctx.addGroup(root, [0, 0.84, -0.02], [0, 0, 0], [0, 0.58, 0]);
  ctx.addMesh(lidDeck, new THREE.BoxGeometry(1.56, 0.028, 1.04), mats.stainless);
  // 2 concentric circular Bain-Marie ring covers
  [-0.36, 0.36].forEach((cx) => {
    [0.24, 0.16, 0.08].forEach((r, idx) => {
      ctx.addMesh(
        lidDeck,
        new THREE.TorusGeometry(r, 0.014, 10, 28),
        idx === 1 ? mats.copperAccent : mats.chrome,
        [cx, 0.022 + idx * 0.008, 0],
        [Math.PI / 2, 0, 0]
      );
    });
    ctx.addMesh(lidDeck, new THREE.CylinderGeometry(0.03, 0.024, 0.055, 14), mats.chassisObsidian, [cx, 0.05, 0]);
  });

  // Gabled Clear Polycarbonate Condensation Hood (lifts highest on Explode)
  const gable = ctx.addGroup(root, [0, 0.99, -0.02], [0, 0, 0], [0, 1.05, 0]);
  ctx.addMesh(gable, new THREE.BoxGeometry(1.56, 0.022, 0.62), mats.glassClear, [0, 0.09, -0.25], [-0.46, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });
  ctx.addMesh(gable, new THREE.BoxGeometry(1.56, 0.022, 0.62), mats.glassClear, [0, 0.09, 0.25], [0.46, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });
  ctx.addMesh(gable, new THREE.CylinderGeometry(0.02, 0.02, 1.58, 12), mats.stainlessDark, [0, 0.23, 0], [0, 0, Math.PI / 2]);
  // Top handle
  ctx.addMesh(gable, new THREE.TorusGeometry(0.08, 0.015, 8, 20, Math.PI), mats.chrome, [0, 0.24, 0]);

  // Front MPC Controller Module
  const ctrlPod = ctx.addGroup(root, [0, 0.44, 0.65], [-0.14, 0, 0]);
  ctx.addMesh(ctrlPod, new THREE.BoxGeometry(1.18, 0.34, 0.08), mats.chassisObsidian);
  const dispMat = mats.createDisplay('OXIDE MPC THERMAL', '65.00 °C', 'SET: 65.0°C · PWM 22%', '#ff7f41');
  ctx.addMesh(ctrlPod, new THREE.BoxGeometry(0.68, 0.24, 0.02), dispMat, [-0.16, 0, 0.045]);
  ctx.addMesh(ctrlPod, new THREE.CylinderGeometry(0.05, 0.05, 0.04, 18), mats.copperAccent, [0.36, 0, 0.055], [Math.PI / 2, 0, 0]);
  ctx.addMesh(ctrlPod, new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12), mats.statusGreenLed, [0.49, 0.06, 0.045], [Math.PI / 2, 0, 0]);

  // Brass side drain valve + red/copper lever on +X side
  const valve = ctx.addGroup(root, [0.91, 0.24, 0.2]);
  ctx.addMesh(valve, new THREE.CylinderGeometry(0.032, 0.032, 0.14, 14), mats.brass, [0, 0, 0], [0, 0, Math.PI / 2]);
  ctx.addMesh(valve, new THREE.BoxGeometry(0.025, 0.14, 0.025), mats.copperAccent, [0.03, 0.07, 0]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 04: 250°C High-Uniformity Industrial Incubator / Drying Oven               */
/* -------------------------------------------------------------------------- */
function buildIncubatorOven(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addRubberFeet(ctx, root, mats, 1.46, 1.32, 0.065, 0.07);

  // Double-walled insulated main outer cabinet
  ctx.addMesh(root, new THREE.BoxGeometry(1.56, 1.76, 1.38), mats.chassisEnamel, [0, 0.94, 0]);
  // Recessed dark stainless interior chamber walls (visible through window & on explode)
  ctx.addMesh(root, new THREE.BoxGeometry(1.26, 1.24, 0.04), mats.stainlessDark, [0, 1.12, -0.58]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.04, 1.24, 1.16), mats.stainless, [-0.62, 1.12, 0]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.04, 1.24, 1.16), mats.stainless, [0.62, 1.12, 0]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.26, 0.04, 1.16), mats.stainless, [0, 0.52, 0]);

  // 3 Removable Perforated Stainless Interior Shelves (slide forward on Explode)
  [0.74, 1.06, 1.38].forEach((sy, idx) => {
    ctx.addMesh(
      root,
      new THREE.BoxGeometry(1.18, 0.024, 1.02),
      mats.hepaGrille,
      [0, sy, 0.02],
      [0, 0, 0],
      { explode: [0, 0, 0.55 + idx * 0.22] }
    );
  });

  // Rear Forced-Air Circulation Blower Fan inside oven chamber
  addAxialFan(ctx, root, mats, 0.24, [0, 1.12, -0.51], 5.6, 8);

  // Top Chrome Exhaust Damper Chimney
  const chimney = ctx.addGroup(root, [0, 1.82, -0.22], [0, 0, 0], [0, 0.35, 0]);
  ctx.addMesh(chimney, new THREE.CylinderGeometry(0.11, 0.125, 0.18, 20), mats.stainless, [0, 0.09, 0]);
  ctx.addMesh(chimney, new THREE.CylinderGeometry(0.14, 0.14, 0.028, 20), mats.chrome, [0, 0.19, 0]);
  ctx.addMesh(chimney, new THREE.BoxGeometry(0.18, 0.02, 0.025), mats.copperAccent, [0.1, 0.12, 0]);

  // Lower Front Obsidian Control Deck (Dual PT1000 PID)
  ctx.addMesh(root, new THREE.BoxGeometry(1.58, 0.34, 0.08), mats.chassisObsidian, [0, 0.24, 0.69]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.58, 0.028, 0.09), mats.copperAccent, [0, 0.42, 0.69]);
  const dispMat = mats.createDisplay('OXIDE OVEN · DUAL PT1000', '250.0 °C', 'UNIFORMITY ±0.4°C · SSR', '#ff7f41');
  ctx.addMesh(root, new THREE.BoxGeometry(0.68, 0.22, 0.02), dispMat, [-0.28, 0.24, 0.735]);
  // Rotary dial & breaker switch
  ctx.addMesh(root, new THREE.CylinderGeometry(0.058, 0.058, 0.045, 20), mats.chrome, [0.36, 0.24, 0.74], [Math.PI / 2, 0, 0]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.08, 0.11, 0.04), mats.statusOrangeLed, [0.58, 0.24, 0.735]);

  // Hinged Insulated Front Door with Double-Pane Viewing Window (pulls forward on Explode)
  const door = ctx.addGroup(root, [0, 1.13, 0.71], [0, 0, 0], [0, 0, 0.92]);
  // Door outer perimeter frame (4 beams framing the glass viewport)
  ctx.addMesh(door, new THREE.BoxGeometry(1.52, 0.16, 0.1), mats.chassisObsidian, [0, 0.58, 0]);
  ctx.addMesh(door, new THREE.BoxGeometry(1.52, 0.16, 0.1), mats.chassisObsidian, [0, -0.58, 0]);
  ctx.addMesh(door, new THREE.BoxGeometry(0.26, 1.04, 0.1), mats.chassisObsidian, [-0.63, 0, 0]);
  ctx.addMesh(door, new THREE.BoxGeometry(0.26, 1.04, 0.1), mats.chassisObsidian, [0.63, 0, 0]);
  // Double-pane borosilicate window
  ctx.addMesh(door, new THREE.BoxGeometry(1.02, 1.02, 0.03), mats.glassClear, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });
  // Vertical brushed stainless cam-latch handle on right side
  ctx.addMesh(door, new THREE.CylinderGeometry(0.024, 0.024, 0.62, 14), mats.chrome, [0.64, 0, 0.11]);
  ctx.addMesh(door, new THREE.BoxGeometry(0.04, 0.05, 0.09), mats.stainlessDark, [0.64, 0.24, 0.065]);
  ctx.addMesh(door, new THREE.BoxGeometry(0.04, 0.05, 0.09), mats.stainlessDark, [0.64, -0.24, 0.065]);
  // Heavy-duty hinges on left edge
  [-0.4, 0.4].forEach((hy) => {
    ctx.addMesh(door, new THREE.CylinderGeometry(0.028, 0.028, 0.12, 12), mats.stainless, [-0.76, hy, -0.02]);
  });

  return root;
}

/* -------------------------------------------------------------------------- */
/* 05: Refrigerated Cascade Biological Incubator                              */
/* -------------------------------------------------------------------------- */
function buildRefrigeratedIncubator(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addRubberFeet(ctx, root, mats, 1.38, 1.24, 0.07, 0.07);

  // Main upright stainless/enamel chilled cabinet
  ctx.addMesh(root, new THREE.BoxGeometry(1.48, 2.08, 1.28), mats.chassisEnamel, [0, 1.11, 0]);
  // Top obsidian crown + Slint HMI header
  ctx.addMesh(root, new THREE.BoxGeometry(1.52, 0.28, 1.32), mats.chassisObsidian, [0, 2.08, 0]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.52, 0.028, 1.33), mats.copperAccent, [0, 1.93, 0]);
  const dispMat = mats.createDisplay('OXIDE CASCADE · FOC', '4.0 °C', 'RH 65% · INVERTER 38Hz', '#38bdf8');
  ctx.addMesh(root, new THREE.BoxGeometry(0.72, 0.19, 0.02), dispMat, [-0.22, 2.08, 0.665]);
  ctx.addMesh(root, new THREE.CylinderGeometry(0.02, 0.02, 0.02, 12), mats.statusGreenLed, [0.46, 2.08, 0.66], [Math.PI / 2, 0, 0]);

  // Lower Compressor & Refrigeration Bay (front louvered panel opens on Explode)
  ctx.addMesh(root, new THREE.BoxGeometry(1.46, 0.52, 1.24), mats.chassisObsidian, [0, 0.34, 0]);
  const compressorCover = ctx.addGroup(root, [0, 0.34, 0.64], [0, 0, 0], [0, 0, 0.68]);
  ctx.addMesh(compressorCover, new THREE.BoxGeometry(1.4, 0.44, 0.03), mats.hepaGrille);

  // Hermetic Compressor Cylinder + Serpentine Copper Condenser Coil + Fan inside lower bay
  const compGroup = ctx.addGroup(root, [0, 0.34, 0.25], [0, 0, 0], [0, 0, 0.3]);
  ctx.addMesh(compGroup, new THREE.CylinderGeometry(0.17, 0.17, 0.34, 20), mats.rubber, [-0.36, -0.02, 0]);
  ctx.addMesh(compGroup, new THREE.SphereGeometry(0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.rubber, [-0.36, 0.15, 0]);

  // Serpentine copper condenser coil
  const condPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    const y = -0.14 + u * 0.28;
    const x = 0.05 + (i % 2 === 0 ? 0 : 0.44);
    condPts.push(new THREE.Vector3(x, y, 0.12));
  }
  ctx.addMesh(
    compGroup,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(condPts), 54, 0.016, 8, false),
    mats.copperCoil
  );
  addAxialFan(ctx, compGroup, mats, 0.16, [0.28, 0, 0.24], 4.8, 7);

  // Upper Insulated Glass-Door Biological Chamber
  // Internal glass shelves + vertical warm LED illumination strips
  [0.88, 1.22, 1.56].forEach((sy, idx) => {
    ctx.addMesh(root, new THREE.BoxGeometry(1.16, 0.02, 0.96), mats.glassClear, [0, sy, 0], [0, 0, 0], {
      castShadow: false,
      renderOrder: 3,
      explode: [0, 0, 0.42 + idx * 0.18],
    });
  });
  [-0.58, 0.58].forEach((lx) => {
    ctx.addMesh(root, new THREE.BoxGeometry(0.025, 1.18, 0.025), mats.warmLed, [lx, 1.24, 0.42]);
  });

  // Full-View Insulated Door (pulls forward on Explode)
  const glassDoor = ctx.addGroup(root, [0, 1.26, 0.65], [0, 0, 0], [0, 0, 0.88]);
  ctx.addMesh(glassDoor, new THREE.BoxGeometry(1.44, 0.11, 0.08), mats.aluminumAnodized, [0, 0.62, 0]);
  ctx.addMesh(glassDoor, new THREE.BoxGeometry(1.44, 0.11, 0.08), mats.aluminumAnodized, [0, -0.62, 0]);
  ctx.addMesh(glassDoor, new THREE.BoxGeometry(0.13, 1.18, 0.08), mats.aluminumAnodized, [-0.655, 0, 0]);
  ctx.addMesh(glassDoor, new THREE.BoxGeometry(0.13, 1.18, 0.08), mats.aluminumAnodized, [0.655, 0, 0]);
  ctx.addMesh(glassDoor, new THREE.BoxGeometry(1.18, 1.14, 0.03), mats.glassSmoked, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });
  ctx.addMesh(glassDoor, new THREE.CylinderGeometry(0.022, 0.022, 0.86, 14), mats.chrome, [0.65, 0, 0.09]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 06: Class-B Medical Steam Autoclave (SIL-2, 4.5 BAR)                       */
/* -------------------------------------------------------------------------- */
function buildClassBAutoclave(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // Heavy structural steel skid base + rubber isolation pads
  ctx.addMesh(root, new THREE.BoxGeometry(1.56, 0.16, 1.92), mats.chassisObsidian, [0, 0.12, 0]);
  addRubberFeet(ctx, root, mats, 1.5, 1.84, 0.045, 0.075);

  // Twin curved steel cradles supporting the horizontal pressure vessel
  [-0.56, 0.56].forEach((cz) => {
    ctx.addMesh(root, new THREE.BoxGeometry(1.24, 0.44, 0.12), mats.aluminumAnodized, [0, 0.42, cz]);
  });

  // Main Horizontal 316L Stainless Pressure Vessel Cylinder
  const vesselY = 0.98;
  ctx.addMesh(
    root,
    new THREE.CylinderGeometry(0.62, 0.62, 1.56, 36),
    mats.stainless,
    [0, vesselY, -0.04],
    [Math.PI / 2, 0, 0]
  );

  // Domed rear pressure endcap (LatheGeometry)
  const domePts: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = (i / 12) * (Math.PI * 0.5);
    domePts.push(new THREE.Vector2(Math.cos(t) * 0.62, Math.sin(t) * 0.28));
  }
  ctx.addMesh(
    root,
    new THREE.LatheGeometry(domePts, 32),
    mats.stainless,
    [0, vesselY, -0.82],
    [-Math.PI / 2, 0, 0]
  );

  // Heavy machined front bolt flange + black Viton pressure seal gasket
  ctx.addMesh(
    root,
    new THREE.CylinderGeometry(0.7, 0.7, 0.09, 36),
    mats.stainlessDark,
    [0, vesselY, 0.74],
    [Math.PI / 2, 0, 0]
  );
  ctx.addMesh(
    root,
    new THREE.TorusGeometry(0.61, 0.032, 12, 36),
    mats.rubber,
    [0, vesselY, 0.79]
  );

  // Internal Sterilization Instrument Tray Rack (slides out on Explode!)
  const trayRack = ctx.addGroup(root, [0, vesselY - 0.08, 0.1], [0, 0, 0], [0, 0, 0.85]);
  [-0.18, 0.08, 0.34].forEach((ty) => {
    ctx.addMesh(trayRack, new THREE.BoxGeometry(0.74, 0.025, 1.18), mats.hepaGrille, [0, ty, 0]);
  });

  // Vault-Style Circular Autoclave Door with 6 Radial Locking Spokes & Central Handwheel
  const vaultDoor = ctx.addGroup(root, [0, vesselY, 0.83], [0, 0, 0], [0, 0, 1.38]);
  ctx.addMesh(
    vaultDoor,
    new THREE.CylinderGeometry(0.66, 0.68, 0.08, 36),
    mats.stainless,
    [0, 0, 0.04],
    [Math.PI / 2, 0, 0]
  );
  // Central locking spider hub + 6 radial chrome locking spokes
  const handwheel = ctx.addGroup(vaultDoor, [0, 0, 0.14]);
  ctx.animatedParts.push({ obj: handwheel, kind: 'spinZ', speed: 0.45 });
  ctx.addMesh(handwheel, new THREE.CylinderGeometry(0.11, 0.11, 0.1, 20), mats.copperAccent, [0, 0, 0], [Math.PI / 2, 0, 0]);
  ctx.addMesh(handwheel, new THREE.TorusGeometry(0.32, 0.026, 12, 32), mats.chrome, [0, 0, 0.06]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spoke = ctx.addGroup(handwheel, [0, 0, 0.01], [0, 0, a]);
    ctx.addMesh(spoke, new THREE.CylinderGeometry(0.018, 0.018, 0.58, 10), mats.chrome, [0.3, 0, 0], [0, 0, Math.PI / 2]);
  }
  // Heavy hinge arm on left side
  ctx.addMesh(vaultDoor, new THREE.BoxGeometry(0.24, 0.12, 0.16), mats.stainlessDark, [-0.66, 0, -0.02]);

  // Top Brass Safety Relief Valve + Steam Manifold + Bourdon Analog Pressure Gauge
  const topManifold = ctx.addGroup(root, [0, vesselY + 0.62, 0.12], [0, 0, 0], [0, 0.36, 0]);
  // Brass relief valve
  ctx.addMesh(topManifold, new THREE.CylinderGeometry(0.045, 0.055, 0.22, 14), mats.brass, [-0.26, 0.11, -0.22]);
  ctx.addMesh(topManifold, new THREE.TorusGeometry(0.045, 0.012, 8, 18), mats.copperAccent, [-0.26, 0.24, -0.22]);
  // Copper steam condenser pipe curving down side
  const steamPts = [
    new THREE.Vector3(0.24, 0.04, -0.18),
    new THREE.Vector3(0.46, 0.14, -0.18),
    new THREE.Vector3(0.68, -0.12, -0.18),
    new THREE.Vector3(0.68, -0.82, -0.18),
  ];
  ctx.addMesh(topManifold, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(steamPts), 28, 0.022, 10, false), mats.copperCoil);

  // Bourdon Pressure Gauge (facing front +Z)
  ctx.addMesh(topManifold, new THREE.CylinderGeometry(0.025, 0.025, 0.18, 12), mats.brass, [0, 0.09, 0.28]);
  ctx.addMesh(topManifold, new THREE.CylinderGeometry(0.16, 0.16, 0.075, 28), mats.chrome, [0, 0.26, 0.28], [Math.PI / 2, 0, 0]);
  ctx.addMesh(topManifold, new THREE.CylinderGeometry(0.145, 0.145, 0.015, 28), mats.gaugeDial, [0, 0.26, 0.315], [Math.PI / 2, 0, 0]);

  // Front-Right SIL-2 Controller Console Pod
  const silPod = ctx.addGroup(root, [0.58, 0.38, 0.72], [-0.22, -0.18, 0]);
  ctx.addMesh(silPod, new THREE.BoxGeometry(0.56, 0.32, 0.18), mats.chassisObsidian);
  const dispMat = mats.createDisplay('OXIDE SIL-2 · CLASS-B', '134.2 °C', '2.14 BAR · VACUUM OK', '#ff7f41');
  ctx.addMesh(silPod, new THREE.BoxGeometry(0.48, 0.22, 0.02), dispMat, [0, 0, 0.095]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 07: Edge AI Vision Inspection Node (6 TOPS NPU, C-Mount Industrial Cam)    */
/* -------------------------------------------------------------------------- */
function buildEdgeVisionNode(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // Articulated CNC industrial mounting pedestal (grounded at y = 0)
  ctx.addMesh(root, new THREE.BoxGeometry(0.86, 0.08, 0.86), mats.chassisObsidian, [0, 0.04, -0.08]);
  ctx.addMesh(root, new THREE.CylinderGeometry(0.11, 0.14, 0.36, 18), mats.aluminumAnodized, [0, 0.24, -0.12]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.32, 0.1, 0.28), mats.stainlessDark, [0, 0.44, -0.12]);

  // Main CNC Finned Anodized Camera Body
  const bodyY = 0.82;
  ctx.addMesh(root, new THREE.BoxGeometry(0.88, 0.68, 1.04), mats.aluminumAnodized, [0, bodyY, -0.16]);

  // Left & Right CNC Cooling Fins (explode outward to expose internal 6 TOPS NPU board)
  const leftFins = ctx.addGroup(root, [-0.46, bodyY, -0.16], [0, 0, Math.PI / 2], [-0.52, 0, 0]);
  addFinnedHeatsink(ctx, leftFins, mats, 0.64, 0.12, 0.96, 8, [0, 0, 0], mats.aluminumAnodized);

  const rightFins = ctx.addGroup(root, [0.46, bodyY, -0.16], [0, 0, -Math.PI / 2], [0.52, 0, 0]);
  addFinnedHeatsink(ctx, rightFins, mats, 0.64, 0.12, 0.96, 8, [0, 0, 0], mats.aluminumAnodized);

  // Top removable CNC plate (lifts on Explode to reveal 6 TOPS NPU PCB + copper heatblock)
  ctx.addMesh(root, new THREE.BoxGeometry(0.9, 0.06, 1.06), mats.chassisObsidian, [0, bodyY + 0.37, -0.16], [0, 0, 0], {
    explode: [0, 0.56, 0],
  });
  ctx.addMesh(root, new THREE.BoxGeometry(0.91, 0.025, 0.18), mats.copperAccent, [0, bodyY + 0.4, 0.18], [0, 0, 0], {
    explode: [0, 0.56, 0],
  });

  // Internal 6 TOPS NPU Carrier PCB & Copper Vapor Block (lifts gently on Explode)
  const npuBoard = ctx.addGroup(root, [0, bodyY + 0.14, -0.16], [0, 0, 0], [0, 0.28, 0]);
  ctx.addMesh(npuBoard, new THREE.BoxGeometry(0.76, 0.035, 0.88), mats.pcbFr4);
  ctx.addMesh(npuBoard, new THREE.BoxGeometry(0.28, 0.05, 0.28), mats.icEpoxy, [0, 0.04, 0]);
  ctx.addMesh(npuBoard, new THREE.BoxGeometry(0.32, 0.045, 0.32), mats.copperCoil, [0, 0.09, 0]);

  // Stepped C-Mount Optical Lens Barrel + Knurled Copper Focus Ring (slides forward on Explode)
  const lensGroup = ctx.addGroup(root, [0, bodyY, 0.38], [0, 0, 0], [0, 0, 0.62]);
  ctx.addMesh(lensGroup, new THREE.CylinderGeometry(0.26, 0.28, 0.18, 32), mats.chassisObsidian, [0, 0, 0.09], [Math.PI / 2, 0, 0]);
  ctx.addMesh(lensGroup, new THREE.CylinderGeometry(0.23, 0.23, 0.12, 32), mats.copperAccent, [0, 0, 0.24], [Math.PI / 2, 0, 0]);
  ctx.addMesh(lensGroup, new THREE.CylinderGeometry(0.21, 0.22, 0.26, 32), mats.aluminumAnodized, [0, 0, 0.42], [Math.PI / 2, 0, 0]);
  // Coated optical front glass element
  ctx.addMesh(lensGroup, new THREE.SphereGeometry(0.185, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.38), mats.glassSmoked, [0, 0, 0.45], [Math.PI / 2, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });

  // Concentric 12-LED Machine-Vision Ring Light
  const ringLight = ctx.addGroup(root, [0, bodyY, 0.66], [0, 0, 0], [0, 0, 0.96]);
  ctx.addMesh(ringLight, new THREE.TorusGeometry(0.33, 0.048, 12, 32), mats.chassisObsidian);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.addMesh(
      ringLight,
      new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10),
      mats.uvLed,
      [Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0.04],
      [Math.PI / 2, 0, 0]
    );
  }

  // Rear M12 Circular Industrial GigE & 24V Power Connectors + Mini OLED Telemetry
  const rear = ctx.addGroup(root, [0, bodyY, -0.71]);
  ctx.addMesh(rear, new THREE.CylinderGeometry(0.07, 0.07, 0.12, 16), mats.chrome, [-0.22, -0.14, -0.05], [Math.PI / 2, 0, 0]);
  ctx.addMesh(rear, new THREE.CylinderGeometry(0.058, 0.058, 0.12, 16), mats.brass, [0.22, -0.14, -0.05], [Math.PI / 2, 0, 0]);
  const dispMat = mats.createDisplay('EDGE VISION · 6 TOPS', 'YOLOv8 60FPS', 'DEFECT: 0.00% · GigE', '#34d399');
  ctx.addMesh(rear, new THREE.BoxGeometry(0.62, 0.22, 0.02), dispMat, [0, 0.14, -0.01], [0, Math.PI, 0]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 08: IIoT Wireless Mesh Telemetry Gateway (DIN-Rail, STM32 + ESP32-S3)      */
/* -------------------------------------------------------------------------- */
function buildIiotMeshGateway(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // Horizontal brushed aluminum DIN-35 mounting rail (grounded on low standoffs)
  ctx.addMesh(root, new THREE.BoxGeometry(2.1, 0.04, 0.34), mats.stainlessDark, [0, 0.04, -0.05]);
  ctx.addMesh(root, new THREE.BoxGeometry(2.1, 0.07, 0.04), mats.stainless, [0, 0.075, -0.21]);
  ctx.addMesh(root, new THREE.BoxGeometry(2.1, 0.07, 0.04), mats.stainless, [0, 0.075, 0.11]);

  // Main DIN-Rail Anodized Industrial Enclosure Base
  ctx.addMesh(root, new THREE.BoxGeometry(1.56, 0.38, 1.18), mats.chassisObsidian, [0, 0.28, 0]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.58, 0.04, 1.2), mats.copperAccent, [0, 0.48, 0]);

  // Authentic Internal FR4 PCB visible through smoked cover (lifts slightly on Explode)
  const pcb = ctx.addGroup(root, [0, 0.44, 0], [0, 0, 0], [0, 0.26, 0]);
  ctx.addMesh(pcb, new THREE.BoxGeometry(1.42, 0.036, 1.04), mats.pcbFr4);
  // STM32 LQFP-64 MCU
  ctx.addMesh(pcb, new THREE.BoxGeometry(0.24, 0.04, 0.24), mats.icEpoxy, [-0.28, 0.038, 0.04]);
  ctx.addMesh(pcb, new THREE.BoxGeometry(0.28, 0.014, 0.28), mats.pcbGold, [-0.28, 0.022, 0.04]);
  // Shielded ESP32-S3 RF Can
  ctx.addMesh(pcb, new THREE.BoxGeometry(0.32, 0.07, 0.28), mats.stainless, [0.24, 0.055, -0.14]);
  // BT139 TRIAC + Mini Aluminum Heatsink
  addFinnedHeatsink(ctx, pcb, mats, 0.26, 0.14, 0.16, 5, [0.38, 0.02, 0.24]);
  // Green Phoenix Pluggable RS-485 / CAN / 24V Screw Terminal Blocks along front edge
  [-0.44, 0, 0.44].forEach((tx) => {
    ctx.addMesh(pcb, new THREE.BoxGeometry(0.36, 0.12, 0.16), mats.terminalGreen, [tx, 0.075, 0.46]);
    for (let s = -1; s <= 1; s++) {
      ctx.addMesh(pcb, new THREE.CylinderGeometry(0.024, 0.024, 0.02, 10), mats.chrome, [tx + s * 0.1, 0.14, 0.46]);
    }
  });
  // Status LEDs (Mesh Link, MQTT TX, Power)
  ctx.addMesh(pcb, new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12), mats.statusGreenLed, [-0.56, 0.04, -0.34]);
  ctx.addMesh(pcb, new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12), mats.statusOrangeLed, [-0.46, 0.04, -0.34]);

  // Smoked Polycarbonate Inspection Lid + Integrated OLED Strip (lifts high on Explode)
  const lid = ctx.addGroup(root, [0, 0.62, 0], [0, 0, 0], [0, 0.68, 0]);
  ctx.addMesh(lid, new THREE.BoxGeometry(1.52, 0.04, 1.14), mats.glassSmoked, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });
  const dispMat = mats.createDisplay('IIoT MESH · EMBASSY', '14 ms RTT', '12 NODES · RS-485 OK', '#ff7f41');
  ctx.addMesh(lid, new THREE.BoxGeometry(0.68, 0.025, 0.32), dispMat, [-0.26, 0.026, -0.22]);

  // Twin Articulated High-Gain SMA RF Omni Antennas with Brass SMA Hex Connectors
  [-0.52, 0.52].forEach((ax) => {
    const ant = ctx.addGroup(root, [ax, 0.34, -0.62], [0, 0, 0], [0, 0, -0.32]);
    // Brass SMA bulkhead hex nut
    ctx.addMesh(ant, new THREE.CylinderGeometry(0.045, 0.045, 0.08, 6), mats.brass, [0, 0, -0.02], [Math.PI / 2, 0, 0]);
    // Elbow hinge
    ctx.addMesh(ant, new THREE.SphereGeometry(0.042, 12, 12), mats.rubber, [0, 0, -0.09]);
    // Tall vertical matte-black RF omni whip
    ctx.addMesh(ant, new THREE.CylinderGeometry(0.026, 0.036, 1.18, 16), mats.rubber, [0, 0.58, -0.09]);
    ctx.addMesh(ant, new THREE.CylinderGeometry(0.032, 0.032, 0.06, 16), mats.copperAccent, [0, 0.14, -0.09]);
  });

  return root;
}

/* -------------------------------------------------------------------------- */
/* 09: Cognitive Local SLM Edge Server Core (2U Rackmount Chassis)            */
/* -------------------------------------------------------------------------- */
function buildSlmEdgeServer(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addRubberFeet(ctx, root, mats, 1.92, 1.48, 0.04, 0.06);

  // Main 2U Rack Chassis Body
  ctx.addMesh(root, new THREE.BoxGeometry(1.96, 0.56, 1.56), mats.chassisObsidian, [0, 0.32, 0]);
  // Left & Right 19" Rackmount Ears + Brushed Chrome Pull Handles
  [-1.04, 1.04].forEach((ex) => {
    ctx.addMesh(root, new THREE.BoxGeometry(0.14, 0.56, 0.04), mats.stainlessDark, [ex, 0.32, 0.78]);
    ctx.addMesh(root, new THREE.CylinderGeometry(0.018, 0.018, 0.36, 12), mats.chrome, [ex, 0.32, 0.9]);
    ctx.addMesh(root, new THREE.BoxGeometry(0.03, 0.03, 0.12), mats.chrome, [ex, 0.48, 0.84]);
    ctx.addMesh(root, new THREE.BoxGeometry(0.03, 0.03, 0.12), mats.chrome, [ex, 0.16, 0.84]);
  });

  // 4 Hot-Swap NVMe Drive Bays on Front-Left (slide forward staggered on Explode!)
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const dx = -0.62 + col * 0.54;
    const dy = 0.44 - row * 0.22;
    const caddy = ctx.addGroup(root, [dx, dy, 0.79], [0, 0, 0], [0, 0, 0.46 + i * 0.14]);
    ctx.addMesh(caddy, new THREE.BoxGeometry(0.49, 0.18, 0.06), mats.aluminumAnodized);
    ctx.addMesh(caddy, new THREE.BoxGeometry(0.44, 0.12, 0.07), mats.hepaGrille, [-0.01, 0, 0.005]);
    // Copper release latch
    ctx.addMesh(caddy, new THREE.BoxGeometry(0.055, 0.14, 0.08), mats.copperAccent, [0.2, 0, 0.01]);
    // Activity LED
    ctx.addMesh(caddy, new THREE.CylinderGeometry(0.014, 0.014, 0.02, 10), mats.statusGreenLed, [-0.19, 0.05, 0.038], [Math.PI / 2, 0, 0]);
  }

  // Front-Right Diagnostic OLED Status Panel & Honeycomb Intake
  const dispMat = mats.createDisplay('OXIDE SLM-7B CORE', '42 TOK/S', 'NPU 62°C · 4×NVMe RAID', '#ff7f41');
  ctx.addMesh(root, new THREE.BoxGeometry(0.66, 0.24, 0.025), dispMat, [0.56, 0.4, 0.79]);
  ctx.addMesh(root, new THREE.BoxGeometry(0.66, 0.16, 0.025), mats.hepaGrille, [0.56, 0.17, 0.79]);

  // Internal Motherboard, Skived Copper NPU Heatsinks & Dual 80mm Fans (revealed when top lid explodes!)
  const internals = ctx.addGroup(root, [0, 0.14, -0.05], [0, 0, 0], [0, 0.18, 0]);
  ctx.addMesh(internals, new THREE.BoxGeometry(1.78, 0.035, 1.38), mats.pcbFr4);
  // Dual NPU/CPU skived copper/anodized heatsinks
  addFinnedHeatsink(ctx, internals, mats, 0.56, 0.24, 0.56, 11, [-0.36, 0.02, -0.18], mats.copperCoil);
  addFinnedHeatsink(ctx, internals, mats, 0.56, 0.24, 0.56, 11, [0.38, 0.02, -0.18], mats.aluminumAnodized);
  // 4 DDR5 DIMM vertical sticks
  for (let d = 0; d < 4; d++) {
    ctx.addMesh(internals, new THREE.BoxGeometry(0.022, 0.14, 0.48), mats.chassisObsidian, [-0.02 + d * 0.045, 0.09, -0.18]);
  }
  // Mid-chassis dual high-static-pressure axial fans
  addAxialFan(ctx, internals, mats, 0.19, [-0.42, 0.21, 0.34], 6.4, 7);
  addAxialFan(ctx, internals, mats, 0.19, [0.42, 0.21, 0.34], -6.4, 7);

  // Removable Top Perforated Server Cover (lifts high on Explode)
  const topLid = ctx.addGroup(root, [0, 0.61, 0], [0, 0, 0], [0, 0.85, 0]);
  ctx.addMesh(topLid, new THREE.BoxGeometry(1.96, 0.032, 1.56), mats.stainlessDark);
  ctx.addMesh(topLid, new THREE.BoxGeometry(1.52, 0.038, 0.78), mats.hepaGrille, [0, 0.005, -0.08]);
  ctx.addMesh(topLid, new THREE.BoxGeometry(1.96, 0.036, 0.08), mats.copperAccent, [0, 0.005, 0.68]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 10: Oxide-Tech STM32F4 + BT139-800 Industrial Controller PCB Assembly      */
/* -------------------------------------------------------------------------- */
function buildStm32ControllerPcb(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // 4 Brass Hex Standoffs grounded cleanly at y = 0
  const standoffCoords: [number, number][] = [
    [-0.86, -0.58],
    [0.86, -0.58],
    [-0.86, 0.58],
    [0.86, 0.58],
  ];
  standoffCoords.forEach(([x, z]) => {
    ctx.addMesh(root, new THREE.CylinderGeometry(0.055, 0.055, 0.18, 6), mats.brass, [x, 0.09, z]);
    ctx.addMesh(root, new THREE.CylinderGeometry(0.038, 0.038, 0.025, 12), mats.chrome, [x, 0.235, z]);
  });

  // Main Matte-Black FR4 PCB (with copper trace & silkscreen CanvasTexture)
  const pcbY = 0.2;
  ctx.addMesh(root, new THREE.BoxGeometry(1.92, 0.042, 1.36), mats.pcbFr4, [0, pcbY, 0]);
  // Gold ENIG corner mounting rings
  standoffCoords.forEach(([x, z]) => {
    ctx.addMesh(root, new THREE.TorusGeometry(0.068, 0.012, 8, 18), mats.pcbGold, [x, pcbY + 0.022, z], [Math.PI / 2, 0, 0]);
  });

  // Centered STM32F4 LQFP-64 Microcontroller with 4-sided gold gull-wing leads
  const mcu = ctx.addGroup(root, [-0.14, pcbY + 0.02, 0.04], [0, 0, 0], [0, 0.28, 0]);
  ctx.addMesh(mcu, new THREE.BoxGeometry(0.32, 0.045, 0.32), mats.icEpoxy, [0, 0.025, 0]);
  // Pin 1 gold orientation dot
  ctx.addMesh(mcu, new THREE.CylinderGeometry(0.018, 0.018, 0.01, 10), mats.pcbGold, [-0.11, 0.048, -0.11]);
  for (let p = 0; p < 10; p++) {
    const off = -0.125 + (p / 9) * 0.25;
    ctx.addMesh(mcu, new THREE.BoxGeometry(0.012, 0.016, 0.05), mats.pcbGold, [off, 0.01, 0.18]);
    ctx.addMesh(mcu, new THREE.BoxGeometry(0.012, 0.016, 0.05), mats.pcbGold, [off, 0.01, -0.18]);
    ctx.addMesh(mcu, new THREE.BoxGeometry(0.05, 0.016, 0.012), mats.pcbGold, [0.18, 0.01, off]);
    ctx.addMesh(mcu, new THREE.BoxGeometry(0.05, 0.016, 0.012), mats.pcbGold, [-0.18, 0.01, off]);
  }

  // BT139-800 TO-220 TRIAC bolted via White Mica Insulator to Finned Anodized Heatsink
  const triacAssembly = ctx.addGroup(root, [0.58, pcbY + 0.02, -0.34], [0, 0, 0], [0.22, 0.48, -0.18]);
  addFinnedHeatsink(ctx, triacAssembly, mats, 0.48, 0.32, 0.18, 8, [0, 0, -0.08], mats.aluminumAnodized);
  // White mica thermal-electrical insulator sheet (1500V Hipot compliant)
  ctx.addMesh(triacAssembly, new THREE.BoxGeometry(0.2, 0.26, 0.016), mats.micaInsulator, [0, 0.15, 0.02]);
  // BT139 TO-220 package (metal tab + epoxy body + 3 legs + M3 bolt)
  ctx.addMesh(triacAssembly, new THREE.BoxGeometry(0.16, 0.1, 0.02), mats.chrome, [0, 0.22, 0.036]);
  ctx.addMesh(triacAssembly, new THREE.BoxGeometry(0.16, 0.13, 0.055), mats.icEpoxy, [0, 0.11, 0.052]);
  ctx.addMesh(triacAssembly, new THREE.CylinderGeometry(0.026, 0.026, 0.06, 12), mats.brass, [0, 0.22, 0.05], [Math.PI / 2, 0, 0]);
  [-0.045, 0, 0.045].forEach((lx) => {
    ctx.addMesh(triacAssembly, new THREE.BoxGeometry(0.014, 0.07, 0.014), mats.chrome, [lx, 0.025, 0.05]);
  });

  // 3 Blue Songle 10A Industrial Power Relays (lift on Explode)
  [-0.58, -0.26, 0.06].forEach((rx, idx) => {
    ctx.addMesh(
      root,
      new THREE.BoxGeometry(0.24, 0.24, 0.28),
      mats.relayBlue,
      [rx, pcbY + 0.14, -0.38],
      [0, 0, 0],
      { explode: [0, 0.34 + idx * 0.06, -0.15] }
    );
  });

  // 2 Green Phoenix 4-Pin Screw Terminal Blocks along front edge
  [-0.48, 0.36].forEach((tx) => {
    const term = ctx.addGroup(root, [tx, pcbY + 0.09, 0.56], [0, 0, 0], [0, 0.16, 0.28]);
    ctx.addMesh(term, new THREE.BoxGeometry(0.62, 0.16, 0.18), mats.terminalGreen);
    for (let s = 0; s < 4; s++) {
      ctx.addMesh(term, new THREE.CylinderGeometry(0.03, 0.03, 0.022, 12), mats.chrome, [-0.21 + s * 0.14, 0.09, 0]);
    }
  });

  // 3 Aluminum Electrolytic Capacitors (silver tops, obsidian sleeves)
  [
    [-0.74, 0.06, 0.085, 0.22],
    [-0.74, 0.28, 0.068, 0.18],
    [0.24, -0.02, 0.068, 0.18],
  ].forEach(([cx, cz, r, h]) => {
    ctx.addMesh(root, new THREE.CylinderGeometry(r, r, h, 20), mats.chassisObsidian, [cx, pcbY + 0.02 + h * 0.5, cz]);
    ctx.addMesh(root, new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.015, 20), mats.chrome, [cx, pcbY + 0.025 + h, cz]);
  });

  // Raised Oxide-Tech 4-Digit OLED / 7-Segment Telemetry Module on Pin Headers (lifts on Explode)
  const displayPod = ctx.addGroup(root, [0.48, pcbY + 0.18, 0.18], [0, 0, 0], [0, 0.58, 0]);
  const dispMat = mats.createDisplay('STM32F4 · BT139-800', '37.0 °C', 'HIPOT 1500V · PASS', '#ff7f41');
  ctx.addMesh(displayPod, new THREE.BoxGeometry(0.64, 0.045, 0.32), mats.chassisObsidian);
  ctx.addMesh(displayPod, new THREE.BoxGeometry(0.58, 0.02, 0.26), dispMat, [0, 0.028, 0]);
  // Gold pin header columns supporting the raised display
  [-0.26, 0.26].forEach((px) => {
    ctx.addMesh(displayPod, new THREE.BoxGeometry(0.04, 0.16, 0.04), mats.pcbGold, [px, -0.08, 0]);
  });

  return root;
}

export function buildIndustrialDevice(
  index: number,
  mats: DeviceMaterialLibrary
): BuiltDevice {
  const ctx = createBuilderCtx();
  const safeIdx = ((index % DEVICE_CATALOG.length) + DEVICE_CATALOG.length) % DEVICE_CATALOG.length;

  let group: THREE.Group;
  switch (safeIdx) {
    case 0:
      group = buildLaminarFlowHood(ctx, mats);
      break;
    case 1:
      group = buildLabMixer(ctx, mats);
      break;
    case 2:
      group = buildBainMarieBath(ctx, mats);
      break;
    case 3:
      group = buildIncubatorOven(ctx, mats);
      break;
    case 4:
      group = buildRefrigeratedIncubator(ctx, mats);
      break;
    case 5:
      group = buildClassBAutoclave(ctx, mats);
      break;
    case 6:
      group = buildEdgeVisionNode(ctx, mats);
      break;
    case 7:
      group = buildIiotMeshGateway(ctx, mats);
      break;
    case 8:
      group = buildSlmEdgeServer(ctx, mats);
      break;
    case 9:
    default:
      group = buildStm32ControllerPcb(ctx, mats);
      break;
  }

  return {
    group,
    disposables: ctx.disposables,
    explodeParts: ctx.explodeParts,
    animatedParts: ctx.animatedParts,
  };
}
