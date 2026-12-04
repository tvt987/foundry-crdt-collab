using FoundryCrdt.Core.Clocks;
using FoundryCrdt.Core.Crdt;

namespace FoundryCrdt.Core.Cluster;

public sealed record GossipSyncArc(
    string FromReplica,
    string ToReplica,
    int OpsTransferred,
    long Round);

public sealed record ClusterConvergenceSnapshot(
    bool Partitioned,
    Dictionary<string, bool> ActiveLinks,
    bool Converged,
    string? ConvergedHash,
    Dictionary<string, ReplicaSnapshot> Replicas,
    List<GossipSyncArc> SyncArcs,
    int TotalUniqueOps,
    long StabilityHorizon);

public sealed record ClusterGcSummary(
    long StabilityHorizon,
    string HashBeforeGc,
    string HashAfterGc,
    bool HashPreserved,
    Dictionary<string, RgaGcReport> ReportsByReplica);

/// <summary>
/// 3-Replica Split-Brain Partition Simulator:
///   - SGN (Saigon-Edge)
///   - TYO (Tokyo-Studio)
///   - SFO (SanFrancisco-HQ)
/// Supports severing links, divergent offline mutations, full pairwise gossip heal,
/// causal stability tombstone GC, and deterministic SHA-256 convergence proof.
/// </summary>
public sealed class SplitBrainCluster
{
    public static readonly string[] DefaultReplicaIds = ["SGN", "TYO", "SFO"];

    private readonly Dictionary<string, CrdtReplica> _replicas = new(StringComparer.Ordinal);
    private readonly Dictionary<string, bool> _links = new(StringComparer.Ordinal);
    private readonly List<GossipSyncArc> _syncArcs = [];
    private long _syncRound;

    public SplitBrainCluster(long seedPhysicalMs = 1_770_000_000_000L)
    {
        _replicas["SGN"] = new CrdtReplica("SGN", "Saigon-Edge", seedPhysicalMs);
        _replicas["TYO"] = new CrdtReplica("TYO", "Tokyo-Studio", seedPhysicalMs + 4);
        _replicas["SFO"] = new CrdtReplica("SFO", "SanFrancisco-HQ", seedPhysicalMs + 8);

        _links["SGN-TYO"] = true;
        _links["TYO-SFO"] = true;
        _links["SGN-SFO"] = true;
    }

    public CrdtReplica Saigon => _replicas["SGN"];
    public CrdtReplica Tokyo => _replicas["TYO"];
    public CrdtReplica SanFrancisco => _replicas["SFO"];
    public IReadOnlyDictionary<string, CrdtReplica> Replicas => _replicas;
    public IReadOnlyList<GossipSyncArc> SyncArcs => _syncArcs;

    public bool IsPartitioned => _links.Values.Any(active => !active);

    public CrdtReplica GetReplica(string replicaId) =>
        _replicas.TryGetValue(replicaId, out var r)
            ? r
            : throw new ArgumentException($"Unknown replica '{replicaId}'. Expected SGN, TYO, or SFO.", nameof(replicaId));

    public void SeedBaselineBlueprint()
    {
        var ops = new List<CrdtOperation>();
        ops.AddRange(Saigon.LocalInsertText(0, "ARCH-SPEC // LOCAL-FIRST MESH", 1_770_000_000_100L));
        ops.Add(Saigon.LocalUpsertSpatial("NODE-GATEWAY", 60, 50, 170, 68, "API Gateway", "#3730A3", 1_770_000_000_200L));
        ops.Add(Saigon.LocalUpsertSpatial("NODE-LEDGER", 290, 50, 170, 68, "CRDT Relay", "#059669", 1_770_000_000_220L));
        ops.Add(Saigon.LocalUpsertSpatial("NODE-CACHE", 175, 165, 170, 68, "Edge Replica", "#D97706", 1_770_000_000_240L));

        PropagateIfConnected("SGN", ops);
    }

    public void SeverAllLinks()
    {
        foreach (var key in _links.Keys.ToList())
        {
            _links[key] = false;
        }
    }

