import { sha256Hex } from './sha256';
import {
  ClusterConvergenceSnapshot,
  CrdtOperation,
  CrdtReplica,
  DEFAULT_REPLICA_IDS,
  REPLICA_LABELS,
  SecVerificationResult,
  compareOrdinal
} from './crdtEngine';

export const FULL_STATE_HEADER_BYTES = 256;
export const FULL_STATE_BYTES_PER_OP = 214;
export const DELTA_COMPACT_BYTES_PER_OP = 54;
export const DELTA_JSON_BYTES_PER_OP = 142;
export const DEFAULT_MERKLE_BUCKETS = 16;

export const DEFAULT_BENCHMARK_OP_COUNTS: readonly number[] = [
  100, 500, 1000, 2500, 5000, 10000, 25000, 50000
];

export interface MerkleClockDigest {
  bucketCount: number;
  rootHash: string;
  vectorClock: Record<string, number>;
  bucketHashes: string[];
  totalOperations: number;
}

export interface DeltaSyncResult {
  divergentBucketCount: number;
  opsTransferred: number;
  opsNewlyApplied: number;
  fullStateBytes: number;
  deltaCompactBytes: number;
  deltaJsonBytes: number;
  wireReductionPercent: number;
  convergedAfterMerge: boolean;
  sourceStateHash: string;
  targetStateHash: string;
}

export interface BandwidthCurvePoint {
  totalOps: number;
  deltaOps: number;
  churnRate: number;
  naiveFullStateBytes: number;
  deltaCompactBytes: number;
  deltaJsonBytes: number;
  compactReductionPercent: number;
  jsonReductionPercent: number;
  meshFullStateBytes: number;
  meshDeltaCompactBytes: number;
}

export interface DeltaBandwidthBenchmarkResult {
  churnRate: number;
  replicaCount: number;
  merkleBucketCount: number;
  averageCompactReductionPercent: number;
  peakCompactReductionPercent: number;
  averageJsonReductionPercent: number;
  curve: BandwidthCurvePoint[];
}

export interface LiveClusterBandwidthSample {
  totalUniqueOps: number;
  pendingDeltaOps: number;
  naiveFullMeshBytes: number;
  deltaCompactMeshBytes: number;
  wireReductionPercent: number;
  divergentPairBuckets: number;
}

export interface ReplicaChaosTrace {
  replicaId: string;
  displayName: string;
  packetsSent: number;
  packetsDropped: number;
  duplicatesInjected: number;
  duplicatesIgnoredByIdempotence: number;
  outOfOrderDeliveries: number;
  antiEntropyRepairRounds: number;
  opsNewlyApplied: number;
  divergentMerkleBucketsRepaired: number;
  finalStateHash: string;
  visibleText: string;
  matchesCanonical: boolean;
}

export interface ChaosNetworkProofResult {
  seed: number;
  duplicationFactor: number;
  dropRate: number;
  reorderIntensity: number;
  totalUniqueOperations: number;
  canonicalStateHash: string;
  canonicalVisibleText: string;
  allReplicasConverged: boolean;
  replicas: ReplicaChaosTrace[];
}

export interface ConvergenceAuditCertificate {
  schema: 'foundry.crdt.convergence-audit-certificate.v2';
  certificateId: string;
  issuedAtUtc: string;
  engineParity: string;
  clusterState: {
    partitioned: boolean;
    converged: boolean;
    canonicalStateHash: string | null;
    totalUniqueOps: number;
    stabilityHorizon: number;
    stabilityVector: Record<string, number>;
    replicaHashes: Record<string, string>;
  };
  secProofSummary: {
    allPermutationsConverged: boolean;
    reverseOrderVerified: boolean;
    idempotenceVerified: boolean;
    canonicalStateHash: string;
    totalOperationsVerified: number;
  };
  bandwidthBenchmark: DeltaBandwidthBenchmarkResult;
  chaosNetworkProof: ChaosNetworkProofResult;
  certificateSealSha256: string;
}

