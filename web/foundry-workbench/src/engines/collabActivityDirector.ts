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
  readonly minhTypingTempo: number;
  readonly elenaTypingTempo: number;
  readonly minhLookAtCenter: number;
  readonly elenaLookAtCenter: number;
  readonly celebrateLevel: number;
  readonly deltaFlowRate: number;
  readonly deltaBurstDensity: number;
  readonly localQueueMode: number;
  readonly partitionShieldStrength: number;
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
    labelEn: 'Co-Editing',
    labelVi: 'Đồng Soạn Thảo 2 Châu Lục',
    statusEn: 'Minh (SG) & Elena (EU) stream concurrent cyan/gold deltas into the Loom',
    statusVi: 'Minh (SG) & Elena (EU) truyền song song gói delta lục lam & vàng vào Khung Dệt',
    accentHex: '#0284c7',
    clusterMode: 'connected',
  },
  OFFLINE_SPLIT: {
    id: 'OFFLINE_SPLIT',
    stepNumber: 2,
    durationSec: 5.5,
    labelEn: 'Offline Split',
    labelVi: 'Chỉnh Sửa Ngoại Tuyến',
    statusEn: 'Amber partition veil active — both engineers edit locally at 0ms',
    statusVi: 'Rào phân vùng hổ phách kích hoạt — cả hai kỹ sư chỉnh sửa cục bộ 0ms',
    accentHex: '#d97706',
    clusterMode: 'partitioned',
  },
  CRDT_MERGE: {
    id: 'CRDT_MERGE',
    stepNumber: 3,
    durationSec: 5.5,
    labelEn: 'CRDT Merge',
    labelVi: 'Hợp Nhất Không Xung Đột',
    statusEn: 'Partition lifted — cyan + gold delta bursts interleave with 0 data loss',
    statusVi: 'Gỡ phân vùng — luồng delta lục lam + vàng đan xen hợp nhất 0 mất dữ liệu',
    accentHex: '#0f766e',
    clusterMode: 'merging',
  },
  BIT_IDENTICAL: {
    id: 'BIT_IDENTICAL',
    stepNumber: 4,
    durationSec: 5.5,
    labelEn: 'Bit-Identical',
    labelVi: 'Hội Tụ Đồng Nhất 100%',
    statusEn: 'Emerald SEC crown locks both desks on an identical SHA-256 state hash',
    statusVi: 'Vương miện SEC ngọc lục bảo khóa đồng nhất mã băm SHA-256 hai trạm',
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
      ? Math.max(0.35, burstProgress)
      : state.phase === 'BIT_IDENTICAL'
        ? burstProgress * 0.6
        : 0;

  switch (state.phase) {
    case 'CO_EDITING':
      return {
        phase: 'CO_EDITING',
        minhTypingTempo: 1.35,
        elenaTypingTempo: 1.42,
        minhLookAtCenter: 0.28,
        elenaLookAtCenter: 0.28,
        celebrateLevel: 0.0,
        deltaFlowRate: 0.68,
        deltaBurstDensity: 0.66,
        localQueueMode: 0.0,
        partitionShieldStrength: 0.0,
        convergenceRingGlow: 0.58,
        convergenceCrownStrength: 0.14,
        autoHealBurstPulse: 0.0,
      };
    case 'OFFLINE_SPLIT':
      return {
        phase: 'OFFLINE_SPLIT',
        minhTypingTempo: 1.65,
        elenaTypingTempo: 1.72,
        minhLookAtCenter: 0.12,
        elenaLookAtCenter: 0.12,
        celebrateLevel: 0.0,
        deltaFlowRate: 0.92,
        deltaBurstDensity: 0.78,
        localQueueMode: 1.0,
        partitionShieldStrength: 1.0,
        convergenceRingGlow: 0.16,
        convergenceCrownStrength: 0.0,
        autoHealBurstPulse: 0.0,
      };
    case 'CRDT_MERGE':
      return {
        phase: 'CRDT_MERGE',
        minhTypingTempo: 1.95,
        elenaTypingTempo: 1.95,
        minhLookAtCenter: 0.72,
        elenaLookAtCenter: 0.72,
        celebrateLevel: 0.22,
        deltaFlowRate: 1.55,
        deltaBurstDensity: 1.0,
        localQueueMode: 0.0,
        partitionShieldStrength: 0.0,
        convergenceRingGlow: 1.0,
        convergenceCrownStrength: 0.62,
        autoHealBurstPulse,
      };
    case 'BIT_IDENTICAL':
      return {
        phase: 'BIT_IDENTICAL',
        minhTypingTempo: 0.55,
        elenaTypingTempo: 0.55,
        minhLookAtCenter: 0.88,
        elenaLookAtCenter: 0.88,
        celebrateLevel: 1.0,
        deltaFlowRate: 0.52,
        deltaBurstDensity: 0.54,
        localQueueMode: 0.0,
        partitionShieldStrength: 0.0,
        convergenceRingGlow: 1.0,
        convergenceCrownStrength: 1.0,
        autoHealBurstPulse,
      };
  }
}
