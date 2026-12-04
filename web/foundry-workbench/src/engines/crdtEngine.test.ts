import { describe, expect, it } from 'vitest';
import { sha256Hex, toUtf8Hex } from './sha256';
import {
  CrdtReplica,
  LwwSpatialSet,
  RgaSequence,
  ROOT_KEY,
  SplitBrainCluster,
  VectorClock,
  compareHlc,
  compareLamportId,
  maxHlc,
  parseLamportId,
  receiveHlc,
  tickHlc,
  verifyStrongEventualConsistency
} from './crdtEngine';

describe('SHA-256 Deterministic Digest Engine', () => {
  it('matches standard FIPS 180-4 SHA-256 test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('encodes UTF-8 hex identically to .NET Convert.ToHexStringLower', () => {
    expect(toUtf8Hex('Relay')).toBe('52656c6179');
    expect(toUtf8Hex('#3730A3')).toBe('23333733304133');
  });
});

describe('HLC, LamportId, and VectorClock Join-Semilattice', () => {
  it('advances HLC monotonically under backward physical clock skew', () => {
    const t0 = { physicalMs: 1_770_000_000_000, logical: 0, replicaId: 'SGN' };
    const t1 = tickHlc(t0, 1_770_000_000_000, 'SGN');
    expect(t1.logical).toBe(1);
    expect(compareHlc(t1, t0)).toBeGreaterThan(0);

    const t2 = tickHlc(t1, 1_769_999_990_000, 'SGN');
    expect(t2.physicalMs).toBe(1_770_000_000_000);
    expect(t2.logical).toBe(2);

    const t3 = tickHlc(t2, 1_770_000_000_500, 'SGN');
    expect(t3.physicalMs).toBe(1_770_000_000_500);
    expect(t3.logical).toBe(0);
  });

  it('breaks HLC ties deterministically by ordinal replicaId', () => {
    const sfo = { physicalMs: 1_770_000_000_500, logical: 3, replicaId: 'SFO' };
    const sgn = { physicalMs: 1_770_000_000_500, logical: 3, replicaId: 'SGN' };
    const tyo = { physicalMs: 1_770_000_000_500, logical: 3, replicaId: 'TYO' };

    expect(compareHlc(sfo, sgn)).toBeLessThan(0);
    expect(compareHlc(sgn, tyo)).toBeLessThan(0);
    expect(maxHlc(sgn, tyo)).toEqual(tyo);
    expect(maxHlc(tyo, sgn)).toEqual(tyo);
  });

  it('guarantees HLC receive strictly dominates both local and remote', () => {
    const local = { physicalMs: 1_770_000_001_000, logical: 4, replicaId: 'SGN' };
    const remote = { physicalMs: 1_770_000_001_000, logical: 7, replicaId: 'TYO' };
    const merged = receiveHlc(local, remote, 1_770_000_000_900, 'SGN');
    expect(merged.logical).toBe(8);
    expect(compareHlc(merged, local)).toBeGreaterThan(0);
    expect(compareHlc(merged, remote)).toBeGreaterThan(0);
  });

  it('proves VectorClock commutativity, associativity, and idempotence', () => {
    const a = new VectorClock({ SGN: 5, TYO: 2 });
    const b = new VectorClock({ SGN: 3, TYO: 7, SFO: 1 });
    const c = new VectorClock({ SGN: 4, SFO: 9 });

    expect(VectorClock.join(a, b).equalsClock(VectorClock.join(b, a))).toBe(true);
    expect(VectorClock.join(VectorClock.join(a, b), c).equalsClock(VectorClock.join(a, VectorClock.join(b, c)))).toBe(true);
    expect(VectorClock.join(a, a).equalsClock(a)).toBe(true);
  });

  it('detects happens-before vs concurrent divergence in VectorClock', () => {
    const v1 = new VectorClock({ SGN: 2, TYO: 1 });
    const v2 = new VectorClock({ SGN: 2, TYO: 3 });
    const v3 = new VectorClock({ SGN: 4, TYO: 1 });

    expect(v1.happensBefore(v2)).toBe(true);
    expect(v2.happensBefore(v1)).toBe(false);
    expect(v2.isConcurrentWith(v3)).toBe(true);
    expect(v3.isConcurrentWith(v2)).toBe(true);
  });

  it('computes per-replica global causal stability vector and scalar horizon', () => {
    const sgn = new VectorClock({ SGN: 12, TYO: 8, SFO: 6 });
    const tyo = new VectorClock({ SGN: 10, TYO: 9, SFO: 7 });
    const sfo = new VectorClock({ SGN: 11, TYO: 5, SFO: 9 });

    expect(VectorClock.computeGlobalStabilityVector([sgn, tyo, sfo], ['SGN', 'TYO', 'SFO'])).toEqual({
      SGN: 10,
      TYO: 5,
      SFO: 6
    });
    expect(VectorClock.computeGlobalStabilityHorizon([sgn, tyo, sfo], ['SGN', 'TYO', 'SFO'])).toBe(5);
  });

  it('parses and totally orders LamportIds deterministically', () => {
    const parsed = parseLamportId('42@SGN');
    expect(parsed).toEqual({ lamport: 42, replicaId: 'SGN' });
    expect(compareLamportId({ lamport: 43, replicaId: 'SFO' }, { lamport: 42, replicaId: 'TYO' })).toBeGreaterThan(0);
    expect(compareLamportId({ lamport: 42, replicaId: 'TYO' }, { lamport: 42, replicaId: 'SGN' })).toBeGreaterThan(0);
  });
});

