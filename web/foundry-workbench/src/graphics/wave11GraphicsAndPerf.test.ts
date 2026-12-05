import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  UnifiedPerfTelemetryGuard,
  evaluateHeroFrustumSightline,
} from './clientPerfTelemetryGuard';
import {
  DisposableRegistry,
  applyWorldSpaceBoxUvs,
  createBrushedMetalPbr,
  createOpticalDraftingDeckPbr,
  createTombstoneVaultSlatePbr,
  createWarmPorcelainTravertinePbr,
} from './proceduralPbrFoundry';
import {
  createAirlockGateMaterial,
  createCausalLatticeBeamMaterial,
  createGossipMergeWaveMaterial,
  createSectionCutawayMaterial,
  createStudioCycloramaMaterial,
} from './foundryShaders';
import { clampDeltaTime, dampFactor, detectRenderTier } from './studioStageRuntime';
import { SplitBrainCluster, verifyStrongEventualConsistency } from '../engines/crdtEngine';
import { buildConvergenceProofA4PdfBytes } from '../utils/convergenceReportPdf';
import { TRANSLATIONS } from '../i18n/translations';

describe('Rule 3 & Rule 14 UnifiedPerfTelemetryGuard (Warmup Skip & Intra-Pill Consistency)', () => {
  it('skips first 3 shader-compile warmup frames on SwiftShader before emitting samples', () => {
    const guard = new UnifiedPerfTelemetryGuard({ isSoftware: true, skipFirstN: 3, minPublishIntervalMs: 0 });
    expect(guard.recordCpuRenderMs(350, 100)).toBeNull();
    expect(guard.recordCpuRenderMs(280, 200)).toBeNull();
    expect(guard.recordCpuRenderMs(190, 300)).toBeNull();

    const sample = guard.recordCpuRenderMs(4.2, 400);
    expect(sample).not.toBeNull();
    expect(sample!.isWarmup).toBe(false);
    expect(sample!.displayedFps).toBe(60);
    expect(sample!.displayedMs).toBe(4.2);
    expect(sample!.tierTag).toBe('SW');
    expect(sample!.label).toBe('60 FPS · 4.2ms | SW');
  });

  it('strictly enforces displayedFps <= min(60, ceil(1000 / ms) + 2) across slow and fast CPU work', () => {
    const guard = new UnifiedPerfTelemetryGuard({ isSoftware: true, skipFirstN: 0, minPublishIntervalMs: 0 });
    const slow = guard.recordCpuRenderMs(40.0, 100)!;
    const maxAllowedSlow = Math.min(60, Math.ceil(1000 / Math.max(0.1, slow.displayedMs)) + 2);
    expect(slow.displayedFps).toBeLessThanOrEqual(maxAllowedSlow);
    expect(slow.displayedFps).toBeLessThanOrEqual(60);
    expect(slow.displayedMs).toBeGreaterThan(0);

    const fastGuard = new UnifiedPerfTelemetryGuard({ isSoftware: false, skipFirstN: 0, minPublishIntervalMs: 0 });
    const fast = fastGuard.recordCpuRenderMs(0.4, 100)!;
    expect(fast.displayedFps).toBe(60);
    expect(fast.tierTag).toBe('GPU');
  });

  it('sanitizes NaN and Infinity render durations cleanly without emitting broken pills', () => {
    const guard = new UnifiedPerfTelemetryGuard({ isSoftware: true, skipFirstN: 0, minPublishIntervalMs: 0 });
    const s1 = guard.recordCpuRenderMs(Number.NaN, 100)!;
    const s2 = guard.recordCpuRenderMs(Number.POSITIVE_INFINITY, 400)!;
    expect(Number.isFinite(s1.displayedFps)).toBe(true);
    expect(Number.isFinite(s1.displayedMs)).toBe(true);
    expect(Number.isFinite(s2.displayedFps)).toBe(true);
    expect(Number.isFinite(s2.displayedMs)).toBe(true);
    expect(s1.displayedMs).toBeGreaterThan(0);
  });

  it('respects minPublishIntervalMs throttle and reset()', () => {
    const guard = new UnifiedPerfTelemetryGuard({ isSoftware: false, skipFirstN: 0, minPublishIntervalMs: 250 });
    expect(guard.recordCpuRenderMs(2.0, 1000)).not.toBeNull();
    expect(guard.recordCpuRenderMs(2.0, 1100)).toBeNull();
    expect(guard.recordCpuRenderMs(2.0, 1300)).not.toBeNull();
    guard.reset();
    expect(guard.recordCpuRenderMs(3.0, 1350)).not.toBeNull();
  });
});

