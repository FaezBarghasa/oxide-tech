import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Layers, Grid3X3, RotateCcw, Orbit } from 'lucide-react';
import {
  createDeviceMaterials,
  detectSoftwareGl,
  DeviceMaterialLibrary,
} from '../lib/three/deviceMaterials';
import {
  buildIndustrialDevice,
  BuiltDevice,
  DEVICE_CATALOG,
} from '../lib/three/deviceBuilders';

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

const LEGACY_MODEL_KEY_MAP: Record<string, number> = {
  'bain-marie': 2,
  mixer: 1,
  'blue-pill': 9,
};

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const HologramViewer: React.FC<HologramViewerProps> = ({
  activeProductIndex,
  isPaused = false,
  lang = 'en',
  modelKey,
  autoRot,
}) => {
  const isRtl = lang === 'fa';
  const resolvedIndex = (() => {
    if (typeof activeProductIndex === 'number') return activeProductIndex;
    if (modelKey) {
      if (modelKey in LEGACY_MODEL_KEY_MAP) return LEGACY_MODEL_KEY_MAP[modelKey];
      const byCatalogKey = DEVICE_CATALOG.findIndex((d) => d.key === modelKey);
      if (byCatalogKey >= 0) return byCatalogKey;
    }
    return 0;
  })();
  const effectivePaused = isPaused || autoRot === false;
  const safeIndex =
    ((resolvedIndex % DEVICE_CATALOG.length) + DEVICE_CATALOG.length) %
    DEVICE_CATALOG.length;
  const activeMeta = DEVICE_CATALOG[safeIndex];

  const mountRef = useRef<HTMLDivElement>(null);
  const [isExploded, setIsExploded] = useState(false);
  const [isWireframe, setIsWireframe] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Refs synced into the Three.js render loop without recreating the WebGL context
  const stateRef = useRef({
    activeIndex: safeIndex,
    isPaused: effectivePaused,
    isExploded: false,
    isWireframe: false,
    autoOrbit: true,
    explodeFactor: 0,
    resetRequested: false,
  });

  useEffect(() => {
    stateRef.current.isPaused = effectivePaused;
  }, [effectivePaused]);

  useEffect(() => {
    stateRef.current.isExploded = isExploded;
  }, [isExploded]);

  useEffect(() => {
    stateRef.current.isWireframe = isWireframe;
  }, [isWireframe]);

  useEffect(() => {
    stateRef.current.autoOrbit = autoOrbit;
  }, [autoOrbit]);

  const swapDeviceRef = useRef<((idx: number) => void) | null>(null);

  useEffect(() => {
    stateRef.current.activeIndex = safeIndex;
    stateRef.current.explodeFactor = 0;
    setIsExploded(false);
    if (swapDeviceRef.current) {
      swapDeviceRef.current(safeIndex);
    }
  }, [safeIndex]);

  const handleResetView = useCallback(() => {
    stateRef.current.resetRequested = true;
    setIsExploded(false);
    stateRef.current.isExploded = false;
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.outline = 'none';
    container.appendChild(canvas);

    const scene = new THREE.Scene();

    // Studio RoomEnvironment IBL reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
    const initialMeta = DEVICE_CATALOG[stateRef.current.activeIndex];
    camera.position.set(...initialMeta.cameraPos);

    const controls = new OrbitControls(camera, canvas);
    controls.target.set(...initialMeta.cameraTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 1.5;
    controls.maxDistance = 6.4;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minPolarAngle = 0.18;
    controls.autoRotate = false;
    controls.update();

    // Studio 3-point lighting (identical on GPU and software GL)
    const hemi = new THREE.HemisphereLight(0xb8c9e0, 0x16161d, 0.68);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.25);
    keyLight.position.set(4.2, 6.2, 4.4);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 18;
      const d = 2.8;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    // Signature Oxide-Tech warm copper rim light from rear-left
    const rimLight = new THREE.DirectionalLight(0xff8442, 1.15);
    rimLight.position.set(-4.5, 3.2, -3.8);
    scene.add(rimLight);

    // Subtle cool fill from front-left
    const fillLight = new THREE.DirectionalLight(0x8bb6e8, 0.55);
    fillLight.position.set(-3.4, 2.0, 3.5);
    scene.add(fillLight);

    // Grounded contact shadow disc + subtle architectural turntable ring at y = 0
    const shadowTex = makeContactShadowTexture();
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const contactGeo = new THREE.PlaneGeometry(3.5, 3.5);
    const contactDisc = new THREE.Mesh(contactGeo, contactMat);
    contactDisc.rotation.x = -Math.PI / 2;
    contactDisc.position.y = -0.002;
    scene.add(contactDisc);

    // Subtle shadow-receiving floor plane (only visible via real shadows on GPU)
    const shadowFloorGeo = new THREE.PlaneGeometry(6, 6);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.26 });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = -0.001;
    shadowFloor.receiveShadow = !isSoftwareGl;
    scene.add(shadowFloor);

    // Precision architectural turntable rings
    const ringOuterGeo = new THREE.RingGeometry(1.42, 1.435, 72);
    const ringInnerGeo = new THREE.RingGeometry(1.06, 1.07, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff7f41,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringOuter = new THREE.Mesh(ringOuterGeo, ringMat);
    ringOuter.rotation.x = -Math.PI / 2;
    ringOuter.position.y = 0.001;
    scene.add(ringOuter);

    const ringInner = new THREE.Mesh(ringInnerGeo, ringMat);
    ringInner.rotation.x = -Math.PI / 2;
    ringInner.position.y = 0.001;
    scene.add(ringInner);

    // Shared PBR Material Library
    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    const mats: DeviceMaterialLibrary = createDeviceMaterials(
      isSoftwareGl,
      maxAnisotropy
    );

    // Active device turntable container
    const turntable = new THREE.Group();
    scene.add(turntable);

    let currentDevice: BuiltDevice | null = null;
    let appliedWireframe = false;
    let entryScale = 1;

    const applyWireframeMode = (device: BuiltDevice, wire: boolean) => {
      device.group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (!mesh.userData.origMat) {
            mesh.userData.origMat = mesh.material;
          }
          mesh.material = wire ? mats.wireframeOverlay : mesh.userData.origMat;
        }
      });
      appliedWireframe = wire;
    };

    const disposeCurrentDevice = () => {
      if (!currentDevice) return;
      turntable.remove(currentDevice.group);
      currentDevice.disposables.forEach((g) => g.dispose());
      currentDevice = null;
    };

    const desiredCamPos = new THREE.Vector3(...initialMeta.cameraPos);
    const desiredCamTarget = new THREE.Vector3(...initialMeta.cameraTarget);
    let camLerpActive = false;

    const loadDevice = (idx: number) => {
      disposeCurrentDevice();
      const built = buildIndustrialDevice(idx, mats);
      currentDevice = built;
      turntable.add(built.group);
      turntable.rotation.y = -0.35;
      entryScale = 0.9;
      turntable.scale.setScalar(entryScale);
      if (stateRef.current.isWireframe) {
        applyWireframeMode(built, true);
      } else {
        appliedWireframe = false;
      }

      const meta = DEVICE_CATALOG[idx];
      desiredCamPos.set(...meta.cameraPos);
      desiredCamTarget.set(...meta.cameraTarget);
      camLerpActive = true;
    };

    swapDeviceRef.current = loadDevice;
    loadDevice(stateRef.current.activeIndex);

    // Stop camera auto-transition as soon as the user drags or zooms
    const onControlStart = () => {
      camLerpActive = false;
    };
    controls.addEventListener('start', onControlStart);

    // Context loss handling
    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);
    canvas.addEventListener('webglcontextrestored', onContextRestored, false);

    // rAF-guarded ResizeObserver (zero synchronous layout loop)
    let lastW = 0;
    let lastH = 0;
    let resizeRaf = 0;

    const applySize = () => {
      resizeRaf = 0;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 4 || h < 4) return;
      if (Math.abs(w - lastW) < 0.5 && Math.abs(h - lastH) < 0.5) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    applySize();

    const ro = new ResizeObserver(() => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(applySize);
    });
    ro.observe(container);

    // Software-GL GPU completion pacing + offscreen/background tab auto-pause (0% idle GPU)
    const gl = renderer.getContext();
    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let isInViewport = true;
    let isTabVisible = typeof document === 'undefined' ? true : !document.hidden;

    const resumeLoopIfNeeded = () => {
      if (disposed || !isInViewport || !isTabVisible) return;
      if (!rafId && !timerId) {
        prevTime = performance.now();
        rafId = requestAnimationFrame(animate);
      }
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const visible = Boolean(entries[0]?.isIntersecting);
              isInViewport = visible;
              if (visible) resumeLoopIfNeeded();
            },
            { threshold: 0.01 }
          )
        : null;
    io?.observe(container);

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible) resumeLoopIfNeeded();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const afterDraw = (next: () => void) => {
      if (disposed) return;
      if (!isInViewport || !isTabVisible) {
        rafId = 0;
        timerId = 0;
        return;
      }
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(next);
        return;
      }
      const gl2 = gl as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl2.deleteSync(sync);
            return;
          }
          if (
            !sync ||
            gl2.getSyncParameter(sync, gl2.SYNC_STATUS) === gl2.SIGNALED
          ) {
            if (sync) gl2.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!disposed) rafId = requestAnimationFrame(next);
            }, 80);
          } else {
            timerId = window.setTimeout(poll, 32);
          }
        };
        timerId = window.setTimeout(poll, 32);
      } else {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(next);
        }, 90);
      }
    };

    // Reusable scratch vectors (zero per-frame GC)
    const tmpVec = new THREE.Vector3();
    let prevTime = performance.now();
    let elapsed = 0;

    const animate = () => {
      rafId = 0;
      timerId = 0;
      if (disposed || !isInViewport || !isTabVisible) return;
      const now = performance.now();
      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;
      elapsed += dt;

      if (!contextLost && currentDevice) {
        const st = stateRef.current;

        // Wireframe material toggle
        if (st.isWireframe !== appliedWireframe) {
          applyWireframeMode(currentDevice, st.isWireframe);
        }

        // Reset camera request
        if (st.resetRequested) {
          st.resetRequested = false;
          const meta = DEVICE_CATALOG[st.activeIndex];
          desiredCamPos.set(...meta.cameraPos);
          desiredCamTarget.set(...meta.cameraTarget);
          camLerpActive = true;
        }

        // Smooth camera framing transition
        if (camLerpActive) {
          const factor = 1 - Math.exp(-6.5 * dt);
          camera.position.lerp(desiredCamPos, factor);
          controls.target.lerp(desiredCamTarget, factor);
          if (
            camera.position.distanceTo(desiredCamPos) < 0.015 &&
            controls.target.distanceTo(desiredCamTarget) < 0.015
          ) {
            camera.position.copy(desiredCamPos);
            controls.target.copy(desiredCamTarget);
            camLerpActive = false;
          }
        }

        // Smooth entry scale-in on model change
        if (entryScale < 0.999) {
          entryScale = THREE.MathUtils.damp(entryScale, 1, 9, dt);
          turntable.scale.setScalar(entryScale);
        }

        // Smooth exploded assembly transition
        const targetExplode = st.isExploded ? 1 : 0;
        if (Math.abs(st.explodeFactor - targetExplode) > 0.0005) {
          st.explodeFactor = THREE.MathUtils.damp(
            st.explodeFactor,
            targetExplode,
            6.5,
            dt
          );
          for (let i = 0; i < currentDevice.explodeParts.length; i++) {
            const part = currentDevice.explodeParts[i];
            tmpVec
              .copy(part.explodeOffset)
              .multiplyScalar(st.explodeFactor)
              .add(part.basePos);
            part.obj.position.copy(tmpVec);
          }
        }

        // Continuous mechanical animations (fans, handwheel, orbital shaker deck)
        for (let i = 0; i < currentDevice.animatedParts.length; i++) {
          const anim = currentDevice.animatedParts[i];
          if (anim.kind === 'spinZ') {
            anim.obj.rotation.z += anim.speed * dt;
          } else if (anim.kind === 'spinY') {
            anim.obj.rotation.y += anim.speed * dt;
          } else if (anim.kind === 'orbitPlatform' && anim.basePos) {
            const r = anim.radius ?? 0.03;
            const t = elapsed * anim.speed;
            anim.obj.position.x = anim.basePos.x + Math.cos(t) * r;
            anim.obj.position.z = anim.basePos.z + Math.sin(t) * r;
          }
        }

        // Gentle studio turntable orbit when autoOrbit is active and not hovered
        if (st.autoOrbit && !st.isPaused) {
          turntable.rotation.y += 0.28 * dt;
        }

        controls.update();
        renderer.render(scene, camera);
      }

      afterDraw(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      swapDeviceRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      ro.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      controls.removeEventListener('start', onControlStart);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      disposeCurrentDevice();
      mats.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      shadowTex.dispose();
      shadowFloorGeo.dispose();
      shadowFloorMat.dispose();
      ringOuterGeo.dispose();
      ringInnerGeo.dispose();
      ringMat.dispose();
      envTarget.dispose();
      pmrem.dispose();
      controls.dispose();
      renderer.dispose();

      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden select-none bg-[#0d0d11]">
      {/* Isolated WebGL Mount Point (Zero React children inside) */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {webglUnavailable && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-[#9e9aa6]">
          {isRtl
            ? 'نمایشگر WebGL در این مرورگر در دسترس نیست.'
            : 'WebGL 3D hardware stage is unavailable in this browser.'}
        </div>
      )}

      {/* Unboxed Quiet Architectural Spec Caption (Top-Start, Zero Backdrop-Blur) */}
      <div className="pointer-events-none absolute top-3 inset-x-3 flex items-start justify-between gap-2 z-10">
        <div className="min-w-0">
          <div className="text-[11px] font-mono text-[#ff7f41] leading-none mb-1">
            {activeMeta.code} / {String(DEVICE_CATALOG.length).padStart(2, '0')}
          </div>
          <div className="text-xs sm:text-[13px] font-semibold text-[#f4f4f6] truncate">
            {isRtl ? activeMeta.nameFa : activeMeta.nameEn}
          </div>
          <div className="text-[10px] font-mono text-[#8b8894] truncate mt-0.5">
            {activeMeta.specTag}
          </div>
        </div>
      </div>

      {/* Consolidated Interactive CAD Studio Controls (Bottom Bar, Solid Surface, Zero Blur) */}
      <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between gap-2 z-10 pointer-events-none">
        <span className="hidden sm:inline text-[10px] font-mono text-[#76737e]">
          {isRtl ? 'بکشید برای چرخش · اسکرول برای بزرگنمایی' : 'Drag to orbit · Scroll to zoom'}
        </span>

        <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-xs bg-[#09090b]/92 border border-white/12 ms-auto">
          <button
            type="button"
            onClick={() => setIsExploded((v) => !v)}
            title={isRtl ? 'نمای منفجر مونتاژ' : 'Exploded Assembly View'}
            className={`px-2 py-1 rounded-xs text-[10px] font-mono inline-flex items-center gap-1 transition-colors cursor-pointer ${
              isExploded
                ? 'bg-[#c1552c] text-[#f8f8fa]'
                : 'text-[#b8b5be] hover:text-[#f8f8fa] hover:bg-white/8'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>{isRtl ? 'منفجر' : 'Explode'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsWireframe((v) => !v)}
            title={isRtl ? 'نمای مش CAD' : 'Toggle CAD Wireframe'}
            className={`px-2 py-1 rounded-xs text-[10px] font-mono inline-flex items-center gap-1 transition-colors cursor-pointer ${
              isWireframe
                ? 'bg-[#c1552c] text-[#f8f8fa]'
                : 'text-[#b8b5be] hover:text-[#f8f8fa] hover:bg-white/8'
            }`}
          >
            <Grid3X3 className="w-3 h-3" />
            <span>{isWireframe ? 'CAD' : 'PBR'}</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoOrbit((v) => !v)}
            title={isRtl ? 'چرخش خودکار' : 'Auto-Orbit'}
            className={`p-1 rounded-xs text-[10px] transition-colors cursor-pointer ${
              autoOrbit
                ? 'text-[#ff7f41] bg-white/8'
                : 'text-[#7e7b86] hover:text-[#f8f8fa]'
            }`}
          >
            <Orbit className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleResetView}
            title={isRtl ? 'بازنشانی دوربین' : 'Reset Camera'}
            className="p-1 rounded-xs text-[#9e9aa6] hover:text-[#f8f8fa] hover:bg-white/8 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default HologramViewer;
