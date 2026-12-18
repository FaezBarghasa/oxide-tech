import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DeviceMaterialLibrary } from './deviceMaterials';
import { DEVICE_CATALOG, type DeviceCatalogEntry } from './deviceCatalog';

export { DEVICE_CATALOG, type DeviceCatalogEntry };

export interface ExplodablePart {
  obj: THREE.Object3D;
  restPos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
}

export interface AnimatedPart {
  obj: THREE.Object3D;
  kind: 'spinY' | 'spinZ' | 'spinX' | 'orbit' | 'pulseEmissive';
  speed: number;
  radius?: number;
  basePos?: THREE.Vector3;
}

export interface BuiltDevice {
  group: THREE.Group;
  disposables: THREE.BufferGeometry[];
  explodeParts: ExplodablePart[];
  animatedParts: AnimatedPart[];
}

interface BuilderCtx {
  disposables: THREE.BufferGeometry[];
  explodeParts: ExplodablePart[];
  animatedParts: AnimatedPart[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  addMesh: (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material | THREE.Material[],
    pos?: [number, number, number],
    rot?: [number, number, number],
    opts?: {
      castShadow?: boolean;
      receiveShadow?: boolean;
      explode?: [number, number, number];
      renderOrder?: number;
    }
  ) => THREE.Mesh;
  addRoundedBox: (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    radius: number,
    mat: THREE.Material,
    pos?: [number, number, number],
    rot?: [number, number, number],
    opts?: {
      castShadow?: boolean;
      receiveShadow?: boolean;
      explode?: [number, number, number];
      renderOrder?: number;
      segments?: number;
    }
  ) => THREE.Mesh;
  addGroup: (
    parent: THREE.Object3D,
    pos?: [number, number, number],
    rot?: [number, number, number],
    explode?: [number, number, number]
  ) => THREE.Group;
}

function createBuilderCtx(): BuilderCtx {
  const disposables: THREE.BufferGeometry[] = [];
  const explodeParts: ExplodablePart[] = [];
  const animatedParts: AnimatedPart[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const addMesh: BuilderCtx['addMesh'] = (
    parent,
    geo,
    mat,
    pos = [0, 0, 0],
    rot = [0, 0, 0],
    opts = {}
  ) => {
    trackGeo(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    if (opts.renderOrder !== undefined) mesh.renderOrder = opts.renderOrder;
    parent.add(mesh);

    if (opts.explode) {
      explodeParts.push({
        obj: mesh,
        restPos: mesh.position.clone(),
        explodeOffset: new THREE.Vector3(opts.explode[0], opts.explode[1], opts.explode[2]),
      });
    }
    return mesh;
  };

  const addRoundedBox: BuilderCtx['addRoundedBox'] = (
    parent,
    w,
    h,
    d,
    radius,
    mat,
    pos = [0, 0, 0],
    rot = [0, 0, 0],
    opts = {}
  ) => {
    const safeR = Math.min(radius, Math.min(w, h, d) * 0.42);
    const geo = new RoundedBoxGeometry(w, h, d, opts.segments ?? 3, safeR);
    return addMesh(parent, geo, mat, pos, rot, opts);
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
      explodeParts.push({
        obj: g,
        restPos: g.position.clone(),
        explodeOffset: new THREE.Vector3(explode[0], explode[1], explode[2]),
      });
    }
    return g;
  };

  return { disposables, explodeParts, animatedParts, trackGeo, addMesh, addRoundedBox, addGroup };
}

/* -------------------------------------------------------------------------- */
/* Reusable Precision Mechanical & Electronic Sub-Assemblies                  */
/* -------------------------------------------------------------------------- */

/** Grounded vibration-damped machine leveling feet (bottom strictly at y = 0). */
function addMachinedFeet(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  spanX: number,
  spanZ: number,
  height = 0.058,
  radius = 0.068
): void {
  const dx = spanX * 0.5 - radius * 1.1;
  const dz = spanZ * 0.5 - radius * 1.1;
  const rubberH = height * 0.58;
  const collarH = height * 0.42;

  const coords: [number, number][] = [
    [-dx, -dz],
    [dx, -dz],
    [-dx, dz],
    [dx, dz],
  ];

  const padGeo = ctx.trackGeo(new THREE.CylinderGeometry(radius * 0.88, radius, rubberH, 18));
  const collarGeo = ctx.trackGeo(new THREE.CylinderGeometry(radius * 0.55, radius * 0.62, collarH, 6));

  const pads = new THREE.InstancedMesh(padGeo, mats.rubber, coords.length);
  const collars = new THREE.InstancedMesh(collarGeo, mats.stainlessDark, coords.length);
  pads.castShadow = true;
  pads.receiveShadow = true;
  collars.castShadow = true;
  collars.receiveShadow = true;

  const dummy = new THREE.Object3D();
  coords.forEach(([x, z], i) => {
    dummy.position.set(x, rubberH * 0.5, z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    pads.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, rubberH + collarH * 0.5, z);
    dummy.updateMatrix();
    collars.setMatrixAt(i, dummy.matrix);
  });
  pads.instanceMatrix.needsUpdate = true;
  collars.instanceMatrix.needsUpdate = true;
  pads.computeBoundingSphere();
  collars.computeBoundingSphere();

  parent.add(pads, collars);
}

/** Instanced M3/M4 socket-head hex cap fasteners on any planar panel face. */
function addFastenerArray(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mat: THREE.Material,
  positions: [number, number, number][],
  rot: [number, number, number] = [0, 0, 0],
  radius = 0.015,
  depth = 0.012
): void {
  if (positions.length === 0) return;
  const geo = ctx.trackGeo(new THREE.CylinderGeometry(radius, radius * 1.05, depth, 6));
  const inst = new THREE.InstancedMesh(geo, mat, positions.length);
  inst.castShadow = false;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  positions.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rot[0], rot[1], rot[2]);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  parent.add(inst);
}

/** Instanced angled CNC ventilation louvers. */
function addVentLouvers(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mat: THREE.Material,
  count: number,
  width: number,
  spacing: number,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0]
): void {
  const group = ctx.addGroup(parent, pos, rot);
  const geo = ctx.trackGeo(new THREE.BoxGeometry(width, 0.014, 0.024));
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.castShadow = false;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const totalH = (count - 1) * spacing;
  for (let i = 0; i < count; i++) {
    dummy.position.set(0, -totalH * 0.5 + i * spacing, 0);
    dummy.rotation.set(0.32, 0, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  group.add(inst);
}

/** Precision CNC knurled rotary encoder knob with copper trim ring & position notch. */
function addKnurledKnob(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  pos: [number, number, number],
  rot: [number, number, number] = [Math.PI / 2, 0, 0],
  radius = 0.055,
  height = 0.048
): THREE.Group {
  const g = ctx.addGroup(parent, pos, rot);
  // Base mounting escutcheon collar
  ctx.addMesh(g, new THREE.CylinderGeometry(radius * 1.18, radius * 1.24, height * 0.24, 24), mats.stainlessDark, [0, height * 0.12, 0]);
  // Copper accent ring
  ctx.addMesh(g, new THREE.CylinderGeometry(radius * 1.04, radius * 1.04, height * 0.18, 24), mats.copperAccent, [0, height * 0.34, 0]);
  // Main knurled body (faceted 20-flute look via alternating ribs)
  ctx.addMesh(g, new THREE.CylinderGeometry(radius * 0.94, radius, height * 0.72, 20), mats.aluminumAnodized, [0, height * 0.68, 0]);
  // Machined chamfer top cap
  ctx.addMesh(g, new THREE.CylinderGeometry(radius * 0.78, radius * 0.94, height * 0.16, 20), mats.chassisObsidian, [0, height * 1.08, 0]);
  // Copper radial index mark
  ctx.addMesh(g, new THREE.BoxGeometry(radius * 0.14, height * 0.12, radius * 0.52), mats.copperAccent, [0, height * 1.12, radius * 0.28]);
  return g;
}

/** Recessed beveled OLED Slint HMI bezel with flush anti-glare glass and twin status LEDs. */
function addRecessedDisplay(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  w: number,
  h: number,
  dispMat: THREE.MeshStandardMaterial,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  explode?: [number, number, number]
): THREE.Group {
  const g = ctx.addGroup(parent, pos, rot, explode);
  // Chamfered obsidian bezel surround
  ctx.addRoundedBox(g, w + 0.055, h + 0.05, 0.036, 0.014, mats.chassisObsidian, [0, 0, 0]);
  // Thin copper hairline frame accent
  ctx.addRoundedBox(g, w + 0.022, h + 0.02, 0.038, 0.008, mats.copperAccent, [0, 0, 0.002]);
  // Emissive OLED screen plane (spaced cleanly to prevent Z-fighting)
  ctx.addMesh(g, new THREE.PlaneGeometry(w, h), dispMat, [0, 0, 0.023], [0, 0, 0], {
    castShadow: false,
    receiveShadow: false,
  });
  // Anti-glare protective cover glass
  ctx.addMesh(g, new THREE.PlaneGeometry(w + 0.006, h + 0.006), mats.displayGlass, [0, 0, 0.029], [0, 0, 0], {
    castShadow: false,
    receiveShadow: false,
    renderOrder: 6,
  });
  // Micro status LEDs beside bezel corner
  ctx.addMesh(g, new THREE.CylinderGeometry(0.011, 0.011, 0.012, 10), mats.statusGreenLed, [w * 0.44, -h * 0.5 - 0.012, 0.02], [Math.PI / 2, 0, 0]);
  ctx.addMesh(g, new THREE.CylinderGeometry(0.011, 0.011, 0.012, 10), mats.statusOrangeLed, [w * 0.36, -h * 0.5 - 0.012, 0.02], [Math.PI / 2, 0, 0]);
  return g;
}

/** Curved tubular stainless pull handle with flanged mounting standoffs. */
function addStainlessHandle(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  length: number,
  projection: number,
  tubeRadius: number,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  vertical = true
): THREE.Group {
  const g = ctx.addGroup(parent, pos, rot);
  const half = length * 0.5;
  const pts = vertical
    ? [
        new THREE.Vector3(0, -half, 0),
        new THREE.Vector3(0, -half, projection * 0.85),
        new THREE.Vector3(0, -half * 0.78, projection),
        new THREE.Vector3(0, half * 0.78, projection),
        new THREE.Vector3(0, half, projection * 0.85),
        new THREE.Vector3(0, half, 0),
      ]
    : [
        new THREE.Vector3(-half, 0, 0),
        new THREE.Vector3(-half, 0, projection * 0.85),
        new THREE.Vector3(-half * 0.78, 0, projection),
        new THREE.Vector3(half * 0.78, 0, projection),
        new THREE.Vector3(half, 0, projection * 0.85),
        new THREE.Vector3(half, 0, 0),
      ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.25);
  ctx.addMesh(g, new THREE.TubeGeometry(curve, 28, tubeRadius, 12, false), mats.chrome);

  // Mounting escutcheon flanges at both ends
  const flangeGeo = ctx.trackGeo(new THREE.CylinderGeometry(tubeRadius * 1.9, tubeRadius * 2.1, 0.018, 14));
  [-half, half].forEach((offset) => {
    const flange = new THREE.Mesh(flangeGeo, mats.stainlessDark);
    flange.rotation.set(Math.PI / 2, 0, 0);
    if (vertical) flange.position.set(0, offset, 0.008);
    else flange.position.set(offset, 0, 0.008);
    g.add(flange);
  });
  return g;
}

/** Routed industrial braided cable / pneumatic tube with brass strain-relief collars. */
function addBraidedCable(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  points: [number, number, number][],
  radius = 0.018,
  mat?: THREE.Material,
  withGlands = true
): void {
  const vecs = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  ctx.addMesh(parent, new THREE.TubeGeometry(curve, 28, radius, 10, false), mat ?? mats.cableSheath);

  if (withGlands && vecs.length >= 2) {
    const start = vecs[0];
    const end = vecs[vecs.length - 1];
    ctx.addMesh(parent, new THREE.CylinderGeometry(radius * 1.65, radius * 1.65, radius * 2.4, 6), mats.brass, [start.x, start.y, start.z]);
    ctx.addMesh(parent, new THREE.CylinderGeometry(radius * 1.65, radius * 1.65, radius * 2.4, 6), mats.brass, [end.x, end.y, end.z]);
  }
}

/** Shrouded industrial brushless axial fan with curved impeller, copper stator & finger guard. */
function addAxialFan(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  radius: number,
  pos: [number, number, number],
  speed = 4.5,
  bladeCount = 7,
  axis: 'z' | 'y' = 'z'
): THREE.Group {
  const fanGroup = ctx.addGroup(parent, pos, axis === 'y' ? [Math.PI / 2, 0, 0] : [0, 0, 0]);
  // Outer machined shroud
  ctx.addMesh(
    fanGroup,
    new THREE.CylinderGeometry(radius * 1.12, radius * 1.12, radius * 0.32, 28, 1, true),
    mats.chassisObsidian,
    [0, 0, 0],
    [Math.PI / 2, 0, 0]
  );
  // Concentric wire safety guard rings on exhaust side
  [0.45, 0.78, 1.06].forEach((scale) => {
    ctx.addMesh(
      fanGroup,
      new THREE.TorusGeometry(radius * scale, radius * 0.025, 8, 28),
      mats.stainlessDark,
      [0, 0, radius * 0.17]
    );
  });

  // Rotating impeller rotor
  const rotor = ctx.addGroup(fanGroup);
  ctx.addMesh(rotor, new THREE.CylinderGeometry(radius * 0.34, radius * 0.34, radius * 0.24, 18), mats.aluminumAnodized, [0, 0, 0], [Math.PI / 2, 0, 0]);
  ctx.addMesh(rotor, new THREE.CylinderGeometry(radius * 0.19, radius * 0.19, radius * 0.27, 16), mats.copperAccent, [0, 0, 0], [Math.PI / 2, 0, 0]);

  const bladeGeo = ctx.trackGeo(new THREE.BoxGeometry(radius * 0.68, radius * 0.22, radius * 0.032));
  for (let i = 0; i < bladeCount; i++) {
    const a = (i / bladeCount) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.rotation.z = a;
    const blade = new THREE.Mesh(bladeGeo, mats.stainlessDark);
    blade.position.set(radius * 0.56, 0, 0);
    blade.rotation.x = 0.44;
    blade.castShadow = true;
    holder.add(blade);
    rotor.add(holder);
  }

  ctx.animatedParts.push({ obj: rotor, kind: 'spinZ', speed });
  return fanGroup;
}

/** Extruded/skived finned heatsink using InstancedMesh for sharp multi-fin arrays. */
function addFinnedHeatsink(
  ctx: BuilderCtx,
  parent: THREE.Object3D,
  mats: DeviceMaterialLibrary,
  w: number,
  h: number,
  d: number,
  finCount: number,
  pos: [number, number, number],
  mat?: THREE.Material,
  explode?: [number, number, number]
): THREE.Group {
  const g = ctx.addGroup(parent, pos, [0, 0, 0], explode);
  const targetMat = mat ?? mats.aluminumAnodized;
  const baseH = h * 0.22;
  ctx.addRoundedBox(g, w, baseH, d, Math.min(w, d) * 0.06, targetMat, [0, baseH * 0.5, 0]);

  const finThickness = (w / finCount) * 0.44;
  const finGeo = ctx.trackGeo(new THREE.BoxGeometry(finThickness, h * 0.78, d * 0.96));
  const inst = new THREE.InstancedMesh(finGeo, targetMat, finCount);
  inst.castShadow = true;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < finCount; i++) {
    const x = -w * 0.5 + (i + 0.5) * (w / finCount);
    dummy.position.set(x, baseH + h * 0.39, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  g.add(inst);
  return g;
}

/* -------------------------------------------------------------------------- */
/* 01: ISO-5 Laminar Flow Hood (HEPA H14, 0.45 m/s, RTIC v2)                  */
/* -------------------------------------------------------------------------- */
function buildLaminarFlowHood(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // Heavy structural laboratory stand & vibration-isolated feet (y = 0)
  addMachinedFeet(ctx, root, mats, 1.88, 1.24, 0.06, 0.068);
  ctx.addRoundedBox(root, 1.9, 0.15, 1.26, 0.032, mats.chassisObsidian, [0, 0.13, 0]);
  ctx.addRoundedBox(root, 1.92, 0.028, 1.28, 0.008, mats.copperAccent, [0, 0.215, 0]);

  // 316L Brushed Stainless Work Deck + Front Perforated Return Air Slots
  ctx.addRoundedBox(root, 1.84, 0.045, 1.18, 0.012, mats.stainless, [0, 0.252, 0]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.66, 0.012, 0.12), mats.hepaGrille, [0, 0.278, 0.48]);

  // Twin side support columns with beveled anodized armor
  [-0.91, 0.91].forEach((x) => {
    ctx.addRoundedBox(root, 0.095, 1.48, 1.2, 0.02, mats.chassisEnamel, [x, 0.98, 0]);
    ctx.addRoundedBox(root, 0.04, 1.44, 0.055, 0.01, mats.aluminumAnodized, [x * 0.97, 0.98, 0.59]);
    // Side tempered glass inspection viewport inset
    ctx.addMesh(root, new THREE.BoxGeometry(0.018, 0.86, 0.86), mats.glassClear, [x, 0.82, 0.02], [0, 0, 0], {
      castShadow: false,
      renderOrder: 4,
    });
  });

  // Stainless back baffle wall with internal utility ports & power duplex
  ctx.addRoundedBox(root, 1.76, 1.44, 0.09, 0.018, mats.stainlessDark, [0, 0.98, -0.56]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.64, 0.92, 0.02), mats.stainless, [0, 0.78, -0.505]);
  // Internal sterile gas/vacuum brass turret valve on back-right wall
  ctx.addMesh(root, new THREE.CylinderGeometry(0.026, 0.032, 0.12, 14), mats.brass, [0.68, 0.44, -0.45], [Math.PI / 2, 0, 0]);
  ctx.addMesh(root, new THREE.TorusGeometry(0.032, 0.008, 8, 16), mats.copperAccent, [0.68, 0.44, -0.39]);

  // Internal Sterile Workspace Labware (Erlenmeyer + Petri dish stack on deck)
  const flaskPts = [
    new THREE.Vector2(0.0, 0),
    new THREE.Vector2(0.11, 0),
    new THREE.Vector2(0.105, 0.03),
    new THREE.Vector2(0.034, 0.18),
    new THREE.Vector2(0.034, 0.25),
    new THREE.Vector2(0.042, 0.26),
  ];
  ctx.addMesh(root, new THREE.LatheGeometry(flaskPts, 24), mats.glassClear, [-0.34, 0.276, -0.08], [0, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });
  ctx.addMesh(root, new THREE.CylinderGeometry(0.072, 0.096, 0.072, 20), mats.liquidWater, [-0.34, 0.318, -0.08], [0, 0, 0], {
    castShadow: false,
    renderOrder: 4,
  });
  // Stainless Petri rack on right
  ctx.addMesh(root, new THREE.CylinderGeometry(0.085, 0.085, 0.022, 24), mats.glassClear, [0.22, 0.288, -0.06], [0, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });
  ctx.addMesh(root, new THREE.CylinderGeometry(0.085, 0.085, 0.022, 24), mats.glassClear, [0.22, 0.314, -0.06], [0, 0, 0], {
    castShadow: false,
    renderOrder: 5,
  });

  // Germicidal UV-C Tube & Warm LED Work Light Bar under top diffuser
  ctx.addMesh(root, new THREE.CylinderGeometry(0.018, 0.018, 1.46, 14), mats.uvLed, [0, 1.32, -0.38], [0, 0, Math.PI / 2]);
  ctx.addMesh(root, new THREE.BoxGeometry(1.52, 0.024, 0.042), mats.warmLed, [0, 1.35, 0.28]);

  // Sliding Counterweighted Tempered Front Glass Sash (slides forward on Explode)
  const sash = ctx.addGroup(root, [0, 0.94, 0.565], [-0.07, 0, 0], [0, 0.08, 0.68]);
  ctx.addMesh(sash, new THREE.BoxGeometry(1.74, 0.78, 0.024), mats.glassClear, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 6,
  });
  // Bottom stainless airfoil lip & arched handle
  ctx.addRoundedBox(sash, 1.76, 0.044, 0.052, 0.012, mats.aluminumAnodized, [0, -0.39, 0.008]);
  addStainlessHandle(ctx, sash, mats, 0.46, 0.075, 0.013, [0, -0.39, 0.032], [0, 0, 0], false);

  // Removable Pleated HEPA H14 Cartridge & Diffuser Grille (lifts mid-tier on Explode)
  const hepaCartridge = ctx.addGroup(root, [0, 1.45, -0.02], [0, 0, 0], [0, 0.44, 0]);
  ctx.addRoundedBox(hepaCartridge, 1.66, 0.14, 1.02, 0.016, mats.aluminumAnodized);
  ctx.addMesh(hepaCartridge, new THREE.BoxGeometry(1.58, 0.15, 0.94), mats.hepaGrille);
  // Copper gasket seal frame around HEPA filter
  ctx.addRoundedBox(hepaCartridge, 1.68, 0.024, 1.04, 0.006, mats.copperAccent, [0, -0.072, 0]);

  // Upper Blower Plenum Hood + Dual Shrouded Centrifugal Blowers (lifts high on Explode)
  const topPlenum = ctx.addGroup(root, [0, 1.88, -0.02], [0, 0, 0], [0, 0.92, 0]);
  ctx.addRoundedBox(topPlenum, 1.92, 0.48, 1.24, 0.036, mats.chassisEnamel, [0, 0.04, 0]);
  ctx.addRoundedBox(topPlenum, 1.94, 0.034, 1.26, 0.01, mats.copperAccent, [0, 0.28, 0]);
  // Top intake pre-filter grill & dual spinning axial blowers
  ctx.addMesh(topPlenum, new THREE.BoxGeometry(1.42, 0.028, 0.72), mats.hepaGrille, [0, 0.295, -0.06]);
  addAxialFan(ctx, topPlenum, mats, 0.25, [-0.42, 0.12, -0.06], 4.8, 7, 'y');
  addAxialFan(ctx, topPlenum, mats, 0.25, [0.42, 0.12, -0.06], -4.8, 7, 'y');

  // Angled Front Slint OLED Control Facia with Knurled Airflow Dial & Hex Fasteners
  const controlPod = ctx.addGroup(topPlenum, [0, 0.02, 0.635], [-0.2, 0, 0]);
  ctx.addRoundedBox(controlPod, 1.88, 0.34, 0.08, 0.018, mats.chassisObsidian);
  const dispMat = mats.createDisplay('OXIDE ISO-5 · RTIC v2', '0.45 m/s', 'HEPA H14 · 142 Pa · UV OFF', '#ff7f41', 1);
  addRecessedDisplay(ctx, controlPod, mats, 0.78, 0.22, dispMat, [-0.26, 0, 0.035]);
  addKnurledKnob(ctx, controlPod, mats, [0.56, 0, 0.042], [Math.PI / 2, 0, 0], 0.056, 0.046);
  // Tactile illuminated membrane keys
  [0.24, 0.34, 0.44].forEach((kx, idx) => {
    ctx.addRoundedBox(
      controlPod,
      0.062,
      0.062,
      0.022,
      0.01,
      idx === 0 ? mats.statusGreenLed : idx === 1 ? mats.statusOrangeLed : mats.uvLed,
      [kx, 0, 0.042]
    );
  });
  addFastenerArray(
    ctx,
    controlPod,
    mats.chrome,
    [
      [-0.86, 0.12, 0.044],
      [0.86, 0.12, 0.044],
      [-0.86, -0.12, 0.044],
      [0.86, -0.12, 0.044],
    ],
    [Math.PI / 2, 0, 0],
    0.014,
    0.01
  );

  return root;
}

