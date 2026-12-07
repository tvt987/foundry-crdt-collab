import { describe, expect, it } from 'vitest';
import {
  COLLAB_PHASES,
  COLLAB_PHASE_ORDER,
  advanceCollabDirector,
  createInitialCollabDirectorState,
  evaluateCollabChoreography,
  getNextCollabPhase,
  getPreviousCollabPhase,
  selectCollabPhase,
  toggleCollabAutoCycle,
} from './collabActivityDirector';

describe('Wave 18 CRDT Live Collaboration Activity Director', () => {
  it('defines 4 ordered choreography phases with clean emoji-free EN & VI labels', () => {
    expect(COLLAB_PHASE_ORDER).toEqual([
      'CO_EDITING',
      'OFFLINE_SPLIT',
      'CRDT_MERGE',
      'BIT_IDENTICAL',
    ]);

    const emojiRe = /[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/;
    const forbiddenHumanRe = /\b(?:minh|elena|engineer|architect minh|lead elena)\b/i;
    COLLAB_PHASE_ORDER.forEach((id, idx) => {
      const desc = COLLAB_PHASES[id];
      expect(desc.stepNumber).toBe(idx + 1);
      expect(desc.durationSec).toBeGreaterThan(2);
      expect(desc.labelEn.length).toBeGreaterThan(0);
      expect(desc.labelVi.length).toBeGreaterThan(0);
      expect(emojiRe.test(desc.labelEn)).toBe(false);
      expect(emojiRe.test(desc.labelVi)).toBe(false);
      expect(emojiRe.test(desc.statusEn)).toBe(false);
      expect(emojiRe.test(desc.statusVi)).toBe(false);
      expect(forbiddenHumanRe.test(desc.labelEn)).toBe(false);
      expect(forbiddenHumanRe.test(desc.statusEn)).toBe(false);
    });
  });

  it('cycles forward and backward cleanly across all 4 phases', () => {
    expect(getNextCollabPhase('CO_EDITING')).toBe('OFFLINE_SPLIT');
    expect(getNextCollabPhase('OFFLINE_SPLIT')).toBe('CRDT_MERGE');
    expect(getNextCollabPhase('CRDT_MERGE')).toBe('BIT_IDENTICAL');
    expect(getNextCollabPhase('BIT_IDENTICAL')).toBe('CO_EDITING');

    expect(getPreviousCollabPhase('CO_EDITING')).toBe('BIT_IDENTICAL');
    expect(getPreviousCollabPhase('CRDT_MERGE')).toBe('OFFLINE_SPLIT');
  });

  it('handles manual phase selection, burst reset, and auto-cycle toggle', () => {
    const init = createInitialCollabDirectorState();
    expect(init.phase).toBe('CO_EDITING');
    expect(init.autoCycle).toBe(false);

    const cycling = toggleCollabAutoCycle(init);
    expect(cycling.autoCycle).toBe(true);

    const merge = selectCollabPhase(cycling, 'CRDT_MERGE');
    expect(merge.phase).toBe('CRDT_MERGE');
    expect(merge.autoCycle).toBe(false);
    expect(merge.burstAgeSec).toBe(0);
    expect(merge.transitionSeq).toBe(1);

    const preserve = selectCollabPhase(cycling, 'OFFLINE_SPLIT', { preserveAutoCycle: true });
    expect(preserve.phase).toBe('OFFLINE_SPLIT');
    expect(preserve.autoCycle).toBe(true);
  });

  it('advances smoothly with clamped dt, honors paused state, and auto-cycles on duration expiry', () => {
    let state = createInitialCollabDirectorState('CO_EDITING', true);

    // Paused or invalid dt never mutates state
    expect(advanceCollabDirector(state, 0.05, true)).toBe(state);
    expect(advanceCollabDirector(state, -1, false)).toBe(state);
    expect(advanceCollabDirector(state, Number.NaN, false)).toBe(state);

    // Huge raw dt is strictly clamped to 0.05s per tick
    state = advanceCollabDirector(state, 2.5, false);
    expect(state.phaseElapsedSec).toBeCloseTo(0.05, 6);
    expect(state.phase).toBe('CO_EDITING');

    // Step through full CO_EDITING duration (5.5s -> 110 ticks of 0.05s)
    for (let i = 0; i < 110; i++) {
      state = advanceCollabDirector(state, 0.05, false);
    }
    expect(state.phase).toBe('OFFLINE_SPLIT');
    expect(state.transitionSeq).toBe(1);

    // Step through OFFLINE_SPLIT -> CRDT_MERGE
    for (let i = 0; i < 112; i++) {
      state = advanceCollabDirector(state, 0.05, false);
    }
    expect(state.phase).toBe('CRDT_MERGE');
    expect(state.burstAgeSec).toBeLessThan(0.2);

    // Step through CRDT_MERGE -> BIT_IDENTICAL -> CO_EDITING
    for (let i = 0; i < 230; i++) {
      state = advanceCollabDirector(state, 0.05, false);
    }
    expect(state.phase).toBe('CO_EDITING');
  });

  it('produces distinct horological loom targets matching every phase', () => {
    const coEdit = evaluateCollabChoreography(createInitialCollabDirectorState('CO_EDITING'));
    expect(coEdit.blastDoorClosure).toBe(0);
    expect(coEdit.localQueueMode).toBe(0);
    expect(coEdit.shuttleATempo).toBeGreaterThan(1.0);
    expect(coEdit.shuttleBTempo).toBeGreaterThan(1.0);
    expect(coEdit.pendulumPhaseSpread).toBeLessThan(0.4);

    const offline = evaluateCollabChoreography(createInitialCollabDirectorState('OFFLINE_SPLIT'));
    expect(offline.blastDoorClosure).toBe(1);
    expect(offline.localQueueMode).toBe(1);
    expect(offline.pendulumPhaseSpread).toBe(1);
    expect(offline.sha256SealLock).toBe(0);
    expect(offline.convergenceCrownStrength).toBe(0);

    const merge = evaluateCollabChoreography(createInitialCollabDirectorState('CRDT_MERGE'));
    expect(merge.blastDoorClosure).toBe(0);
    expect(merge.localQueueMode).toBe(0);
    expect(merge.clockworkGearSpeed).toBeGreaterThan(1.8);
    expect(merge.deltaFlowRate).toBeGreaterThan(coEdit.deltaFlowRate);
    expect(merge.deltaBurstDensity).toBe(1);
    expect(merge.autoHealBurstPulse).toBeGreaterThan(0.8);

    const identical = evaluateCollabChoreography(
      selectCollabPhase(createInitialCollabDirectorState('CRDT_MERGE'), 'BIT_IDENTICAL'),
    );
    expect(identical.convergenceCrownStrength).toBe(1);
    expect(identical.convergenceRingGlow).toBe(1);
    expect(identical.sha256SealLock).toBe(1);
    expect(identical.pendulumPhaseSpread).toBe(0);
  });
});