export function computeFnv1a32(text: string): number {
  const bytes = new TextEncoder().encode(text);
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

export function computeDeltaHandshakeBytes(
  replicaCount: number,
  merkleBuckets = DEFAULT_MERKLE_BUCKETS
): number {
  const r = Math.max(1, replicaCount);
  const b = Math.max(1, merkleBuckets);
  return 64 + r * 24 + b * 16;
}

export function computeMerkleClockDigestFromOpIds(
  opIds: Iterable<string>,
  vectorClock: Record<string, number>,
  bucketCount = DEFAULT_MERKLE_BUCKETS
): MerkleClockDigest {
  const buckets = Math.max(4, Math.min(64, Math.floor(bucketCount)));
  const slots: string[][] = Array.from({ length: buckets }, () => []);
  let count = 0;

  for (const opId of opIds) {
    const idx = computeFnv1a32(opId) % buckets;
    slots[idx].push(opId);
    count++;
  }

  const bucketHashes: string[] = [];
  let rootPayload = 'FOUNDRY_MERKLE_V2\n';

  for (let i = 0; i < buckets; i++) {
    slots[i].sort(compareOrdinal);
    const hash = sha256Hex(slots[i].join(','));
    bucketHashes.push(hash);
    rootPayload += `${i}:${hash}\n`;
  }

  return {
    bucketCount: buckets,
    rootHash: sha256Hex(rootPayload),
    vectorClock: { ...vectorClock },
    bucketHashes,
    totalOperations: count
  };
}

export function computeMerkleClockDigest(
  replica: CrdtReplica,
  bucketCount = DEFAULT_MERKLE_BUCKETS
): MerkleClockDigest {
  return computeMerkleClockDigestFromOpIds(
    replica.appliedOpIds,
    replica.vectorClock.toRecord(),
    bucketCount
  );
}

export function findDivergentBuckets(local: MerkleClockDigest, remote: MerkleClockDigest): number[] {
  const len = Math.min(local.bucketHashes.length, remote.bucketHashes.length);
  const divergent: number[] = [];
  for (let i = 0; i < len; i++) {
    if (local.bucketHashes[i] !== remote.bucketHashes[i]) {
      divergent.push(i);
    }
  }
  return divergent;
}

export function extractCausalDelta(source: CrdtReplica, target: CrdtReplica): CrdtOperation[] {
  const targetKnown = target.appliedOpIds;
  const targetVc = target.vectorClock;
  const delta: CrdtOperation[] = [];

  for (const op of source.opLog) {
    const watermark = targetVc.get(op.replicaId);
    if ((op.lamport > watermark || !targetKnown.has(op.opId)) && !targetKnown.has(op.opId)) {
      delta.push(op);
    }
  }
  return delta;
}

export function syncDeltaAntiEntropy(
  source: CrdtReplica,
  target: CrdtReplica,
  replicaCount = 3,
  merkleBuckets = DEFAULT_MERKLE_BUCKETS
): DeltaSyncResult {
  const srcMerkle = computeMerkleClockDigest(source, merkleBuckets);
  const dstMerkle = computeMerkleClockDigest(target, merkleBuckets);
  const divergent = findDivergentBuckets(srcMerkle, dstMerkle);

  const delta = extractCausalDelta(source, target);
  const newlyApplied = target.applyBatch(delta);

  const handshakeBytes = computeDeltaHandshakeBytes(replicaCount, merkleBuckets);
  const fullStateBytes = FULL_STATE_HEADER_BYTES + Math.max(1, source.opLog.length) * FULL_STATE_BYTES_PER_OP;
  const deltaCompactBytes = handshakeBytes + delta.length * DELTA_COMPACT_BYTES_PER_OP;
  const deltaJsonBytes = handshakeBytes + delta.length * DELTA_JSON_BYTES_PER_OP;
  const wireReductionPercent =
    fullStateBytes > 0 ? Math.round((1 - deltaCompactBytes / fullStateBytes) * 10000) / 100 : 0;

  const sourceStateHash = source.computeCanonicalStateDigest();
  const targetStateHash = target.computeCanonicalStateDigest();

  return {
    divergentBucketCount: divergent.length,
    opsTransferred: delta.length,
    opsNewlyApplied: newlyApplied,
    fullStateBytes,
    deltaCompactBytes,
    deltaJsonBytes,
    wireReductionPercent,
    convergedAfterMerge: sourceStateHash === targetStateHash,
    sourceStateHash,
    targetStateHash
  };
}

export function runBandwidthBenchmark(
  churnRate = 0.05,
  replicaCount = 3,
  merkleBuckets = DEFAULT_MERKLE_BUCKETS,
  operationCounts: readonly number[] = DEFAULT_BENCHMARK_OP_COUNTS
): DeltaBandwidthBenchmarkResult {
  if (!Number.isFinite(churnRate) || churnRate <= 0 || churnRate > 1) {
    throw new Error('churnRate must be in (0, 1].');
  }
  if (replicaCount < 2 || replicaCount > 64) {
    throw new Error('replicaCount must be between 2 and 64.');
  }

  const handshakeBytes = computeDeltaHandshakeBytes(replicaCount, merkleBuckets);
  const directedLinks = replicaCount * (replicaCount - 1);
  const curve: BandwidthCurvePoint[] = [];

  for (const totalOps of operationCounts) {
    if (totalOps <= 0) {
      throw new Error('Operation count must be positive.');
    }
    const deltaOps = Math.max(1, Math.ceil(totalOps * churnRate));
    const naiveFullStateBytes = FULL_STATE_HEADER_BYTES + totalOps * FULL_STATE_BYTES_PER_OP;
    const deltaCompactBytes = handshakeBytes + deltaOps * DELTA_COMPACT_BYTES_PER_OP;
    const deltaJsonBytes = handshakeBytes + deltaOps * DELTA_JSON_BYTES_PER_OP;

    const compactReductionPercent =
      Math.round((1 - deltaCompactBytes / naiveFullStateBytes) * 10000) / 100;
    const jsonReductionPercent =
      Math.round((1 - deltaJsonBytes / naiveFullStateBytes) * 10000) / 100;

    curve.push({
      totalOps,
      deltaOps,
      churnRate,
      naiveFullStateBytes,
      deltaCompactBytes,
      deltaJsonBytes,
      compactReductionPercent,
      jsonReductionPercent,
      meshFullStateBytes: naiveFullStateBytes * directedLinks,
      meshDeltaCompactBytes: deltaCompactBytes * directedLinks
    });
  }

  const avgCompact =
    Math.round((curve.reduce((sum, p) => sum + p.compactReductionPercent, 0) / curve.length) * 100) / 100;
  const peakCompact = Math.max(...curve.map((p) => p.compactReductionPercent));
  const avgJson =
    Math.round((curve.reduce((sum, p) => sum + p.jsonReductionPercent, 0) / curve.length) * 100) / 100;

  return {
    churnRate,
    replicaCount,
    merkleBucketCount: merkleBuckets,
    averageCompactReductionPercent: avgCompact,
    peakCompactReductionPercent: peakCompact,
    averageJsonReductionPercent: avgJson,
    curve
  };
}

export function measureLiveClusterDeltaSavings(
  replicas: Record<string, CrdtReplica>
): LiveClusterBandwidthSample {
  const pairs: Array<[string, string]> = [
    ['SGN', 'TYO'],
    ['TYO', 'SGN'],
    ['TYO', 'SFO'],
    ['SFO', 'TYO'],
    ['SGN', 'SFO'],
    ['SFO', 'SGN']
  ];

  const handshake = computeDeltaHandshakeBytes(3, DEFAULT_MERKLE_BUCKETS);
  let naiveFullMeshBytes = 0;
  let deltaCompactMeshBytes = 0;
  let pendingDeltaOps = 0;
  let divergentPairBuckets = 0;
  const uniqueOps = new Set<string>();

  for (const id of DEFAULT_REPLICA_IDS) {
    for (const opId of replicas[id].appliedOpIds) {
      uniqueOps.add(opId);
    }
  }

  const digests: Record<string, MerkleClockDigest> = {
    SGN: computeMerkleClockDigest(replicas.SGN),
    TYO: computeMerkleClockDigest(replicas.TYO),
    SFO: computeMerkleClockDigest(replicas.SFO)
  };

  for (const [fromId, toId] of pairs) {
    const from = replicas[fromId];
    const to = replicas[toId];
    const delta = extractCausalDelta(from, to);
    pendingDeltaOps += delta.length;
    divergentPairBuckets += findDivergentBuckets(digests[fromId], digests[toId]).length;

    naiveFullMeshBytes += FULL_STATE_HEADER_BYTES + Math.max(1, from.opLog.length) * FULL_STATE_BYTES_PER_OP;
    deltaCompactMeshBytes += handshake + delta.length * DELTA_COMPACT_BYTES_PER_OP;
  }

  const wireReductionPercent =
    naiveFullMeshBytes > 0
      ? Math.round((1 - deltaCompactMeshBytes / naiveFullMeshBytes) * 10000) / 100
      : 0;

  return {
    totalUniqueOps: uniqueOps.size,
    pendingDeltaOps,
    naiveFullMeshBytes,
    deltaCompactMeshBytes,
    wireReductionPercent,
    divergentPairBuckets
  };
}

class Mulberry32 {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  nextDouble(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ ((t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0)) >>> 0;
    const result = (t ^ (t >>> 14)) >>> 0;
    return result / 4294967296;
  }
}

export function simulateChaoticDelivery(
  operations: readonly CrdtOperation[],
  seed = 202604,
  duplicationFactor = 3,
  dropRate = 0.25,
  reorderIntensity = 0.85
): ChaosNetworkProofResult {
  const dup = Math.max(1, Math.min(6, Math.floor(duplicationFactor)));
  const drop = Math.max(0, Math.min(0.75, dropRate));
  const reorder = Math.max(0, Math.min(1, reorderIntensity));

  const canonicalReplica = new CrdtReplica('CANONICAL', 'Reference-Oracle');
  canonicalReplica.applyBatch(operations);
  const canonicalStateHash = canonicalReplica.computeCanonicalStateDigest();
  const canonicalVisibleText = canonicalReplica.rga.getVisibleText();
  const canonicalMerkle = computeMerkleClockDigest(canonicalReplica);

  const traces: ReplicaChaosTrace[] = [];

  for (let idx = 0; idx < DEFAULT_REPLICA_IDS.length; idx++) {
    const rId = DEFAULT_REPLICA_IDS[idx];
    const displayName = REPLICA_LABELS[rId] ?? rId;
    const replica = new CrdtReplica(rId, displayName);
    const rng = new Mulberry32((seed + idx * 7919) >>> 0);

    const queue: Array<{ op: CrdtOperation; origIdx: number }> = [];
    for (let i = 0; i < operations.length; i++) {
      for (let d = 0; d < dup; d++) {
        queue.push({ op: operations[i], origIdx: i });
      }
    }

    for (let i = queue.length - 1; i > 0; i--) {
      if (rng.nextDouble() <= reorder) {
        const j = Math.floor(rng.nextDouble() * (i + 1));
        const tmp = queue[i];
        queue[i] = queue[j];
        queue[j] = tmp;
      }
    }

    let packetsSent = 0;
    let packetsDropped = 0;
    const duplicatesInjected = operations.length * (dup - 1);
    let duplicatesIgnoredByIdempotence = 0;
    let outOfOrderDeliveries = 0;
    let opsNewlyApplied = 0;
    let maxSeenIdx = -1;

    for (const item of queue) {
      packetsSent++;
      if (drop > 0 && rng.nextDouble() < drop) {
        packetsDropped++;
        continue;
      }

      if (item.origIdx < maxSeenIdx) {
        outOfOrderDeliveries++;
      } else {
        maxSeenIdx = item.origIdx;
      }

      if (replica.applyOperation(item.op)) {
        opsNewlyApplied++;
      } else {
        duplicatesIgnoredByIdempotence++;
      }
    }

    let antiEntropyRepairRounds = 0;
    let divergentMerkleBucketsRepaired = 0;
    const maxRepairRounds = 16;

    while (
      replica.appliedOpIds.size < canonicalReplica.appliedOpIds.size &&
      antiEntropyRepairRounds < maxRepairRounds
    ) {
      antiEntropyRepairRounds++;
      const targetMerkle = computeMerkleClockDigest(replica);
      const divergent = findDivergentBuckets(canonicalMerkle, targetMerkle);
      divergentMerkleBucketsRepaired += divergent.length;

      const missing = extractCausalDelta(canonicalReplica, replica);
      const forceReliable = antiEntropyRepairRounds === maxRepairRounds;

      for (const op of missing) {
        packetsSent++;
        if (!forceReliable && drop > 0 && rng.nextDouble() < drop) {
          packetsDropped++;
          continue;
        }
        if (replica.applyOperation(op)) {
          opsNewlyApplied++;
        } else {
          duplicatesIgnoredByIdempotence++;
        }
      }
    }

    const finalStateHash = replica.computeCanonicalStateDigest();
    traces.push({
      replicaId: rId,
      displayName,
      packetsSent,
      packetsDropped,
      duplicatesInjected,
      duplicatesIgnoredByIdempotence,
      outOfOrderDeliveries,
      antiEntropyRepairRounds,
      opsNewlyApplied,
      divergentMerkleBucketsRepaired,
      finalStateHash,
      visibleText: replica.rga.getVisibleText(),
      matchesCanonical: finalStateHash === canonicalStateHash
    });
  }

  const distinctHashes = new Set(traces.map((t) => t.finalStateHash));
  const allReplicasConverged = traces.every((t) => t.matchesCanonical) && distinctHashes.size === 1;

  return {
    seed,
    duplicationFactor: dup,
    dropRate: drop,
    reorderIntensity: reorder,
    totalUniqueOperations: canonicalReplica.appliedOpIds.size,
    canonicalStateHash,
    canonicalVisibleText,
    allReplicasConverged,
    replicas: traces
  };
}

export function buildConvergenceAuditCertificate(
  snapshot: ClusterConvergenceSnapshot,
  secProof: SecVerificationResult,
  benchmark: DeltaBandwidthBenchmarkResult,
  chaosProof: ChaosNetworkProofResult,
  issuedAtUtc = new Date().toISOString()
): ConvergenceAuditCertificate {
  const replicaHashes: Record<string, string> = {};
  for (const id of DEFAULT_REPLICA_IDS) {
    replicaHashes[id] = snapshot.replicas[id]?.stateHash ?? '';
  }

  const body = {
    schema: 'foundry.crdt.convergence-audit-certificate.v2' as const,
    issuedAtUtc,
    engineParity: 'FOUNDRY_CRDT_V2 // .NET 10 + TypeScript Twin (RGA + LWW-Element-Set + HLC/VC + Merkle Delta)',
    clusterState: {
      partitioned: snapshot.partitioned,
      converged: snapshot.converged,
      canonicalStateHash: snapshot.convergedHash,
      totalUniqueOps: snapshot.totalUniqueOps,
      stabilityHorizon: snapshot.stabilityHorizon,
      stabilityVector: snapshot.stabilityVector,
      replicaHashes
    },
    secProofSummary: {
      allPermutationsConverged: secProof.allPermutationsConverged,
      reverseOrderVerified: secProof.reverseOrderVerified,
      idempotenceVerified: secProof.idempotenceVerified,
      canonicalStateHash: secProof.canonicalStateHash,
      totalOperationsVerified: secProof.totalOperationsVerified
    },
    bandwidthBenchmark: benchmark,
    chaosNetworkProof: chaosProof
  };

  const certificateSealSha256 = sha256Hex(JSON.stringify(body));
  const certificateId = `FCRDT-CERT-${certificateSealSha256.slice(0, 12).toUpperCase()}`;

  return {
    ...body,
    certificateId,
    certificateSealSha256
  };
}

export function formatWireBytes(bytes: number): string {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}