describe('RGA Sequence CRDT & Tombstone Garbage Collection', () => {
  it('supports sequential insert and tombstoning delete with exact live/tombstone counts', () => {
    const r = new CrdtReplica('SGN', 'Saigon-Edge');
    r.localInsertText(0, 'FOUNDRY-CRDT');
    expect(r.rga.getVisibleText()).toBe('FOUNDRY-CRDT');

    const del = r.localDeleteAt(7);
    expect(del).not.toBeNull();
    expect(r.rga.getVisibleText()).toBe('FOUNDRYCRDT');
    expect(r.rga.tombstoneCount).toBe(1);
    expect(r.rga.liveNodeCount).toBe(11);
  });

  it('converges concurrent same-index single-char inserts identically across delivery orders', () => {
    const sgn = new CrdtReplica('SGN', 'Saigon-Edge');
    const tyo = new CrdtReplica('TYO', 'Tokyo-Studio');

    const base = sgn.localInsertText(0, 'BASE', 1_770_000_000_000);
    tyo.applyBatch(base);

    const opSgn = sgn.localInsertChar(0, 'A', 1_770_000_001_000);
    const opTyo = tyo.localInsertChar(0, 'B', 1_770_000_001_000);

    sgn.applyOperation(opTyo);
    tyo.applyOperation(opSgn);

    expect(sgn.rga.getVisibleText()).toBe('BABASE');
    expect(tyo.rga.getVisibleText()).toBe('BABASE');
    expect(sgn.computeCanonicalStateDigest()).toBe(tyo.computeCanonicalStateDigest());
  });

  it('preserves multi-char word coherence without interleaving on concurrent same-index typing', () => {
    const sgn = new CrdtReplica('SGN', 'Saigon-Edge');
    const tyo = new CrdtReplica('TYO', 'Tokyo-Studio');

    const sgnOps = sgn.localInsertText(0, 'SAIGON-', 1_770_000_001_000);
    const tyoOps = tyo.localInsertText(0, 'TOKYO-', 1_770_000_001_000);

    sgn.applyBatch(tyoOps);
    tyo.applyBatch(sgnOps);

    expect(sgn.rga.getVisibleText()).toBe('TOKYO-SAIGON-');
    expect(tyo.rga.getVisibleText()).toBe('TOKYO-SAIGON-');
    expect(sgn.computeCanonicalStateDigest()).toBe(tyo.computeCanonicalStateDigest());
  });

  it('handles out-of-order delete-before-insert and child-before-parent delivery cleanly', () => {
    const src = new CrdtReplica('SGN', 'Saigon-Edge');
    const ops = src.localInsertText(0, 'ALPHA', 1_770_000_001_000);
    const delOp = src.localDeleteAt(2, 1_770_000_002_000)!;
    ops.push(delOp);

    const dst = new CrdtReplica('TYO', 'Tokyo-Studio');
    dst.applyBatch([...ops].reverse());

    expect(dst.rga.getVisibleText()).toBe('ALHA');
    expect(dst.computeCanonicalStateDigest()).toBe(src.computeCanonicalStateDigest());
  });

  it('emits minimal diff RGA operations via applyTextEdit', () => {
    const r = new CrdtReplica('SGN', 'Saigon-Edge');
    r.localInsertText(0, 'HELLO WORLD');
    const emitted = r.applyTextEdit('HELLO FOUNDRY WORLD');
    expect(emitted.length).toBe(8); // 'FOUNDRY '
    expect(r.rga.getVisibleText()).toBe('HELLO FOUNDRY WORLD');

    const delEmitted = r.applyTextEdit('HELLO WORLD');
    expect(delEmitted.every((op) => op.kind === 'RgaDelete')).toBe(true);
    expect(r.rga.getVisibleText()).toBe('HELLO WORLD');
  });

  it('prunes causally stable tombstones while keeping SHA-256 state hash 100% invariant', () => {
    const r = new CrdtReplica('SGN', 'Saigon-Edge');
    r.localInsertText(0, 'LOCAL-FIRST-ENGINE', 1_770_000_001_000);
    for (let i = 0; i < 6; i++) {
      r.localDeleteAt(5, 1_770_000_002_000 + i);
    }

    expect(r.rga.getVisibleText()).toBe('LOCAL-ENGINE');
    expect(r.rga.tombstoneCount).toBe(6);

    const hashBefore = r.computeCanonicalStateDigest();
    const bytesBefore = r.rga.estimatedMemoryBytes;
    const gc = r.rga.collectTombstonesByHorizon(r.lamportClock);
    const hashAfter = r.computeCanonicalStateDigest();

    expect(gc.tombstonesPruned).toBe(6);
    expect(gc.tombstonesRemaining).toBe(0);
    expect(gc.bytesReclaimed).toBeGreaterThan(0);
    expect(r.rga.estimatedMemoryBytes).toBeLessThan(bytesBefore);
    expect(hashAfter).toBe(hashBefore);
  });

  it('retains structural bridge tombstones when competing siblings and children exist', () => {
    const rga = new RgaSequence();
    const hlc = { physicalMs: 1_770_000_001_000, logical: 0, replicaId: 'SGN' };
    rga.applyInsert({ lamport: 1, replicaId: 'SGN' }, ROOT_KEY, 'S', hlc);
    rga.applyInsert({ lamport: 2, replicaId: 'TYO' }, ROOT_KEY, 'T', hlc);
    rga.applyInsert({ lamport: 3, replicaId: 'SGN' }, '2@TYO', 'X', hlc);
    rga.applyDelete('2@TYO', 4, hlc);

    expect(rga.getVisibleText()).toBe('XS');
    const gc = rga.collectTombstonesByHorizon(100);
    expect(gc.tombstonesPruned).toBe(0);
    expect(gc.structuralBridgesRetained).toBe(1);
    expect(rga.getVisibleText()).toBe('XS');
  });
});