/* -------------------------------------------------------------------------- */
/* 02: Precision Orbital Lab Mixer (BLDC FOC, 1200 RPM, CAN-Bus)              */
/* -------------------------------------------------------------------------- */
function buildLabMixer(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addMachinedFeet(ctx, root, mats, 1.48, 1.48, 0.056, 0.072);

  // Heavy Die-Cast Chamfered Base Chassis
  ctx.addRoundedBox(root, 1.54, 0.34, 1.54, 0.045, mats.chassisObsidian, [0, 0.225, 0]);
  ctx.addRoundedBox(root, 1.56, 0.032, 1.56, 0.01, mats.copperAccent, [0, 0.405, 0]);

  // Side CNC cooling louvers
  addVentLouvers(ctx, root, mats.stainlessDark, 6, 0.54, 0.036, [-0.775, 0.22, -0.12], [0, -Math.PI / 2, 0]);
  addVentLouvers(ctx, root, mats.stainlessDark, 6, 0.54, 0.036, [0.775, 0.22, -0.12], [0, Math.PI / 2, 0]);

  // Angled Front Ergonomic Control Console with Twin Knurled Copper Encoders + Slint OLED
  const frontConsole = ctx.addGroup(root, [0, 0.23, 0.84], [-0.46, 0, 0], [0, 0, 0.32]);
  ctx.addRoundedBox(frontConsole, 1.44, 0.34, 0.22, 0.03, mats.aluminumAnodized);
  const dispMat = mats.createDisplay('BLDC FOC · CAN-BUS', '1200 RPM', 'ORBIT 20mm · 00:45:00', '#ff7f41', 2);
  addRecessedDisplay(ctx, frontConsole, mats, 0.64, 0.21, dispMat, [-0.26, 0.01, 0.105]);
  addKnurledKnob(ctx, frontConsole, mats, [0.28, 0.01, 0.115], [Math.PI / 2, 0, 0], 0.058, 0.052);
  addKnurledKnob(ctx, frontConsole, mats, [0.52, 0.01, 0.115], [Math.PI / 2, 0, 0], 0.058, 0.052);

  // Internal BLDC FOC Copper Stator, Eccentric Cam & Counterbalance Flywheel (revealed on Explode)
  const driveTrain = ctx.addGroup(root, [0, 0.43, -0.02], [0, 0, 0], [0, 0.32, 0]);
  ctx.addMesh(driveTrain, new THREE.CylinderGeometry(0.32, 0.35, 0.12, 28), mats.stainlessDark);
  // 12 Copper Stator Windings arranged radially around the brushless core
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.addMesh(
      driveTrain,
      new THREE.CylinderGeometry(0.036, 0.036, 0.11, 12),
      mats.copperCoil,
      [Math.cos(a) * 0.22, 0.04, Math.sin(a) * 0.22]
    );
  }
  const rotorDisc = ctx.addGroup(driveTrain, [0, 0.1, 0]);
  ctx.addMesh(rotorDisc, new THREE.CylinderGeometry(0.26, 0.26, 0.045, 28), mats.brass);
  ctx.addMesh(rotorDisc, new THREE.CylinderGeometry(0.065, 0.065, 0.14, 18), mats.chrome, [0.06, 0.06, 0]);
  ctx.animatedParts.push({ obj: rotorDisc, kind: 'spinY', speed: 6.2 });

  // Floating Orbital Shaker Platform (smooth circular orbital kinematics + lifts high on Explode)
  const platformPivot = ctx.addGroup(root, [0, 0.62, -0.02], [0, 0, 0], [0, 0.72, 0]);
  const orbitalDeck = ctx.addGroup(platformPivot);
  ctx.animatedParts.push({
    obj: orbitalDeck,
    kind: 'orbit',
    speed: 4.4,
    radius: 0.048,
    basePos: new THREE.Vector3(0, 0, 0),
  });

  // Machined anodized tray + ribbed anti-slip silicone mat + stainless perimeter clamp rails
  ctx.addRoundedBox(orbitalDeck, 1.38, 0.065, 1.32, 0.022, mats.aluminumAnodized);
  ctx.addRoundedBox(orbitalDeck, 1.28, 0.018, 1.22, 0.012, mats.rubber, [0, 0.038, 0]);
  // Corner retention posts + chrome tension springs across tray
  const posts: [number, number][] = [
    [-0.62, -0.58],
    [0.62, -0.58],
    [-0.62, 0.58],
    [0.62, 0.58],
  ];
  posts.forEach(([px, pz]) => {
    ctx.addMesh(orbitalDeck, new THREE.CylinderGeometry(0.024, 0.024, 0.24, 14), mats.chrome, [px, 0.14, pz]);
    ctx.addMesh(orbitalDeck, new THREE.CylinderGeometry(0.032, 0.032, 0.024, 14), mats.copperAccent, [px, 0.255, pz]);
  });
  [-0.58, 0.58].forEach((z) => {
    ctx.addMesh(orbitalDeck, new THREE.CylinderGeometry(0.012, 0.012, 1.24, 12), mats.stainless, [0, 0.18, z], [0, 0, Math.PI / 2]);
  });
  [-0.62, 0.62].forEach((x) => {
    ctx.addMesh(orbitalDeck, new THREE.CylinderGeometry(0.012, 0.012, 1.16, 12), mats.stainless, [x, 0.18, 0], [Math.PI / 2, 0, 0]);
  });

  // 4 Borosilicate Erlenmeyer Flasks with Stainless Clamp Collars & Copper/Cyan Reagents
  const flaskProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.18, 0),
    new THREE.Vector2(0.175, 0.035),
    new THREE.Vector2(0.055, 0.28),
    new THREE.Vector2(0.055, 0.4),
    new THREE.Vector2(0.068, 0.415),
  ];
  const flaskGeo = ctx.trackGeo(new THREE.LatheGeometry(flaskProfile, 26));
  const flaskPositions: [number, number, boolean][] = [
    [-0.31, -0.28, true],
    [0.31, -0.28, false],
    [-0.31, 0.28, false],
    [0.31, 0.28, true],
  ];
  flaskPositions.forEach(([fx, fz, isWarm]) => {
    const flaskMesh = new THREE.Mesh(flaskGeo, mats.glassClear);
    flaskMesh.position.set(fx, 0.048, fz);
    flaskMesh.castShadow = false;
    flaskMesh.renderOrder = 6;
    orbitalDeck.add(flaskMesh);

    // Liquid reagent fill inside flask
    ctx.addMesh(
      orbitalDeck,
      new THREE.CylinderGeometry(0.115, 0.162, 0.125, 22),
      isWarm ? mats.liquidEmissive : mats.liquidWater,
      [fx, 0.115, fz],
      [0, 0, 0],
      { castShadow: false, renderOrder: 5 }
    );
    // Stainless spring clamp collar hugging flask waist
    ctx.addMesh(orbitalDeck, new THREE.TorusGeometry(0.155, 0.01, 8, 22), mats.stainless, [fx, 0.12, fz], [Math.PI / 2, 0, 0]);
  });

  // Rear CAN-Bus M12 & braided power whip
  addBraidedCable(
    ctx,
    root,
    mats,
    [
      [-0.45, 0.2, -0.77],
      [-0.48, 0.16, -0.94],
      [-0.36, 0.06, -0.98],
    ],
    0.02
  );

  return root;
}

