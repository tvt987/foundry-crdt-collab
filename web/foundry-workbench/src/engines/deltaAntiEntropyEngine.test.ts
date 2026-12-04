import { describe, expect, it } from 'vitest';
import {
  CrdtReplica,
  SplitBrainCluster,
  verifyStrongEventualConsistency
} from './crdtEngine';
import {
  buildConvergenceAuditCertificate,
  computeFnv1a32,
  computeMerkleClockDigest,
  extractCausalDelta,
  findDivergentBuckets,
  formatWireBytes,
  measureLiveClusterDeltaSavings,
  runBandwidthBenchmark,
  simulateChaoticDelivery,
  syncDeltaAntiEntropy
} from './deltaAntiEntropyEngine';
import { TRANSLATIONS } from '../i18n/translations';

describe('Merkle-Clock Digests & Delta-State Anti-Entropy Engine', () => {
  it('produces identical Merkle-Clock root digests across converged replicas', () => {
    const cluster = new SplitBrainCluster();
    cluster.runConcurrentEditStorm(false);

    const mSgn = computeMerkleClockDigest(cluster.saigon);
    const mTyo = computeMerkleClockDigest(cluster.tokyo);
    const mSfo = computeMerkleClockDigest(cluster.sanFrancisco);

    expect(mSgn.bucketCount).toBe(16);
    expect(mSgn.rootHash).toBe(mTyo.rootHash);
    expect(mTyo.rootHash).toBe(mSfo.rootHash);
    expect(findDivergentBuckets(mSgn, mTyo)).toHaveLength(0);
    expect(findDivergentBuckets(mTyo, mSfo)).toHaveLength(0);
  });

  it('pinpoints divergent Merkle buckets on partitioned replicas', () => {
    const cluster = new SplitBrainCluster();
    cluster.seedBaselineBlueprint();
    cluster.severAllLinks();

    cluster.saigon.localInsertText(0, 'DELTA-', 1_770_000_050_000);
    cluster.tokyo.localRenameSpatial('NODE-GATEWAY', 'TYO-EDGE', 1_770_000_050_100);

    const mSgn = computeMerkleClockDigest(cluster.saigon);
    const mTyo = computeMerkleClockDigest(cluster.tokyo);

    expect(mSgn.rootHash).not.toBe(mTyo.rootHash);
    const divergent = findDivergentBuckets(mSgn, mTyo);
    expect(divergent.length).toBeGreaterThan(0);
    expect(divergent.length).toBeLessThanOrEqual(mSgn.bucketCount);
  });

  it('extracts strictly missing causal deltas and achieves 100% SHA-256 convergence', () => {
    const cluster = new SplitBrainCluster();
    cluster.seedBaselineBlueprint();
    cluster.severAllLinks();

    const extraOps = cluster.saigon.localInsertText(0, 'SYNC-', 1_770_000_060_000);
    const extracted = extractCausalDelta(cluster.saigon, cluster.tokyo);
    expect(extracted).toHaveLength(extraOps.length);

    const sync = syncDeltaAntiEntropy(cluster.saigon, cluster.tokyo);
    expect(sync.opsTransferred).toBe(extraOps.length);
    expect(sync.opsNewlyApplied).toBe(extraOps.length);
    expect(sync.convergedAfterMerge).toBe(true);
    expect(sync.sourceStateHash).toBe(sync.targetStateHash);
    expect(sync.wireReductionPercent).toBeGreaterThan(70);
  });

  it('is strictly idempotent on repeated delta anti-entropy syncs', () => {
    const cluster = new SplitBrainCluster();
    cluster.seedBaselineBlueprint();
    cluster.severAllLinks();
    cluster.saigon.localInsertText(0, 'IDEMP-', 1_770_000_061_000);

    const pass1 = syncDeltaAntiEntropy(cluster.saigon, cluster.tokyo);
    const pass2 = syncDeltaAntiEntropy(cluster.saigon, cluster.tokyo);

    expect(pass1.opsNewlyApplied).toBeGreaterThan(0);
    expect(pass2.divergentBucketCount).toBe(0);
    expect(pass2.opsTransferred).toBe(0);
    expect(pass2.opsNewlyApplied).toBe(0);
    expect(pass2.targetStateHash).toBe(pass1.targetStateHash);
  });

  it('computes deterministic FNV-1a 32-bit bucket hash parity and human-readable wire byte formatting', () => {
    expect(computeFnv1a32('1@SGN')).toBe(computeFnv1a32('1@SGN'));
    expect(computeFnv1a32('1@SGN')).not.toBe(computeFnv1a32('2@SGN'));
    expect(formatWireBytes(512)).toBe('512 B');
    expect(formatWireBytes(2048)).toBe('2.0 KB');
    expect(formatWireBytes(2 * 1024 * 1024)).toBe('2.00 MB');
  });
});

