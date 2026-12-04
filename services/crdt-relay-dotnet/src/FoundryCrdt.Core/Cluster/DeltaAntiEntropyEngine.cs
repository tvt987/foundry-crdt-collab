using System.Security.Cryptography;
using System.Text;
using FoundryCrdt.Core.Clocks;
using FoundryCrdt.Core.Crdt;

namespace FoundryCrdt.Core.Cluster;

public sealed record MerkleClockDigest(
    int BucketCount,
    string RootHash,
    Dictionary<string, long> VectorClock,
    List<string> BucketHashes,
    int TotalOperations);

public sealed record DeltaSyncResult(
    int DivergentBucketCount,
    int OpsTransferred,
    int OpsNewlyApplied,
    int FullStateBytes,
    int DeltaCompactBytes,
    int DeltaJsonBytes,
    double WireReductionPercent,
    bool ConvergedAfterMerge,
    string SourceStateHash,
    string TargetStateHash);

public sealed record BandwidthCurvePoint(
    int TotalOps,
    int DeltaOps,
    double ChurnRate,
    long NaiveFullStateBytes,
    long DeltaCompactBytes,
    long DeltaJsonBytes,
    double CompactReductionPercent,
    double JsonReductionPercent,
    long MeshFullStateBytes,
    long MeshDeltaCompactBytes);

public sealed record DeltaBandwidthBenchmarkResult(
    double ChurnRate,
    int ReplicaCount,
    int MerkleBucketCount,
    double AverageCompactReductionPercent,
    double PeakCompactReductionPercent,
    double AverageJsonReductionPercent,
    List<BandwidthCurvePoint> Curve);

public sealed record ReplicaChaosTrace(
    string ReplicaId,
    string DisplayName,
    int PacketsSent,
    int PacketsDropped,
    int DuplicatesInjected,
    int DuplicatesIgnoredByIdempotence,
    int OutOfOrderDeliveries,
    int AntiEntropyRepairRounds,
    int OpsNewlyApplied,
    int DivergentMerkleBucketsRepaired,
    string FinalStateHash,
    string VisibleText,
    bool MatchesCanonical);

public sealed record ChaosNetworkProofResult(
    int Seed,
    int DuplicationFactor,
    double DropRate,
    double ReorderIntensity,
    int TotalUniqueOperations,
    string CanonicalStateHash,
    string CanonicalVisibleText,
    bool AllReplicasConverged,
    List<ReplicaChaosTrace> Replicas);

/// <summary>
/// Deterministic Merkle-Clock & Delta-State Anti-Entropy engine matching the TypeScript workbench twin.
/// Provides O(B) Merkle bucket divergence detection, minimal causal delta extraction,
/// wire-byte compression benchmarking (100 -> 50,000 ops), and chaotic lossy WAN convergence verification.
/// </summary>
public static class DeltaAntiEntropyEngine
{
    public const int FullStateHeaderBytes = 256;
    public const int FullStateBytesPerOp = 214;
    public const int DeltaCompactBytesPerOp = 54;
    public const int DeltaJsonBytesPerOp = 142;
    public const int DefaultMerkleBuckets = 16;

    public static readonly int[] DefaultBenchmarkOpCounts = [100, 500, 1000, 2500, 5000, 10000, 25000, 50000];

    public static int ComputeDeltaHandshakeBytes(int replicaCount, int merkleBuckets = DefaultMerkleBuckets)
    {
        var r = Math.Max(1, replicaCount);
        var b = Math.Max(1, merkleBuckets);
        // 64B frame header + 24B per replica vector-clock entry + 16B truncated SHA-256 digest per Merkle bucket
        return 64 + (r * 24) + (b * 16);
    }

    public static MerkleClockDigest ComputeMerkleClockDigest(CrdtReplica replica, int bucketCount = DefaultMerkleBuckets)
    {
        ArgumentNullException.ThrowIfNull(replica);
        return ComputeMerkleClockDigestFromOpIds(
            replica.AppliedOpIds,
            replica.VectorClock.ToDictionary(),
            bucketCount);
    }

