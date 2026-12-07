import type { CollabActivityPhaseId } from './collabActivityDirector';

export type TourStopId =
  | 'ARCHITECT_CONSOLE'
  | 'CHRONOLOGY_LOOM'
  | 'MERGE_BRIDGE'
  | 'STUDIO_OVERVIEW';

export type Vec3Tuple = readonly [number, number, number];
export type MutableVec3Tuple = [number, number, number];

export interface LoomTourStop {
  readonly id: TourStopId;
  readonly index: 0 | 1 | 2 | 3;
  readonly stepTag: '01' | '02' | '03' | '04';
  readonly titleEn: string;
  readonly titleVi: string;
  readonly shortEn: string;
  readonly shortVi: string;
  readonly subtitleEn: string;
  readonly subtitleVi: string;
  readonly syncedPhase: CollabActivityPhaseId;
  readonly cameraPos: Vec3Tuple;
  readonly cameraTarget: Vec3Tuple;
  readonly glideDurationSec: number;
  readonly dwellDurationSec: number;
  readonly orbitDriftRad: number;
}

export interface LoomTourState {
  readonly active: boolean;
  readonly stopIndex: 0 | 1 | 2 | 3;
  readonly phase: 'GLIDING' | 'DWELLING';
  readonly elapsedSec: number;
  readonly fromPos: Vec3Tuple;
  readonly fromTarget: Vec3Tuple;
  readonly transitionSeq: number;
}

export interface TourCameraPose {
  pos: MutableVec3Tuple;
  target: MutableVec3Tuple;
  glideProgress: number;
  stopIndex: 0 | 1 | 2 | 3;
}

export interface LoomTourAdvanceResult {
  readonly state: LoomTourState;
  readonly stopChanged: boolean;
}

export const LOOM_TOUR_STOPS: readonly LoomTourStop[] = [
  {
    id: 'ARCHITECT_CONSOLE',
    index: 0,
    stepTag: '01',
    titleEn: 'Distributed Sync Architect & Loom Console',
    titleVi: 'Kiến Trúc Sư Đồng Bộ & Bàn Khung Dệt',
    shortEn: 'Architect & Console',
    shortVi: 'Kiến Trúc Sư',
    subtitleEn: 'Architect Minh (SG) streams 0ms local-first RGA deltas into the optical loom',
    subtitleVi: 'Kiến trúc sư Minh (SG) phát luồng delta RGA 0ms cục bộ vào khung dệt quang học',
    syncedPhase: 'CO_EDITING',
    cameraPos: [-3.85, 4.15, 10.65],
    cameraTarget: [-5.45, 2.02, 1.55],
    glideDurationSec: 1.05,
    dwellDurationSec: 5.2,
    orbitDriftRad: 0.045,
  },
  {
    id: 'CHRONOLOGY_LOOM',
    index: 1,
    stepTag: '02',
    titleEn: 'RGA/Yjs Chronology Loom & Vector Clocks',
    titleVi: 'Khung Dệt Nhân Quả RGA & Vector Clock',
    shortEn: 'Chronology Loom',
    shortVi: 'Khung Dệt RGA',
    subtitleEn: 'Three causal HLC lanes & Vector-Clock SEC Nexus remain live under split-brain',
    subtitleVi: 'Ba làn nhân quả HLC và lõi SEC Vector-Clock vận hành độc lập khi phân vùng',
    syncedPhase: 'OFFLINE_SPLIT',
    cameraPos: [-2.85, 5.15, 11.8],
    cameraTarget: [0.15, 1.85, 0.25],
    glideDurationSec: 1.45,
    dwellDurationSec: 5.2,
    orbitDriftRad: 0.05,
  },
  {
    id: 'MERGE_BRIDGE',
    index: 2,
    stepTag: '03',
    titleEn: 'Network Partition & Conflict-Free Merge Bridge',
    titleVi: 'Cầu Hợp Nhất Gossip & Trạm Hội Tụ EU',
    shortEn: 'Merge Bridge',
    shortVi: 'Cầu Hợp Nhất',
    subtitleEn: 'Gossip anti-entropy arches interleave Lead Elena (EU) & SG deltas with zero loss',
    subtitleVi: 'Vòng cung Gossip anti-entropy đan xen gói delta trạm EU và SG không mất dữ liệu',
    syncedPhase: 'CRDT_MERGE',
    cameraPos: [9.8, 4.65, 10.8],
    cameraTarget: [5.55, 2.05, 0.95],
    glideDurationSec: 1.5,
    dwellDurationSec: 5.2,
    orbitDriftRad: -0.045,
  },
  {
    id: 'STUDIO_OVERVIEW',
    index: 3,
    stepTag: '04',
    titleEn: 'Full CRDT Loom Studio Overview',
    titleVi: 'Toàn Cảnh Studio Khung Dệt CRDT',
    shortEn: 'Studio Overview',
    shortVi: 'Toàn Cảnh Studio',
    subtitleEn: 'Bit-identical SHA-256 convergence locks all continents beneath the emerald SEC crown',
    subtitleVi: 'Hội tụ đồng nhất SHA-256 khóa toàn cụm liên châu lục dưới vương miện SEC ngọc lục bảo',
    syncedPhase: 'BIT_IDENTICAL',
    cameraPos: [0.15, 7.2, 20.2],
    cameraTarget: [0.15, 1.72, 0.45],
    glideDurationSec: 1.55,
    dwellDurationSec: 5.5,
    orbitDriftRad: 0.035,
  },
] as const;