    public void SetLink(string replicaA, string replicaB, bool active)
    {
        var key = CanonicalLinkKey(replicaA, replicaB);
        if (_links.ContainsKey(key))
        {
            _links[key] = active;
        }
    }

    public bool AreDirectlyConnected(string replicaA, string replicaB)
    {
        if (replicaA == replicaB)
        {
            return true;
        }

        return _links.TryGetValue(CanonicalLinkKey(replicaA, replicaB), out var active) && active;
    }

    /// <summary>
    /// Propagates operations to reachable connected replicas (BFS over active links).
    /// When partitioned, isolated replicas do not receive the ops until HealAndConverge.
    /// </summary>
    public int PropagateIfConnected(string sourceReplicaId, IReadOnlyList<CrdtOperation> ops)
    {
        var delivered = 0;
        var visited = new HashSet<string>(StringComparer.Ordinal) { sourceReplicaId };
        var queue = new Queue<string>();
        queue.Enqueue(sourceReplicaId);

        while (queue.Count > 0)
        {
            var curr = queue.Dequeue();
            foreach (var neighbor in DefaultReplicaIds)
            {
                if (!visited.Contains(neighbor) && AreDirectlyConnected(curr, neighbor))
                {
                    visited.Add(neighbor);
                    queue.Enqueue(neighbor);
                    delivered += _replicas[neighbor].ApplyBatch(ops);
                }
            }
        }

        return delivered;
    }

    /// <summary>
    /// Restores all network partitions and runs full pairwise gossip anti-entropy sync.
    /// </summary>
    public ClusterConvergenceSnapshot HealAndConverge()
    {
        foreach (var key in _links.Keys.ToList())
        {
            _links[key] = true;
        }

        _syncRound++;
        var pairs = new (string From, string To)[]
        {
            ("SGN", "TYO"), ("TYO", "SGN"),
            ("TYO", "SFO"), ("SFO", "TYO"),
            ("SGN", "SFO"), ("SFO", "SGN")
        };

        foreach (var (fromId, toId) in pairs)
        {
            var from = _replicas[fromId];
            var to = _replicas[toId];
            var delta = from.GetDeltaMissingFrom(to.AppliedOpIds);
            if (delta.Count > 0)
            {
                var applied = to.ApplyBatch(delta);
                _syncArcs.Add(new GossipSyncArc(fromId, toId, applied, _syncRound));
            }
        }

        return GetSnapshot();
    }

    /// <summary>
    /// Runs deterministic split-brain divergence storm across SGN, TYO, and SFO while partitioned,
    /// returning pre-heal diverged snapshot and post-heal converged snapshot.
    /// </summary>
    public (ClusterConvergenceSnapshot Diverged, ClusterConvergenceSnapshot Converged) RunDivergentPartitionScenario()
    {
        if (Saigon.OpLog.Count == 0)
        {
            SeedBaselineBlueprint();
        }

        SeverAllLinks();

        // Concurrent conflicting mutations at IDENTICAL indices & on IDENTICAL spatial elements!
        Saigon.LocalInsertText(0, "[SGN] ", 1_770_000_010_000L);
        Saigon.LocalMoveSpatial("NODE-GATEWAY", 95, 72, 1_770_000_010_100L);
        Saigon.LocalUpsertSpatial("NODE-SGN-EDGE", 40, 250, 160, 62, "Saigon Edge PoP", "#DC2626", 1_770_000_010_150L);

        Tokyo.LocalInsertText(0, "[TYO] ", 1_770_000_010_005L);
        Tokyo.LocalRenameSpatial("NODE-GATEWAY", "APAC Ingress GW", 1_770_000_010_120L);
        Tokyo.LocalDeleteAt(Tokyo.Rga.LiveNodeCount - 1, 1_770_000_010_180L);

        SanFrancisco.LocalInsertText(0, "[SFO] ", 1_770_000_010_010L);
        SanFrancisco.LocalStyleSpatial("NODE-GATEWAY", "#DC2626", 200, 76, 1_770_000_010_140L);
        SanFrancisco.LocalMoveSpatial("NODE-CACHE", 210, 190, 1_770_000_010_200L);

        var diverged = GetSnapshot();
        var converged = HealAndConverge();
        return (diverged, converged);
    }