/* -------------------------------------------------------------------------- */
/* 03: State-Space MPC Bain-Marie Thermal Bath (±0.05°C, PT1000, Copper Coil) */
/* -------------------------------------------------------------------------- */
function buildBainMarieBath(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addMachinedFeet(ctx, root, mats, 1.72, 1.32, 0.055, 0.065);

  // Outer Insulated Chamfered 316L Stainless Tank Housing
  ctx.addRoundedBox(root, 1.74, 0.72, 1.34, 0.042, mats.stainless, [0, 0.415, 0]);
  // Top obsidian thermal-break collar rim
  ctx.addRoundedBox(root, 1.78, 0.065, 1.38, 0.018, mats.chassisObsidian, [0, 0.775, 0]);
  ctx.addRoundedBox(root, 1.79, 0.02, 1.39, 0.006, mats.copperAccent, [0, 0.74, 0]);

  // Deep Recessed Internal Stainless Basin Cavity (dark inner floor + walls)
  ctx.addMesh(root, new THREE.BoxGeometry(1.48, 0.03, 1.12), mats.stainlessDark, [0, 0.16, 0]);

  // Double-Helix Bare Copper Immersion Heating Coil (lifts cleanly on Explode!)
  const coilGroup = ctx.addGroup(root, [0, 0.28, 0], [0, 0, 0], [0, 0.42, 0]);
  const coilPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 76; i++) {
    const t = i / 76;
    const x = -0.58 + t * 1.16;
    const z = Math.sin(t * Math.PI * 8) * 0.36;
    const y = Math.cos(t * Math.PI * 8) * 0.025;
    coilPts.push(new THREE.Vector3(x, y, z));
  }
  ctx.addMesh(
    coilGroup,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 96, 0.026, 12, false),
    mats.copperCoil
  );
  // Brass compression bulkhead glands anchoring heating coil
  [-0.58, 0.58].forEach((bx) => {
    ctx.addMesh(coilGroup, new THREE.CylinderGeometry(0.042, 0.042, 0.08, 6), mats.brass, [bx, 0.02, 0]);
  });

  // Perforated Stainless False-Bottom Diffuser Tray above Heating Coil
  ctx.addMesh(root, new THREE.BoxGeometry(1.44, 0.022, 1.08), mats.hepaGrille, [0, 0.41, 0], [0, 0, 0], {
    explode: [0, 0.62, 0],
  });

  // Heated Translucent Water Bath Surface + Submerged Stainless Sample Rack
  ctx.addMesh(root, new THREE.BoxGeometry(1.46, 0.24, 1.1), mats.liquidWater, [0, 0.56, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 4,
  });
  // Submerged stainless test-tube carousel rack
  const rack = ctx.addGroup(root, [-0.14, 0.58, 0], [0, 0, 0], [0, 0.86, 0]);
  ctx.addRoundedBox(rack, 0.68, 0.022, 0.52, 0.008, mats.stainless, [0, 0.08, 0]);
  for (let ix = -2; ix <= 2; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      ctx.addMesh(rack, new THREE.CylinderGeometry(0.032, 0.032, 0.24, 14), mats.glassClear, [ix * 0.12, 0.08, iz * 0.16], [0, 0, 0], {
        castShadow: false,
        renderOrder: 5,
      });
      ctx.addMesh(rack, new THREE.CylinderGeometry(0.035, 0.035, 0.026, 14), mats.copperAccent, [ix * 0.12, 0.205, iz * 0.16]);
    }
  }

  // Stainless PT1000 Immersion Sensor Probe + Braided Shielded Lead
  ctx.addMesh(root, new THREE.CylinderGeometry(0.015, 0.015, 0.42, 12), mats.chrome, [0.58, 0.66, -0.36]);
  ctx.addMesh(root, new THREE.CylinderGeometry(0.032, 0.032, 0.055, 6), mats.brass, [0.58, 0.82, -0.36]);
  addBraidedCable(
    ctx,
    root,
    mats,
    [
      [0.58, 0.84, -0.36],
      [0.72, 0.94, -0.26],
      [0.86, 0.78, -0.04],
    ],
    0.014
  );

  // Removable Gable Polycarbonate Condensation Lid + Curved Chrome Handle (lifts high on Explode)
  const lid = ctx.addGroup(root, [0, 0.82, 0], [0, 0, 0], [0, 1.15, 0]);
  ctx.addRoundedBox(lid, 1.62, 0.04, 1.24, 0.014, mats.aluminumAnodized);
  // Twin pitched condensation glass panes
  ctx.addMesh(lid, new THREE.BoxGeometry(1.52, 0.022, 0.62), mats.glassClear, [0, 0.12, -0.28], [0.34, 0, 0], {
    castShadow: false,
    renderOrder: 6,
  });
  ctx.addMesh(lid, new THREE.BoxGeometry(1.52, 0.022, 0.62), mats.glassClear, [0, 0.12, 0.28], [-0.34, 0, 0], {
    castShadow: false,
    renderOrder: 6,
  });
  ctx.addRoundedBox(lid, 1.56, 0.036, 0.06, 0.012, mats.stainless, [0, 0.225, 0]);
  addStainlessHandle(ctx, lid, mats, 0.48, 0.085, 0.015, [0, 0.24, 0], [-Math.PI / 2, 0, 0], false);

  // Side-Mounted MPC Controller Pod with Recessed Slint OLED + Knurled Dial
  const pod = ctx.addGroup(root, [0.98, 0.52, 0.06], [0, 0, 0], [0.42, 0, 0]);
  ctx.addRoundedBox(pod, 0.28, 0.56, 0.72, 0.028, mats.chassisObsidian);
  ctx.addRoundedBox(pod, 0.04, 0.56, 0.74, 0.01, mats.copperAccent, [-0.125, 0, 0]);
  const dispMat = mats.createDisplay('MPC BATH · PT1000', '37.00 °C', '±0.05°C · COIL 24% PWM', '#ff7f41', 3);
  addRecessedDisplay(ctx, pod, mats, 0.52, 0.22, dispMat, [0.14, 0.1, 0], [0, Math.PI / 2, 0]);
  addKnurledKnob(ctx, pod, mats, [0.145, -0.14, 0.14], [0, 0, -Math.PI / 2], 0.052, 0.045);

  // Side Brass Drain Ball Valve with Copper Lever
  ctx.addMesh(root, new THREE.CylinderGeometry(0.034, 0.034, 0.16, 12), mats.brass, [-0.94, 0.2, 0.34], [0, 0, Math.PI / 2]);
  ctx.addRoundedBox(root, 0.024, 0.14, 0.028, 0.006, mats.copperAccent, [-0.98, 0.27, 0.34], [0, 0, 0.25]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 04: 250°C Precision Incubator Oven (Dual PT1000, Forced Air)               */
/* -------------------------------------------------------------------------- */
function buildIncubatorOven(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addMachinedFeet(ctx, root, mats, 1.56, 1.38, 0.06, 0.068);

  // Heavy Double-Walled Powder-Coat & Obsidian Oven Cabinet
  ctx.addRoundedBox(root, 1.62, 1.66, 1.42, 0.045, mats.chassisEnamel, [0, 0.89, 0]);
  ctx.addRoundedBox(root, 1.64, 0.3, 1.44, 0.032, mats.chassisObsidian, [0, 1.62, 0]);
  ctx.addRoundedBox(root, 1.65, 0.028, 1.45, 0.008, mats.copperAccent, [0, 1.47, 0]);

  // Ceramic Thermal Insulation Liner Collar + Viton High-Temp Perimeter Door Gasket
  ctx.addRoundedBox(root, 1.44, 1.24, 0.05, 0.018, mats.ceramicWhite, [0, 0.8, 0.69]);
  ctx.addRoundedBox(root, 1.38, 1.18, 0.06, 0.014, mats.rubber, [0, 0.8, 0.705]);

  // Internal Brushed 316L Chamber Liner
  ctx.addMesh(root, new THREE.BoxGeometry(1.24, 1.08, 1.16), mats.stainlessDark, [0, 0.8, 0.06]);

  // Rear Forced-Air Impeller & Glowing Finned Copper Heating Elements (visible behind baffle)
  const rearBaffle = ctx.addGroup(root, [0, 0.8, -0.44], [0, 0, 0], [0, 0, -0.32]);
  ctx.addMesh(rearBaffle, new THREE.BoxGeometry(1.16, 0.98, 0.025), mats.hepaGrille);
  addAxialFan(ctx, rearBaffle, mats, 0.24, [0, 0.04, 0.04], 5.2, 7);
  // Twin U-shaped copper sheath heating elements flanking fan
  [-0.42, 0.42].forEach((hx) => {
    ctx.addMesh(rearBaffle, new THREE.CylinderGeometry(0.02, 0.02, 0.78, 12), mats.liquidEmissive, [hx, 0, -0.04]);
  });

  // 3 Sliding Perforated Wire-Rack Stainless Shelves (slide forward staggered on Explode!)
  [0.48, 0.8, 1.12].forEach((sy, idx) => {
    const shelf = ctx.addGroup(root, [0, sy, 0.08], [0, 0, 0], [0, 0, 0.38 + idx * 0.18]);
    ctx.addRoundedBox(shelf, 1.18, 0.022, 0.98, 0.006, mats.stainless);
    ctx.addMesh(shelf, new THREE.BoxGeometry(1.12, 0.026, 0.92), mats.hepaGrille);
  });

  // Heavy Insulated Hinged Door with Recessed Triple-Pane Smoked Window & Cam Latch (pulls forward on Explode)
  const door = ctx.addGroup(root, [0, 0.8, 0.77], [0, 0, 0], [0, 0, 0.92]);
  ctx.addRoundedBox(door, 1.56, 1.32, 0.12, 0.03, mats.chassisEnamel);
  // Recessed anodized viewport bezel & triple-pane smoked glass
  ctx.addRoundedBox(door, 0.86, 0.78, 0.132, 0.022, mats.aluminumAnodized, [-0.08, 0.04, 0.005]);
  ctx.addMesh(door, new THREE.BoxGeometry(0.76, 0.68, 0.04), mats.glassSmoked, [-0.08, 0.04, 0.06], [0, 0, 0], {
    castShadow: false,
    renderOrder: 6,
  });
  // Twin Heavy Chrome Barrel Hinges on Left Edge
  [-0.42, 0.42].forEach((hy) => {
    ctx.addMesh(door, new THREE.CylinderGeometry(0.036, 0.036, 0.16, 16), mats.chrome, [-0.79, hy, -0.02]);
  });
  // Heavy Industrial Cam-Compression Pull Handle on Right Edge
  addStainlessHandle(ctx, door, mats, 0.48, 0.11, 0.02, [0.58, 0, 0.062], [0, 0, 0], true);
  ctx.addRoundedBox(door, 0.085, 0.16, 0.05, 0.012, mats.copperAccent, [0.58, 0, 0.075]);

  // Top Header Slint OLED Controller + Knurled Setpoint Encoder + Fasteners
  const dispMat = mats.createDisplay('OVEN 250°C · DUAL PT1000', '180.0 °C', 'RAMP 4°/MIN · FAN 100%', '#ff7f41', 4);
  addRecessedDisplay(ctx, root, mats, 0.68, 0.19, dispMat, [-0.28, 1.62, 0.72]);
  addKnurledKnob(ctx, root, mats, [0.34, 1.62, 0.725], [Math.PI / 2, 0, 0], 0.056, 0.048);
  ctx.addRoundedBox(root, 0.072, 0.072, 0.025, 0.01, mats.statusGreenLed, [0.56, 1.62, 0.725]);

  // Top Rear Brass Exhaust Damper Chimney with Rotary Baffle Lever
  const exhaust = ctx.addGroup(root, [0, 1.82, -0.34], [0, 0, 0], [0, 0.34, 0]);
  ctx.addMesh(exhaust, new THREE.CylinderGeometry(0.11, 0.13, 0.18, 22), mats.stainlessDark);
  ctx.addMesh(exhaust, new THREE.CylinderGeometry(0.125, 0.125, 0.032, 22), mats.brass, [0, 0.09, 0]);
  ctx.addMesh(exhaust, new THREE.CylinderGeometry(0.015, 0.015, 0.16, 10), mats.copperAccent, [0.11, 0.02, 0], [0, 0, Math.PI / 2]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 05: Refrigerated Cascade Incubator (-10..+60°C, Cascade Inverter)          */
/* -------------------------------------------------------------------------- */
function buildRefrigeratedIncubator(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addMachinedFeet(ctx, root, mats, 1.54, 1.36, 0.06, 0.068);

  // Lower Ventilated Compressor Bay Housing
  ctx.addRoundedBox(root, 1.58, 0.56, 1.38, 0.036, mats.chassisObsidian, [0, 0.34, 0]);
  // Upper Biological Insulated Tower Housing
  ctx.addRoundedBox(root, 1.58, 1.34, 1.38, 0.038, mats.chassisEnamel, [0, 1.29, 0]);
  // Top Crown Slint HMI Console
  ctx.addRoundedBox(root, 1.6, 0.24, 1.4, 0.028, mats.chassisObsidian, [0, 2.04, 0]);
  ctx.addRoundedBox(root, 1.62, 0.028, 1.42, 0.008, mats.copperAccent, [0, 1.92, 0]);

  const dispMat = mats.createDisplay('CASCADE · -10..+60°C', '4.00 °C', 'INVERTER 38Hz · HUM 62%', '#38bdf8', 5);
  addRecessedDisplay(ctx, root, mats, 0.72, 0.16, dispMat, [-0.24, 2.04, 0.7]);
  addKnurledKnob(ctx, root, mats, [0.46, 2.04, 0.705], [Math.PI / 2, 0, 0], 0.048, 0.042);

  // Lower Removable Louvered Compressor Access Grille (pops forward on Explode to expose compressor!)
  const frontGrille = ctx.addGroup(root, [0, 0.34, 0.705], [0, 0, 0], [0, 0, 0.65]);
  ctx.addRoundedBox(frontGrille, 1.44, 0.44, 0.042, 0.014, mats.aluminumAnodized);
  addVentLouvers(ctx, frontGrille, mats.stainlessDark, 8, 1.28, 0.044, [0, 0, 0.024]);
  addFastenerArray(
    ctx,
    frontGrille,
    mats.chrome,
    [
      [-0.66, 0.17, 0.024],
      [0.66, 0.17, 0.024],
      [-0.66, -0.17, 0.024],
      [0.66, -0.17, 0.024],
    ],
    [Math.PI / 2, 0, 0],
    0.014,
    0.01
  );

  // Internal Hermetic Cascade Compressor + Serpentine Copper Condenser + Shrouded Fan
  const compGroup = ctx.addGroup(root, [0, 0.32, 0.08], [0, 0, 0], [0, 0, 0.22]);
  ctx.addMesh(compGroup, new THREE.CylinderGeometry(0.18, 0.2, 0.34, 24), mats.chassisObsidian, [-0.36, 0, -0.08]);
  ctx.addMesh(compGroup, new THREE.SphereGeometry(0.18, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.chassisObsidian, [-0.36, 0.17, -0.08]);
  // Filter-dryer copper cylinder
  ctx.addMesh(compGroup, new THREE.CylinderGeometry(0.045, 0.045, 0.24, 16), mats.copperCoil, [-0.04, 0.04, 0.16]);
  // Serpentine copper condenser loops
  const condPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    condPts.push(new THREE.Vector3(0.08 + t * 0.46, Math.sin(t * Math.PI * 7) * 0.14, -0.12 + Math.cos(t * Math.PI * 7) * 0.06));
  }
  ctx.addMesh(compGroup, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(condPts), 54, 0.016, 10, false), mats.copperCoil);
  addAxialFan(ctx, compGroup, mats, 0.165, [0.34, 0.01, 0.24], 5.0, 7);

  // Upper Biological Chamber: Internal 316L Wall, Vertical Warm LEDs, 3 Tempered Glass Shelves
  ctx.addMesh(root, new THREE.BoxGeometry(1.26, 1.14, 1.12), mats.stainlessDark, [0, 1.28, 0.04]);
  [0.92, 1.26, 1.6].forEach((sy, idx) => {
    const shelf = ctx.addGroup(root, [0, sy, 0.04], [0, 0, 0], [0, 0, 0.42 + idx * 0.18]);
    ctx.addMesh(shelf, new THREE.BoxGeometry(1.18, 0.022, 0.96), mats.glassClear, [0, 0, 0], [0, 0, 0], {
      castShadow: false,
      renderOrder: 4,
    });
    ctx.addMesh(shelf, new THREE.BoxGeometry(1.18, 0.026, 0.026), mats.stainless, [0, 0, 0.48]);
  });
  [-0.58, 0.58].forEach((lx) => {
    ctx.addMesh(root, new THREE.BoxGeometry(0.026, 1.12, 0.026), mats.warmLed, [lx, 1.28, 0.44]);
  });

  // Full-View Insulated Anodized Smoked-Glass Door (pulls forward on Explode)
  const glassDoor = ctx.addGroup(root, [0, 1.28, 0.72], [0, 0, 0], [0, 0, 0.92]);
  ctx.addRoundedBox(glassDoor, 1.5, 0.11, 0.085, 0.018, mats.aluminumAnodized, [0, 0.61, 0]);
  ctx.addRoundedBox(glassDoor, 1.5, 0.11, 0.085, 0.018, mats.aluminumAnodized, [0, -0.61, 0]);
  ctx.addRoundedBox(glassDoor, 0.13, 1.16, 0.085, 0.018, mats.aluminumAnodized, [-0.685, 0, 0]);
  ctx.addRoundedBox(glassDoor, 0.13, 1.16, 0.085, 0.018, mats.aluminumAnodized, [0.685, 0, 0]);
  ctx.addMesh(glassDoor, new THREE.BoxGeometry(1.24, 1.12, 0.032), mats.glassSmoked, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 6,
  });
  addStainlessHandle(ctx, glassDoor, mats, 0.76, 0.095, 0.018, [0.66, 0, 0.045], [0, 0, 0], true);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 06: Class-B Medical Steam Autoclave (SIL-2, 134°C, 4.5 BAR Vessel)         */
/* -------------------------------------------------------------------------- */
function buildClassBAutoclave(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addMachinedFeet(ctx, root, mats, 1.54, 1.88, 0.055, 0.072);

  // Heavy Welded Structural Skid Base
  ctx.addRoundedBox(root, 1.6, 0.16, 1.96, 0.03, mats.chassisObsidian, [0, 0.135, 0]);
  ctx.addRoundedBox(root, 1.62, 0.025, 1.98, 0.008, mats.copperAccent, [0, 0.22, 0]);

  // Twin Sculpted CNC Steel Cradle Saddles Supporting Horizontal Pressure Vessel
  const cradleShape = new THREE.Shape();
  cradleShape.moveTo(-0.62, 0);
  cradleShape.lineTo(0.62, 0);
  cradleShape.lineTo(0.62, 0.42);
  cradleShape.absarc(0, 0.76, 0.625, -Math.PI * 0.18, -Math.PI * 0.82, true);
  cradleShape.lineTo(-0.62, 0.42);
  cradleShape.closePath();

  const cradleGeo = ctx.trackGeo(
    new THREE.ExtrudeGeometry(cradleShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    })
  );
  cradleGeo.translate(0, 0, -0.06);
  [-0.54, 0.52].forEach((cz) => {
    const saddle = new THREE.Mesh(cradleGeo, mats.aluminumAnodized);
    saddle.position.set(0, 0.22, cz);
    saddle.castShadow = true;
    saddle.receiveShadow = true;
    root.add(saddle);
  });

  // Main Horizontal 316L Brushed Stainless Pressure Vessel Cylinder + Welded Stiffener Rings
  const vesselY = 0.98;
  ctx.addMesh(
    root,
    new THREE.CylinderGeometry(0.62, 0.62, 1.56, 40),
    mats.stainless,
    [0, vesselY, -0.04],
    [Math.PI / 2, 0, 0]
  );
  [-0.54, 0.52].forEach((rz) => {
    ctx.addMesh(root, new THREE.TorusGeometry(0.625, 0.022, 10, 40), mats.stainlessDark, [0, vesselY, rz]);
  });

  // Domed Ellipsoidal Rear Pressure Head (LatheGeometry)
  const domePts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = (i / 14) * (Math.PI * 0.5);
    domePts.push(new THREE.Vector2(Math.cos(t) * 0.62, Math.sin(t) * 0.3));
  }
  ctx.addMesh(root, new THREE.LatheGeometry(domePts, 36), mats.stainless, [0, vesselY, -0.82], [-Math.PI / 2, 0, 0]);

  // Heavy Machined Front Pressure Flange + 16 Instanced Perimeter Hex Bolts + Viton Gasket
  ctx.addMesh(root, new THREE.CylinderGeometry(0.71, 0.71, 0.095, 40), mats.stainlessDark, [0, vesselY, 0.74], [Math.PI / 2, 0, 0]);
  ctx.addMesh(root, new THREE.TorusGeometry(0.61, 0.032, 12, 40), mats.rubber, [0, vesselY, 0.795]);
  const flangeBolts: [number, number, number][] = [];
  for (let b = 0; b < 16; b++) {
    const a = (b / 16) * Math.PI * 2;
    flangeBolts.push([Math.cos(a) * 0.665, vesselY + Math.sin(a) * 0.665, 0.795]);
  }
  addFastenerArray(ctx, root, mats.chrome, flangeBolts, [Math.PI / 2, 0, 0], 0.022, 0.028);

  // Internal 3-Tier Perforated Surgical Sterilization Tray Rack (slides out smoothly on Explode!)
  const trayRack = ctx.addGroup(root, [0, vesselY - 0.06, 0.08], [0, 0, 0], [0, 0, 0.9]);
  [-0.2, 0.06, 0.32].forEach((ty) => {
    ctx.addRoundedBox(trayRack, 0.76, 0.024, 1.18, 0.006, mats.stainless, [0, ty, 0]);
    ctx.addMesh(trayRack, new THREE.BoxGeometry(0.7, 0.028, 1.12), mats.hepaGrille, [0, ty, 0]);
  });
  // Side rail guides on tray rack
  [-0.38, 0.38].forEach((rx) => {
    ctx.addMesh(trayRack, new THREE.BoxGeometry(0.022, 0.56, 0.024), mats.stainless, [rx, 0.06, 0.55]);
    ctx.addMesh(trayRack, new THREE.BoxGeometry(0.022, 0.56, 0.024), mats.stainless, [rx, 0.06, -0.55]);
  });

  // Vault-Style Circular Autoclave Door + Rotating 6-Spoke Locking Spider Handwheel
  const vaultDoor = ctx.addGroup(root, [0, vesselY, 0.84], [0, 0, 0], [0, 0, 1.46]);
  ctx.addMesh(vaultDoor, new THREE.CylinderGeometry(0.67, 0.69, 0.088, 40), mats.stainless, [0, 0, 0.044], [Math.PI / 2, 0, 0]);
  ctx.addMesh(vaultDoor, new THREE.TorusGeometry(0.64, 0.018, 10, 40), mats.copperAccent, [0, 0, 0.085]);

  const handwheel = ctx.addGroup(vaultDoor, [0, 0, 0.145]);
  ctx.animatedParts.push({ obj: handwheel, kind: 'spinZ', speed: 0.42 });
  ctx.addMesh(handwheel, new THREE.CylinderGeometry(0.115, 0.115, 0.11, 24), mats.copperAccent, [0, 0, 0], [Math.PI / 2, 0, 0]);
  ctx.addMesh(handwheel, new THREE.CylinderGeometry(0.06, 0.06, 0.13, 18), mats.brass, [0, 0, 0.01], [Math.PI / 2, 0, 0]);
  ctx.addMesh(handwheel, new THREE.TorusGeometry(0.34, 0.028, 14, 36), mats.chrome, [0, 0, 0.065]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spoke = ctx.addGroup(handwheel, [0, 0, 0.015], [0, 0, a]);
    ctx.addMesh(spoke, new THREE.CylinderGeometry(0.019, 0.019, 0.6, 12), mats.chrome, [0.31, 0, 0], [0, 0, Math.PI / 2]);
    ctx.addMesh(spoke, new THREE.BoxGeometry(0.065, 0.045, 0.042), mats.stainlessDark, [0.62, 0, -0.02]);
  }
  // Heavy articulated left hinge yoke
  ctx.addRoundedBox(vaultDoor, 0.26, 0.14, 0.18, 0.022, mats.stainlessDark, [-0.67, 0, -0.02]);
  ctx.addMesh(vaultDoor, new THREE.CylinderGeometry(0.042, 0.042, 0.24, 16), mats.chrome, [-0.76, 0, -0.04]);

  // Top Brass Safety Relief Valve, Steam Condenser Manifold & High-DPI Bourdon Gauge
  const topManifold = ctx.addGroup(root, [0, vesselY + 0.62, 0.12], [0, 0, 0], [0, 0.38, 0]);
  ctx.addMesh(topManifold, new THREE.CylinderGeometry(0.048, 0.058, 0.22, 16), mats.brass, [-0.26, 0.11, -0.22]);
  ctx.addMesh(topManifold, new THREE.TorusGeometry(0.046, 0.012, 8, 20), mats.copperAccent, [-0.26, 0.25, -0.22]);
  // Copper steam condenser pipe curving down vessel flank into base skid
  const steamPts = [
    new THREE.Vector3(0.24, 0.04, -0.18),
    new THREE.Vector3(0.48, 0.15, -0.18),
    new THREE.Vector3(0.69, -0.1, -0.18),
    new THREE.Vector3(0.69, -0.82, -0.18),
    new THREE.Vector3(0.69, -1.34, -0.18),
  ];
  ctx.addMesh(topManifold, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(steamPts), 36, 0.024, 12, false), mats.copperCoil);

  // Bourdon Pressure Gauge Assembly (facing front +Z)
  ctx.addMesh(topManifold, new THREE.CylinderGeometry(0.026, 0.026, 0.18, 12), mats.brass, [0, 0.09, 0.28]);
  ctx.addMesh(topManifold, new THREE.CylinderGeometry(0.17, 0.17, 0.078, 32), mats.chrome, [0, 0.27, 0.28], [Math.PI / 2, 0, 0]);
  ctx.addMesh(topManifold, new THREE.CylinderGeometry(0.152, 0.152, 0.014, 32), mats.gaugeDial, [0, 0.27, 0.316], [Math.PI / 2, 0, 0]);
  ctx.addMesh(topManifold, new THREE.CircleGeometry(0.152, 32), mats.displayGlass, [0, 0.27, 0.326], [0, 0, 0], {
    castShadow: false,
    renderOrder: 6,
  });

  // Front-Right SIL-2 Controller Console Pod with Slint OLED & Emergency Stop
  const silPod = ctx.addGroup(root, [0.58, 0.39, 0.74], [-0.24, -0.16, 0]);
  ctx.addRoundedBox(silPod, 0.62, 0.36, 0.2, 0.025, mats.chassisObsidian);
  const dispMat = mats.createDisplay('OXIDE SIL-2 · CLASS-B', '134.2 °C', '2.15 BAR · VACUUM OK', '#ff7f41', 6);
  addRecessedDisplay(ctx, silPod, mats, 0.44, 0.2, dispMat, [-0.04, 0, 0.098]);
  // Copper E-stop mushroom cap button
  ctx.addMesh(silPod, new THREE.CylinderGeometry(0.042, 0.042, 0.038, 18), mats.copperAccent, [0.23, 0, 0.11], [Math.PI / 2, 0, 0]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 07: Edge AI Vision Inspection Node (6 TOPS NPU, C-Mount, GigE M12)         */
/* -------------------------------------------------------------------------- */
function buildEdgeVisionNode(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // Articulated CNC Industrial Mounting Base & Tilt Gimbal (grounded strictly at y = 0)
  ctx.addRoundedBox(root, 0.92, 0.085, 0.92, 0.022, mats.chassisObsidian, [0, 0.0425, -0.08]);
  addFastenerArray(
    ctx,
    root,
    mats.chrome,
    [
      [-0.36, 0.09, -0.44],
      [0.36, 0.09, -0.44],
      [-0.36, 0.09, 0.28],
      [0.36, 0.09, 0.28],
    ],
    [0, 0, 0],
    0.024,
    0.018
  );
  ctx.addMesh(root, new THREE.CylinderGeometry(0.115, 0.145, 0.34, 24), mats.aluminumAnodized, [0, 0.24, -0.12]);
  ctx.addMesh(root, new THREE.CylinderGeometry(0.135, 0.135, 0.036, 24), mats.copperAccent, [0, 0.12, -0.12]);
  ctx.addRoundedBox(root, 0.36, 0.12, 0.32, 0.02, mats.stainlessDark, [0, 0.44, -0.12]);

  // Main Chamfered CNC Anodized Camera Body
  const bodyY = 0.84;
  ctx.addRoundedBox(root, 0.9, 0.7, 1.06, 0.04, mats.aluminumAnodized, [0, bodyY, -0.16]);

  // Left & Right CNC Skived Cooling Fin Banks (explode cleanly outward)
  const leftFins = ctx.addGroup(root, [-0.46, bodyY, -0.16], [0, 0, Math.PI / 2], [-0.56, 0, 0]);
  addFinnedHeatsink(ctx, leftFins, mats, 0.62, 0.13, 0.96, 9, [0, 0, 0], mats.aluminumAnodized);

  const rightFins = ctx.addGroup(root, [0.46, bodyY, -0.16], [0, 0, -Math.PI / 2], [0.56, 0, 0]);
  addFinnedHeatsink(ctx, rightFins, mats, 0.62, 0.13, 0.96, 9, [0, 0, 0], mats.aluminumAnodized);

  // Removable Top CNC Armor Plate + Copper Accent Bar + Captive Hex Bolts (lifts high on Explode)
  const topPlate = ctx.addGroup(root, [0, bodyY + 0.37, -0.16], [0, 0, 0], [0, 0.62, 0]);
  ctx.addRoundedBox(topPlate, 0.92, 0.068, 1.08, 0.02, mats.chassisObsidian);
  ctx.addRoundedBox(topPlate, 0.93, 0.026, 0.2, 0.008, mats.copperAccent, [0, 0.032, 0.32]);
  addFastenerArray(
    ctx,
    topPlate,
    mats.chrome,
    [
      [-0.38, 0.038, -0.44],
      [0.38, 0.038, -0.44],
      [-0.38, 0.038, 0.44],
      [0.38, 0.038, 0.44],
    ],
    [0, 0, 0],
    0.018,
    0.014
  );

  // Internal 6 TOPS NPU Carrier PCB, BGA Silicon & Copper Vapor Block (lifts mid-tier on Explode)
  const npuBoard = ctx.addGroup(root, [0, bodyY + 0.14, -0.16], [0, 0, 0], [0, 0.32, 0]);
  ctx.addRoundedBox(npuBoard, 0.78, 0.038, 0.9, 0.008, mats.pcbFr4);
  ctx.addRoundedBox(npuBoard, 0.3, 0.048, 0.3, 0.008, mats.icEpoxy, [0, 0.04, 0]);
  ctx.addRoundedBox(npuBoard, 0.34, 0.046, 0.34, 0.01, mats.copperCoil, [0, 0.09, 0]);
  // Twin LPDDR4X modules beside NPU
  [-0.24, 0.24].forEach((dx) => {
    ctx.addMesh(npuBoard, new THREE.BoxGeometry(0.11, 0.03, 0.2), mats.icEpoxy, [dx, 0.032, -0.22]);
  });

  // Stepped C-Mount Optical Lens Barrel + Knurled Copper Focus Ring (slides forward on Explode)
  const lensGroup = ctx.addGroup(root, [0, bodyY, 0.38], [0, 0, 0], [0, 0, 0.66]);
  ctx.addMesh(lensGroup, new THREE.CylinderGeometry(0.28, 0.3, 0.18, 36), mats.chassisObsidian, [0, 0, 0.09], [Math.PI / 2, 0, 0]);
  ctx.addMesh(lensGroup, new THREE.CylinderGeometry(0.245, 0.245, 0.12, 36), mats.copperAccent, [0, 0, 0.24], [Math.PI / 2, 0, 0]);
  ctx.addMesh(lensGroup, new THREE.CylinderGeometry(0.225, 0.235, 0.28, 36), mats.aluminumAnodized, [0, 0, 0.43], [Math.PI / 2, 0, 0]);
  ctx.addMesh(lensGroup, new THREE.TorusGeometry(0.225, 0.016, 10, 36), mats.chrome, [0, 0, 0.56]);
  // Multi-coated convex optical front lens element
  ctx.addMesh(
    lensGroup,
    new THREE.SphereGeometry(0.195, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.38),
    mats.glassSmoked,
    [0, 0, 0.455],
    [Math.PI / 2, 0, 0],
    { castShadow: false, renderOrder: 6 }
  );

  // Concentric 12-LED Machine-Vision Ring Light Illuminator
  const ringLight = ctx.addGroup(root, [0, bodyY, 0.68], [0, 0, 0], [0, 0, 1.02]);
  ctx.addMesh(ringLight, new THREE.TorusGeometry(0.34, 0.052, 14, 36), mats.chassisObsidian);
  ctx.addMesh(ringLight, new THREE.TorusGeometry(0.34, 0.055, 8, 36, Math.PI * 2), mats.copperAccent, [0, 0, -0.015]);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.addMesh(
      ringLight,
      new THREE.CylinderGeometry(0.023, 0.023, 0.03, 12),
      mats.uvLed,
      [Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.042],
      [Math.PI / 2, 0, 0]
    );
  }

  // Rear M12 Circular Industrial GigE & 24V Connectors + Recessed Telemetry OLED
  const rear = ctx.addGroup(root, [0, bodyY, -0.7]);
  ctx.addMesh(rear, new THREE.CylinderGeometry(0.072, 0.072, 0.13, 18), mats.chrome, [-0.22, -0.16, -0.05], [Math.PI / 2, 0, 0]);
  ctx.addMesh(rear, new THREE.CylinderGeometry(0.06, 0.06, 0.13, 18), mats.brass, [0.22, -0.16, -0.05], [Math.PI / 2, 0, 0]);
  const dispMat = mats.createDisplay('EDGE VISION · 6 TOPS', '60 FPS NPU', 'GigE M12 · 24V DC OK', '#34d399', 7);
  addRecessedDisplay(ctx, rear, mats, 0.58, 0.2, dispMat, [0, 0.14, -0.01], [0, Math.PI, 0]);

  return root;
}

