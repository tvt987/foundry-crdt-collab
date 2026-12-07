import type { CollabActivityPhaseId } from './collabActivityDirector';

export type TourStopId =
  | 'LOOM_SHUTTLES'
  | 'PARTITION_BLAST_DOORS'
  | 'MERGE_ESCAPEMENT'
  | 'CONVERGENCE_SEAL';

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
    id: 'LOOM_SHUTTLES',
    index: 0,
    stepTag: '01',
    titleEn: 'Twin Brass Weaving Shuttles & Vector-Clock Bridge',
    titleVi: 'Cặp Con Thoi Đồng Thau & Cầu Quả Lắc Vector-Clock',
    shortEn: 'Shuttles & Bridge',
    shortVi: 'Con Thoi & Cầu',
    subtitleEn:
      'Autonomous Replica-A & Replica-B brass weaving shuttles stream RGA/LWW deltas beneath the Vector-Clock pendulum bridge',
    subtitleVi:
      'Cặp con thoi đồng thau Replica-A & Replica-B dệt song song gói delta RGA/LWW dưới cầu quả lắc Vector-Clock',
    syncedPhase: 'CO_EDITING',
    cameraPos: [-1.85, 5.85, 19.4],
    cameraTarget: [0.15, 2.35, -0.15],
    glideDurationSec: 1.05,
    dwellDurationSec: 5.2,
    orbitDriftRad: 0.045,
  },
  {
    id: 'PARTITION_BLAST_DOORS',
    index: 1,
    stepTag: '02',
    titleEn: 'Network-Partition Blast-Doors & Clock Drift',
    titleVi: 'Cửa Chống Nổ Phân Vùng & Lệch Pha Quả Lắc',
    shortEn: 'Blast-Doors',
    shortVi: 'Cửa Phân Vùng',
    subtitleEn:
      'Mechanical air-gap blast-doors slam shut across the gossip bridge while Vector-Clock pendulums swing out-of-phase in amber',
    subtitleVi:
      'Cửa chống nổ cách ly cơ khí sập kín cầu gossip trong khi cặp quả lắc Vector-Clock dao động lệch pha hổ phách',
    syncedPhase: 'OFFLINE_SPLIT',
    cameraPos: [2.1, 4.4, 9.8],
    cameraTarget: [0.15, 3.05, -0.55],
    glideDurationSec: 1.45,
    dwellDurationSec: 5.2,
    orbitDriftRad: 0.05,
  },
  {
    id: 'MERGE_ESCAPEMENT',
    index: 2,
    stepTag: '03',
    titleEn: 'Optical Bridge Surge & Deterministic CRDT Merge',
    titleVi: 'Xung Cầu Quang Học & Hợp Nhất CRDT Xác Định',
    shortEn: 'Merge Bridge',
    shortVi: 'Cầu Hợp Nhất',
    subtitleEn:
      'Blast-doors retract with an emerald optical bridge surge as Replica-A & Replica-B delta threads interleave with zero loss',
    subtitleVi:
      'Cửa cách ly mở rộng cùng xung quang học ngọc lục bảo khi luồng delta Replica-A & Replica-B đan xen không mất dữ liệu',
    syncedPhase: 'CRDT_MERGE',
    cameraPos: [9.4, 4.75, 11.4],
    cameraTarget: [3.1, 2.35, -0.2],
    glideDurationSec: 1.5,
    dwellDurationSec: 5.2,
    orbitDriftRad: -0.045,
  },
  {
    id: 'CONVERGENCE_SEAL',
    index: 3,
    stepTag: '04',
    titleEn: 'Harmonic Pendulum Lock & Identical SHA-256 Seal',
    titleVi: 'Khóa Đồng Bộ Quả Lắc & Ấn Chứng SHA-256',
    shortEn: 'SHA-256 Seal',
    shortVi: 'Ấn Chứng SHA-256',
    subtitleEn:
      'Vector-Clock pendulums lock in emerald synchrony beneath the crowning Identical SHA-256 Seal uniting all three replicas',
    subtitleVi:
      'Cặp quả lắc Vector-Clock khóa đồng pha ngọc lục bảo dưới ấn chứng SHA-256 đồng nhất toàn cụm ba bản sao',
    syncedPhase: 'BIT_IDENTICAL',
    cameraPos: [0.15, 7.2, 20.6],
    cameraTarget: [0.15, 2.05, 0.25],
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