describe('Delta-State Bandwidth Benchmark (100 -> 50,000 Ops, 1% -> 30% Churn)', () => {
  it('scales monotonically from 100 to 50,000 operations', () => {
    const bench = runBandwidthBenchmark(0.05, 3, 16);
    expect(bench.curve).toHaveLength(8);
    expect(bench.curve[0].totalOps).toBe(100);
    expect(bench.curve[7].totalOps).toBe(50000);

    for (let i = 1; i < bench.curve.length; i++) {
      expect(bench.curve[i].naiveFullStateBytes).toBeGreaterThan(bench.curve[i - 1].naiveFullStateBytes);
      expect(bench.curve[i].deltaCompactBytes).toBeGreaterThan(bench.curve[i - 1].deltaCompactBytes);
      expect(bench.curve[i].meshFullStateBytes).toBeGreaterThan(bench.curve[i].meshDeltaCompactBytes);
    }
  });

  it('proves 85%-99% wire-byte reduction across 1%-15% offline churn', () => {
    const churn1 = runBandwidthBenchmark(0.01, 3);
    const churn5 = runBandwidthBenchmark(0.05, 3);
    const churn15 = runBandwidthBenchmark(0.15, 3);

    expect(churn1.peakCompactReductionPercent).toBeGreaterThanOrEqual(97);
    expect(churn5.averageCompactReductionPercent).toBeGreaterThanOrEqual(95);
    expect(churn15.averageCompactReductionPercent).toBeGreaterThanOrEqual(92);
    expect(churn5.curve.every((pt) => pt.compactReductionPercent >= 85)).toBe(true);
  });

  it('increases delta bytes monotonically with churn while naive full-state bytes stay constant', () => {
    const c1 = runBandwidthBenchmark(0.01).curve.find((p) => p.totalOps === 10000)!;
    const c10 = runBandwidthBenchmark(0.1).curve.find((p) => p.totalOps === 10000)!;
    const c30 = runBandwidthBenchmark(0.3).curve.find((p) => p.totalOps === 10000)!;

    expect(c1.naiveFullStateBytes).toBe(c10.naiveFullStateBytes);
    expect(c10.naiveFullStateBytes).toBe(c30.naiveFullStateBytes);
    expect(c1.deltaCompactBytes).toBeLessThan(c10.deltaCompactBytes);
    expect(c10.deltaCompactBytes).toBeLessThan(c30.deltaCompactBytes);
    expect(c30.deltaCompactBytes).toBeLessThan(c30.naiveFullStateBytes);
  });

  it('measures positive live cluster delta savings during split-brain state', () => {
    const cluster = new SplitBrainCluster();
    cluster.seedBaselineBlueprint();
    cluster.runConcurrentEditStorm(true);

    const live = measureLiveClusterDeltaSavings(cluster.replicas);
    expect(live.totalUniqueOps).toBeGreaterThan(30);
    expect(live.pendingDeltaOps).toBeGreaterThan(0);
    expect(live.divergentPairBuckets).toBeGreaterThan(0);
    expect(live.deltaCompactMeshBytes).toBeLessThan(live.naiveFullMeshBytes);
    expect(live.wireReductionPercent).toBeGreaterThan(50);
  });
});