/* -------------------------------------------------------------------------- */
/* 08: IIoT Wireless Mesh Telemetry Gateway (STM32 + ESP32-S3, DIN-Rail)      */
/* -------------------------------------------------------------------------- */
function buildIiotMeshGateway(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // Brushed Aluminum DIN-35 Top-Hat Industrial Rail (grounded at y = 0)
  ctx.addRoundedBox(root, 2.16, 0.04, 0.34, 0.008, mats.stainlessDark, [0, 0.02, -0.05]);
  ctx.addRoundedBox(root, 2.16, 0.075, 0.044, 0.008, mats.stainless, [0, 0.06, -0.21]);
  ctx.addRoundedBox(root, 2.16, 0.075, 0.044, 0.008, mats.stainless, [0, 0.06, 0.11]);

  // Main Chamfered IP65 Anodized Industrial Enclosure Base + Copper Gasket Band
  ctx.addRoundedBox(root, 1.58, 0.38, 1.2, 0.036, mats.chassisObsidian, [0, 0.27, 0]);
  ctx.addRoundedBox(root, 1.6, 0.036, 1.22, 0.01, mats.copperAccent, [0, 0.47, 0]);
  addVentLouvers(ctx, root, mats.stainlessDark, 5, 0.56, 0.042, [-0.795, 0.27, 0], [0, -Math.PI / 2, 0]);
  addVentLouvers(ctx, root, mats.stainlessDark, 5, 0.56, 0.042, [0.795, 0.27, 0], [0, Math.PI / 2, 0]);

  // Authentic Internal Multi-Layer FR4 PCB (lifts cleanly on Explode)
  const pcb = ctx.addGroup(root, [0, 0.44, 0], [0, 0, 0], [0, 0.3, 0]);
  ctx.addRoundedBox(pcb, 1.44, 0.038, 1.06, 0.008, mats.pcbFr4);
  // STM32 LQFP-64 MCU + ENIG lead frame
  ctx.addRoundedBox(pcb, 0.24, 0.04, 0.24, 0.006, mats.icEpoxy, [-0.28, 0.038, 0.04]);
  ctx.addMesh(pcb, new THREE.BoxGeometry(0.285, 0.014, 0.285), mats.pcbGold, [-0.28, 0.022, 0.04]);
  // Laser-etched Shielded ESP32-S3 RF Module Can
  ctx.addRoundedBox(pcb, 0.34, 0.074, 0.3, 0.012, mats.stainless, [0.24, 0.056, -0.14]);
  // BT139 TRIAC + Mini Skived Heatsink
  addFinnedHeatsink(ctx, pcb, mats, 0.28, 0.14, 0.17, 6, [0.38, 0.02, 0.24]);
  // 3 Green Phoenix Pluggable RS-485 / CAN / 24V Screw Terminal Blocks
  [-0.44, 0, 0.44].forEach((tx) => {
    ctx.addRoundedBox(pcb, 0.37, 0.13, 0.17, 0.014, mats.terminalGreen, [tx, 0.08, 0.46]);
    for (let s = -1; s <= 1; s++) {
      ctx.addMesh(pcb, new THREE.CylinderGeometry(0.025, 0.025, 0.022, 12), mats.chrome, [tx + s * 0.1, 0.15, 0.46]);
    }
  });
  // Status LED Bank
  ctx.addMesh(pcb, new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12), mats.statusGreenLed, [-0.56, 0.04, -0.34]);
  ctx.addMesh(pcb, new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12), mats.statusOrangeLed, [-0.46, 0.04, -0.34]);
  ctx.addMesh(pcb, new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12), mats.statusCyanLed, [-0.36, 0.04, -0.34]);

  // Smoked Polycarbonate Inspection Lid + Integrated Slint OLED Strip + Corner Captive Screws
  const lid = ctx.addGroup(root, [0, 0.62, 0], [0, 0, 0], [0, 0.74, 0]);
  ctx.addRoundedBox(lid, 1.54, 0.044, 1.16, 0.016, mats.glassSmoked, [0, 0, 0], [0, 0, 0], {
    castShadow: false,
    renderOrder: 6,
  });
  const dispMat = mats.createDisplay('IIoT MESH · EMBASSY', 'RS-485 OK', 'STM32 + ESP32-S3 · CAN', '#ff7f41', 8);
  addRecessedDisplay(ctx, lid, mats, 0.66, 0.3, dispMat, [-0.26, 0.028, -0.2], [-Math.PI / 2, 0, 0]);
  addFastenerArray(
    ctx,
    lid,
    mats.chrome,
    [
      [-0.68, 0.028, -0.49],
      [0.68, 0.028, -0.49],
      [-0.68, 0.028, 0.49],
      [0.68, 0.028, 0.49],
    ],
    [0, 0, 0],
    0.024,
    0.018
  );

  // Twin Articulated High-Gain SMA RF Omni Antennas with Brass Hex Bulkheads
  [-0.52, 0.52].forEach((ax) => {
    const ant = ctx.addGroup(root, [ax, 0.34, -0.63], [0, 0, 0], [0, 0, -0.34]);
    ctx.addMesh(ant, new THREE.CylinderGeometry(0.048, 0.048, 0.085, 6), mats.brass, [0, 0, -0.02], [Math.PI / 2, 0, 0]);
    ctx.addMesh(ant, new THREE.SphereGeometry(0.044, 14, 14), mats.rubber, [0, 0, -0.095]);
    ctx.addMesh(ant, new THREE.CylinderGeometry(0.026, 0.038, 1.22, 18), mats.rubber, [0, 0.6, -0.095]);
    ctx.addMesh(ant, new THREE.CylinderGeometry(0.034, 0.034, 0.065, 18), mats.copperAccent, [0, 0.14, -0.095]);
    ctx.addMesh(ant, new THREE.SphereGeometry(0.026, 14, 12), mats.copperAccent, [0, 1.21, -0.095]);
  });

  return root;
}