/**
 * C2-continuous quintic smoothstep (Perlin smootherstep).
 * Both first derivative (velocity) and second derivative (acceleration) are 0 at t = 0 and t = 1.
 */
export function c2Smootherstep(rawT: number): number {
  if (!Number.isFinite(rawT) || rawT <= 0) return 0;
  if (rawT >= 1) return 1;
  return rawT * rawT * rawT * (rawT * (6 * rawT - 15) + 10);
}

/**
 * Computes the signed shortest angular delta in [-PI, PI] from fromRad to toRad.
 */
export function shortestAngleDelta(fromRad: number, toRad: number): number {
  const diff = toRad - fromRad;
  return Math.atan2(Math.sin(diff), Math.cos(diff));
}

interface SphericalCoords {
  radius: number;
  phi: number;
  theta: number;
}

const _sphStart: SphericalCoords = { radius: 1, phi: Math.PI * 0.4, theta: 0 };
const _sphEnd: SphericalCoords = { radius: 1, phi: Math.PI * 0.4, theta: 0 };

function fillSpherical(
  dx: number,
  dy: number,
  dz: number,
  out: SphericalCoords,
): SphericalCoords {
  const r = Math.hypot(dx, dy, dz);
  if (r < 1e-6) {
    out.radius = 0.001;
    out.phi = Math.PI * 0.4;
    out.theta = 0;
    return out;
  }
  const cosPhi = Math.max(-1, Math.min(1, dy / r));
  out.radius = r;
  out.phi = Math.acos(cosPhi);
  out.theta = Math.atan2(dx, dz);
  return out;
}

function clampStopIndex(idx: number): 0 | 1 | 2 | 3 {
  const mod = ((Math.trunc(idx) % 4) + 4) % 4;
  return mod as 0 | 1 | 2 | 3;
}

export function createTourCameraPose(): TourCameraPose {
  const overview = LOOM_TOUR_STOPS[3];
  return {
    pos: [overview.cameraPos[0], overview.cameraPos[1], overview.cameraPos[2]],
    target: [overview.cameraTarget[0], overview.cameraTarget[1], overview.cameraTarget[2]],
    glideProgress: 1,
    stopIndex: 0,
  };
}

export function createInitialLoomTourState(): LoomTourState {
  const overview = LOOM_TOUR_STOPS[3];
  return {
    active: false,
    stopIndex: 0,
    phase: 'GLIDING',
    elapsedSec: 0,
    fromPos: overview.cameraPos,
    fromTarget: overview.cameraTarget,
    transitionSeq: 0,
  };
}

export function startLoomTour(
  fromPos: Vec3Tuple,
  fromTarget: Vec3Tuple,
  initialStopIndex = 0,
  prevTransitionSeq = 0,
): LoomTourState {
  return {
    active: true,
    stopIndex: clampStopIndex(initialStopIndex),
    phase: 'GLIDING',
    elapsedSec: 0,
    fromPos: [fromPos[0], fromPos[1], fromPos[2]],
    fromTarget: [fromTarget[0], fromTarget[1], fromTarget[2]],
    transitionSeq: prevTransitionSeq + 1,
  };
}

export function stopLoomTour(state: LoomTourState): LoomTourState {
  if (!state.active) return state;
  return {
    ...state,
    active: false,
  };
}

export function jumpToLoomTourStop(
  state: LoomTourState,
  nextStopIndex: number,
  currentPos: Vec3Tuple,
  currentTarget: Vec3Tuple,
): LoomTourState {
  return {
    active: true,
    stopIndex: clampStopIndex(nextStopIndex),
    phase: 'GLIDING',
    elapsedSec: 0,
    fromPos: [currentPos[0], currentPos[1], currentPos[2]],
    fromTarget: [currentTarget[0], currentTarget[1], currentTarget[2]],
    transitionSeq: state.transitionSeq + 1,
  };
}

