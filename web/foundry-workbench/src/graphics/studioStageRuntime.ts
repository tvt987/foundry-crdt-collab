import * as THREE from 'three';
import { DisposableRegistry } from './proceduralPbrFoundry';
import {
  UnifiedPerfTelemetryGuard,
  UnifiedPerfTelemetrySample,
  evaluateHeroFrustumSightline,
} from './clientPerfTelemetryGuard';

export type RenderTier = 'high-gpu' | 'balanced-swiftshader';
export type StageRenderMode = 'threejs' | 'webgl2-hybrid' | 'canvas2d-gpu';

export interface TvtStageMetrics {
  mode: StageRenderMode;
  sceneHasEnvironment: boolean;
  totalTriangles: number;
  drawCalls: number;
  activeCustomShaders: number;
  pbrTextureCount: number;
  hasShadows: boolean;
  hasRaycast: boolean;
  renderTier: RenderTier;
  fpsRolling: number;
  cpuRenderMs: number;
  heroLineOfSightRatio: number;
  heroLineOfSightClear: boolean;
  disposed: boolean;
}

declare global {
  interface Window {
    __TVT_STAGE_METRICS__?: TvtStageMetrics;
  }
}

export interface RenderTierProfile {
  readonly tier: RenderTier;
  readonly rendererString: string;
  readonly vendorString: string;
  readonly isIntegratedGpu: boolean;
  readonly maxDpr: number;
  readonly shadowMapSize: number;
  readonly shadowMapType: THREE.ShadowMapType;
  readonly minFrameIntervalMs: number;
  readonly shadowAutoUpdate: boolean;
  readonly allowLazyBloom: boolean;
}

export interface LazyPostProcessorHandle {
  render(): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

const SOFTWARE_GPU_PATTERN =
  /swiftshader|llvmpipe|softpipe|mesa\s+offscreen|microsoft\s+basic\s+render|virtualbox|vmware|swrast/i;

const INTEGRATED_GPU_PATTERN =
  /intel|uhd|iris|radeon(?:\(tm\))?\s+(?:graphics|vega)|vega\s+\d|mali|adreno|powervr/i;

export function isIntegratedGpuRenderer(rendererString: string): boolean {
  return INTEGRATED_GPU_PATTERN.test(rendererString || '');
}

export function shouldEnableLazyBloom(profile: RenderTierProfile): boolean {
  return (
    profile.tier === 'high-gpu' &&
    !profile.isIntegratedGpu &&
    profile.allowLazyBloom
  );
}

/**
 * Lazy dynamic postprocessing loader (EffectComposer + UnrealBloomPass + OutputPass).
 * Strictly bypassed (0 bytes fetched, 0 GPU passes) on balanced-swiftshader and integrated GPUs.
 */
export async function loadLazyBloomPostProcessor(options: {
  readonly profile: RenderTierProfile;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly width: number;
  readonly height: number;
}): Promise<LazyPostProcessorHandle | null> {
  if (!shouldEnableLazyBloom(options.profile)) {
    return null;
  }
  try {
    const [composerMod, renderPassMod, bloomPassMod, outputPassMod] = await Promise.all([
      import('three/examples/jsm/postprocessing/EffectComposer.js'),
      import('three/examples/jsm/postprocessing/RenderPass.js'),
      import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
      import('three/examples/jsm/postprocessing/OutputPass.js'),
    ]);
    const composer = new composerMod.EffectComposer(options.renderer);
    composer.setSize(options.width, options.height);
    const renderPass = new renderPassMod.RenderPass(options.scene, options.camera);
    const bloomPass = new bloomPassMod.UnrealBloomPass(
      new THREE.Vector2(options.width, options.height),
      0.2,
      0.32,
      0.92,
    );
    const outputPass = new outputPassMod.OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    return {
      render: () => composer.render(),
      setSize: (w: number, h: number) => {
        composer.setSize(w, h);
        bloomPass.setSize(w, h);
      },
      dispose: () => {
        bloomPass.dispose();
        composer.dispose();
      },
    };
  } catch {
    return null;
  }
}

export function detectRenderTier(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null,
): RenderTierProfile {
  let rendererString = 'unknown';
  let vendorString = 'unknown';

  if (gl) {
    try {
      const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugExt) {
        const rawRenderer = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
        const rawVendor = gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL);
        if (typeof rawRenderer === 'string') rendererString = rawRenderer;
        if (typeof rawVendor === 'string') vendorString = rawVendor;
      } else {
        const fallbackRenderer = gl.getParameter(gl.RENDERER);
        const fallbackVendor = gl.getParameter(gl.VENDOR);
        if (typeof fallbackRenderer === 'string') rendererString = fallbackRenderer;
        if (typeof fallbackVendor === 'string') vendorString = fallbackVendor;
      }
    } catch {
      // Masked renderer info fallback
    }
  }

  const isSoftware =
    !gl ||
    SOFTWARE_GPU_PATTERN.test(rendererString) ||
    SOFTWARE_GPU_PATTERN.test(vendorString);

  if (isSoftware) {
    return {
      tier: 'balanced-swiftshader',
      rendererString,
      vendorString,
      isIntegratedGpu: false,
      maxDpr: 1.0,
      shadowMapSize: 512,
      shadowMapType: THREE.BasicShadowMap,
      minFrameIntervalMs: 145,
      shadowAutoUpdate: false,
      allowLazyBloom: false,
    };
  }

  const integrated = isIntegratedGpuRenderer(rendererString);
  return {
    tier: 'high-gpu',
    rendererString,
    vendorString,
    isIntegratedGpu: integrated,
    maxDpr: integrated ? 1.25 : 1.5,
    shadowMapSize: integrated ? 512 : 1024,
    shadowMapType: THREE.PCFSoftShadowMap,
    minFrameIntervalMs: 0,
    shadowAutoUpdate: true,
    allowLazyBloom: !integrated,
  };
}