describe('Rule 13 5-Ray Hero Frustum Line-of-Sight Stencil', () => {
  it('returns clear 5/5 sightline when hero subject is unobstructed', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1.6, 0.1, 100);
    camera.position.set(0, 5, 12);
    camera.lookAt(0, 1, 0);

    const hero = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 4), new THREE.MeshBasicMaterial());
    hero.position.set(0, 1, 0);
    hero.userData.tvtHeroSubject = true;
    scene.add(hero);
    scene.updateMatrixWorld(true);

    const res = evaluateHeroFrustumSightline(camera, scene, new THREE.Vector3(0, 1, 0), 3.0);
    expect(res.totalRays).toBe(5);
    expect(res.clearHits).toBe(5);
    expect(res.heroLineOfSightRatio).toBe(1);
    expect(res.heroLineOfSightClear).toBe(true);
  });

  it('detects opaque foreground occluder blocking the hero subject', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1.6, 0.1, 100);
    camera.position.set(0, 1, 12);
    camera.lookAt(0, 1, 0);

    const hero = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
    hero.position.set(0, 1, 0);
    hero.userData.tvtHeroSubject = true;
    scene.add(hero);

    const occluder = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 0.5), new THREE.MeshBasicMaterial());
    occluder.position.set(0, 1, 6);
    scene.add(occluder);
    scene.updateMatrixWorld(true);

    const res = evaluateHeroFrustumSightline(camera, scene, new THREE.Vector3(0, 1, 0), 2.0);
    expect(res.clearHits).toBe(0);
    expect(res.heroLineOfSightClear).toBe(false);
  });

  it('skips semi-transparent glass overlays (opacity < 0.5) per Rule 13', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1.6, 0.1, 100);
    camera.position.set(0, 1, 12);
    camera.lookAt(0, 1, 0);

    const hero = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
    hero.position.set(0, 1, 0);
    hero.userData.tvtHeroSubject = true;
    scene.add(hero);

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(8, 8, 0.2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.25 }),
    );
    glass.position.set(0, 1, 5);
    scene.add(glass);
    scene.updateMatrixWorld(true);

    const res = evaluateHeroFrustumSightline(camera, scene, new THREE.Vector3(0, 1, 0), 2.0);
    expect(res.heroLineOfSightClear).toBe(true);
    expect(res.clearHits).toBe(5);
  });
});

describe('Procedural PBR Texture Foundry (>= 16 PBR Textures) & World-Space Box UVs', () => {
  it(
    'generates >= 26 distinct tracked PBR DataTextures and disposes them cleanly',
    () => {
      const reg = new DisposableRegistry();
      const stacks = [
        createWarmPorcelainTravertinePbr({ registry: reg, size: 128 }),
        createBrushedMetalPbr({ preset: 'brushed-titanium', registry: reg, size: 128 }),
        createBrushedMetalPbr({ preset: 'anodized-bronze', registry: reg, size: 128 }),
        createBrushedMetalPbr({ preset: 'champagne-gold', registry: reg, size: 128 }),
        createBrushedMetalPbr({ preset: 'anodized-obsidian', registry: reg, size: 128 }),
        createOpticalDraftingDeckPbr({ registry: reg, size: 128 }),
        createTombstoneVaultSlatePbr({ registry: reg, size: 128 }),
      ];

      expect(stacks).toHaveLength(7);
      expect(reg.textureCount).toBe(26);
      for (const s of stacks) {
        expect(s.map).toBeInstanceOf(THREE.DataTexture);
        expect(s.normalMap).toBeInstanceOf(THREE.DataTexture);
        expect(s.roughnessMap).toBeInstanceOf(THREE.DataTexture);
        expect(s.map.repeat.x).toBeGreaterThanOrEqual(0.35);
        expect(s.map.repeat.y).toBeGreaterThanOrEqual(0.35);
      }

      reg.disposeAll();
      expect(reg.count).toBe(0);
      expect(reg.textureCount).toBe(0);
    },
    15000,
  );

  it('normalizes BoxGeometry UVs uniformly in world-space across top and side faces (Rule 2)', () => {
    const geo = applyWorldSpaceBoxUvs(new THREE.BoxGeometry(10, 2, 4), 0.5);
    const uv = geo.getAttribute('uv');
    expect(uv).toBeDefined();
    expect(uv.count).toBe(geo.getAttribute('position').count);
    for (let i = 0; i < uv.count; i++) {
      expect(Number.isFinite(uv.getX(i))).toBe(true);
      expect(Number.isFinite(uv.getY(i))).toBe(true);
    }
    geo.dispose();
  });
});

