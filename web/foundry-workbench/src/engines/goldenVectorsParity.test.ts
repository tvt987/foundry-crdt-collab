import { describe, expect, it } from 'vitest';
import goldenVectors from '../../../../tests/golden_vectors.json';
import {
  CrdtOperation,
  CrdtReplica,
  RgaSequence,
  ROOT_KEY,
  SplitBrainCluster,
  VectorClock,
  compareHlc,
  compareLamportId,
  verifyStrongEventualConsistency
} from './crdtEngine';
import {
  computeDeltaHandshakeBytes,
  runBandwidthBenchmark,
  simulateChaoticDelivery
} from './deltaAntiEntropyEngine';
import {
  MoveTreeCluster,
  MoveTreeReplica,
  verifyMoveTreePermutations
} from './moveTreeEngine';

describe('Shared tests/golden_vectors.json Cross-Runtime Parity (.NET 10 <-> TypeScript)', () => {
  it('verifies pinned canonical FOUNDRY_CRDT_V1 SHA-256 digest byte-for-byte', () => {
    const vec = goldenVectors.canonicalV1Digest;
    const replica = new CrdtReplica(vec.replicaId, vec.displayName, vec.initialPhysicalMs);
    replica.localInsertText(0, vec.insertText, vec.insertPhysicalMs);
    replica.localUpsertSpatial(
      vec.spatial.elementId,
      vec.spatial.x,
      vec.spatial.y,
      vec.spatial.width,
      vec.spatial.height,
      vec.spatial.label,
      vec.spatial.fill,
      vec.spatial.physicalMs
    );

    const payload = replica.buildCanonicalStatePayload();
    const digest = replica.computeCanonicalStateDigest();

    for (const sub of vec.expectedPayloadSubstrings) {
      expect(payload).toContain(sub);
    }
    expect(digest).toBe(vec.expectedSha256);
  });

  describe('YATA/RGA Concurrent Insertion Commutativity, Associativity & Idempotence (6! + Reverse + Duplicate)', () => {
    for (const scenario of goldenVectors.rgaConcurrentPermutations) {
      it(`converges scenario "${scenario.id}" identically across all ${scenario.expectedPermutationCount} orders`, () => {
        const sgn = new CrdtReplica('SGN', 'Saigon-Edge', 1_770_000_000_000);
        const tyo = new CrdtReplica('TYO', 'Tokyo-Studio', 1_770_000_000_004);
        const sfo = new CrdtReplica('SFO', 'SanFrancisco-HQ', 1_770_000_000_008);
        const replicas: Record<string, CrdtReplica> = { SGN: sgn, TYO: tyo, SFO: sfo };

        const allOps: CrdtOperation[] = [];
        if (scenario.baselineText.length > 0) {
          const baseOps = sgn.localInsertText(0, scenario.baselineText, 1_770_000_000_100);
          tyo.applyBatch(baseOps);
          sfo.applyBatch(baseOps);
          allOps.push(...baseOps);
        }

        if ('deletesBySgn' in scenario && Array.isArray(scenario.deletesBySgn)) {
          scenario.deletesBySgn.forEach((delIdx, step) => {
            const delOp = sgn.localDeleteAt(delIdx, 1_770_000_002_500 + step * 10);
            expect(delOp).not.toBeNull();
            if (delOp) allOps.push(delOp);
          });
        }

        for (const ins of scenario.concurrentInserts) {
          const ops = replicas[ins.replicaId].localInsertText(ins.index, ins.text, ins.physicalMs);
          allOps.push(...ops);
        }

        const proof = verifyStrongEventualConsistency(allOps);
        expect(proof.allPermutationsConverged).toBe(true);
        expect(proof.reverseOrderVerified).toBe(true);
        expect(proof.idempotenceVerified).toBe(true);
        expect(proof.permutations).toHaveLength(scenario.expectedPermutationCount);
        expect(proof.canonicalVisibleText).toBe(scenario.expectedVisibleText);
        expect(proof.permutations.every((p) => p.stateHash === proof.canonicalStateHash)).toBe(true);
      });
    }
  });

  describe('LWW-Register HLC & Lamport Tie-Breaking Golden Vectors', () => {
    for (const c of goldenVectors.lwwRegisterTieBreaking.hlcOrderingCases) {
      it(`orders HLC pair "${c.id}" deterministically with antisymmetry`, () => {
        expect(Math.sign(compareHlc(c.a, c.b))).toBe(c.expectedSign);
        expect(Math.sign(compareHlc(c.b, c.a))).toBe(c.expectedSign === 0 ? 0 : -c.expectedSign);
      });
    }

    for (const c of goldenVectors.lwwRegisterTieBreaking.lamportTieBreakCases) {
      it(`orders LamportId pair "${c.id}" deterministically`, () => {
        expect(Math.sign(compareLamportId(c.a, c.b))).toBe(c.expectedSign);
        expect(Math.sign(compareLamportId(c.b, c.a))).toBe(-c.expectedSign);
      });
    }

    it('merges concurrent spatial field-level LWW updates with zero lost fields', () => {
      const sp = goldenVectors.lwwRegisterTieBreaking.spatialFieldLevelMerge;
      const sgn = new CrdtReplica('SGN', 'Saigon-Edge');
      const tyo = new CrdtReplica('TYO', 'Tokyo-Studio');
      const sfo = new CrdtReplica('SFO', 'SanFrancisco-HQ');

      const seed = sgn.localUpsertSpatial(
        sp.seed.id,
        sp.seed.x,
        sp.seed.y,
        sp.seed.width,
        sp.seed.height,
        sp.seed.label,
        sp.seed.fill,
        sp.seed.physicalMs
      );
      tyo.applyOperation(seed);
      sfo.applyOperation(seed);

      const move = sgn.localMoveSpatial(sp.seed.id, sp.sgnMove.x, sp.sgnMove.y, sp.sgnMove.physicalMs);
      const rename = tyo.localRenameSpatial(sp.seed.id, sp.tyoRename.label, sp.tyoRename.physicalMs);
      const style = sfo.localStyleSpatial(
        sp.seed.id,
        sp.sfoStyle.fill,
        sp.sfoStyle.width,
        sp.sfoStyle.height,
        sp.sfoStyle.physicalMs
      );

      sgn.applyBatch([rename, style]);
      tyo.applyBatch([style, move]);
      sfo.applyBatch([move, rename]);

      const el = sgn.spatial.getLiveElements()[0];
      expect(el.x).toBe(sp.expected.x);
      expect(el.y).toBe(sp.expected.y);
      expect(el.width).toBe(sp.expected.width);
      expect(el.height).toBe(sp.expected.height);
      expect(el.label).toBe(sp.expected.label);
      expect(el.fill).toBe(sp.expected.fill);
      expect(sgn.computeCanonicalStateDigest()).toBe(tyo.computeCanonicalStateDigest());
      expect(tyo.computeCanonicalStateDigest()).toBe(sfo.computeCanonicalStateDigest());
    });
  });

  describe('Vector Clock Partial Ordering, Concurrent Detection & Stability Horizon', () => {
    const toVcRecord = (raw: Record<string, number | undefined>): Record<string, number> => {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'number') out[k] = v;
      }
      return out;
    };

    for (const pair of goldenVectors.vectorClockPartialOrdering.pairs) {
      it(`evaluates partial order relation "${pair.id}" identically`, () => {
        const a = new VectorClock(toVcRecord(pair.a));
        const b = new VectorClock(toVcRecord(pair.b));
        const expectedJoin = new VectorClock(toVcRecord(pair.join));

        expect(a.happensBefore(b)).toBe(pair.aHappensBeforeB);
        expect(b.happensBefore(a)).toBe(pair.bHappensBeforeA);
        expect(a.isConcurrentWith(b)).toBe(pair.concurrent);
        expect(a.equalsClock(b)).toBe(pair.equal);
        expect(VectorClock.join(a, b).equalsClock(expectedJoin)).toBe(true);
        expect(VectorClock.join(b, a).equalsClock(expectedJoin)).toBe(true);
      });
    }

    for (const vec of goldenVectors.vectorClockPartialOrdering.stabilityVectors) {
      it(`computes global stability vector "${vec.id}" identically`, () => {
        const clocks = vec.clocks.map((c) => new VectorClock(c));
        expect(VectorClock.computeGlobalStabilityVector(clocks, vec.replicaIds)).toEqual(
          vec.expectedStabilityVector
        );
        expect(VectorClock.computeGlobalStabilityHorizon(clocks, vec.replicaIds)).toBe(
          vec.expectedScalarHorizon
        );
      });
    }
  });

  describe('Tombstone GC Invariance & Kleppmann Move-Tree Invariants', () => {
    it('matches linear tombstone GC counts and 100% SHA-256 invariance', () => {
      const lin = goldenVectors.tombstoneGcInvariance.linearPrune;
      const r = new CrdtReplica('SGN', 'Saigon-Edge');
      r.localInsertText(0, lin.initialText, 1_770_000_001_000);
      for (let i = 0; i < lin.deleteCount; i++) {
        r.localDeleteAt(lin.deleteAtIndex, 1_770_000_002_000 + i);
      }
      const before = r.computeCanonicalStateDigest();
      const report = r.rga.collectTombstonesByHorizon(r.lamportClock);
      const after = r.computeCanonicalStateDigest();

      expect(r.rga.getVisibleText()).toBe(lin.expectedText);
      expect(report.tombstonesPruned).toBe(lin.expectedPruned);
      expect(report.tombstonesRemaining).toBe(lin.expectedRemaining);
      expect(report.bytesReclaimed).toBe(lin.expectedBytesReclaimed);
      expect(after).toBe(before);
    });

    it('retains structural bridge tombstone per golden vector', () => {
      const bridge = goldenVectors.tombstoneGcInvariance.structuralBridgeRetention;
      const rga = new RgaSequence();
      const hlc = { physicalMs: 1_770_000_001_000, logical: 0, replicaId: 'SGN' };
      rga.applyInsert({ lamport: 1, replicaId: 'SGN' }, ROOT_KEY, 'S', hlc);
      rga.applyInsert({ lamport: 2, replicaId: 'TYO' }, ROOT_KEY, 'T', hlc);
      rga.applyInsert({ lamport: 3, replicaId: 'SGN' }, '2@TYO', 'X', hlc);
      rga.applyDelete('2@TYO', 4, hlc);

      const gc = rga.collectTombstonesByHorizon(100);
      expect(rga.getVisibleText()).toBe(bridge.expectedText);
      expect(gc.tombstonesPruned).toBe(bridge.expectedPruned);
      expect(gc.structuralBridgesRetained).toBe(bridge.expectedBridgesRetained);
    });

    it('matches Kleppmann A->B vs B->A pinned SHA-256 and 3-way ring acyclicity', () => {
      const ab = goldenVectors.moveTreeInvariants.abVsBaParity;
      const sgn = new MoveTreeReplica('SGN', 'Saigon-Edge');
      const tyo = new MoveTreeReplica('TYO', 'Tokyo-Studio');
      const seedA = sgn.localMove('NODE-A', 'ROOT', 'Alpha', 1);
      const seedB = sgn.localMove('NODE-B', 'ROOT', 'Beta', 2);
      tyo.applyBatch([seedA, seedB]);

      const moveA = sgn.localMove('NODE-A', 'NODE-B', 'Alpha', 10);
      const moveB = tyo.localMove('NODE-B', 'NODE-A', 'Beta', 10);
      sgn.applyMove(moveB);
      tyo.applyMove(moveA);

      expect(sgn.buildCanonicalTreePayload()).toBe(ab.expectedPayload);
      expect(sgn.computeCanonicalTreeDigest()).toBe(ab.expectedSha256);
      expect(tyo.computeCanonicalTreeDigest()).toBe(ab.expectedSha256);
      expect(sgn.getSnapshot().skippedCycleMoves).toBe(ab.expectedSkippedCycles);
      expect(sgn.getSortedNodes().find((n) => n.nodeId === 'NODE-A')?.parentId).toBe(ab.expectedParentOfA);
      expect(sgn.getSortedNodes().find((n) => n.nodeId === 'NODE-B')?.parentId).toBe(ab.expectedParentOfB);

      const ring = goldenVectors.moveTreeInvariants.threeWayRingRace;
      const cluster = new MoveTreeCluster();
      cluster.fireThreeWayRingRace(true);
      const proof = verifyMoveTreePermutations(cluster.collectAllUniqueMoves());
      expect(proof.allPermutationsAcyclic).toBe(ring.expectedAllAcyclic);
      expect(proof.allPermutationsConverged).toBe(ring.expectedAllPermutationsConverged);
      expect(proof.permutations.every((p) => p.skippedCycleMoves === ring.expectedSkippedCycles)).toBe(true);
    });
  });

  describe('Delta-State Merkle Anti-Entropy Wire Compression Ratio Vectors', () => {
    for (const h of goldenVectors.deltaCompressionRatios.handshakeCases) {
      it(`computes handshake size (${h.replicaCount}R, ${h.merkleBuckets}B) === ${h.expectedBytes} B`, () => {
        expect(computeDeltaHandshakeBytes(h.replicaCount, h.merkleBuckets)).toBe(h.expectedBytes);
      });
    }

    for (const pt of goldenVectors.deltaCompressionRatios.benchmarkPoints) {
      it(`matches compression ratio (${pt.totalOps} ops @ ${pt.churnRate * 100}% churn, ${pt.replicaCount}R)`, () => {
        const res = runBandwidthBenchmark(pt.churnRate, pt.replicaCount, pt.merkleBuckets, [pt.totalOps]);
        const actual = res.curve[0];
        expect(actual.deltaOps).toBe(pt.expectedDeltaOps);
        expect(actual.naiveFullStateBytes).toBe(pt.expectedFullBytes);
        expect(actual.deltaCompactBytes).toBe(pt.expectedDeltaCompactBytes);
        expect(actual.deltaJsonBytes).toBe(pt.expectedDeltaJsonBytes);
        expect(actual.compactReductionPercent).toBe(pt.expectedCompactReductionPct);
        expect(actual.jsonReductionPercent).toBe(pt.expectedJsonReductionPct);
      });
    }

    it('converges 100% under seeded chaotic WAN packet reordering, duplication, and loss', () => {
      const cfg = goldenVectors.deltaCompressionRatios.chaosProofSeed;
      const cluster = new SplitBrainCluster();
      cluster.runConcurrentEditStorm(false);
      const ops = cluster.collectAllUniqueOperations();
      const res = simulateChaoticDelivery(
        ops,
        cfg.seed,
        cfg.duplicationFactor,
        cfg.dropRate,
        cfg.reorderIntensity
      );
      expect(res.allReplicasConverged).toBe(cfg.expectedAllConverged);
      expect(res.replicas).toHaveLength(3);
      expect(res.replicas.every((r) => r.matchesCanonical)).toBe(true);
    });
  });
});