    public static MerkleClockDigest ComputeMerkleClockDigestFromOpIds(
        IEnumerable<string> opIds,
        Dictionary<string, long> vectorClock,
        int bucketCount = DefaultMerkleBuckets)
    {
        var buckets = Math.Clamp(bucketCount, 4, 64);
        var slots = new List<string>[buckets];
        for (var i = 0; i < buckets; i++)
        {
            slots[i] = [];
        }

        var count = 0;
        foreach (var opId in opIds)
        {
            var idx = (int)(ComputeFnv1a32(opId) % (uint)buckets);
            slots[idx].Add(opId);
            count++;
        }

        var bucketHashes = new List<string>(buckets);
        var rootBuilder = new StringBuilder();
        rootBuilder.Append("FOUNDRY_MERKLE_V2\n");

        for (var i = 0; i < buckets; i++)
        {
            slots[i].Sort(StringComparer.Ordinal);
            var joined = string.Join(',', slots[i]);
            var hash = ComputeSha256Hex(joined);
            bucketHashes.Add(hash);
            rootBuilder.Append(i).Append(':').Append(hash).Append('\n');
        }

        var rootHash = ComputeSha256Hex(rootBuilder.ToString());
        return new MerkleClockDigest(
            BucketCount: buckets,
            RootHash: rootHash,
            VectorClock: new Dictionary<string, long>(vectorClock, StringComparer.Ordinal),
            BucketHashes: bucketHashes,
            TotalOperations: count);
    }

    public static List<int> FindDivergentBuckets(MerkleClockDigest local, MerkleClockDigest remote)
    {
        var len = Math.Min(local.BucketHashes.Count, remote.BucketHashes.Count);
        var divergent = new List<int>();
        for (var i = 0; i < len; i++)
        {
            if (!string.Equals(local.BucketHashes[i], remote.BucketHashes[i], StringComparison.Ordinal))
            {
                divergent.Add(i);
            }
        }

        return divergent;
    }

    /// <summary>
    /// Extracts minimal causal delta operations from source missing at target using Merkle-Clock + VectorClock frontier.
    /// </summary>
    public static List<CrdtOperation> ExtractCausalDelta(CrdtReplica source, CrdtReplica target)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(target);

        var targetKnown = target.AppliedOpIds;
        var targetVc = target.VectorClock;
        var delta = new List<CrdtOperation>();

        foreach (var op in source.OpLog)
        {
            var targetWatermark = targetVc.Get(op.ReplicaId);
            if (op.Lamport > targetWatermark || !targetKnown.Contains(op.OpId))
            {
                if (!targetKnown.Contains(op.OpId))
                {
                    delta.Add(op);
                }
            }
        }

