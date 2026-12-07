export type CollabActivityPhaseId =
  | 'CO_EDITING'
  | 'OFFLINE_SPLIT'
  | 'CRDT_MERGE'
  | 'BIT_IDENTICAL';

export interface CollabPhaseDescriptor {
  readonly id: CollabActivityPhaseId;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly durationSec: number;
  readonly labelEn: string;
  readonly labelVi: string;
  readonly statusEn: string;
  readonly statusVi: string;
  readonly accentHex: string;
  readonly clusterMode: 'connected' | 'partitioned' | 'merging' | 'converged';
}

export interface CollabDirectorState {
  readonly phase: CollabActivityPhaseId;
  readonly autoCycle: boolean;
  readonly phaseElapsedSec: number;
  readonly transitionSeq: number;
  readonly burstAgeSec: number;
}

export interface CollabChoreographyTargets {
  readonly phase: CollabActivityPhaseId;
  /** Replica-A indigo/gold weaving-loom shuttle cadence multiplier */
  readonly shuttleATempo: number;
  /** Replica-B emerald/brass weaving-loom shuttle cadence multiplier */
  readonly shuttleBTempo: number;
  /** 0 = dead-lock harmonic emerald synchrony, 1 = wide out-of-phase amber divergence */
  readonly pendulumPhaseSpread: number;
  /** Counter-rotating InstancedMesh brass clockwork gear speed multiplier */
  readonly clockworkGearSpeed: number;
  /** 0..1 illumination & elevation of the crowning Identical SHA-256 Seal */
  readonly sha256SealLock: number;
  /** 0 = retracted open with optical bridge, 1 = slammed shut with glowing isolation chevrons */
  readonly blastDoorClosure: number;
  readonly deltaFlowRate: number;
  readonly deltaBurstDensity: number;
  readonly localQueueMode: number;
  readonly convergenceRingGlow: number;
  readonly convergenceCrownStrength: number;
  readonly autoHealBurstPulse: number;
}

export const COLLAB_PHASE_ORDER: readonly CollabActivityPhaseId[] = [
  'CO_EDITING',
  'OFFLINE_SPLIT',
  'CRDT_MERGE',
  'BIT_IDENTICAL',
];

export const COLLAB_PHASES: Readonly<Record<CollabActivityPhaseId, CollabPhaseDescriptor>> = {
  CO_EDITING: {
    id: 'CO_EDITING',
    stepNumber: 1,
    durationSec: 5.5,
    labelEn: 'Loom Weaving',
    labelVi: 'Dệt Khung Song Song',
    statusEn:
      'Replica-A & Replica-B brass weaving shuttles stream concurrent RGA/LWW delta threads across the optical loom',
    statusVi:
      'Cặp con thoi đồng thau Replica-A & Replica-B dệt song song luồng delta RGA/LWW qua khung dệt quang học',
    accentHex: '#1d4ed8',
    clusterMode: 'connected',
  },
  OFFLINE_SPLIT: {
    id: 'OFFLINE_SPLIT',
    stepNumber: 2,
    durationSec: 5.5,
    labelEn: 'Blast-Door Split',
    labelVi: 'Sập Cửa Phân Vùng',
    statusEn:
      'Partition blast-doors slam shut — Vector-Clock pendulums swing out-of-phase in amber while replicas queue locally at 0ms',
    statusVi:
      'Cửa chống nổ phân vùng sập kín — quả lắc Vector-Clock lệch pha hổ phách, hai bản sao dệt cục bộ 0ms',
    accentHex: '#d97706',
    clusterMode: 'partitioned',
  },
  CRDT_MERGE: {
    id: 'CRDT_MERGE',
    stepNumber: 3,
    durationSec: 5.5,
    labelEn: 'CRDT Merge',
    labelVi: 'Hợp Nhất CRDT',
    statusEn:
      'Blast-doors retract with an emerald optical bridge surge — concurrent shuttle threads interleave deterministically',
    statusVi:
      'Cửa cách ly mở cùng xung quang học ngọc lục bảo — luồng delta từ hai con thoi đan xen hợp nhất 0 mất dữ liệu',
    accentHex: '#0f766e',
    clusterMode: 'merging',
  },
  BIT_IDENTICAL: {
    id: 'BIT_IDENTICAL',
    stepNumber: 4,
    durationSec: 5.5,
    labelEn: 'SHA-256 Lock',
    labelVi: 'Khóa SHA-256',
    statusEn:
      'Vector-Clock pendulums snap into dead-lock emerald synchrony beneath the crowning Identical SHA-256 Seal',
    statusVi:
      'Cặp quả lắc Vector-Clock khóa đồng pha ngọc lục bảo dưới ấn chứng SHA-256 đồng nhất tuyệt đối',
    accentHex: '#059669',
    clusterMode: 'converged',
  },
};

export function createInitialCollabDirectorState(
  initialPhase: CollabActivityPhaseId = 'CO_EDITING',
  autoCycle = false,
): CollabDirectorState {
  return {
    phase: initialPhase,
    autoCycle,
    phaseElapsedSec: 0,
    transitionSeq: 0,
    burstAgeSec: initialPhase === 'CRDT_MERGE' ? 0 : 10,
  };
}

export function getNextCollabPhase(phase: CollabActivityPhaseId): CollabActivityPhaseId {
  const idx = COLLAB_PHASE_ORDER.indexOf(phase);
  return COLLAB_PHASE_ORDER[(idx + 1) % COLLAB_PHASE_ORDER.length];
}

