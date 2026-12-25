import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  Layers,
  Grid,
  RotateCcw,
  Play,
  Pause,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  createDeviceMaterialLibrary,
  type DeviceMaterialLibrary,
} from '../lib/three/deviceMaterials';
import {
  buildIndustrialDevice,
  DEVICE_CATALOG,
  type BuiltDevice,
} from '../lib/three/deviceBuilders';

interface HologramViewerProps {
  activeProductIndex?: number;
  isPaused?: boolean;
  lang?: 'fa' | 'en';
  /** Legacy compatibility props (used by secondary Lab views) */
  modelKey?: string;
  yaw?: number;
  pitch?: number;
  autoRot?: boolean;
  setYaw?: (v: number) => void;
  setPitch?: (v: number) => void;
  setAutoRot?: (v: boolean) => void;
}

type CameraPreset = 'hero' | 'front' | 'top';
type LightingMood = 'copper' | 'cleanroom';

const LEGACY_KEY_TO_INDEX: Record<string, number> = {
  laminar_hood: 0,
  lab_mixer: 1,
  bain_marie: 2,
  incubator_oven: 3,
  refrigerated_incubator: 4,
  class_b_autoclave: 5,
  edge_vision_node: 6,
  iiot_mesh_gateway: 7,
  slm_edge_server: 8,
  stm32_controller_pcb: 9,
  'stm32-pcb': 9,
  'triac-board': 9,
  'iot-node': 7,
  'pid-oven': 3,
};

function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.04,
    size / 2,
    size / 2,
    size * 0.49
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function computePresetPosition(
  basePos: [number, number, number],
  target: [number, number, number],
  preset: CameraPreset
): THREE.Vector3 {
  const dx = basePos[0] - target[0];
  const dy = basePos[1] - target[1];
  const dz = basePos[2] - target[2];
  const dist = Math.hypot(dx, dy, dz);

  if (preset === 'front') {
    return new THREE.Vector3(target[0], target[1] + dist * 0.14, target[2] + dist * 0.96);
  }
  if (preset === 'top') {
    return new THREE.Vector3(target[0] + dist * 0.08, target[1] + dist * 0.92, target[2] + dist * 0.42);
  }
  return new THREE.Vector3(basePos[0], basePos[1], basePos[2]);
}