describe('LWW-Element-Set & Spatial LWW-Register Map', () => {
  it('merges concurrent move + rename + style on identical element with zero lost updates', () => {
    const sgn = new CrdtReplica('SGN', 'Saigon-Edge');
    const tyo = new CrdtReplica('TYO', 'Tokyo-Studio');
    const sfo = new CrdtReplica('SFO', 'SanFrancisco-HQ');

    const seed = sgn.localUpsertSpatial('NODE-1', 10, 20, 140, 60, 'Core', '#3730A3', 1_770_000_000_100);
    tyo.applyOperation(seed);
    sfo.applyOperation(seed);

    const move = sgn.localMoveSpatial('NODE-1', 250, 180, 1_770_000_005_000);
    const rename = tyo.localRenameSpatial('NODE-1', 'Distributed Core', 1_770_000_005_001);
    const style = sfo.localStyleSpatial('NODE-1', '#DC2626', 220, 88, 1_770_000_005_002);

    sgn.applyBatch([rename, style]);
    tyo.applyBatch([style, move]);
    sfo.applyBatch([move, rename]);

    const el = sgn.spatial.getLiveElements()[0];
    expect(el.x).toBe(250);
    expect(el.y).toBe(180);
    expect(el.label).toBe('Distributed Core');
    expect(el.fill).toBe('#DC2626');
    expect(el.width).toBe(220);
    expect(el.height).toBe(88);
    expect(sgn.computeCanonicalStateDigest()).toBe(tyo.computeCanonicalStateDigest());
    expect(tyo.computeCanonicalStateDigest()).toBe(sfo.computeCanonicalStateDigest());
  });

  it('resolves add/remove/re-add lifecycle deterministically via HLC timestamps', () => {
    const set = new LwwSpatialSet();
    set.upsertElement('BOX-1', 10, 10, 100, 50, 'Draft', '#3730A3', { physicalMs: 1000, logical: 0, replicaId: 'SGN' });
    set.removeElement('BOX-1', { physicalMs: 2000, logical: 0, replicaId: 'TYO' });
    expect(set.isLive('BOX-1')).toBe(false);

    set.upsertElement('BOX-1', 40, 60, 120, 60, 'Restored', '#059669', { physicalMs: 3000, logical: 0, replicaId: 'SFO' });
    expect(set.isLive('BOX-1')).toBe(true);
    expect(set.getLiveElements()[0].label).toBe('Restored');
  });
});