/* -------------------------------------------------------------------------- */
/* 09: 2U Local SLM Edge Server Core (7B Quant, 4× NVMe, Dual SFP+)           */
/* -------------------------------------------------------------------------- */
function buildSlmEdgeServer(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  addMachinedFeet(ctx, root, mats, 1.92, 1.48, 0.042, 0.058);

  // Main 2U Chamfered 19" Rack Chassis Body
  ctx.addRoundedBox(root, 1.98, 0.56, 1.58, 0.024, mats.chassisObsidian, [0, 0.32, 0]);

  // Left & Right 19" Rackmount Ears + Tubular Chrome Pull Handles
  [-1.06, 1.06].forEach((ex) => {
    ctx.addRoundedBox(root, 0.15, 0.56, 0.045, 0.01, mats.stainlessDark, [ex, 0.32, 0.785]);
    addStainlessHandle(ctx, root, mats, 0.36, 0.11, 0.017, [ex, 0.32, 0.805], [0, 0, 0], true);
  });

  // 4 Hot-Swap U.2/NVMe Drive Caddies on Front-Left (staggered slide-out on Explode!)
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const dx = -0.62 + col * 0.54;
    const dy = 0.44 - row * 0.22;
    const caddy = ctx.addGroup(root, [dx, dy, 0.8], [0, 0, 0], [0, 0, 0.46 + i * 0.15]);
    ctx.addRoundedBox(caddy, 0.49, 0.185, 0.068, 0.012, mats.aluminumAnodized);
    ctx.addMesh(caddy, new THREE.BoxGeometry(0.41, 0.125, 0.072), mats.hepaGrille, [-0.02, 0, 0.004]);
    ctx.addRoundedBox(caddy, 0.056, 0.145, 0.082, 0.01, mats.copperAccent, [0.2, 0, 0.01]);
    ctx.addMesh(caddy, new THREE.CylinderGeometry(0.014, 0.014, 0.022, 10), mats.statusGreenLed, [-0.195, 0.052, 0.036], [Math.PI / 2, 0, 0]);
  }

  // Front-Right Diagnostic Slint OLED + Dual SFP+ Optical Cages + Intake Grille
  const dispMat = mats.createDisplay('OXIDE SLM-7B CORE', 'LOCAL NPU', '4×NVMe RAID · DUAL SFP+', '#ff7f41', 9);
  addRecessedDisplay(ctx, root, mats, 0.62, 0.21, dispMat, [0.56, 0.42, 0.79]);
  // Dual SFP+ cages with cyan optical transceivers
  [0.34, 0.48].forEach((sx) => {
    ctx.addRoundedBox(root, 0.11, 0.085, 0.04, 0.008, mats.stainless, [sx, 0.18, 0.795]);
    ctx.addMesh(root, new THREE.BoxGeometry(0.075, 0.048, 0.055), mats.chassisObsidian, [sx, 0.18, 0.8]);
    ctx.addMesh(root, new THREE.BoxGeometry(0.05, 0.018, 0.062), mats.statusCyanLed, [sx, 0.18, 0.802]);
  });
  ctx.addMesh(root, new THREE.BoxGeometry(0.32, 0.14, 0.028), mats.hepaGrille, [0.74, 0.18, 0.792]);

  // Internal Server Motherboard, Skived Copper & Aluminum NPU Heatsinks, Heatpipes, DDR5 & Dual Shrouded Fans
  const internals = ctx.addGroup(root, [0, 0.14, -0.05], [0, 0, 0], [0, 0.22, 0]);
  ctx.addRoundedBox(internals, 1.8, 0.036, 1.4, 0.008, mats.pcbFr4);
  addFinnedHeatsink(ctx, internals, mats, 0.56, 0.24, 0.56, 12, [-0.38, 0.02, -0.18], mats.copperCoil);
  addFinnedHeatsink(ctx, internals, mats, 0.56, 0.24, 0.56, 12, [0.38, 0.02, -0.18], mats.aluminumAnodized);

  // Twin curved copper heatpipes linking NPU thermal blocks
  [-0.08, 0.08].forEach((pz) => {
    addBraidedCable(
      ctx,
      internals,
      mats,
      [
        [-0.38, 0.22, -0.18 + pz],
        [0, 0.26, -0.18 + pz],
        [0.38, 0.22, -0.18 + pz],
      ],
      0.016,
      mats.copperCoil,
      false
    );
  });

  // 4 DDR5 DIMM vertical modules
  for (let d = 0; d < 4; d++) {
    ctx.addRoundedBox(internals, 0.022, 0.15, 0.5, 0.004, mats.chassisObsidian, [-0.068 + d * 0.045, 0.095, -0.18]);
    ctx.addMesh(internals, new THREE.BoxGeometry(0.024, 0.016, 0.5), mats.copperAccent, [-0.068 + d * 0.045, 0.17, -0.18]);
  }
  // Dual high-static-pressure mid-chassis shrouded fans
  addAxialFan(ctx, internals, mats, 0.19, [-0.42, 0.21, 0.34], 6.4, 7);
  addAxialFan(ctx, internals, mats, 0.19, [0.42, 0.21, 0.34], -6.4, 7);

  // Removable Perforated Top Server Lid + Captive Thumbscrews (lifts high on Explode)
  const topLid = ctx.addGroup(root, [0, 0.615, 0], [0, 0, 0], [0, 0.88, 0]);
  ctx.addRoundedBox(topLid, 1.98, 0.036, 1.58, 0.01, mats.stainlessDark);
  ctx.addMesh(topLid, new THREE.BoxGeometry(1.56, 0.04, 0.82), mats.hepaGrille, [0, 0.004, -0.08]);
  ctx.addRoundedBox(topLid, 1.99, 0.038, 0.085, 0.008, mats.copperAccent, [0, 0.004, 0.68]);
  addFastenerArray(
    ctx,
    topLid,
    mats.chrome,
    [
      [-0.86, 0.024, -0.68],
      [0.86, 0.024, -0.68],
      [-0.86, 0.024, 0.68],
      [0.86, 0.024, 0.68],
    ],
    [0, 0, 0],
    0.026,
    0.022
  );

  return root;
}