const HologramViewer: React.FC<HologramViewerProps> = ({
  activeProductIndex,
  isPaused = false,
  lang = 'en',
  modelKey,
  autoRot,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [cadOverlay, setCadOverlay] = useState(false);
  const [localOrbit, setLocalOrbit] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('hero');
  const [lightingMood, setLightingMood] = useState<LightingMood>('copper');
  const [dockExpanded, setDockExpanded] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const resolvedIndex = (() => {
    if (typeof activeProductIndex === 'number' && Number.isFinite(activeProductIndex)) {
      return ((activeProductIndex % DEVICE_CATALOG.length) + DEVICE_CATALOG.length) % DEVICE_CATALOG.length;
    }
    if (modelKey && modelKey in LEGACY_KEY_TO_INDEX) {
      return LEGACY_KEY_TO_INDEX[modelKey];
    }
    return 0;
  })();

  const activeEntry = DEVICE_CATALOG[resolvedIndex] ?? DEVICE_CATALOG[0];
  const isRtl = lang === 'fa';

  // Mutable refs read inside RAF loop without tearing down WebGL context
  const stateRef = useRef({
    explodeTarget: 0,
    explodeCurrent: 0,
    cadOverlay: false,
    isPaused: false,
    localOrbit: true,
    activeIndex: resolvedIndex,
    resetRequested: false,
    lightingMood: 'copper' as LightingMood,
    cameraPreset: 'hero' as CameraPreset,
  });

  stateRef.current.explodeTarget = explodeAmount;
  stateRef.current.cadOverlay = cadOverlay;
  stateRef.current.isPaused = isPaused || autoRot === false;
  stateRef.current.localOrbit = localOrbit;
  stateRef.current.lightingMood = lightingMood;

  const sceneHandlesRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    turntable: THREE.Group;
    mats: DeviceMaterialLibrary;
    currentDevice: BuiltDevice | null;
    cadGroup: THREE.Group | null;
    desiredCamPos: THREE.Vector3;
    desiredTarget: THREE.Vector3;
    cameraTransitioning: boolean;
    swapDevice: (idx: number) => void;
    applyCameraPreset: (preset: CameraPreset) => void;
    applyLightingMood: (mood: LightingMood) => void;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    // Detect software GL fallback (SwiftShader / llvmpipe) to scale shading cost gracefully
    const gl = renderer.getContext();
    let isSoftwareGl = false;
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
        : String(gl.getParameter(gl.RENDERER) || '');
      isSoftwareGl = /swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr);
    } catch {
      isSoftwareGl = false;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 280);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = isSoftwareGl ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Procedural studio IBL reflections (RoomEnvironment -> PMREM)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.85;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 60);
    const initial = DEVICE_CATALOG[stateRef.current.activeIndex] ?? DEVICE_CATALOG[0];
    camera.position.set(...initial.cameraPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 1.55;
    controls.maxDistance = 8.2;
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(...initial.cameraTarget);
    controls.update();

    const maxAnisotropy = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mats = createDeviceMaterialLibrary(isSoftwareGl, maxAnisotropy);

    // Core 3-Point + Hemisphere Studio Rig (always active)
    const hemiLight = new THREE.HemisphereLight(0xf6f8fc, 0x16141a, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1e2, 2.35);
    keyLight.position.set(4.5, 6.8, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(isSoftwareGl ? 512 : 1024, isSoftwareGl ? 512 : 1024);
    keyLight.shadow.camera.near = 1.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -2.6;
    keyLight.shadow.camera.right = 2.6;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -2.6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xaec8ff, 0.88);
    fillLight.position.set(-4.6, 3.2, 2.6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xff7f41, 1.55);
    rimLight.position.set(-2.4, 3.8, -4.4);
    scene.add(rimLight);

    // Real Studio Softboxes via RectAreaLight (hardware GPU only per Three.js perf budget)
    let keySoftbox: THREE.RectAreaLight | null = null;
    let overheadStrip: THREE.RectAreaLight | null = null;
    let rimSoftbox: THREE.RectAreaLight | null = null;

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();

      keySoftbox = new THREE.RectAreaLight(0xffefe0, 2.8, 3.2, 2.0);
      keySoftbox.position.set(3.4, 2.9, 3.4);
      keySoftbox.lookAt(0, 0.7, 0);
      scene.add(keySoftbox);

      overheadStrip = new THREE.RectAreaLight(0xeef5ff, 2.4, 4.2, 1.1);
      overheadStrip.position.set(0, 4.6, 0.2);
      overheadStrip.lookAt(0, 0.6, 0);
      scene.add(overheadStrip);

      rimSoftbox = new THREE.RectAreaLight(0xff7f41, 3.1, 2.8, 1.8);
      rimSoftbox.position.set(-3.1, 2.2, -3.2);
      rimSoftbox.lookAt(0, 0.7, 0);
      scene.add(rimSoftbox);
    }

    // Grounded Architectural Turntable Stage & Contact Shadow
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const shadowGeo = new THREE.PlaneGeometry(5.8, 5.8);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.42 });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.001;
    shadowPlane.receiveShadow = true;
    stageGroup.add(shadowPlane);

    const contactTex = makeContactShadowTexture();
    const contactGeo = new THREE.PlaneGeometry(2.85, 2.85);
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const contactDisc = new THREE.Mesh(contactGeo, contactMat);
    contactDisc.rotation.x = -Math.PI / 2;
    contactDisc.position.y = -0.002;
    stageGroup.add(contactDisc);

    // Machined Dark Basalt Turntable Plinth with Radial Calibration Deck & Copper Bevel Ring
    const plinthGeo = new THREE.CylinderGeometry(1.54, 1.62, 0.055, 64);
    const plinthMesh = new THREE.Mesh(plinthGeo, [
      mats.chassisObsidian,
      mats.turntableDeck,
      mats.chassisObsidian,
    ]);
    plinthMesh.position.y = -0.0315;
    plinthMesh.receiveShadow = true;
    stageGroup.add(plinthMesh);

    const plinthRingGeo = new THREE.TorusGeometry(1.545, 0.011, 10, 64);
    const plinthRing = new THREE.Mesh(plinthRingGeo, mats.copperAccent);
    plinthRing.rotation.x = Math.PI / 2;
    plinthRing.position.y = -0.006;
    stageGroup.add(plinthRing);

    const turntable = new THREE.Group();
    scene.add(turntable);

    const desiredCamPos = new THREE.Vector3(...initial.cameraPos);
    const desiredTarget = new THREE.Vector3(...initial.cameraTarget);

    let userDragging = false;
    const onControlStart = () => {
      userDragging = true;
      if (sceneHandlesRef.current) {
        sceneHandlesRef.current.cameraTransitioning = false;
      }
    };
    const onControlEnd = () => {
      userDragging = false;
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('end', onControlEnd);

    const MAX_CACHED_DEVICES = 4;
    const deviceCache = new Map<number, { device: BuiltDevice; cad: THREE.Group | null }>();

    const disposeCadGroup = (cad: THREE.Group | null) => {
      if (!cad) return;
      cad.traverse((obj) => {
        if (obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
        }
      });
      cad.parent?.remove(cad);
    };

    const disposeDevice = (dev: BuiltDevice | null) => {
      if (!dev) return;
      dev.group.parent?.remove(dev.group);
      dev.group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      dev.disposables.forEach((g) => g.dispose());
    };

    const buildCadOverlayFor = (rootGroup: THREE.Group): THREE.Group => {
      const cad = new THREE.Group();
      rootGroup.updateWorldMatrix(true, true);
      const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
      const localMat = new THREE.Matrix4();

      rootGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !(obj instanceof THREE.InstancedMesh) && obj.geometry) {
          if (obj.material === mats.glassClear || obj.material === mats.displayGlass) return;
          const edges = new THREE.EdgesGeometry(obj.geometry, 26);
          const line = new THREE.LineSegments(edges, mats.cadEdgeMat);
          localMat.multiplyMatrices(invRoot, obj.matrixWorld);
          line.applyMatrix4(localMat);
          cad.add(line);
        }
      });
      cad.visible = stateRef.current.cadOverlay;
      return cad;
    };

    const ensureCadForCurrent = () => {
      const handles = sceneHandlesRef.current;
      if (!handles || !handles.currentDevice || !stateRef.current.cadOverlay) return;
      if (handles.cadGroup) {
        handles.cadGroup.visible = true;
        return;
      }
      const cached = deviceCache.get(stateRef.current.activeIndex);
      if (cached?.cad) {
        handles.cadGroup = cached.cad;
        cached.cad.visible = true;
        if (cached.cad.parent !== turntable) turntable.add(cached.cad);
        return;
      }
      const cad = buildCadOverlayFor(handles.currentDevice.group);
      turntable.add(cad);
      handles.cadGroup = cad;
      if (cached) cached.cad = cad;
    };

    const applyLightingMood = (mood: LightingMood) => {
      if (mood === 'cleanroom') {
        hemiLight.color.setHex(0xffffff);
        hemiLight.groundColor.setHex(0x252832);
        hemiLight.intensity = 0.92;
        keyLight.color.setHex(0xffffff);
        keyLight.intensity = 2.45;
        fillLight.color.setHex(0xd6e8ff);
        fillLight.intensity = 1.1;
        rimLight.color.setHex(0x9ad1ff);
        rimLight.intensity = 1.25;
        renderer.toneMappingExposure = 1.24;
        if (keySoftbox) {
          keySoftbox.color.setHex(0xffffff);
          keySoftbox.intensity = 3.0;
        }
        if (rimSoftbox) {
          rimSoftbox.color.setHex(0x9ad1ff);
          rimSoftbox.intensity = 2.2;
        }
      } else {
        hemiLight.color.setHex(0xf6f8fc);
        hemiLight.groundColor.setHex(0x16141a);
        hemiLight.intensity = 0.72;
        keyLight.color.setHex(0xfff1e2);
        keyLight.intensity = 2.35;
        fillLight.color.setHex(0xaec8ff);
        fillLight.intensity = 0.88;
        rimLight.color.setHex(0xff7f41);
        rimLight.intensity = 1.55;
        renderer.toneMappingExposure = 1.18;
        if (keySoftbox) {
          keySoftbox.color.setHex(0xffefe0);
          keySoftbox.intensity = 2.8;
        }
        if (rimSoftbox) {
          rimSoftbox.color.setHex(0xff7f41);
          rimSoftbox.intensity = 3.1;
        }
      }
    };

    const applyCameraPreset = (preset: CameraPreset) => {
      const entry = DEVICE_CATALOG[stateRef.current.activeIndex] ?? DEVICE_CATALOG[0];
      const nextPos = computePresetPosition(entry.cameraPos, entry.cameraTarget, preset);
      desiredCamPos.copy(nextPos);
      desiredTarget.set(...entry.cameraTarget);
      if (sceneHandlesRef.current) {
        sceneHandlesRef.current.cameraTransitioning = true;
      }
    };

    const swapDevice = (idx: number) => {
      const handles = sceneHandlesRef.current;
      if (!handles) return;

      // Detach active device/CAD without destroying if cached
      if (handles.cadGroup) {
        handles.cadGroup.parent?.remove(handles.cadGroup);
        handles.cadGroup = null;
      }
      if (handles.currentDevice) {
        handles.currentDevice.group.parent?.remove(handles.currentDevice.group);
        handles.currentDevice = null;
      }

      let cached = deviceCache.get(idx);
      if (cached) {
        // Refresh LRU position
        deviceCache.delete(idx);
        deviceCache.set(idx, cached);
      } else {
        // Evict oldest device when cache exceeds budget
        if (deviceCache.size >= MAX_CACHED_DEVICES) {
          const oldestKey = deviceCache.keys().next().value;
          if (oldestKey !== undefined) {
            const oldest = deviceCache.get(oldestKey);
            deviceCache.delete(oldestKey);
            if (oldest) {
              disposeCadGroup(oldest.cad);
              disposeDevice(oldest.device);
            }
          }
        }
        const built = buildIndustrialDevice(idx, mats);
        cached = { device: built, cad: null };
        deviceCache.set(idx, cached);
      }

      // Reset any exploded part offsets cleanly on swap
      for (const part of cached.device.explodeParts) {
        part.obj.position.copy(part.restPos);
      }

      turntable.add(cached.device.group);
      handles.currentDevice = cached.device;

      if (cached.cad) {
        cached.cad.visible = stateRef.current.cadOverlay;
        turntable.add(cached.cad);
        handles.cadGroup = cached.cad;
      } else if (stateRef.current.cadOverlay) {
        ensureCadForCurrent();
      }

      const entry = DEVICE_CATALOG[idx] ?? DEVICE_CATALOG[0];
      const targetPos = computePresetPosition(
        entry.cameraPos,
        entry.cameraTarget,
        stateRef.current.cameraPreset
      );
      desiredCamPos.copy(targetPos);
      desiredTarget.set(...entry.cameraTarget);
      handles.cameraTransitioning = true;
      stateRef.current.explodeCurrent = 0;
    };

    sceneHandlesRef.current = {
      scene,
      renderer,
      camera,
      controls,
      turntable,
      mats,
      currentDevice: null,
      cadGroup: null,
      desiredCamPos,
      desiredTarget,
      cameraTransitioning: false,
      swapDevice,
      applyCameraPreset,
      applyLightingMood,
    };

    swapDevice(stateRef.current.activeIndex);
    applyLightingMood(stateRef.current.lightingMood);

    // Pre-warm PBR shader pipelines once on hardware GPU to eliminate first-interaction hitch
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ResizeObserver for crisp responsive viewport updates
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.round(entry.contentRect.width), 200);
        const h = Math.max(Math.round(entry.contentRect.height), 200);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    ro.observe(container);

    // Zero-wakeup RAF lifecycle: halt scheduling completely when off-screen, hidden, or context lost
    let isVisible = true;
    let tabHidden = document.hidden;
    let contextLost = false;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const afterDraw = (cb: () => void) => {
      if (isSoftwareGl && typeof gl.finish === 'function') {
        gl.finish();
        setTimeout(cb, 0);
      } else {
        cb();
      }
    };

    const startLoop = () => {
      if (rafId === 0 && isVisible && !tabHidden && !contextLost) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) startLoop();
        else stopLoop();
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    const onVisibilityChange = () => {
      tabHidden = document.hidden;
      if (tabHidden) stopLoop();
      else startLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      stopLoop();
    };
    const onContextRestored = () => {
      contextLost = false;
      deviceCache.clear();
      swapDevice(stateRef.current.activeIndex);
      startLoop();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const tick = (now: number) => {
      rafId = 0;
      if (!isVisible || tabHidden || contextLost) {
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      const handles = sceneHandlesRef.current;
      const st = stateRef.current;

      if (handles) {
        if (st.cadOverlay && !handles.cadGroup) {
          ensureCadForCurrent();
        } else if (handles.cadGroup) {
          handles.cadGroup.visible = st.cadOverlay;
        }

        // Smooth camera damping for device switches & preset views
        if (handles.cameraTransitioning && !userDragging) {
          const damp = 1 - Math.exp(-5.5 * dt);
          camera.position.lerp(handles.desiredCamPos, damp);
          controls.target.lerp(handles.desiredTarget, damp);
          if (
            camera.position.distanceTo(handles.desiredCamPos) < 0.014 &&
            controls.target.distanceTo(handles.desiredTarget) < 0.014
          ) {
            handles.cameraTransitioning = false;
          }
        }

        // Smooth continuous exploded-assembly interpolation (skip loop when settled)
        const expDelta = st.explodeTarget - st.explodeCurrent;
        if (Math.abs(expDelta) > 0.0005 && handles.currentDevice) {
          const expDamp = 1 - Math.exp(-6.5 * dt);
          st.explodeCurrent += expDelta * expDamp;
          for (const part of handles.currentDevice.explodeParts) {
            part.obj.position.set(
              part.restPos.x + part.explodeOffset.x * st.explodeCurrent,
              part.restPos.y + part.explodeOffset.y * st.explodeCurrent,
              part.restPos.z + part.explodeOffset.z * st.explodeCurrent
            );
          }
        }

        if (handles.currentDevice) {
          // Mechanical sub-assembly kinematics (blowers, orbital deck, autoclave spider wheel)
          for (const anim of handles.currentDevice.animatedParts) {
            if (anim.kind === 'spinY') {
              anim.obj.rotation.y += anim.speed * dt;
            } else if (anim.kind === 'spinZ') {
              anim.obj.rotation.z += anim.speed * dt;
            } else if (anim.kind === 'spinX') {
              anim.obj.rotation.x += anim.speed * dt;
            } else if (anim.kind === 'orbit' && anim.basePos && anim.radius) {
              anim.obj.position.x = anim.basePos.x + Math.cos(elapsed * anim.speed) * anim.radius;
              anim.obj.position.z = anim.basePos.z + Math.sin(elapsed * anim.speed) * anim.radius;
            }
          }
        }

        // Slow, dignified studio turntable auto-orbit
        if (st.localOrbit && !st.isPaused && !userDragging) {
          turntable.rotation.y += 0.24 * dt;
          plinthMesh.rotation.y = turntable.rotation.y;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      afterDraw(() => {
        if (isVisible && !tabHidden && !contextLost) {
          rafId = requestAnimationFrame(tick);
        }
      });
    };

    startLoop();

    return () => {
      stopLoop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('end', onControlEnd);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (const cached of deviceCache.values()) {
        disposeCadGroup(cached.cad);
        disposeDevice(cached.device);
      }
      deviceCache.clear();
      sceneHandlesRef.current = null;

      shadowGeo.dispose();
      shadowMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      contactTex.dispose();
      plinthGeo.dispose();
      plinthRingGeo.dispose();
      envTarget.dispose();
      mats.dispose();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // Swap 3D hardware model seamlessly when active device changes
  useEffect(() => {
    stateRef.current.activeIndex = resolvedIndex;
    stateRef.current.cameraPreset = 'hero';
    setCameraPreset('hero');
    setExplodeAmount(0);
    if (sceneHandlesRef.current) {
      sceneHandlesRef.current.swapDevice(resolvedIndex);
    }
  }, [resolvedIndex]);

  // Apply lighting mood changes without recreating scene
  useEffect(() => {
    if (sceneHandlesRef.current) {
      sceneHandlesRef.current.applyLightingMood(lightingMood);
    }
  }, [lightingMood]);

  const handlePresetClick = (preset: CameraPreset) => {
    setCameraPreset(preset);
    stateRef.current.cameraPreset = preset;
    sceneHandlesRef.current?.applyCameraPreset(preset);
  };

  const handleResetView = () => {
    setExplodeAmount(0);
    setCadOverlay(false);
    setCameraPreset('hero');
    stateRef.current.cameraPreset = 'hero';
    if (sceneHandlesRef.current) {
      sceneHandlesRef.current.turntable.rotation.y = 0;
      sceneHandlesRef.current.applyCameraPreset('hero');
    }
  };

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#0d0d11] text-center p-6">
        <span className="font-mono text-xs text-[#ff7f41] mb-2">{activeEntry.code}</span>
        <span className="text-sm font-semibold text-[#f8f8fa] mb-1">
          {isRtl ? activeEntry.nameFa : activeEntry.nameEn}
        </span>
        <span className="font-mono text-[11px] text-[#7e7b86]">{activeEntry.specTag}</span>
      </div>
    );
  }

  const isExploded = explodeAmount > 0.05;

  return (
    <div className="relative w-full h-full select-none overflow-hidden">
      {/* WebGL Canvas Mount */}
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label={isRtl ? activeEntry.nameFa : activeEntry.nameEn}
      />

      {/* Minimal Top-Start Technical Spec Caption (Zero Duplicate Title) */}
      <div className="pointer-events-none absolute top-3 start-3.5 z-10">
        <span className="inline-block font-mono text-[10px] text-[#9e9aa6] bg-[#0b0b0f]/82 border border-white/10 px-2 py-0.5 rounded-xs">
          {activeEntry.specTag}
        </span>
      </div>

      {/* Single Compact Studio Control Dock (Zero backdrop-filter over WebGL, Zero Pulsing Dots) */}
      <div className="absolute bottom-2.5 inset-x-2.5 z-10 flex items-end justify-center pointer-events-none">
        {dockExpanded ? (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 px-2 py-1.5 rounded-sm bg-[#0b0b0f]/92 border border-white/12 shadow-[0_8px_24px_rgba(0,0,0,0.55)]">
            {/* Explode Toggle + Smooth Continuous Scrub Slider */}
            <div className="inline-flex items-center gap-1.5 pe-1.5 border-e border-white/10">
              <button
                type="button"
                onClick={() => setExplodeAmount((v) => (v > 0.05 ? 0 : 1))}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-xs text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                  isExploded
                    ? 'bg-[#c1552c] text-[#f8f8fa]'
                    : 'text-[#c9c6cf] hover:text-[#f8f8fa] hover:bg-white/8'
                }`}
                title={isRtl ? 'نمای انفجاری مکانیزم داخلی' : 'Toggle exploded internal view'}
              >
                <Layers className="w-3 h-3 shrink-0" />
                <span>{isRtl ? 'انفجاری' : 'Explode'}</span>
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(explodeAmount * 100)}
                onChange={(e) => setExplodeAmount(Number(e.target.value) / 100)}
                aria-label={isRtl ? 'میزان نمای انفجاری' : 'Explode separation amount'}
                className="w-14 sm:w-16 h-1 accent-[#ff7f41] cursor-pointer"
              />
              <span className="font-mono text-[9px] text-[#9e9aa6] tabular-nums w-7 text-end">
                {Math.round(explodeAmount * 100)}%
              </span>
            </div>

            {/* Camera Framing Presets */}
            <div className="inline-flex items-center gap-0.5 pe-1.5 border-e border-white/10">
              {(
                [
                  { id: 'hero', labelEn: '3/4', labelFa: '۳/۴' },
                  { id: 'front', labelEn: 'Front', labelFa: 'جلو' },
                  { id: 'top', labelEn: 'Top', labelFa: 'بالا' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetClick(preset.id)}
                  className={`px-1.5 py-1 rounded-xs text-[10px] font-mono transition-colors cursor-pointer ${
                    cameraPreset === preset.id
                      ? 'bg-white/14 text-[#f8f8fa]'
                      : 'text-[#9e9aa6] hover:text-[#f8f8fa] hover:bg-white/8'
                  }`}
                >
                  {isRtl ? preset.labelFa : preset.labelEn}
                </button>
              ))}
            </div>

            {/* CAD Edge Overlay */}
            <button
              type="button"
              onClick={() => setCadOverlay((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-xs text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                cadOverlay
                  ? 'bg-[#c1552c] text-[#f8f8fa]'
                  : 'text-[#c9c6cf] hover:text-[#f8f8fa] hover:bg-white/8'
              }`}
              title={isRtl ? 'خطوط مهندسی CAD' : 'Toggle CAD edge wireframe'}
            >
              <Grid className="w-3 h-3 shrink-0" />
              <span>CAD</span>
            </button>

            {/* Studio Lighting Mood Switcher */}
            <button
              type="button"
              onClick={() => setLightingMood((m) => (m === 'copper' ? 'cleanroom' : 'copper'))}
              className="inline-flex items-center gap-1 px-1.5 py-1 rounded-xs text-[10px] font-mono text-[#c9c6cf] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
              title={
                lightingMood === 'copper'
                  ? isRtl
                    ? 'تغییر نور به اتاق تمیز'
                    : 'Switch to Cleanroom lighting'
                  : isRtl
                  ? 'تغییر نور به استودیو مس'
                  : 'Switch to Copper Studio lighting'
              }
            >
              {lightingMood === 'copper' ? (
                <Sun className="w-3 h-3 text-[#ff7f41]" />
              ) : (
                <Moon className="w-3 h-3 text-[#9ad1ff]" />
              )}
            </button>

            {/* Orbit Play/Pause */}
            <button
              type="button"
              onClick={() => setLocalOrbit((v) => !v)}
              className="p-1 rounded-xs text-[#c9c6cf] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
              title={localOrbit ? (isRtl ? 'توقف چرخش' : 'Pause orbit') : isRtl ? 'چرخش خودکار' : 'Auto orbit'}
              aria-label={localOrbit ? 'Pause orbit' : 'Resume orbit'}
            >
              {localOrbit ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 text-[#ff7f41]" />}
            </button>

            {/* Reset View */}
            <button
              type="button"
              onClick={handleResetView}
              className="p-1 rounded-xs text-[#c9c6cf] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
              title={isRtl ? 'بازنشانی زاویه دوربین' : 'Reset camera view'}
              aria-label="Reset camera view"
            >
              <RotateCcw className="w-3 h-3" />
            </button>

            {/* Collapse Dock */}
            <button
              type="button"
              onClick={() => setDockExpanded(false)}
              className="p-1 rounded-xs text-[#7e7b86] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
              title={isRtl ? 'مخفی‌کردن کنترل‌ها' : 'Hide controls'}
              aria-label="Collapse 3D controls"
            >
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDockExpanded(true)}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs bg-[#0b0b0f]/90 border border-white/12 text-[10px] font-mono text-[#c9c6cf] hover:text-[#f8f8fa] transition-colors cursor-pointer"
          >
            <ChevronUp className="w-3 h-3 text-[#ff7f41]" />
            <span>{isRtl ? 'کنترل‌های سه‌بعدی' : '3D Studio Controls'}</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default HologramViewer;