    public ClusterGcSummary CollectTombstonesAcrossCluster(long? explicitHorizon = null)
    {
        var stabilityVector = ComputeStabilityVector();
        var horizon = explicitHorizon ?? ComputeStabilityHorizon();
        var hashBefore = Saigon.ComputeCanonicalStateDigest();
        var reports = new Dictionary<string, RgaGcReport>(StringComparer.Ordinal);

        foreach (var id in DefaultReplicaIds)
        {
            reports[id] = explicitHorizon.HasValue
                ? _replicas[id].Rga.CollectTombstones(explicitHorizon.Value)
                : _replicas[id].Rga.CollectTombstones(stabilityVector);
        }

        var hashAfter = Saigon.ComputeCanonicalStateDigest();
        var allMatch = DefaultReplicaIds.All(id => _replicas[id].ComputeCanonicalStateDigest() == hashBefore);

        return new ClusterGcSummary(
            StabilityHorizon: horizon,
            HashBeforeGc: hashBefore,
            HashAfterGc: hashAfter,
            HashPreserved: hashBefore == hashAfter && allMatch,
            ReportsByReplica: reports);
    }

    public Dictionary<string, long> ComputeStabilityVector()
    {
        var clocks = DefaultReplicaIds.Select(id => _replicas[id].VectorClock).ToList();
        return VectorClock.ComputeGlobalStabilityVector(clocks, DefaultReplicaIds);
    }

    public long ComputeStabilityHorizon()
    {
        var clocks = DefaultReplicaIds.Select(id => _replicas[id].VectorClock).ToList();
        return VectorClock.ComputeGlobalStabilityHorizon(clocks, DefaultReplicaIds);
    }

    public List<CrdtOperation> CollectAllUniqueOperations()
    {
        var map = new Dictionary<string, CrdtOperation>(StringComparer.Ordinal);
        foreach (var id in DefaultReplicaIds)
        {
            foreach (var op in _replicas[id].OpLog)
            {
                map.TryAdd(op.OpId, op);
            }
        }

        return map.Values
            .OrderBy(o => o.Lamport)
            .ThenBy(o => o.ReplicaId, StringComparer.Ordinal)
            .ToList();
    }

    public ClusterConvergenceSnapshot GetSnapshot()
    {
        var snapshots = new Dictionary<string, ReplicaSnapshot>(StringComparer.Ordinal);
        foreach (var id in DefaultReplicaIds)
        {
            snapshots[id] = _replicas[id].GetSnapshot();
        }

        var hashes = snapshots.Values.Select(s => s.StateHash).Distinct(StringComparer.Ordinal).ToList();
        var converged = hashes.Count == 1;
        var uniqueOps = new HashSet<string>(StringComparer.Ordinal);
        foreach (var r in _replicas.Values)
        {
            uniqueOps.UnionWith(r.AppliedOpIds);
        }

        return new ClusterConvergenceSnapshot(
            Partitioned: IsPartitioned,
            ActiveLinks: new Dictionary<string, bool>(_links, StringComparer.Ordinal),
            Converged: converged,
            ConvergedHash: converged ? hashes[0] : null,
            Replicas: snapshots,
            SyncArcs: [.. _syncArcs],
            TotalUniqueOps: uniqueOps.Count,
            StabilityHorizon: ComputeStabilityHorizon());
    }

    private static string CanonicalLinkKey(string a, string b)
    {
        if ((a == "SGN" && b == "TYO") || (a == "TYO" && b == "SGN"))
        {
            return "SGN-TYO";
        }

        if ((a == "TYO" && b == "SFO") || (a == "SFO" && b == "TYO"))
        {
            return "TYO-SFO";
        }

        if ((a == "SGN" && b == "SFO") || (a == "SFO" && b == "SGN"))
        {
            return "SGN-SFO";
        }

        return string.CompareOrdinal(a, b) <= 0 ? $"{a}-{b}" : $"{b}-{a}";
    }
}