export function getPreviousCollabPhase(phase: CollabActivityPhaseId): CollabActivityPhaseId {
  const idx = COLLAB_PHASE_ORDER.indexOf(phase);
  return COLLAB_PHASE_ORDER[(idx - 1 + COLLAB_PHASE_ORDER.length) % COLLAB_PHASE_ORDER.length];
}

export function selectCollabPhase(
  state: CollabDirectorState,
  nextPhase: CollabActivityPhaseId,
  options?: { readonly preserveAutoCycle?: boolean },
): CollabDirectorState {
  const shouldBurst = nextPhase === 'CRDT_MERGE' || nextPhase === 'BIT_IDENTICAL';
  return {
    phase: nextPhase,
    autoCycle: options?.preserveAutoCycle ? state.autoCycle : false,
    phaseElapsedSec: 0,
    transitionSeq: state.transitionSeq + 1,
    burstAgeSec: shouldBurst ? 0 : 10,
  };
}

export function toggleCollabAutoCycle(state: CollabDirectorState): CollabDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
    phaseElapsedSec: 0,
  };
}

export function advanceCollabDirector(
  state: CollabDirectorState,
  rawDtSec: number,
  paused = false,
): CollabDirectorState {
  if (paused || !Number.isFinite(rawDtSec) || rawDtSec <= 0) {
    return state;
  }
  const dt = Math.min(0.05, rawDtSec);
  const nextElapsed = state.phaseElapsedSec + dt;
  const nextBurstAge = Math.min(10, state.burstAgeSec + dt);

  if (!state.autoCycle) {
    return {
      ...state,
      phaseElapsedSec: nextElapsed,
      burstAgeSec: nextBurstAge,
    };
  }

  const descriptor = COLLAB_PHASES[state.phase];
  if (nextElapsed >= descriptor.durationSec) {
    const nextPhase = getNextCollabPhase(state.phase);
    const shouldBurst = nextPhase === 'CRDT_MERGE' || nextPhase === 'BIT_IDENTICAL';
    return {
      phase: nextPhase,
      autoCycle: true,
      phaseElapsedSec: nextElapsed - descriptor.durationSec,
      transitionSeq: state.transitionSeq + 1,
      burstAgeSec: shouldBurst ? 0 : 10,
    };
  }

  return {
    ...state,
    phaseElapsedSec: nextElapsed,
    burstAgeSec: nextBurstAge,
  };
}

export function evaluateCollabChoreography(
  state: CollabDirectorState,
): CollabChoreographyTargets {
  const burstProgress = Math.max(0, 1 - state.burstAgeSec / 2.4);
  const autoHealBurstPulse =
    state.phase === 'CRDT_MERGE'
      ? Math.max(0.38, burstProgress)
      : state.phase === 'BIT_IDENTICAL'
        ? burstProgress * 0.65
        : 0;

  switch (state.phase) {
    case 'CO_EDITING':
      return {
        phase: 'CO_EDITING',
        shuttleATempo: 1.35,
        shuttleBTempo: 1.42,
        pendulumPhaseSpread: 0.24,
        clockworkGearSpeed: 1.0,
        sha256SealLock: 0.2,
        blastDoorClosure: 0.0,
        deltaFlowRate: 0.72,
        deltaBurstDensity: 0.7,
        localQueueMode: 0.0,
        convergenceRingGlow: 0.58,
        convergenceCrownStrength: 0.16,
        autoHealBurstPulse: 0.0,
      };
    case 'OFFLINE_SPLIT':
      return {
        phase: 'OFFLINE_SPLIT',
        shuttleATempo: 1.68,
        shuttleBTempo: 1.76,
        pendulumPhaseSpread: 1.0,
        clockworkGearSpeed: 0.42,
        sha256SealLock: 0.0,
        blastDoorClosure: 1.0,
        deltaFlowRate: 0.94,
        deltaBurstDensity: 0.82,
        localQueueMode: 1.0,
        convergenceRingGlow: 0.12,
        convergenceCrownStrength: 0.0,
        autoHealBurstPulse: 0.0,
      };
    case 'CRDT_MERGE':
      return {
        phase: 'CRDT_MERGE',
        shuttleATempo: 2.05,
        shuttleBTempo: 2.05,
        pendulumPhaseSpread: 0.28,
        clockworkGearSpeed: 2.15,
        sha256SealLock: 0.62,
        blastDoorClosure: 0.0,
        deltaFlowRate: 1.62,
        deltaBurstDensity: 1.0,
        localQueueMode: 0.0,
        convergenceRingGlow: 1.0,
        convergenceCrownStrength: 0.68,
        autoHealBurstPulse,
      };
    case 'BIT_IDENTICAL':
      return {
        phase: 'BIT_IDENTICAL',
        shuttleATempo: 0.68,
        shuttleBTempo: 0.68,
        pendulumPhaseSpread: 0.0,
        clockworkGearSpeed: 1.25,
        sha256SealLock: 1.0,
        blastDoorClosure: 0.0,
        deltaFlowRate: 0.56,
        deltaBurstDensity: 0.58,
        localQueueMode: 0.0,
        convergenceRingGlow: 1.0,
        convergenceCrownStrength: 1.0,
        autoHealBurstPulse,
      };
  }
}