/* -------------------------------------------------------------------------- */
/* 10: Oxide-Tech STM32F4 + BT139-800 Industrial Controller PCB Assembly      */
/* -------------------------------------------------------------------------- */
function buildStm32ControllerPcb(ctx: BuilderCtx, mats: DeviceMaterialLibrary): THREE.Group {
  const root = new THREE.Group();

  // 4 Machined Brass Hex Standoffs Grounded Cleanly at y = 0
  const standoffCoords: [number, number][] = [
    [-0.86, -0.58],
    [0.86, -0.58],
    [-0.86, 0.58],
    [0.86, 0.58],
  ];
  standoffCoords.forEach(([x, z]) => {
    ctx.addMesh(root, new THREE.CylinderGeometry(0.056, 0.056, 0.18, 6), mats.brass, [x, 0.09, z]);
    ctx.addMesh(root, new THREE.CylinderGeometry(0.04, 0.04, 0.028, 12), mats.chrome, [x, 0.238, z]);
  });

  // Main Matte-Obsidian FR4 ENIG Multi-Layer PCB (1024×1024 Copper Relief & Silkscreen)
  const pcbY = 0.2;
  ctx.addRoundedBox(root, 1.94, 0.044, 1.38, 0.014, mats.pcbFr4, [0, pcbY, 0]);
  standoffCoords.forEach(([x, z]) => {
    ctx.addMesh(root, new THREE.TorusGeometry(0.07, 0.013, 8, 22), mats.pcbGold, [x, pcbY + 0.024, z], [Math.PI / 2, 0, 0]);
  });

  // Centered STM32F4 LQFP-64 MCU with 64 Instanced Gold Gull-Wing Leads + 8MHz Quartz Crystal
  const mcu = ctx.addGroup(root, [-0.14, pcbY + 0.022, 0.04], [0, 0, 0], [0, 0.3, 0]);
  ctx.addRoundedBox(mcu, 0.34, 0.048, 0.34, 0.008, mats.icEpoxy, [0, 0.026, 0]);
  ctx.addMesh(mcu, new THREE.CylinderGeometry(0.019, 0.019, 0.01, 12), mats.pcbGold, [-0.115, 0.051, -0.115]);

  // 48 instanced gold gull-wing pins around LQFP perimeter
  const leadGeo = ctx.trackGeo(new THREE.BoxGeometry(0.011, 0.018, 0.052));
  const leads = new THREE.InstancedMesh(leadGeo, mats.pcbGold, 48);
  const dummy = new THREE.Object3D();
  let leadIdx = 0;
  for (let p = 0; p < 12; p++) {
    const off = -0.132 + (p / 11) * 0.264;
    // Front (+Z) & Back (-Z)
    dummy.position.set(off, 0.012, 0.188);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    leads.setMatrixAt(leadIdx++, dummy.matrix);

    dummy.position.set(off, 0.012, -0.188);
    dummy.updateMatrix();
    leads.setMatrixAt(leadIdx++, dummy.matrix);

    // Right (+X) & Left (-X)
    dummy.position.set(0.188, 0.012, off);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    leads.setMatrixAt(leadIdx++, dummy.matrix);

    dummy.position.set(-0.188, 0.012, off);
    dummy.updateMatrix();
    leads.setMatrixAt(leadIdx++, dummy.matrix);
  }
  leads.instanceMatrix.needsUpdate = true;
  leads.computeBoundingSphere();
  mcu.add(leads);

  // Metal 8MHz HC-49S Quartz Crystal + MOC3063 Zero-Cross Optocoupler DIP-6
  ctx.addRoundedBox(root, 0.14, 0.042, 0.068, 0.014, mats.chrome, [-0.46, pcbY + 0.042, 0.12]);
  ctx.addRoundedBox(root, 0.16, 0.065, 0.11, 0.008, mats.icEpoxy, [0.16, pcbY + 0.052, -0.22]);

  // BT139-800 TO-220 TRIAC Bolted via White Mica 1500V Hipot Insulator to Finned Anodized Heatsink
  const triacAssembly = ctx.addGroup(root, [0.58, pcbY + 0.022, -0.34], [0, 0, 0], [0.22, 0.5, -0.18]);
  addFinnedHeatsink(ctx, triacAssembly, mats, 0.5, 0.34, 0.19, 9, [0, 0, -0.08], mats.aluminumAnodized);
  ctx.addRoundedBox(triacAssembly, 0.21, 0.27, 0.016, 0.004, mats.micaInsulator, [0, 0.16, 0.02]);
  // BT139 TO-220 package (tab + molded epoxy body + brass M3 bolt + 3 bent leads)
  ctx.addMesh(triacAssembly, new THREE.BoxGeometry(0.165, 0.1, 0.022), mats.chrome, [0, 0.23, 0.038]);
  ctx.addRoundedBox(triacAssembly, 0.168, 0.135, 0.058, 0.008, mats.icEpoxy, [0, 0.115, 0.054]);
  ctx.addMesh(triacAssembly, new THREE.CylinderGeometry(0.028, 0.028, 0.062, 6), mats.brass, [0, 0.23, 0.052], [Math.PI / 2, 0, 0]);
  [-0.046, 0, 0.046].forEach((lx) => {
    ctx.addMesh(triacAssembly, new THREE.BoxGeometry(0.014, 0.075, 0.014), mats.chrome, [lx, 0.028, 0.052]);
  });

  // 3 Blue Songle 10A Industrial Power Relays (explode vertically staggered)
  [-0.58, -0.26, 0.06].forEach((rx, idx) => {
    ctx.addRoundedBox(
      root,
      0.24,
      0.24,
      0.28,
      0.016,
      mats.relayBlue,
      [rx, pcbY + 0.14, -0.38],
      [0, 0, 0],
      { explode: [0, 0.36 + idx * 0.07, -0.15] }
    );
  });

  // 2 Green Phoenix 4-Pin Screw Terminal Blocks along Front Edge
  [-0.48, 0.36].forEach((tx) => {
    const term = ctx.addGroup(root, [tx, pcbY + 0.095, 0.56], [0, 0, 0], [0, 0.16, 0.28]);
    ctx.addRoundedBox(term, 0.63, 0.165, 0.19, 0.014, mats.terminalGreen);
    for (let s = 0; s < 4; s++) {
      ctx.addMesh(term, new THREE.CylinderGeometry(0.03, 0.03, 0.024, 14), mats.chrome, [-0.21 + s * 0.14, 0.094, 0]);
    }
  });

  // 3 Industrial Electrolytic Capacitors (Scored Chrome Tops + Obsidian Sleeves)
  [
    [-0.74, 0.06, 0.088, 0.23],
    [-0.74, 0.28, 0.07, 0.19],
    [0.24, -0.02, 0.07, 0.19],
  ].forEach(([cx, cz, r, h]) => {
    ctx.addMesh(root, new THREE.CylinderGeometry(r, r, h, 22), mats.chassisObsidian, [cx, pcbY + 0.022 + h * 0.5, cz]);
    ctx.addMesh(root, new THREE.CylinderGeometry(r * 0.93, r * 0.93, 0.016, 22), mats.chrome, [cx, pcbY + 0.026 + h, cz]);
  });

  // Status LEDs (Power, TRIAC Gate, Heartbeat)
  ctx.addMesh(root, new THREE.CylinderGeometry(0.018, 0.018, 0.032, 12), mats.statusGreenLed, [-0.56, pcbY + 0.034, 0.34]);
  ctx.addMesh(root, new THREE.CylinderGeometry(0.018, 0.018, 0.032, 12), mats.statusOrangeLed, [-0.48, pcbY + 0.034, 0.34]);

  // Raised Slint OLED Telemetry Daughterboard on Dual Gold Pin-Header Stacks (lifts high on Explode)
  const displayPod = ctx.addGroup(root, [0.48, pcbY + 0.19, 0.18], [0, 0, 0], [0, 0.62, 0]);
  const dispMat = mats.createDisplay('STM32F4 · BT139-800', '37.0 °C', '1500V HIPOT · RTIC v2', '#ff7f41', 10);
  addRecessedDisplay(ctx, displayPod, mats, 0.58, 0.26, dispMat, [0, 0.01, 0], [-Math.PI / 2, 0, 0]);
  [-0.25, 0.25].forEach((px) => {
    ctx.addMesh(displayPod, new THREE.BoxGeometry(0.042, 0.17, 0.042), mats.pcbGold, [px, -0.088, 0]);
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