describe('Chaotic Fuzzy Network Delivery Simulator & Audit Certificate', () => {
  it('converges SGN/TYO/SFO to 100% identical SHA-256 under reordering, 3x dup, and 25% drops', () => {
    const cluster = new SplitBrainCluster();
    cluster.runConcurrentEditStorm(false);
    const ops = cluster.collectAllUniqueOperations();

    const proof = simulateChaoticDelivery(ops, 202604, 3, 0.25, 0.85);
    expect(proof.allReplicasConverged).toBe(true);
    expect(proof.replicas).toHaveLength(3);
    expect(proof.canonicalStateHash).toBe(cluster.saigon.computeCanonicalStateDigest());

    const totalDrops = proof.replicas.reduce((acc, r) => acc + r.packetsDropped, 0);
    const totalDupsIgnored = proof.replicas.reduce((acc, r) => acc + r.duplicatesIgnoredByIdempotence, 0);
    expect(totalDrops).toBeGreaterThan(0);
    expect(totalDupsIgnored).toBeGreaterThan(0);

    for (const r of proof.replicas) {
      expect(r.matchesCanonical).toBe(true);
      expect(r.finalStateHash).toBe(proof.canonicalStateHash);
      expect(r.opsNewlyApplied).toBe(ops.length);
      expect(r.outOfOrderDeliveries).toBeGreaterThan(0);
    }
  });

  it('reproduces bit-identical chaos telemetry for a fixed PRNG seed', () => {
    const cluster = new SplitBrainCluster();
    cluster.runConcurrentEditStorm(false);
    const ops = cluster.collectAllUniqueOperations();

    const runA = simulateChaoticDelivery(ops, 314159, 3, 0.3, 0.9);
    const runB = simulateChaoticDelivery(ops, 314159, 3, 0.3, 0.9);

    expect(runA).toEqual(runB);
  });

  it('preserves exact .NET 10 cross-runtime SHA-256 parity under extreme 50% loss and 4x duplication', () => {
    const replica = new CrdtReplica('SGN', 'Saigon-Edge', 1_770_000_000_000);
    replica.localInsertText(0, 'CRDT', 1_770_000_000_100);
    replica.localUpsertSpatial('BLK-1', 120.5, 80, 160, 64, 'Relay', '#3730A3', 1_770_000_000_200);

    const proof = simulateChaoticDelivery(replica.opLog, 777123, 4, 0.5, 1.0);
    expect(proof.allReplicasConverged).toBe(true);
    expect(proof.canonicalStateHash).toBe('e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a');
    for (const r of proof.replicas) {
      expect(r.finalStateHash).toBe('e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a');
    }
  });

  it('builds a valid SHA-256 sealed v2 JSON Convergence Audit Certificate', () => {
    const cluster = new SplitBrainCluster();
    cluster.runConcurrentEditStorm(false);
    const snap = cluster.getSnapshot();
    const ops = cluster.collectAllUniqueOperations();
    const sec = verifyStrongEventualConsistency(ops);
    const bench = runBandwidthBenchmark(0.05, 3);
    const chaos = simulateChaoticDelivery(ops, 202604, 3, 0.25, 0.85);

    const cert = buildConvergenceAuditCertificate(snap, sec, bench, chaos, '2026-12-04T05:00:00.000Z');
    expect(cert.schema).toBe('foundry.crdt.convergence-audit-certificate.v2');
    expect(cert.certificateId.startsWith('FCRDT-CERT-')).toBe(true);
    expect(cert.certificateSealSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(cert.clusterState.converged).toBe(true);
    expect(cert.secProofSummary.allPermutationsConverged).toBe(true);
    expect(cert.chaosNetworkProof.allReplicasConverged).toBe(true);
  });

  it('provides complete EN/VI bilingual translations with zero missing keys and zero emojis', () => {
    const enKeys = Object.keys(TRANSLATIONS.EN).sort();
    const viKeys = Object.keys(TRANSLATIONS.VI).sort();
    expect(viKeys).toEqual(enKeys);

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const key of enKeys as Array<keyof typeof TRANSLATIONS.EN>) {
      expect(TRANSLATIONS.EN[key].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.VI[key].trim().length).toBeGreaterThan(0);
      expect(emojiRegex.test(TRANSLATIONS.EN[key])).toBe(false);
      expect(emojiRegex.test(TRANSLATIONS.VI[key])).toBe(false);
    }
  });
});