export function advanceLoomTour(
  state: LoomTourState,
  rawDtSec: number,
  paused = false,
  maxStepSec = 0.05,
): LoomTourAdvanceResult {
  if (!state.active || paused || !Number.isFinite(rawDtSec) || rawDtSec <= 0) {
    return { state, stopChanged: false };
  }

  const dt = Math.min(Math.max(0.01, maxStepSec), rawDtSec);
  const stop = LOOM_TOUR_STOPS[state.stopIndex];
  const nextElapsed = state.elapsedSec + dt;

  if (state.phase === 'GLIDING') {
    if (nextElapsed >= stop.glideDurationSec) {
      return {
        state: {
          ...state,
          phase: 'DWELLING',
          elapsedSec: nextElapsed - stop.glideDurationSec,
        },
        stopChanged: false,
      };
    }
    return {
      state: {
        ...state,
        elapsedSec: nextElapsed,
      },
      stopChanged: false,
    };
  }

  // DWELLING
  if (nextElapsed >= stop.dwellDurationSec) {
    const nextIdx = clampStopIndex(state.stopIndex + 1);
    return {
      state: {
        active: true,
        stopIndex: nextIdx,
        phase: 'GLIDING',
        elapsedSec: nextElapsed - stop.dwellDurationSec,
        fromPos: stop.cameraPos,
        fromTarget: stop.cameraTarget,
        transitionSeq: state.transitionSeq + 1,
      },
      stopChanged: true,
    };
  }

  return {
    state: {
      ...state,
      elapsedSec: nextElapsed,
    },
    stopChanged: false,
  };
}

/**
 * Evaluates C2 smoothstep spherical offset + linear target interpolation into a pre-allocated pose.
 * Strictly allocates ZERO objects so rAF frames stay 0-GC.
 */
export function evaluateLoomTourCamera(
  state: LoomTourState,
  outPose: TourCameraPose,
): TourCameraPose {
  const stop = LOOM_TOUR_STOPS[state.stopIndex];
  outPose.stopIndex = state.stopIndex;

  const t0x = state.fromTarget[0];
  const t0y = state.fromTarget[1];
  const t0z = state.fromTarget[2];
  const t1x = stop.cameraTarget[0];
  const t1y = stop.cameraTarget[1];
  const t1z = stop.cameraTarget[2];

  if (state.phase === 'GLIDING') {
    const u = stop.glideDurationSec > 0 ? state.elapsedSec / stop.glideDurationSec : 1;
    const s = c2Smootherstep(u);
    outPose.glideProgress = s;

    const tx = t0x + (t1x - t0x) * s;
    const ty = t0y + (t1y - t0y) * s;
    const tz = t0z + (t1z - t0z) * s;

    fillSpherical(
      state.fromPos[0] - t0x,
      state.fromPos[1] - t0y,
      state.fromPos[2] - t0z,
      _sphStart,
    );
    fillSpherical(
      stop.cameraPos[0] - t1x,
      stop.cameraPos[1] - t1y,
      stop.cameraPos[2] - t1z,
      _sphEnd,
    );

    const radius = _sphStart.radius + (_sphEnd.radius - _sphStart.radius) * s;
    const phi = Math.max(
      0.16,
      Math.min(Math.PI * 0.48, _sphStart.phi + (_sphEnd.phi - _sphStart.phi) * s),
    );
    const theta = _sphStart.theta + shortestAngleDelta(_sphStart.theta, _sphEnd.theta) * s;

    const sinPhi = Math.sin(phi);
    outPose.target[0] = tx;
    outPose.target[1] = ty;
    outPose.target[2] = tz;
    outPose.pos[0] = tx + radius * sinPhi * Math.sin(theta);
    outPose.pos[1] = ty + radius * Math.cos(phi);
    outPose.pos[2] = tz + radius * sinPhi * Math.cos(theta);
    return outPose;
  }

  // DWELLING: gentle C2 organic dolly parallax drift around stop viewpoint
  outPose.glideProgress = 1;
  const dwellFrac = stop.dwellDurationSec > 0 ? Math.min(1, state.elapsedSec / stop.dwellDurationSec) : 0;
  const driftEnv = Math.sin(c2Smootherstep(dwellFrac) * Math.PI);

  fillSpherical(
    stop.cameraPos[0] - t1x,
    stop.cameraPos[1] - t1y,
    stop.cameraPos[2] - t1z,
    _sphEnd,
  );
  const theta = _sphEnd.theta + stop.orbitDriftRad * driftEnv;
  const phi = Math.max(0.16, Math.min(Math.PI * 0.48, _sphEnd.phi - 0.015 * driftEnv));
  const sinPhi = Math.sin(phi);

  outPose.target[0] = t1x;
  outPose.target[1] = t1y;
  outPose.target[2] = t1z;
  outPose.pos[0] = t1x + _sphEnd.radius * sinPhi * Math.sin(theta);
  outPose.pos[1] = t1y + _sphEnd.radius * Math.cos(phi);
  outPose.pos[2] = t1z + _sphEnd.radius * sinPhi * Math.cos(theta);
  return outPose;
}
