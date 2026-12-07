import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  filterModulePreloadDependencies,
  resolveManualChunk,
} from '../../vite.config';
import {
  detectRenderTier,
  isIntegratedGpuRenderer,
  loadLazyBloomPostProcessor,
  shouldEnableLazyBloom,
} from '../graphics/studioStageRuntime';
import {
  LOOM_TOUR_STOPS,
  advanceLoomTour,
  c2Smootherstep,
  createInitialLoomTourState,
  createTourCameraPose,
  evaluateLoomTourCamera,
  jumpToLoomTourStop,
  shortestAngleDelta,
  startLoomTour,
  stopLoomTour,
} from './loomGuidedTour';
import { LoomAudioFoleyEngine } from './loomAudioFoley';
import { createHorologicalLoomAutomata } from '../graphics/horologicalLoomAutomata';
import { DisposableRegistry } from '../graphics/proceduralPbrFoundry';
import {
  COLLAB_PHASE_ORDER,
  createInitialCollabDirectorState,
  evaluateCollabChoreography,
} from './collabActivityDirector';

const PROD_SOURCE_FILES = import.meta.glob<string>(
  [
    '../**/*.ts',
    '../**/*.tsx',
    '../**/*.css',
    '!../**/*.test.ts',
    '!../components/__tests__/**',
  ],
  { query: '?raw', import: 'default', eager: true },
);

function createMockGl(renderer: string, vendor = 'TestVendor'): WebGLRenderingContext {
  const ext = {
    UNMASKED_RENDERER_WEBGL: 0x9246,
    UNMASKED_VENDOR_WEBGL: 0x9245,
  };
  return {
    RENDERER: 0x1f01,
    VENDOR: 0x1f00,
    getExtension: (name: string) => (name === 'WEBGL_debug_renderer_info' ? ext : null),
    getParameter: (param: number) => {
      if (param === ext.UNMASKED_RENDERER_WEBGL || param === 0x1f01) return renderer;
      if (param === ext.UNMASKED_VENDOR_WEBGL || param === 0x1f00) return vendor;
      return '';
    },
  } as unknown as WebGLRenderingContext;
}

function createMockAudioContext() {
  const makeParam = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });

  const oscillatorsCreated: Array<{ stop: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn> }> = [];
  const bufferSourcesCreated: Array<{ stop: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn> }> = [];
  const gainsCreated: Array<{ gain: ReturnType<typeof makeParam> }> = [];

  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 1.0,
    sampleRate: 44100,
    destination: {},
    suspend: vi.fn(async function (this: { state: AudioContextState }) {
      this.state = 'suspended';
    }),
    resume: vi.fn(async function (this: { state: AudioContextState }) {
      this.state = 'running';
    }),
    close: vi.fn(async function (this: { state: AudioContextState }) {
      this.state = 'closed';
    }),
    createGain: vi.fn(() => {
      const node = { gain: makeParam(), connect: vi.fn() };
      gainsCreated.push(node);
      return node;
    }),
    createOscillator: vi.fn(() => {
      const node = {
        type: 'sine' as OscillatorType,
        frequency: makeParam(),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillatorsCreated.push(node);
      return node;
    }),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass' as BiquadFilterType,
      frequency: makeParam(),
      Q: makeParam(),
      connect: vi.fn(),
    })),
    createBuffer: vi.fn((_ch: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    })),
    createBufferSource: vi.fn(() => {
      const node = {
        buffer: null,
        loop: false,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      bufferSourcesCreated.push(node);
      return node;
    }),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    raw: ctx,
    oscillatorsCreated,
    bufferSourcesCreated,
    gainsCreated,
  };
}