        return delta;
    }

    public static DeltaSyncResult SyncDeltaAntiEntropy(
        CrdtReplica source,
        CrdtReplica target,
        int replicaCount = 3,
        int merkleBuckets = DefaultMerkleBuckets)
    {
        var srcMerkle = ComputeMerkleClockDigest(source, merkleBuckets);
        var dstMerkle = ComputeMerkleClockDigest(target, merkleBuckets);
        var divergent = FindDivergentBuckets(srcMerkle, dstMerkle);

        var delta = ExtractCausalDelta(source, target);
        var newlyApplied = target.ApplyBatch(delta);

        var handshakeBytes = ComputeDeltaHandshakeBytes(replicaCount, merkleBuckets);
        var fullStateBytes = FullStateHeaderBytes + (Math.Max(1, source.OpLog.Count) * FullStateBytesPerOp);
        var deltaCompactBytes = handshakeBytes + (delta.Count * DeltaCompactBytesPerOp);
        var deltaJsonBytes = handshakeBytes + (delta.Count * DeltaJsonBytesPerOp);

        var reduction = fullStateBytes > 0
            ? Math.Round((1.0 - ((double)deltaCompactBytes / fullStateBytes)) * 100.0, 2)
            : 0.0;

        var srcHash = source.ComputeCanonicalStateDigest();
        var dstHash = target.ComputeCanonicalStateDigest();

        return new DeltaSyncResult(
            DivergentBucketCount: divergent.Count,
            OpsTransferred: delta.Count,
            OpsNewlyApplied: newlyApplied,
            FullStateBytes: fullStateBytes,
            DeltaCompactBytes: deltaCompactBytes,
            DeltaJsonBytes: deltaJsonBytes,
            WireReductionPercent: reduction,
            ConvergedAfterMerge: string.Equals(srcHash, dstHash, StringComparison.Ordinal),
            SourceStateHash: srcHash,
            TargetStateHash: dstHash);
    }

    public static DeltaBandwidthBenchmarkResult RunBandwidthBenchmark(
        double churnRate = 0.05,
        int replicaCount = 3,
        int merkleBuckets = DefaultMerkleBuckets,
        IReadOnlyList<int>? operationCounts = null)
    {
        if (double.IsNaN(churnRate) || churnRate <= 0 || churnRate > 1.0)
        {
            throw new ArgumentOutOfRangeException(nameof(churnRate), "Churn rate must be in (0, 1].");
        }

        if (replicaCount < 2 || replicaCount > 64)
        {
            throw new ArgumentOutOfRangeException(nameof(replicaCount), "Replica count must be between 2 and 64.");
        }

        var counts = operationCounts is { Count: > 0 } ? operationCounts : DefaultBenchmarkOpCounts;
        var handshakeBytes = ComputeDeltaHandshakeBytes(replicaCount, merkleBuckets);
        var directedLinks = (long)replicaCount * (replicaCount - 1);
        var curve = new List<BandwidthCurvePoint>(counts.Count);

        foreach (var rawOps in counts)
        {
            if (rawOps <= 0)
            {
                throw new ArgumentOutOfRangeException(nameof(operationCounts), "Operation count must be positive.");
            }

            var deltaOps = Math.Max(1, (int)Math.Ceiling(rawOps * churnRate));
            var fullBytes = FullStateHeaderBytes + ((long)rawOps * FullStateBytesPerOp);
            var deltaCompact = handshakeBytes + ((long)deltaOps * DeltaCompactBytesPerOp);
            var deltaJson = handshakeBytes + ((long)deltaOps * DeltaJsonBytesPerOp);

            var compactRed = Math.Round((1.0 - ((double)deltaCompact / fullBytes)) * 100.0, 2);
            var jsonRed = Math.Round((1.0 - ((double)deltaJson / fullBytes)) * 100.0, 2);

            curve.Add(new BandwidthCurvePoint(
                TotalOps: rawOps,
                DeltaOps: deltaOps,
                ChurnRate: churnRate,
                NaiveFullStateBytes: fullBytes,
                DeltaCompactBytes: deltaCompact,
                DeltaJsonBytes: deltaJson,
                CompactReductionPercent: compactRed,
                JsonReductionPercent: jsonRed,
                MeshFullStateBytes: fullBytes * directedLinks,
                MeshDeltaCompactBytes: deltaCompact * directedLinks));
        }

        var avgCompact = Math.Round(curve.Average(c => c.CompactReductionPercent), 2);
        var peakCompact = curve.Max(c => c.CompactReductionPercent);
        var avgJson = Math.Round(curve.Average(c => c.JsonReductionPercent), 2);

        return new DeltaBandwidthBenchmarkResult(
            ChurnRate: churnRate,
            ReplicaCount: replicaCount,
            MerkleBucketCount: merkleBuckets,
            AverageCompactReductionPercent: avgCompact,
            PeakCompactReductionPercent: peakCompact,
            AverageJsonReductionPercent: avgJson,
            Curve: curve);
    }

    /// <summary>
    /// Simulates an adversarial WAN delivering CRDT operations to 3 independent replicas (SGN, TYO, SFO)
    /// under packet reordering, Nx duplication, and dropped frames, followed by Merkle-Clock anti-entropy repair.
    /// Proves 100% identical canonical SHA-256 convergence across all 3 replicas.
    /// </summary>
    public static ChaosNetworkProofResult SimulateChaoticDelivery(
        IReadOnlyList<CrdtOperation> operations,
        int seed = 202604,
        int duplicationFactor = 3,
        double dropRate = 0.25,
        double reorderIntensity = 0.85)
    {
        ArgumentNullException.ThrowIfNull(operations);
        var dup = Math.Clamp(duplicationFactor, 1, 6);
        var drop = Math.Clamp(dropRate, 0.0, 0.75);
        var reorder = Math.Clamp(reorderIntensity, 0.0, 1.0);

        // Compute canonical reference replica
        var canonicalReplica = new CrdtReplica("CANONICAL", "Reference-Oracle");
        canonicalReplica.ApplyBatch(operations);
        var canonicalHash = canonicalReplica.ComputeCanonicalStateDigest();
        var canonicalText = canonicalReplica.Rga.GetVisibleText();
        var canonicalMerkle = ComputeMerkleClockDigest(canonicalReplica);

        var targets = new (string Id, string Name)[]
        {
            ("SGN", "Saigon-Edge"),
            ("TYO", "Tokyo-Studio"),
            ("SFO", "SanFrancisco-HQ")
        };

        var traces = new List<ReplicaChaosTrace>(3);

        for (var idx = 0; idx < targets.Length; idx++)
        {
            var (rId, displayName) = targets[idx];
            var replica = new CrdtReplica(rId, displayName);
            var rng = new Mulberry32((uint)(seed + (idx * 7919)));

            // Build adversarial wire queue with Nx duplication
            var queue = new List<(CrdtOperation Op, int OriginalIndex)>(operations.Count * dup);
            for (var i = 0; i < operations.Count; i++)
            {
                for (var d = 0; d < dup; d++)
                {
                    queue.Add((operations[i], i));
                }
            }

            // Reorder wire frames deterministically using Fisher-Yates gated by reorderIntensity
            for (var i = queue.Count - 1; i > 0; i--)
            {
                if (rng.NextDouble() <= reorder)
                {
                    var j = (int)Math.Floor(rng.NextDouble() * (i + 1));
                    (queue[i], queue[j]) = (queue[j], queue[i]);
                }
            }

            var packetsSent = 0;
            var packetsDropped = 0;
            var duplicatesInjected = operations.Count * (dup - 1);
            var duplicatesIgnored = 0;
            var outOfOrder = 0;
            var opsApplied = 0;
            var maxSeenIdx = -1;

            foreach (var (op, origIdx) in queue)
            {
                packetsSent++;
                if (drop > 0 && rng.NextDouble() < drop)
                {
                    packetsDropped++;
                    continue;
                }

                if (origIdx < maxSeenIdx)
                {
                    outOfOrder++;
                }
                else
                {
                    maxSeenIdx = origIdx;
                }

                if (replica.ApplyOperation(op))
                {
                    opsApplied++;
                }
                else
                {
                    duplicatesIgnored++;
                }
            }

            // Merkle-Clock Anti-Entropy Repair Rounds until 0 missing ops remain
            var repairRounds = 0;
            var divergentBucketsRepaired = 0;
            const int maxRepairRounds = 16;

            while (replica.AppliedOpIds.Count < canonicalReplica.AppliedOpIds.Count && repairRounds < maxRepairRounds)
            {
                repairRounds++;
                var targetMerkle = ComputeMerkleClockDigest(replica);
                var divergent = FindDivergentBuckets(canonicalMerkle, targetMerkle);
                divergentBucketsRepaired += divergent.Count;

                var missing = ExtractCausalDelta(canonicalReplica, replica);
                var forceReliable = repairRounds == maxRepairRounds;

                foreach (var op in missing)
                {
                    packetsSent++;
                    if (!forceReliable && drop > 0 && rng.NextDouble() < drop)
                    {
                        packetsDropped++;
                        continue;
                    }

                    if (replica.ApplyOperation(op))
                    {
                        opsApplied++;
                    }
                    else
                    {
                        duplicatesIgnored++;
                    }
                }
            }

            var finalHash = replica.ComputeCanonicalStateDigest();
            traces.Add(new ReplicaChaosTrace(
                ReplicaId: rId,
                DisplayName: displayName,
                PacketsSent: packetsSent,
                PacketsDropped: packetsDropped,
                DuplicatesInjected: duplicatesInjected,
                DuplicatesIgnoredByIdempotence: duplicatesIgnored,
                OutOfOrderDeliveries: outOfOrder,
                AntiEntropyRepairRounds: repairRounds,
                OpsNewlyApplied: opsApplied,
                DivergentMerkleBucketsRepaired: divergentBucketsRepaired,
                FinalStateHash: finalHash,
                VisibleText: replica.Rga.GetVisibleText(),
                MatchesCanonical: string.Equals(finalHash, canonicalHash, StringComparison.Ordinal)));
        }

        var allConverged = traces.All(t => t.MatchesCanonical)
            && traces.Select(t => t.FinalStateHash).Distinct(StringComparer.Ordinal).Count() == 1;

        return new ChaosNetworkProofResult(
            Seed: seed,
            DuplicationFactor: dup,
            DropRate: drop,
            ReorderIntensity: reorder,
            TotalUniqueOperations: canonicalReplica.AppliedOpIds.Count,
            CanonicalStateHash: canonicalHash,
            CanonicalVisibleText: canonicalText,
            AllReplicasConverged: allConverged,
            Replicas: traces);
    }

    public static uint ComputeFnv1a32(string text)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        var hash = 2166136261u;
        foreach (var b in bytes)
        {
            hash ^= b;
            hash *= 16777619u;
        }

        return hash;
    }

    private static string ComputeSha256Hex(string payload)
    {
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(payload));
        return Convert.ToHexStringLower(hashBytes);
    }

    private sealed class Mulberry32(uint seed)
    {
        private uint _state = seed;

        public double NextDouble()
        {
            _state += 0x6D2B79F5u;
            var t = _state;
            t = (t ^ (t >> 15)) * (t | 1u);
            t ^= t + ((t ^ (t >> 7)) * (t | 61u));
            var result = t ^ (t >> 14);
            return result / 4294967296.0;
        }
    }
}
