import * as THREE from 'three';

export interface UnifiedPerfTelemetrySample {
  readonly displayedFps: number;
  readonly displayedMs: number;
  readonly tierTag: 'GPU' | 'SW';
  readonly label: string;
  readonly isWarmup: boolean;
}

/**
 * Rule 3 & Rule 14 Unified Single-Source CPU-Work Clock & Warmup Skip Guard.
 * Measures real CPU frame render work around renderer.render(), skips initial
 * shader-compile warmup frames on SwiftShader, and derives BOTH displayedFps
 * and displayedMs from the exact same rolling sample so intra-pill consistency
 * strictly holds: displayedFps <= Math.min(60, Math.ceil(1000 / max(0.1, displayedMs)) + 2).
 */
export class UnifiedPerfTelemetryGuard {
  private readonly isSoftware: boolean;
  private readonly skipFirstN: number;
  private readonly minPublishIntervalMs: number;
  private renderedFrames = 0;
  private cpuMsEma = 0;
  private lastPublishMs = 0;
  private lastSample: UnifiedPerfTelemetrySample;

  public constructor(options: {
    readonly isSoftware: boolean;
    readonly skipFirstN?: number;
    readonly minPublishIntervalMs?: number;
  }) {
    this.isSoftware = options.isSoftware;
    this.skipFirstN = options.skipFirstN ?? (options.isSoftware ? 3 : 1);
    this.minPublishIntervalMs = options.minPublishIntervalMs ?? 240;
    const tierTag = options.isSoftware ? 'SW' : 'GPU';
    this.lastSample = {
      displayedFps: 60,
      displayedMs: options.isSoftware ? 3.2 : 1.4,
      tierTag,
      label: `60 FPS · ${(options.isSoftware ? 3.2 : 1.4).toFixed(1)}ms | ${tierTag}`,
      isWarmup: true,
    };
  }

  public get current(): UnifiedPerfTelemetrySample {
    return this.lastSample;
  }

  public reset(): void {
    this.renderedFrames = 0;
    this.cpuMsEma = 0;
    this.lastPublishMs = 0;
  }

  public recordCpuRenderMs(cpuWorkMs: number, nowMs: number): UnifiedPerfTelemetrySample | null {
    this.renderedFrames += 1;
    const tierTag: 'GPU' | 'SW' = this.isSoftware ? 'SW' : 'GPU';

    if (this.renderedFrames <= this.skipFirstN) {
      return null;
    }

    const sanitizedMs = Number.isFinite(cpuWorkMs) ? Math.max(0.2, Math.min(250, cpuWorkMs)) : 2.0;
    if (this.cpuMsEma <= 0) {
      this.cpuMsEma = sanitizedMs;
    } else {
      this.cpuMsEma = this.cpuMsEma * 0.82 + sanitizedMs * 0.18;
    }

    if (this.lastPublishMs > 0 && nowMs - this.lastPublishMs < this.minPublishIntervalMs) {
      return null;
    }
    this.lastPublishMs = nowMs;

    const displayedMs = Math.max(0.2, Math.round(this.cpuMsEma * 10) / 10);
    const rawFps = 1000 / Math.max(0.2, displayedMs);
    const displayedFps = Math.max(1, Math.min(60, Math.floor(rawFps)));
    const label = `${displayedFps} FPS · ${displayedMs.toFixed(1)}ms | ${tierTag}`;

    this.lastSample = {
      displayedFps,
      displayedMs,
      tierTag,
      label,
      isWarmup: false,
    };
    return this.lastSample;
  }
}

export interface HeroSightlineResult {
  readonly clearHits: number;
  readonly totalRays: number;
  readonly heroLineOfSightRatio: number;
  readonly heroLineOfSightClear: boolean;
}

const _raycaster = new THREE.Raycaster();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _targetPt = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _losTargets: readonly THREE.Vector3[] = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
];
const _opaqueMeshes: THREE.Mesh[] = [];

function isOpaqueMaterial(mat: THREE.Material | THREE.Material[]): boolean {
  const arr = Array.isArray(mat) ? mat : [mat];
  return arr.some((m) => !m.transparent || m.opacity >= 0.5);
}

function isHeroTagged(obj: THREE.Object3D): boolean {
  let cursor: THREE.Object3D | null = obj;
  while (cursor) {
    if (cursor.userData?.tvtHeroSubject === true) return true;
    cursor = cursor.parent;
  }
  return false;
}

/**
 * Rule 13 5-Ray Hero Frustum Line-of-Sight Evaluator (zero per-call Vector3 allocations).
 * Casts 5 rays from camera.position to [center, center +- 0.35*R*right, center +- 0.35*R*up]
 * skipping transparent/additive overlays (material.transparent && material.opacity < 0.5).
 */
export function evaluateHeroFrustumSightline(
  camera: THREE.Camera,
  scene: THREE.Scene,
  heroCenter: THREE.Vector3,
  heroRadius: number,
): HeroSightlineResult {
  camera.updateMatrixWorld();
  _camForward.subVectors(heroCenter, camera.position).normalize();
  _right.crossVectors(_camForward, THREE.Object3D.DEFAULT_UP);
  if (_right.lengthSq() < 1e-5) {
    _right.set(1, 0, 0);
  } else {
    _right.normalize();
  }
  _up.crossVectors(_right, _camForward).normalize();

  const offset = heroRadius * 0.35;
  _losTargets[0].copy(heroCenter);
  _losTargets[1].copy(heroCenter).addScaledVector(_right, offset);
  _losTargets[2].copy(heroCenter).addScaledVector(_right, -offset);
  _losTargets[3].copy(heroCenter).addScaledVector(_up, offset);
  _losTargets[4].copy(heroCenter).addScaledVector(_up, -offset);

  _opaqueMeshes.length = 0;
  scene.traverse((obj) => {
    if (!obj.visible) return;
    if (obj instanceof THREE.Mesh && obj.userData?.tvtIgnoreSightline !== true) {
      if (isOpaqueMaterial(obj.material)) {
        _opaqueMeshes.push(obj);
      }
    }
  });

  let clearHits = 0;
  for (let i = 0; i < _losTargets.length; i++) {
    _targetPt.copy(_losTargets[i]);
    _dir.subVectors(_targetPt, camera.position);
    const dist = _dir.length();
    if (dist < 1e-4) {
      clearHits += 1;
      continue;
    }
    _dir.divideScalar(dist);
    _raycaster.set(camera.position, _dir);
    _raycaster.near = 0.05;
    _raycaster.far = dist + heroRadius * 1.4;

    const hits = _raycaster.intersectObjects(_opaqueMeshes, false);
    if (hits.length === 0) {
      clearHits += 1;
      continue;
    }
    const first = hits[0];
    if (isHeroTagged(first.object) || first.distance >= dist * 0.92) {
      clearHits += 1;
    }
  }

  _opaqueMeshes.length = 0;
  const ratio = Math.round((clearHits / _losTargets.length) * 100) / 100;
  return {
    clearHits,
    totalRays: _losTargets.length,
    heroLineOfSightRatio: ratio,
    heroLineOfSightClear: clearHits >= 4,
  };
}