describe('3-Replica Split-Brain Cluster, SEC 6-Permutation Proof & Backend Parity', () => {
  it('diverges across SGN/TYO/SFO while partitioned and locks into identical SHA-256 on Heal', () => {
    const cluster = new SplitBrainCluster();
    const diverged = cluster.runConcurrentEditStorm(true);
    expect(diverged.partitioned).toBe(true);
    expect(diverged.converged).toBe(false);
    expect(new Set(Object.values(diverged.replicas).map((r) => r.stateHash)).size).toBe(3);

    const converged = cluster.healAndConverge();
    expect(converged.partitioned).toBe(false);
    expect(converged.converged).toBe(true);
    expect(converged.convergedHash).toMatch(/^[0-9a-f]{64}$/);
    expect(converged.replicas.SGN.stateHash).toBe(converged.replicas.TYO.stateHash);
    expect(converged.replicas.TYO.stateHash).toBe(converged.replicas.SFO.stateHash);
    expect(converged.syncArcs.length).toBeGreaterThan(0);
  });

  it('proves Strong Eventual Consistency across all 6 permutations, reverse stream, and double replay', () => {
    const cluster = new SplitBrainCluster();
    cluster.runConcurrentEditStorm(false);
    const ops = cluster.collectAllUniqueOperations();

    const proof = verifyStrongEventualConsistency(ops);
    expect(proof.allPermutationsConverged).toBe(true);
    expect(proof.idempotenceVerified).toBe(true);
    expect(proof.reverseOrderVerified).toBe(true);
    expect(proof.permutations).toHaveLength(8);
    expect(proof.permutations.every((p) => p.matchesCanonical)).toBe(true);
  });

  it('replays duplicate ops with strict idempotence (0 newly applied)', () => {
    const cluster = new SplitBrainCluster();
    cluster.runConcurrentEditStorm(false);
    const ops = cluster.collectAllUniqueOperations();

    const verifier = new CrdtReplica('IDEMP', 'Idempotent');
    const first = verifier.applyBatch(ops);
    const h1 = verifier.computeCanonicalStateDigest();
    const second = verifier.applyBatch(ops);
    const h2 = verifier.computeCanonicalStateDigest();

    expect(first).toBe(ops.length);
    expect(second).toBe(0);
    expect(h2).toBe(h1);
  });

  it('executes cluster-wide tombstone GC preserving identical SHA-256 across all 3 replicas', () => {
    const cluster = new SplitBrainCluster();
    cluster.runConcurrentEditStorm(false);
    const gc = cluster.collectTombstonesAcrossCluster();

    expect(gc.hashPreserved).toBe(true);
    expect(gc.hashBeforeGc).toBe(gc.hashAfterGc);
    expect(gc.reportsByReplica.SGN.tombstonesPruned).toBeGreaterThanOrEqual(2);
    expect(cluster.getSnapshot().converged).toBe(true);
  });

  it('exports valid JSON and binary framed Delta-CRDT sync snapshots', () => {
    const cluster = new SplitBrainCluster();
    cluster.runConcurrentEditStorm(false);

    const json = JSON.parse(cluster.exportDeltaSnapshotJson());
    expect(json.schema).toBe('foundry.crdt.delta-snapshot.v1');
    expect(json.converged).toBe(true);
    expect(json.operations.length).toBeGreaterThan(10);

    const bin = cluster.exportCompactBinaryBase64();
    expect(bin.byteLength).toBeGreaterThan(50);
    expect(bin.hexPreview.startsWith('46 43 52 44 54 01')).toBe(true); // 'FCRDT' + v1
  });

  it('matches the exact .NET 10 backend canonical payload vector byte-for-byte', () => {
    const replica = new CrdtReplica('SGN', 'Saigon-Edge', 1_770_000_000_000);
    replica.localInsertText(0, 'CRDT', 1_770_000_000_100);
    replica.localUpsertSpatial('BLK-1', 120.5, 80, 160, 64, 'Relay', '#3730A3', 1_770_000_000_200);

    const payload = replica.buildCanonicalStatePayload();
    const digest = replica.computeCanonicalStateDigest();

    expect(payload).toContain('FOUNDRY_CRDT_V1');
    expect(payload).toContain('TEXT:CRDT');
    expect(payload).toContain('BLK-1|120.5|80|160|64|52656c6179|23333733304133|1770000000200:0:SGN');
    expect(digest).toBe('e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a');
  });
});