describe('Wave 19G Bundle / ModulePreload Hygiene & Source Guardrails', () => {
  it('excludes lazy docs, workbench-deep, and postprocessing chunks from modulePreload', () => {
    const input = [
      'assets/react-vendor-abc.js',
      'assets/crdt-core-def.js',
      'assets/project-docs-123.js',
      'assets/ProjectDocsDrawer-456.js',
      'assets/workbench-deep-789.js',
      'assets/three-postprocessing-aaa.js',
      'assets/postprocessing-bbb.js',
      'assets/index-ccc.css',
    ];
    const kept = filterModulePreloadDependencies(input);
    expect(kept).toEqual([
      'assets/react-vendor-abc.js',
      'assets/crdt-core-def.js',
      'assets/index-ccc.css',
    ]);
  });

  it('pins vite/preload-helper in lightweight react-vendor and isolates shared crdt-core & postprocessing chunks', () => {
    expect(resolveManualChunk('\0vite/preload-helper.js')).toBe('react-vendor');
    expect(resolveManualChunk('node_modules/three/examples/jsm/postprocessing/EffectComposer.js')).toBe(
      'three-postprocessing',
    );
    expect(resolveManualChunk('node_modules/three/build/three.module.js')).toBe('three-vendor');
    expect(resolveManualChunk('/repo/src/engines/crdtEngine.ts')).toBe('crdt-core');
    expect(resolveManualChunk('/repo/src/components/ChronologyLoomStage3D.tsx')).toBe('stage-3d');
    expect(resolveManualChunk('/repo/src/components/ProjectDocsDrawer.tsx')).toBe('project-docs');
    expect(resolveManualChunk('/repo/src/components/WorkbenchDeepLabs.tsx')).toBe('workbench-deep');
  });

  it('enforces zero PointLight, zero backdrop-filter, zero static EffectComposer, and React concurrent hooks', () => {
    const entries = Object.entries(PROD_SOURCE_FILES);
    expect(entries.length).toBeGreaterThanOrEqual(20);

    const pointLightRe = /new\s+(?:THREE\.)?PointLight\s*\(/;
    const backdropRe = /backdrop-filter\s*:(?!\s*none)/i;
    const staticPostProcRe = /^\s*import\s+.*from\s+['"]three\/examples\/jsm\/postprocessing/m;
    const emojiRe = /[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/;

    for (const [file, raw] of entries) {
      const stripped = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      expect(pointLightRe.test(stripped), `PointLight found in ${file}`).toBe(false);
      if (file.endsWith('.css')) {
        expect(backdropRe.test(stripped), `backdrop-filter found in ${file}`).toBe(false);
      }
      expect(staticPostProcRe.test(stripped), `Static postprocessing import in ${file}`).toBe(false);
      expect(emojiRe.test(raw), `UI emoji found in ${file}`).toBe(false);
    }

    // Verify startTransition + useDeferredValue adopted in heavy interactive React modules
    for (const key of [
      '../App.tsx',
      '../components/WorkbenchDeepLabs.tsx',
      '../components/DeltaAntiEntropyWorkbench.tsx',
      '../components/MoveTreeWorkbench.tsx',
      '../components/RgaSpatialInspector.tsx',
    ]) {
      const content = PROD_SOURCE_FILES[key];
      expect(content, `Missing ${key}`).toBeDefined();
      expect(content).toContain('useDeferredValue');
      expect(content).toContain('startTransition');
    }
  });
});

describe('Wave 19G Shadow Downscaling & Lazy PostProcessing Tier Guards', () => {
  it('uses 512 BasicShadowMap and disables lazy bloom on SwiftShader', async () => {
    const swProfile = detectRenderTier(
      createMockGl('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))'),
    );
    expect(swProfile.tier).toBe('balanced-swiftshader');
    expect(swProfile.shadowMapSize).toBe(512);
    expect(swProfile.shadowMapType).toBe(THREE.BasicShadowMap);
    expect(swProfile.shadowAutoUpdate).toBe(false);
    expect(shouldEnableLazyBloom(swProfile)).toBe(false);

    const handle = await loadLazyBloomPostProcessor({
      profile: swProfile,
      renderer: {} as THREE.WebGLRenderer,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      width: 800,
      height: 600,
    });
    expect(handle).toBeNull();
  });

  it('downscales shadows to 512 and bypasses lazy bloom on integrated GPUs', () => {
    expect(isIntegratedGpuRenderer('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)')).toBe(true);
    expect(isIntegratedGpuRenderer('AMD Radeon(TM) Graphics')).toBe(true);

    const igpuProfile = detectRenderTier(
      createMockGl('ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11)'),
    );
    expect(igpuProfile.tier).toBe('high-gpu');
    expect(igpuProfile.isIntegratedGpu).toBe(true);
    expect(igpuProfile.shadowMapSize).toBe(512);
    expect(shouldEnableLazyBloom(igpuProfile)).toBe(false);
  });

  it('clamps discrete GPU shadows to <=1024 (from 2048) and permits lazy bloom', () => {
    const dgpuProfile = detectRenderTier(
      createMockGl('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)'),
    );
    expect(dgpuProfile.tier).toBe('high-gpu');
    expect(dgpuProfile.isIntegratedGpu).toBe(false);
    expect(dgpuProfile.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(dgpuProfile.shadowMapSize).toBe(1024);
    expect(dgpuProfile.shadowMapType).toBe(THREE.PCFSoftShadowMap);
    expect(shouldEnableLazyBloom(dgpuProfile)).toBe(true);
  });
});

describe('Wave 19G 4-Stop Guided Cinematic Camera Tour Math', () => {
  it('defines 4 bespoke viewpoints with emoji-free bilingual metadata and distinct phases', () => {
    expect(LOOM_TOUR_STOPS).toHaveLength(4);
    const phases = LOOM_TOUR_STOPS.map((s) => s.syncedPhase);
    expect(phases).toEqual(['CO_EDITING', 'OFFLINE_SPLIT', 'CRDT_MERGE', 'BIT_IDENTICAL']);

    const emojiRe = /[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/;
    LOOM_TOUR_STOPS.forEach((stop, idx) => {
      expect(stop.index).toBe(idx);
      expect(stop.stepTag).toBe(`0${idx + 1}`);
      expect(stop.titleEn.length).toBeGreaterThan(8);
      expect(stop.titleVi.length).toBeGreaterThan(8);
      expect(emojiRe.test(stop.titleEn)).toBe(false);
      expect(emojiRe.test(stop.titleVi)).toBe(false);
      expect(stop.glideDurationSec).toBeGreaterThan(0.5);
      expect(stop.dwellDurationSec).toBeGreaterThan(2.0);
    });
  });

  it('computes true C2-continuous quintic smoothstep and shortest angular wrap', () => {
    expect(c2Smootherstep(-1)).toBe(0);
    expect(c2Smootherstep(Number.NaN)).toBe(0);
    expect(c2Smootherstep(0)).toBe(0);
    expect(c2Smootherstep(0.5)).toBeCloseTo(0.5, 6);
    expect(c2Smootherstep(1)).toBe(1);
    expect(c2Smootherstep(2)).toBe(1);

    // Monotonic increase and zero velocity/acceleration near endpoints
    const eps = 1e-3;
    const vStart = (c2Smootherstep(eps) - c2Smootherstep(0)) / eps;
    const vEnd = (c2Smootherstep(1) - c2Smootherstep(1 - eps)) / eps;
    expect(Math.abs(vStart)).toBeLessThan(1e-4);
    expect(Math.abs(vEnd)).toBeLessThan(1e-4);

    // Shortest angle wrap across +/-PI boundary
    const delta = shortestAngleDelta(Math.PI * 0.95, -Math.PI * 0.95);
    expect(Math.abs(delta)).toBeLessThan(Math.PI * 0.2);
    expect(delta).toBeGreaterThan(0);
  });

  it('glides across all 4 stops smoothly, supports jump/cancel, and writes into pre-allocated pose', () => {
    const idle = createInitialLoomTourState();
    expect(idle.active).toBe(false);

    const startPos: readonly [number, number, number] = [0.15, 7.2, 20.2];
    const startTarget: readonly [number, number, number] = [0.15, 1.72, 0.45];
    let state = startLoomTour(startPos, startTarget, 0);
    expect(state.active).toBe(true);
    expect(state.stopIndex).toBe(0);
    expect(state.phase).toBe('GLIDING');

    const pose = createTourCameraPose();
    const outRef = evaluateLoomTourCamera(state, pose);
    expect(outRef).toBe(pose);
    expect(pose.pos[0]).toBeCloseTo(startPos[0], 3);
    expect(pose.pos[1]).toBeCloseTo(startPos[1], 3);
    expect(pose.pos[2]).toBeCloseTo(startPos[2], 3);

    // Paused state never advances
    const pausedRes = advanceLoomTour(state, 0.05, true);
    expect(pausedRes.state).toBe(state);
    expect(pausedRes.stopChanged).toBe(false);

    // Advance past Stop 01 glide into DWELLING
    for (let i = 0; i < 30; i++) {
      state = advanceLoomTour(state, 0.05, false).state;
    }
    expect(state.phase).toBe('DWELLING');
    evaluateLoomTourCamera(state, pose);
    expect(pose.target[0]).toBeCloseTo(LOOM_TOUR_STOPS[0].cameraTarget[0], 3);

    // Advance through Stop 01 dwell into Stop 02
    let transitionedToStop1 = false;
    for (let i = 0; i < 120; i++) {
      const res = advanceLoomTour(state, 0.05, false);
      state = res.state;
      if (res.stopChanged) {
        transitionedToStop1 = true;
        break;
      }
    }
    expect(transitionedToStop1).toBe(true);
    expect(state.stopIndex).toBe(1);

    // Jump directly to Stop 04 and verify manual cancel
    state = jumpToLoomTourStop(state, 3, pose.pos, pose.target);
    expect(state.stopIndex).toBe(3);
    expect(state.phase).toBe('GLIDING');

    const cancelled = stopLoomTour(state);
    expect(cancelled.active).toBe(false);
  });
});

describe('Wave 19G Opt-In Procedural Web Audio CRDT Loom Studio Foley', () => {
  it('starts muted with zero AudioContext created until user explicitly opts in', () => {
    const factory = vi.fn(() => createMockAudioContext().ctx);
    const foley = new LoomAudioFoleyEngine({
      audioContextFactory: factory,
      attachGlobalListeners: false,
    });

    expect(foley.isEnabled).toBe(false);
    expect(foley.hasCreatedContext).toBe(false);
    expect(foley.isSilenced).toBe(true);
    expect(factory).not.toHaveBeenCalled();

    // All foley triggers are no-ops while muted and never allocate AudioContext
    expect(foley.playKeystrokeClick('SGN')).toBe(false);
    expect(foley.playPartitionSever()).toBe(false);
    expect(foley.playPartitionHealShimmer()).toBe(false);
    expect(foley.playConvergenceChord()).toBe(false);
    expect(foley.playTourWaypointChime(0)).toBe(false);
    expect(factory).not.toHaveBeenCalled();

    foley.dispose();
  });

  it('synthesizes atelier room tone and CRDT foley voices on opt-in and auto-silences on pause/hidden/dispose', () => {
    const mock = createMockAudioContext();
    const factory = vi.fn(() => mock.ctx);
    const foley = new LoomAudioFoleyEngine({
      audioContextFactory: factory,
      attachGlobalListeners: false,
    });

    expect(foley.toggle()).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(foley.hasCreatedContext).toBe(true);
    expect(foley.isEnabled).toBe(true);
    expect(foley.isSilenced).toBe(false);
    // Room tone oscillators + noise loop started
    expect(mock.oscillatorsCreated.length).toBeGreaterThanOrEqual(2);
    expect(mock.bufferSourcesCreated.length).toBeGreaterThanOrEqual(1);

    // Synthesize all domain foley voices
    expect(foley.playKeystrokeClick('SGN')).toBe(true);
    expect(foley.playPartitionSever()).toBe(true);
    expect(foley.playPartitionHealShimmer()).toBe(true);
    expect(foley.playConvergenceChord()).toBe(true);
    expect(foley.playTourWaypointChime(2)).toBe(true);

    // Auto-silence on Docs drawer / tvt:pause-bg-webgl
    foley.setExternalModalPaused(true);
    expect(foley.isSilenced).toBe(true);
    expect(mock.raw.suspend).toHaveBeenCalled();
    expect(foley.playTourWaypointChime(1)).toBe(false);

    // Resume when modal closes
    foley.setExternalModalPaused(false);
    expect(foley.isSilenced).toBe(false);
    expect(mock.raw.resume).toHaveBeenCalled();

    // Auto-silence on document.hidden
    foley.setDocumentHidden(true);
    expect(foley.isSilenced).toBe(true);
    foley.setDocumentHidden(false);
    expect(foley.isSilenced).toBe(false);

    // Auto-silence on 3D scene pause
    foley.setScenePaused(true);
    expect(foley.isSilenced).toBe(true);
    foley.setScenePaused(false);
    expect(foley.isSilenced).toBe(false);

    // Dispose cleans up & closes AudioContext permanently
    foley.dispose();
    expect(foley.isEnabled).toBe(false);
    expect(foley.isSilenced).toBe(true);
    expect(mock.raw.close).toHaveBeenCalledTimes(1);
    expect(foley.setEnabled(true)).toBe(false);
  });

  it('degrades safely to a zero-throw no-op when Web Audio API is unavailable', () => {
    const foley = new LoomAudioFoleyEngine({
      audioContextFactory: null,
      attachGlobalListeners: false,
    });
    expect(foley.isSupported).toBe(false);
    expect(foley.toggle()).toBe(false);
    expect(foley.hasCreatedContext).toBe(false);
    expect(foley.playKeystrokeClick('TYO')).toBe(false);
    expect(foley.playConvergenceChord()).toBe(false);
    expect(() => foley.dispose()).not.toThrow();
  });
});

describe('Wave 21D Non-Human Horological Jacquard Loom Automata & Zero-Human Regression Guard', () => {
  it('contains zero cartoon human figures, meshes, or Minh/Elena references in production sources', () => {
    const entries = Object.entries(PROD_SOURCE_FILES);
    const forbiddenHumanRe =
      /Architect Minh|Lead Elena|\bminhTypingTempo\b|\belenaTypingTempo\b|buildSculptedCollaboratorStation|livingCollabActors|hairCapGeo|scleraMat|blazerMat|\bhumanGroup\b|ARCHITECT_CONSOLE/i;
    for (const [file, raw] of entries) {
      expect(forbiddenHumanRe.test(raw), `Legacy human reference found in ${file}`).toBe(false);
    }
  });

  it('frames Twin Brass Weaving Shuttles & Vector-Clock Bridge on Guided Tour Stop 01', () => {
    const stop01 = LOOM_TOUR_STOPS[0];
    expect(stop01.id).toBe('LOOM_SHUTTLES');
    expect(stop01.titleEn).toContain('Shuttles');
    expect(stop01.titleEn).toContain('Vector-Clock');
    expect(stop01.titleVi).toContain('Con Thoi');
    expect(stop01.titleVi).toContain('Vector-Clock');
    expect(stop01.syncedPhase).toBe('CO_EDITING');
  });

  it('constructs Twin Shuttles, Partition Blast-Doors, Pendulum Arms, and InstancedMesh Clockwork Gears and disposes cleanly', () => {
    const reg = new DisposableRegistry();
    const titaniumMat = reg.track(new THREE.MeshStandardMaterial({ color: '#94a3b8' }));
    const bronzeMat = reg.track(new THREE.MeshStandardMaterial({ color: '#a16207' }));
    const goldMat = reg.track(new THREE.MeshStandardMaterial({ color: '#d4a052' }));
    const obsidianMat = reg.track(new THREE.MeshStandardMaterial({ color: '#0f172a' }));

    const rig = createHorologicalLoomAutomata({
      registry: reg,
      isSoftware: true,
      titaniumMat,
      bronzeMat,
      goldMat,
      obsidianMat,
    });

    expect(rig.metadata.shuttleNames).toHaveLength(2);
    expect(rig.metadata.clockworkGearCount).toBeGreaterThanOrEqual(12);
    expect(rig.metadata.deltaPacketCount).toBe(48);
    expect(rig.metadata.hasPartitionBlastDoors).toBe(true);
    expect(rig.metadata.hasVectorClockPendulums).toBe(true);
    expect(rig.metadata.hasSha256Seal).toBe(true);
    expect(rig.clickableActors).toHaveLength(3);

    // Step animation smoothly through all 4 choreography phases in both lighting themes
    COLLAB_PHASE_ORDER.forEach((phaseId, idx) => {
      const targets = evaluateCollabChoreography(createInitialCollabDirectorState(phaseId));
      expect(() =>
        rig.update(0.016, 1.2 + idx * 2.5, targets, {
          isDark: idx % 2 === 1,
          converged: phaseId === 'BIT_IDENTICAL',
          healBurst: phaseId === 'CRDT_MERGE' ? 0.9 : 0,
        }),
      ).not.toThrow();
    });

    expect(reg.count).toBeGreaterThan(20);
    reg.disposeAll();
    expect(reg.count).toBe(0);
  });
});