export function clampDeltaTime(rawDtSeconds: number, maxDt = 0.05): number {
  if (!Number.isFinite(rawDtSeconds) || rawDtSeconds <= 0) {
    return 0;
  }
  return rawDtSeconds > maxDt ? maxDt : rawDtSeconds;
}

export function dampFactor(speed: number, dt: number): number {
  return 1 - Math.exp(-Math.max(0, speed) * Math.max(0, dt));
}

const PBR_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'bumpMap',
  'emissiveMap',
  'aoMap',
] as const;

function countGeometryTriangles(geo: THREE.BufferGeometry): number {
  const index = geo.getIndex();
  if (index) return Math.floor(index.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

export function inspectSceneTelemetry(
  scene: THREE.Scene,
  camera: THREE.Camera,
  renderer: THREE.WebGLRenderer,
  options: {
    readonly hasRaycast: boolean;
    readonly renderTier: RenderTier;
    readonly fpsRolling: number;
    readonly cpuRenderMs: number;
    readonly disposed: boolean;
    readonly heroCenter: THREE.Vector3;
    readonly heroRadius: number;
  },
): TvtStageMetrics {
  const uniqueShaders = new Set<string>();
  const uniqueTextures = new Set<string>();
  let walkedTriangles = 0;
  let sceneHasShadowCaster = false;

  if (scene.environment instanceof THREE.Texture) {
    uniqueTextures.add(scene.environment.uuid);
  }

  scene.traverse((obj) => {
    if (!obj.visible) return;
    if (obj instanceof THREE.Light && obj.castShadow) {
      sceneHasShadowCaster = true;
    }
    if (obj instanceof THREE.Mesh) {
      if (obj.castShadow || obj.receiveShadow) {
        sceneHasShadowCaster = true;
      }
      const geoTris = countGeometryTriangles(obj.geometry);
      walkedTriangles += obj instanceof THREE.InstancedMesh ? geoTris * obj.count : geoTris;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        if (mat instanceof THREE.ShaderMaterial || Boolean(mat.userData?.tvtCustomShader)) {
          const tag =
            typeof mat.userData?.tvtCustomShader === 'string'
              ? mat.userData.tvtCustomShader
              : mat.uuid;
          uniqueShaders.add(tag);
        }
        const record = mat as unknown as Record<string, unknown>;
        for (const slot of PBR_TEXTURE_SLOTS) {
          const tex = record[slot];
          if (tex instanceof THREE.Texture) {
            uniqueTextures.add(tex.uuid);
          }
        }
      }
    }
  });

  const los = evaluateHeroFrustumSightline(camera, scene, options.heroCenter, options.heroRadius);
  const infoTriangles = renderer.info.render.triangles;
  const infoCalls = renderer.info.render.calls;

  return {
    mode: 'threejs',
    sceneHasEnvironment: scene.environment !== null && scene.environment !== undefined,
    totalTriangles: infoTriangles > 0 ? infoTriangles : walkedTriangles,
    drawCalls: infoCalls,
    activeCustomShaders: uniqueShaders.size,
    pbrTextureCount: uniqueTextures.size,
    hasShadows: renderer.shadowMap.enabled && sceneHasShadowCaster,
    hasRaycast: options.hasRaycast,
    renderTier: options.renderTier,
    fpsRolling: options.fpsRolling,
    cpuRenderMs: options.cpuRenderMs,
    heroLineOfSightRatio: los.heroLineOfSightRatio,
    heroLineOfSightClear: los.heroLineOfSightClear,
    disposed: options.disposed,
  };
}

export interface StudioStageRuntimeOptions {
  readonly container: HTMLElement;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly heroCenter: THREE.Vector3;
  readonly heroRadius: number;
  readonly onPerfSample?: (sample: UnifiedPerfTelemetrySample) => void;
  readonly onResize?: (width: number, height: number, dpr: number) => void;
}

export type StageFrameCallback = (dt: number, elapsedSec: number) => void;

export class StudioStageRuntime {
  public readonly container: HTMLElement;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly tierProfile: RenderTierProfile;
  public readonly registry = new DisposableRegistry();
  public readonly perfGuard: UnifiedPerfTelemetryGuard;

  private readonly heroCenter: THREE.Vector3;
  private readonly heroRadius: number;
  private readonly onPerfSample?: (sample: UnifiedPerfTelemetrySample) => void;
  private readonly onResizeCallback?: (width: number, height: number, dpr: number) => void;
  private readonly isWebGL2: boolean;
  private activeSync: WebGLSync | null = null;
  private frameCallback: StageFrameCallback | null = null;
  private rafId: number | null = null;
  private timerId: number | null = null;
  private lastTimestampMs = 0;
  private elapsedSec = 0;
  private frameCounter = 0;
  private isPaused = false;
  private isDocumentHidden = false;
  private isInViewport = true;
  private isDisposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  // Wave 15 v2 + 19G: Real-GPU Adaptive Smoothness & Lazy Discrete Bloom
  private hwDprScale = 1.0;
  private isModalPaused = false;
  private resizeRafId: number | null = null;
  private hwSlowStreak = 0;
  private hwLastTickMs = 0;
  private scrollingUntilMs = 0;
  private postProcessor: LazyPostProcessorHandle | null = null;
  private lastWidth = 960;
  private lastHeight = 580;

  public constructor(options: StudioStageRuntimeOptions) {
    this.container = options.container;
    this.scene = options.scene;
    this.camera = options.camera;
    this.heroCenter = options.heroCenter.clone();
    this.heroRadius = options.heroRadius;
    this.onPerfSample = options.onPerfSample;
    this.onResizeCallback = options.onResize;

    // Rule 10: ALWAYS preserveDrawingBuffer: false
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    const gl = this.renderer.getContext();
    this.isWebGL2 =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    this.tierProfile = detectRenderTier(gl);
    const isSw = this.tierProfile.tier === 'balanced-swiftshader';
    this.perfGuard = new UnifiedPerfTelemetryGuard({
      isSoftware: isSw,
      skipFirstN: isSw ? 3 : 1,
      minPublishIntervalMs: 260,
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    // Wave 19G: 512 BasicShadowMap on SwiftShader, <=1024 PCFSoftShadowMap on discrete GPU
    this.renderer.shadowMap.type = this.tierProfile.shadowMapType;
    // Rule 10 / 11H law: shadowMap.autoUpdate = false on balanced-swiftshader
    this.renderer.shadowMap.autoUpdate = this.tierProfile.shadowAutoUpdate;
    this.renderer.shadowMap.needsUpdate = true;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    this.container.replaceChildren(canvas);

    this.resize();
    this.attachLifecycleObservers();

    // Wave 19G: Optional lazy postprocessing ONLY on discrete high-GPU (0 bytes on SwiftShader/iGPU)
    if (shouldEnableLazyBloom(this.tierProfile)) {
      void loadLazyBloomPostProcessor({
        profile: this.tierProfile,
        renderer: this.renderer,
        scene: this.scene,
        camera: this.camera,
        width: this.lastWidth,
        height: this.lastHeight,
      }).then((handle) => {
        if (!handle) return;
        if (this.isDisposed || this.hwDprScale < 0.99) {
          handle.dispose();
          return;
        }
        this.postProcessor = handle;
      });
    }
  }

  public get renderTier(): RenderTier {
    return this.tierProfile.tier;
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.cancelScheduled();
      this.renderOnceImmediate();
    } else if (!this.isDisposed && !this.isDocumentHidden && this.isInViewport) {
      this.lastTimestampMs = performance.now();
      this.scheduleNextTick();
    }
  }

  public invalidateShadows(): void {
    if (this.isDisposed) return;
    this.renderer.shadowMap.needsUpdate = true;
  }

  public resize(): void {
    if (this.isDisposed) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width || this.container.clientWidth || 960));
    const height = Math.max(280, Math.floor(rect.height || this.container.clientHeight || 580));
    this.lastWidth = width;
    this.lastHeight = height;
    const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const dpr = Math.min(nativeDpr, this.tierProfile.maxDpr);

    const effectiveDpr =
      this.tierProfile.tier === 'high-gpu'
        ? Math.max(0.85, Math.min(dpr, this.tierProfile.isIntegratedGpu ? 1.25 : 1.5) * this.hwDprScale)
        : dpr;
    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.setSize(width, height, false);
    this.postProcessor?.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.invalidateShadows();
    this.onResizeCallback?.(width, height, dpr);
  }

  public start(onFrame: StageFrameCallback): void {
    if (this.isDisposed) return;
    this.frameCallback = onFrame;
    this.lastTimestampMs = performance.now();
    this.renderOnceImmediate();
    if (!this.isPaused && !this.isDocumentHidden && this.isInViewport) {
      this.scheduleNextTick();
    }
  }

  public renderOnceImmediate(): void {
    if (this.isDisposed) return;
    const now = performance.now();
    const hadShadowBake = this.renderer.shadowMap.needsUpdate;
    this.frameCallback?.(0, this.elapsedSec);
    const t0 = performance.now();
    if (this.postProcessor) {
      this.postProcessor.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    const cpuWorkMs = performance.now() - t0;
    if (!hadShadowBake) {
      const sample = this.perfGuard.recordCpuRenderMs(cpuWorkMs, now);
      if (sample) {
        this.onPerfSample?.(sample);
      }
    }
    this.publishTelemetrySnapshot();
  }

  public publishTelemetrySnapshot(): TvtStageMetrics {
    const cur = this.perfGuard.current;
    const metrics = inspectSceneTelemetry(this.scene, this.camera, this.renderer, {
      hasRaycast: true,
      renderTier: this.tierProfile.tier,
      fpsRolling: cur.displayedFps,
      cpuRenderMs: cur.displayedMs,
      disposed: this.isDisposed,
      heroCenter: this.heroCenter,
      heroRadius: this.heroRadius,
    });
    if (typeof window !== 'undefined') {
      window.__TVT_STAGE_METRICS__ = metrics;
    }
    return metrics;
  }

  private cancelScheduled(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleNextTick(): void {
    if (this.isDisposed || this.isPaused || this.isDocumentHidden || !this.isInViewport) return;
    if (this.rafId !== null || this.timerId !== null) return;

    if (this.tierProfile.tier === 'balanced-swiftshader') {
      // Rule 11: yield cleanly between 145ms-paced frames via setTimeout so Playwright screenshots complete in <2s
      this.timerId = window.setTimeout(() => {
        this.timerId = null;
        if (this.isDisposed || this.isPaused || this.isDocumentHidden || !this.isInViewport) return;
        this.rafId = requestAnimationFrame(this.tick);
      }, this.tierProfile.minFrameIntervalMs);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private isSwGpuFenceReady(): boolean {
    if (!this.isWebGL2 || !this.activeSync) return true;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const status = gl.clientWaitSync(this.activeSync, 0, 0);
    if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
      gl.deleteSync(this.activeSync);
      this.activeSync = null;
      return true;
    }
    return false;
  }

  private insertSwGpuFence(): void {
    if (!this.isWebGL2 || this.tierProfile.tier !== 'balanced-swiftshader') return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (this.activeSync) {
      gl.deleteSync(this.activeSync);
      this.activeSync = null;
    }
    this.activeSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = null;
    if (this.isDisposed || this.isModalPaused) return;
    if (this.frameCounter >= 2 && nowMs < this.scrollingUntilMs) {
      this.lastTimestampMs = nowMs;
      this.scheduleNextTick();
      return;
    }
    const _w15Dt = this.hwLastTickMs > 0 ? nowMs - this.hwLastTickMs : 0;
    this.hwLastTickMs = nowMs;
    if (this.tierProfile.tier === 'high-gpu' && nowMs >= this.scrollingUntilMs && this.frameCounter >= 6 && _w15Dt > 24 && _w15Dt < 400) {
      this.hwSlowStreak += 1;
      if (this.hwSlowStreak >= 6) {
        this.hwSlowStreak = 0;
        this.stepDownHardwareQuality();
      }
    } else if (this.hwSlowStreak > 0) {
      this.hwSlowStreak -= 1;
    }
    if (this.isDisposed || this.isPaused || this.isDocumentHidden || !this.isInViewport) {
      return;
    }

    // WebGL2 fenceSync back-pressure guard on SwiftShader
    if (this.tierProfile.tier === 'balanced-swiftshader' && !this.isSwGpuFenceReady()) {
      this.scheduleNextTick();
      return;
    }

    const rawDtSec = (nowMs - this.lastTimestampMs) * 0.001;
    this.lastTimestampMs = nowMs;
    const dt = clampDeltaTime(rawDtSec, 0.05);
    this.elapsedSec += dt;

    this.frameCallback?.(dt, this.elapsedSec);

    const hadShadowBake = this.renderer.shadowMap.needsUpdate;
    const t0 = performance.now();
    if (this.postProcessor) {
      this.postProcessor.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    const cpuWorkMs = performance.now() - t0;

    this.insertSwGpuFence();

    if (!hadShadowBake) {
      const sample = this.perfGuard.recordCpuRenderMs(cpuWorkMs, nowMs);
      if (sample) {
        this.onPerfSample?.(sample);
      }
    }

    this.frameCounter += 1;
    if (
      this.frameCounter === 1 ||
      this.frameCounter === 4 ||
      this.frameCounter % 90 === 0
    ) {
      this.publishTelemetrySnapshot();
    }

    this.scheduleNextTick();
  };

  private readonly handleModalPause = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    if (paused === this.isModalPaused) return;
    this.isModalPaused = paused;
    if (paused) {
      this.cancelScheduled();
    } else if (!this.isDisposed) {
      this.handleVisibilityChange();
    }
  };

  private stepDownHardwareQuality(): void {
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    if (this.postProcessor) {
      this.postProcessor.dispose();
      this.postProcessor = null;
      return;
    }
    const nextScale = this.hwDprScale > 0.86 ? 0.85 : this.hwDprScale > 0.73 ? 0.72 : this.hwDprScale;
    if (nextScale < this.hwDprScale) {
      this.hwDprScale = nextScale;
      this.resize();
    }
  }

  private readonly handleScrollBurst = (): void => {
    this.scrollingUntilMs = performance.now() + 220;
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined') {
      this.isDocumentHidden = document.hidden;
      if (!this.isDocumentHidden && this.isInViewport && !this.isPaused && !this.isModalPaused) {
        this.lastTimestampMs = performance.now();
        this.scheduleNextTick();
      } else if (this.isDocumentHidden) {
        this.cancelScheduled();
      }
    }
  };

  private attachLifecycleObservers(): void {
    if (typeof document !== 'undefined') {
      this.isDocumentHidden = document.hidden;
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      if (typeof window !== 'undefined') {
        window.addEventListener('tvt:pause-bg-webgl', this.handleModalPause);
        window.addEventListener('wheel', this.handleScrollBurst, { passive: true });
        window.addEventListener('scroll', this.handleScrollBurst, { passive: true });
      }
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.isDisposed || this.resizeRafId !== null) return;
        this.resizeRafId = requestAnimationFrame(() => {
          this.resizeRafId = null;
          this.resize();
        });
      });
      this.resizeObserver.observe(this.container);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.05);
          this.isInViewport = visible;
          if (visible && !this.isDocumentHidden && !this.isPaused && !this.isModalPaused) {
            this.lastTimestampMs = performance.now();
            this.scheduleNextTick();
          } else if (!visible) {
            this.cancelScheduled();
          }
        },
        { threshold: 0.05 },
      );
      this.intersectionObserver.observe(this.container);
    }
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.cancelScheduled();

    if (this.postProcessor) {
      this.postProcessor.dispose();
      this.postProcessor = null;
    }

    if (this.activeSync && this.isWebGL2) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      gl.deleteSync(this.activeSync);
      this.activeSync = null;
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      if (typeof window !== 'undefined') {
        window.removeEventListener('tvt:pause-bg-webgl', this.handleModalPause);
        window.removeEventListener('wheel', this.handleScrollBurst);
        window.removeEventListener('scroll', this.handleScrollBurst);
      }
      if (this.resizeRafId !== null) {
        cancelAnimationFrame(this.resizeRafId);
        this.resizeRafId = null;
      }
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;

    this.registry.disposeAll();
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          obj.geometry.dispose();
          disposedGeos.add(obj.geometry);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat || disposedMats.has(mat)) continue;
          const record = mat as unknown as Record<string, unknown>;
          for (const slot of PBR_TEXTURE_SLOTS) {
            const tex = record[slot];
            if (tex instanceof THREE.Texture) {
              tex.dispose();
            }
          }
          mat.dispose();
          disposedMats.add(mat);
        }
      }
    });

    this.renderer.dispose();
    this.container.replaceChildren();
    this.publishTelemetrySnapshot();
  }
}
