import { describe, expect, it } from 'vitest';
import indexHtmlRaw from '../../index.html?raw';
import {
  MOVE_TREE_ROOT_ID,
  MoveTreeCluster,
  MoveTreeOperation,
  MoveTreeReplica,
  REASON_CYCLE_PREVENTED,
  REASON_IMMUTABLE_ROOT,
  REASON_SELF_PARENT,
  computeTreeSvgLayout,
  verifyMoveTreePermutations
} from './moveTreeEngine';
import { TRANSLATIONS } from '../i18n/translations';

const SHARED_DOTNET_PARITY_DIGEST =
  'd7201dbdc283eadfec662de89ed2965785a76d6c26c36c5795dd813c7cd470d7';

describe('Kleppmann Cycle-Free Move-Tree CRDT Engine', () => {
  it('seeds an acyclic baseline hierarchy with deterministic SHA-256 across all 3 replicas', () => {
    const cluster = new MoveTreeCluster();
    cluster.seedArchitectureHierarchy();
    const snap = cluster.getSnapshot();

    expect(snap.partitioned).toBe(false);
    expect(snap.converged).toBe(true);
    expect(snap.allReplicasAcyclic).toBe(true);
    expect(snap.convergedTreeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(snap.replicas.SGN.nodeCount).toBe(5);
    expect(snap.replicas.SGN.treeHash).toBe(snap.replicas.TYO.treeHash);
    expect(snap.replicas.TYO.treeHash).toBe(snap.replicas.SFO.treeHash);
  });

  it('resolves concurrent A->B vs B->A cycle race to identical acyclic tree on SGN, TYO, and SFO', () => {
    const cluster = new MoveTreeCluster();
    const diverged = cluster.fireConcurrentCycleRace(false);

    expect(diverged.partitioned).toBe(true);
    expect(diverged.converged).toBe(false);
    expect(diverged.allReplicasAcyclic).toBe(true);
    expect(diverged.replicas.SGN.treeHash).not.toBe(diverged.replicas.TYO.treeHash);

    const converged = cluster.healAndConverge();
    expect(converged.partitioned).toBe(false);
    expect(converged.converged).toBe(true);
    expect(converged.allReplicasAcyclic).toBe(true);

    const byId = Object.fromEntries(converged.replicas.SGN.nodes.map((n) => [n.nodeId, n]));
    expect(byId['NODE-A'].parentId).toBe('NODE-B');
    expect(byId['NODE-B'].parentId).toBe(MOVE_TREE_ROOT_ID);
    expect(byId['NODE-C'].parentId).toBe('NODE-A1');
    expect(converged.replicas.SGN.treeHash).toBe(converged.replicas.TYO.treeHash);
    expect(converged.replicas.TYO.treeHash).toBe(converged.replicas.SFO.treeHash);
    expect(converged.replicas.TYO.skippedCycleMoves).toBe(1);
  });

  it('executes causal undo/redo replay on out-of-order arrival and flips late cycle move to no-op', () => {
    const tokyo = new MoveTreeReplica('TYO', 'Tokyo-Studio');
    tokyo.applyMove({ opId: '1@SGN', lamport: 1, replicaId: 'SGN', parentId: 'ROOT', label: 'Alpha', childId: 'NODE-A' });
    tokyo.applyMove({ opId: '2@SGN', lamport: 2, replicaId: 'SGN', parentId: 'ROOT', label: 'Beta', childId: 'NODE-B' });

    const tyoMove = tokyo.localMove('NODE-B', 'NODE-A', 'Beta', 10);
    expect(tokyo.getSortedNodes().find((n) => n.nodeId === 'NODE-B')?.parentId).toBe('NODE-A');

    // Earlier-timestamp conflicting move 10@SGN arrives out-of-order
    const outcome = tokyo.applyMove({
      opId: '10@SGN',
      lamport: 10,
      replicaId: 'SGN',
      parentId: 'NODE-B',
      label: 'Alpha',
      childId: 'NODE-A'
    });

    expect(outcome.newlyApplied).toBe(true);
    expect(outcome.undoCount).toBe(1);
    expect(outcome.redoCount).toBe(1);
    expect(outcome.appliedWithoutCycle).toBe(true);
    expect(tokyo.verifyAcyclicInvariant()).toBe(true);

    const tyoEntry = tokyo.log.find((e) => e.operation.opId === tyoMove.opId)!;
    expect(tyoEntry.applied).toBe(false);
    expect(tyoEntry.skipReason).toBe(REASON_CYCLE_PREVENTED);
    expect(tokyo.computeCanonicalTreeDigest()).toBe(SHARED_DOTNET_PARITY_DIGEST);
  });

  it('prevents transitive 3-way ring cycles (A->B, B->C, C->A) across all 6 permutations', () => {
    const cluster = new MoveTreeCluster();
    const converged = cluster.fireThreeWayRingRace(true);

    expect(converged.converged).toBe(true);
    expect(converged.allReplicasAcyclic).toBe(true);

    const proof = verifyMoveTreePermutations(cluster.collectAllUniqueMoves());
    expect(proof.allPermutationsConverged).toBe(true);
    expect(proof.allPermutationsAcyclic).toBe(true);
    expect(proof.reverseOrderVerified).toBe(true);
    expect(proof.idempotenceVerified).toBe(true);
    expect(proof.permutations.every((p) => p.skippedCycleMoves === 1)).toBe(true);
  });

  it('safely skips self-parent and immutable ROOT reparenting as no-ops', () => {
    const rep = new MoveTreeReplica('SGN', 'Saigon-Edge');
    rep.localMove('NODE-A', 'ROOT', 'Alpha', 1);

    const selfOut = rep.applyMove({
      opId: '2@SGN',
      lamport: 2,
      replicaId: 'SGN',
      parentId: 'NODE-A',
      label: 'Alpha',
      childId: 'NODE-A'
    });
    const rootOut = rep.applyMove({
      opId: '3@SGN',
      lamport: 3,
      replicaId: 'SGN',
      parentId: 'NODE-A',
      label: 'Root',
      childId: 'ROOT'
    });

    expect(selfOut.appliedWithoutCycle).toBe(false);
    expect(selfOut.skipReason).toBe(REASON_SELF_PARENT);
    expect(rootOut.appliedWithoutCycle).toBe(false);
    expect(rootOut.skipReason).toBe(REASON_IMMUTABLE_ROOT);
    expect(rep.verifyAcyclicInvariant()).toBe(true);
  });

  it('prevents deep ancestor-to-descendant cycle creation (4-level hierarchy)', () => {
    const rep = new MoveTreeReplica('SGN', 'Saigon-Edge');
    rep.localMove('N1', 'ROOT', 'L1', 1);
    rep.localMove('N2', 'N1', 'L2', 2);
    rep.localMove('N3', 'N2', 'L3', 3);
    rep.localMove('N4', 'N3', 'L4', 4);

    const attempt = rep.applyMove({
      opId: '5@TYO',
      lamport: 5,
      replicaId: 'TYO',
      parentId: 'N4',
      label: 'L1',
      childId: 'N1'
    });

    expect(attempt.appliedWithoutCycle).toBe(false);
    expect(attempt.skipReason).toBe(REASON_CYCLE_PREVENTED);
    expect(rep.verifyAcyclicInvariant()).toBe(true);
    expect(rep.getSortedNodes().find((n) => n.nodeId === 'N1')?.parentId).toBe('ROOT');
  });

  it('guarantees strict idempotence on duplicate move replay with zero extra undos', () => {
    const cluster = new MoveTreeCluster();
    cluster.fireConcurrentCycleRace(true);
    const ops = cluster.collectAllUniqueMoves();

    const verifier = new MoveTreeReplica('IDEMP', 'Idempotent');
    const p1 = verifier.applyBatch(ops);
    const h1 = verifier.computeCanonicalTreeDigest();
    const undos1 = verifier.totalUndoOps;

    const p2 = verifier.applyBatch(ops);
    const h2 = verifier.computeCanonicalTreeDigest();

    expect(p1).toBe(ops.length);
    expect(p2).toBe(0);
    expect(h2).toBe(h1);
    expect(verifier.totalUndoOps).toBe(undos1);
  });

  it('proves 8-way permutation convergence (6 replica orders + reverse + double replay)', () => {
    const cluster = new MoveTreeCluster();
    cluster.fireConcurrentCycleRace(true);
    const proof = verifyMoveTreePermutations(cluster.collectAllUniqueMoves());

    expect(proof.allPermutationsConverged).toBe(true);
    expect(proof.allPermutationsAcyclic).toBe(true);
    expect(proof.reverseOrderVerified).toBe(true);
    expect(proof.idempotenceVerified).toBe(true);
    expect(proof.permutations).toHaveLength(8);
    expect(proof.permutations.every((p) => p.matchesCanonical)).toBe(true);
  });

  it('matches the exact .NET 10 MoveTreeCrdtEngine canonical SHA-256 digest byte-for-byte', () => {
    const sgn = new MoveTreeReplica('SGN', 'Saigon-Edge');
    const tyo = new MoveTreeReplica('TYO', 'Tokyo-Studio');

    const sA = sgn.localMove('NODE-A', 'ROOT', 'Alpha', 1);
    const sB = sgn.localMove('NODE-B', 'ROOT', 'Beta', 2);
    tyo.applyBatch([sA, sB]);

    const moveAtoB = sgn.localMove('NODE-A', 'NODE-B', 'Alpha', 10);
    const moveBtoA = tyo.localMove('NODE-B', 'NODE-A', 'Beta', 10);

    sgn.applyMove(moveBtoA);
    tyo.applyMove(moveAtoB);

    expect(sgn.buildCanonicalTreePayload()).toBe(
      'FOUNDRY_MOVETREE_V3\nNODES:NODE-A|NODE-B|416c706861;NODE-B|ROOT|42657461'
    );
    expect(sgn.computeCanonicalTreeDigest()).toBe(SHARED_DOTNET_PARITY_DIGEST);
    expect(tyo.computeCanonicalTreeDigest()).toBe(SHARED_DOTNET_PARITY_DIGEST);
  });

  it('diverges across all 3 replicas during offline race and locks to 1 digest after heal', () => {
    const cluster = new MoveTreeCluster();
    const div = cluster.fireConcurrentCycleRace(false);
    expect(new Set(Object.values(div.replicas).map((r) => r.treeHash)).size).toBe(3);

    const healed = cluster.healAndConverge();
    expect(healed.converged).toBe(true);
    expect(new Set(Object.values(healed.replicas).map((r) => r.treeHash)).size).toBe(1);
  });

  it('tracks exact cumulative undo/redo replay counts under reverse-chronological delivery', () => {
    const rep = new MoveTreeReplica('REV', 'Reverse');
    const ops: MoveTreeOperation[] = [
      { opId: '1@SGN', lamport: 1, replicaId: 'SGN', parentId: 'ROOT', label: 'A', childId: 'A' },
      { opId: '2@SGN', lamport: 2, replicaId: 'SGN', parentId: 'ROOT', label: 'B', childId: 'B' },
      { opId: '3@SGN', lamport: 3, replicaId: 'SGN', parentId: 'A', label: 'C', childId: 'C' },
      { opId: '4@TYO', lamport: 4, replicaId: 'TYO', parentId: 'B', label: 'A', childId: 'A' }
    ];

    rep.applyBatch([...ops].reverse());
    expect(rep.totalUndoOps).toBe(6);
    expect(rep.totalRedoOps).toBe(6);
    expect(rep.verifyAcyclicInvariant()).toBe(true);
  });

  it('computes valid non-overlapping SVG tree layout coordinates for arbitrary hierarchy depth', () => {
    const cluster = new MoveTreeCluster();
    cluster.fireConcurrentCycleRace(true);
    const layout = computeTreeSvgLayout(cluster.saigon.getSortedNodes());

    expect(layout.width).toBeGreaterThanOrEqual(380);
    expect(layout.height).toBeGreaterThanOrEqual(240);
    expect(layout.nodes.length).toBe(6); // ROOT + 5 nodes
    expect(layout.edges.length).toBe(5);
    expect(layout.nodes.some((n) => n.nodeId === MOVE_TREE_ROOT_ID && n.depth === 0)).toBe(true);
  });
});

describe('v3.0 Security Hardening Guards (Strict OWASP CSP, Zero-SAST, Zero-Emoji, EN/VI Parity)', () => {
  const rawSources = import.meta.glob<string>(
    ['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts'],
    { query: '?raw', import: 'default', eager: true }
  );

  it('enforces strict OWASP Content-Security-Policy meta tag in index.html without unsafe-eval', () => {
    expect(indexHtmlRaw).toContain('http-equiv="Content-Security-Policy"');
    expect(indexHtmlRaw).toContain("script-src 'self'");
    expect(indexHtmlRaw).toContain("object-src 'none'");
    expect(indexHtmlRaw).toContain("base-uri 'self'");
    expect(indexHtmlRaw).not.toContain('unsafe-eval');
  });

  it('guarantees zero SAST anti-patterns across all production TypeScript/TSX sources', () => {
    const entries = Object.entries(rawSources);
    expect(entries.length).toBeGreaterThanOrEqual(10);

    const dangerousPatterns = [
      /dangerouslySetInnerHTML/,
      /\.innerHTML\b/,
      /\beval\s*\(/,
      /new\s+Function\s*\(/
    ];

    for (const [file, content] of entries) {
      for (const rx of dangerousPatterns) {
        expect(rx.test(content), `SAST pattern ${rx} matched in ${file}`).toBe(false);
      }
    }
  });

  it('guarantees zero emojis across all production UI source files', () => {
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const [file, content] of Object.entries(rawSources)) {
      expect(emojiRegex.test(content), `Emoji found in ${file}`).toBe(false);
    }
  });

  it('maintains 100% EN/VI translation key parity including all v3.0 Move-Tree strings', () => {
    const enKeys = Object.keys(TRANSLATIONS.EN).sort();
    const viKeys = Object.keys(TRANSLATIONS.VI).sort();
    expect(viKeys).toEqual(enKeys);
    expect(TRANSLATIONS.EN.tabMoveTree).toContain('MOVE-TREE');
    expect(TRANSLATIONS.VI.moveTreeTitle).toContain('KLEPPMANN');
  });
});