describe('Bespoke Custom GLSL Shader Suite (5 Distinct Shaders >= 4)', () => {
  it('constructs all 5 Wave 11 custom ShaderMaterials with distinct tvtCustomShader tags', () => {
    const mats = [
      createAirlockGateMaterial(),
      createGossipMergeWaveMaterial(false),
      createGossipMergeWaveMaterial(true),
      createSectionCutawayMaterial(),
      createCausalLatticeBeamMaterial('#1d4ed8'),
      createStudioCycloramaMaterial(),
    ];

    const tags = new Set(mats.map((m) => String(m.userData.tvtCustomShader)));
    expect(tags.size).toBe(6);
    for (const m of mats) {
      expect(m).toBeInstanceOf(THREE.ShaderMaterial);
      expect(m.vertexShader).toContain('gl_Position');
      expect(m.fragmentShader).toContain('gl_FragColor');
      m.dispose();
    }
  });
});

describe('Render Tier Detection, Delta Clamp & A4 Convergence Proof PDF Exporter', () => {
  it('classifies null/software WebGL contexts as balanced-swiftshader with shadowAutoUpdate=false', () => {
    const profile = detectRenderTier(null);
    expect(profile.tier).toBe('balanced-swiftshader');
    expect(profile.shadowAutoUpdate).toBe(false);
    expect(profile.maxDpr).toBe(1.0);
    expect(profile.shadowMapSize).toBe(512);
    expect(profile.minFrameIntervalMs).toBeGreaterThanOrEqual(125);
  });

  it('clamps negative, NaN, and huge frame deltas safely to [0, 0.05]', () => {
    expect(clampDeltaTime(-0.5)).toBe(0);
    expect(clampDeltaTime(Number.NaN)).toBe(0);
    expect(clampDeltaTime(0.016)).toBeCloseTo(0.016, 6);
    expect(clampDeltaTime(1.5)).toBe(0.05);
    expect(dampFactor(6, 0.016)).toBeGreaterThan(0);
    expect(dampFactor(6, 0.016)).toBeLessThan(1);
  });

  it('builds a valid dependency-free %PDF-1.4 A4 Convergence Proof document', () => {
    const cluster = new SplitBrainCluster();
    cluster.seedBaselineBlueprint();
    cluster.runConcurrentEditStorm(false);
    const snap = cluster.getSnapshot();
    const proof = verifyStrongEventualConsistency(cluster.collectAllUniqueOperations());

    const bytes = buildConvergenceProofA4PdfBytes(snap, proof);
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 595 842]');
    expect(text).toContain('FOUNDRY CRDT V11 // A4 CONVERGENCE PROOF BRIEF');
    expect(text).toContain(proof.canonicalStateHash);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('keeps EN and VI translation catalogs 100% key-aligned and emoji-free', () => {
    const enKeys = Object.keys(TRANSLATIONS.EN).sort();
    const viKeys = Object.keys(TRANSLATIONS.VI).sort();
    expect(viKeys).toEqual(enKeys);

    const emojiRe = /[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/;
    for (const k of enKeys as Array<keyof typeof TRANSLATIONS.EN>) {
      expect(TRANSLATIONS.EN[k].length).toBeGreaterThan(0);
      expect(TRANSLATIONS.VI[k].length).toBeGreaterThan(0);
      expect(emojiRe.test(TRANSLATIONS.EN[k])).toBe(false);
      expect(emojiRe.test(TRANSLATIONS.VI[k])).toBe(false);
    }
  });
});
