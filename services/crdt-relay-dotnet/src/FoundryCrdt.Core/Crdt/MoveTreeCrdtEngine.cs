using System.Security.Cryptography;
using System.Text;
using FoundryCrdt.Core.Clocks;

namespace FoundryCrdt.Core.Crdt;

public sealed record MoveTreeOperation(
    string OpId,
    long Lamport,
    string ReplicaId,
    string ParentId,
    string Label,
    string ChildId)
{
    public LamportId Timestamp => new(Lamport, ReplicaId);
}

public sealed record MoveTreeNode(
    string NodeId,
    string ParentId,
    string Label);

public sealed record MoveTreeLogEntry(
    MoveTreeOperation Operation,
    string? OldParentId,
    string? OldLabel,
    bool Applied,
    string? SkipReason);

public sealed record MoveApplyOutcome(
    bool NewlyApplied,
    int UndoCount,
    int RedoCount,
    bool AppliedWithoutCycle,
    string? SkipReason);

public sealed record MoveTreeReplicaSnapshot(
    string ReplicaId,
    string DisplayName,
    long LamportClock,
    bool IsAcyclic,
    int NodeCount,
    int AppliedMoves,
    int SkippedCycleMoves,
    int TotalUndoOps,
    int TotalRedoOps,
    string TreeHash,
    List<MoveTreeNode> Nodes,
    List<MoveTreeLogEntry> Log);

public sealed record MoveTreePermutationEntry(
    string OrderLabel,
    int OperationsApplied,
    int SkippedCycleMoves,
    bool IsAcyclic,
    string TreeHash,
    bool MatchesCanonical);

public sealed record MoveTreeVerificationResult(
    bool AllPermutationsConverged,
    bool AllPermutationsAcyclic,
    bool IdempotenceVerified,
    bool ReverseOrderVerified,
    string CanonicalTreeHash,
    int TotalOperationsVerified,
    List<MoveTreePermutationEntry> Permutations);

public sealed record MoveTreeClusterSnapshot(
    bool Partitioned,
    bool Converged,
    bool AllReplicasAcyclic,
    string? ConvergedTreeHash,
    int TotalUniqueMoves,
    Dictionary<string, MoveTreeReplicaSnapshot> Replicas);

/// <summary>
/// Kleppmann Cycle-Free Move-Tree CRDT (IEEE TPDS 2022):
/// Maintains a totally-ordered causal move log with undo/redo log-replay on out-of-order arrivals.
/// Any move whose ChildId is already an ancestor of ParentId is safely skipped as a no-op,
/// preserving the Acyclic Tree Invariant and Strong Eventual Consistency across all delivery orders.
/// </summary>
public sealed class MoveTreeReplica
{
    public const string RootId = "ROOT";
    public const string ReasonCyclePrevented = "CYCLE_PREVENTED";
    public const string ReasonSelfParent = "SELF_PARENT";
    public const string ReasonImmutableRoot = "IMMUTABLE_ROOT";

    private readonly Dictionary<string, (string ParentId, string Label)> _nodes = new(StringComparer.Ordinal);
    private readonly List<MoveTreeLogEntry> _log = [];
    private readonly HashSet<string> _seenOpIds = new(StringComparer.Ordinal);

    public MoveTreeReplica(string replicaId, string displayName)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(replicaId);
        ReplicaId = replicaId;
        DisplayName = displayName;
    }

    public string ReplicaId { get; }
    public string DisplayName { get; }
    public long LamportClock { get; private set; }
    public int TotalUndoOps { get; private set; }
    public int TotalRedoOps { get; private set; }
    public IReadOnlyList<MoveTreeLogEntry> Log => _log;
    public IReadOnlyCollection<string> SeenOpIds => _seenOpIds;

    public MoveTreeOperation LocalMove(string childId, string newParentId, string? label = null, long? explicitLamport = null)
    {
        var nextLamport = explicitLamport ?? (LamportClock + 1);
        LamportClock = Math.Max(LamportClock, nextLamport);
        var resolvedLabel = label ?? (_nodes.TryGetValue(childId, out var existing) ? existing.Label : childId);
        var op = new MoveTreeOperation(
            OpId: new LamportId(nextLamport, ReplicaId).Key,
            Lamport: nextLamport,
            ReplicaId: ReplicaId,
            ParentId: newParentId,
            Label: resolvedLabel,
            ChildId: childId);

        ApplyMove(op);
        return op;
    }

    /// <summary>
    /// Idempotent Kleppmann apply_op with undo/redo replay when an earlier-timestamp move arrives out-of-order.
    /// </summary>
    public MoveApplyOutcome ApplyMove(MoveTreeOperation op)
    {
        if (!_seenOpIds.Add(op.OpId))
        {
            return new MoveApplyOutcome(false, 0, 0, false, "DUPLICATE_IGNORED");
        }

        LamportClock = Math.Max(LamportClock, op.Lamport);

        // Step 1: Undo log entries strictly newer than incoming op.Timestamp
        var redoStack = new Stack<MoveTreeOperation>();
        var undoCount = 0;

        while (_log.Count > 0 && _log[^1].Operation.Timestamp > op.Timestamp)
        {
            var tail = _log[^1];
            _log.RemoveAt(_log.Count - 1);
            UndoEntry(tail);
            redoStack.Push(tail.Operation);
            undoCount++;
        }

        // Step 2: Execute incoming op at its canonical causal position
        var insertedEntry = DoMove(op);
        _log.Add(insertedEntry);

        // Step 3: Redo rewound ops in ascending timestamp order against updated tree state
        var redoCount = 0;
        while (redoStack.Count > 0)
        {
            var replayOp = redoStack.Pop();
            var replayedEntry = DoMove(replayOp);
            _log.Add(replayedEntry);
            redoCount++;
        }

        TotalUndoOps += undoCount;
        TotalRedoOps += redoCount;

        return new MoveApplyOutcome(
            NewlyApplied: true,
            UndoCount: undoCount,
            RedoCount: redoCount,
            AppliedWithoutCycle: insertedEntry.Applied,
            SkipReason: insertedEntry.SkipReason);
    }

    public int ApplyBatch(IEnumerable<MoveTreeOperation> ops)
    {
        var applied = 0;
        foreach (var op in ops)
        {
            if (ApplyMove(op).NewlyApplied)
            {
                applied++;
            }
        }

        return applied;
    }

    public List<MoveTreeOperation> GetDeltaMissingFrom(IReadOnlyCollection<string> remoteSeenOpIds) =>
        _log.Select(e => e.Operation).Where(op => !remoteSeenOpIds.Contains(op.OpId)).ToList();

    public bool IsAncestor(string candidateAncestorId, string nodeId)
    {
        var visited = new HashSet<string>(StringComparer.Ordinal);
        var cursor = nodeId;

        while (!string.Equals(cursor, RootId, StringComparison.Ordinal))
        {
            if (string.Equals(cursor, candidateAncestorId, StringComparison.Ordinal))
            {
                return true;
            }

            if (!visited.Add(cursor))
            {
                return true; // Safety guard against malformed cycle
            }

            if (!_nodes.TryGetValue(cursor, out var entry))
            {
                break;
            }

            cursor = entry.ParentId;
        }

        return false;
    }

    public bool VerifyAcyclicInvariant()
    {
        foreach (var nodeId in _nodes.Keys)
        {
            var visited = new HashSet<string>(StringComparer.Ordinal) { nodeId };
            var cursor = _nodes[nodeId].ParentId;
            var steps = 0;

            while (!string.Equals(cursor, RootId, StringComparison.Ordinal))
            {
                if (!visited.Add(cursor))
                {
                    return false; // Cycle detected
                }

                if (!_nodes.TryGetValue(cursor, out var next))
                {
                    break;
                }

                cursor = next.ParentId;
                steps++;
                if (steps > _nodes.Count + 2)
                {
                    return false;
                }
            }
        }

        return true;
    }

    public List<MoveTreeNode> GetSortedNodes() =>
        _nodes
            .OrderBy(kv => kv.Key, StringComparer.Ordinal)
            .Select(kv => new MoveTreeNode(kv.Key, kv.Value.ParentId, kv.Value.Label))
            .ToList();

    /// <summary>
    /// Exact canonical tree payload matching TypeScript twin byte-for-byte.
    /// </summary>
    public string BuildCanonicalTreePayload()
    {
        var sb = new StringBuilder();
        sb.Append("FOUNDRY_MOVETREE_V3\nNODES:");

        var sorted = GetSortedNodes();
        for (var i = 0; i < sorted.Count; i++)
        {
            if (i > 0)
            {
                sb.Append(';');
            }

            var n = sorted[i];
            sb.Append(n.NodeId)
              .Append('|')
              .Append(n.ParentId)
              .Append('|')
              .Append(Convert.ToHexStringLower(Encoding.UTF8.GetBytes(n.Label)));
        }

        return sb.ToString();
    }

    public string ComputeCanonicalTreeDigest()
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(BuildCanonicalTreePayload()));
        return Convert.ToHexStringLower(hash);
    }

    public MoveTreeReplicaSnapshot GetSnapshot()
    {
        var applied = _log.Count(e => e.Applied);
        var skipped = _log.Count(e => !e.Applied && string.Equals(e.SkipReason, ReasonCyclePrevented, StringComparison.Ordinal));

        return new MoveTreeReplicaSnapshot(
            ReplicaId: ReplicaId,
            DisplayName: DisplayName,
            LamportClock: LamportClock,
            IsAcyclic: VerifyAcyclicInvariant(),
            NodeCount: _nodes.Count,
            AppliedMoves: applied,
            SkippedCycleMoves: skipped,
            TotalUndoOps: TotalUndoOps,
            TotalRedoOps: TotalRedoOps,
            TreeHash: ComputeCanonicalTreeDigest(),
            Nodes: GetSortedNodes(),
            Log: [.. _log]);
    }

    private MoveTreeLogEntry DoMove(MoveTreeOperation op)
    {
        var hasOld = _nodes.TryGetValue(op.ChildId, out var oldVal);
        var oldParent = hasOld ? oldVal.ParentId : null;
        var oldLabel = hasOld ? oldVal.Label : null;

        if (string.Equals(op.ChildId, RootId, StringComparison.Ordinal))
        {
            return new MoveTreeLogEntry(op, null, null, Applied: false, SkipReason: ReasonImmutableRoot);
        }

        if (string.Equals(op.ChildId, op.ParentId, StringComparison.Ordinal))
        {
            return new MoveTreeLogEntry(op, oldParent, oldLabel, Applied: false, SkipReason: ReasonSelfParent);
        }

        if (IsAncestor(op.ChildId, op.ParentId))
        {
            return new MoveTreeLogEntry(op, oldParent, oldLabel, Applied: false, SkipReason: ReasonCyclePrevented);
        }

        _nodes[op.ChildId] = (op.ParentId, op.Label);
        return new MoveTreeLogEntry(op, oldParent, oldLabel, Applied: true, SkipReason: null);
    }

    private void UndoEntry(MoveTreeLogEntry entry)
    {
        if (!entry.Applied)
        {
            return;
        }

        if (entry.OldParentId is null)
        {
            _nodes.Remove(entry.Operation.ChildId);
        }
        else
        {
            _nodes[entry.Operation.ChildId] = (entry.OldParentId, entry.OldLabel ?? entry.Operation.ChildId);
        }
    }
}

/// <summary>
/// 3-Replica Split-Brain Move-Tree Cluster (SGN, TYO, SFO) and 8-Way SEC Proof Verifier.
/// </summary>
public sealed class MoveTreeCrdtEngine
{
    public static readonly string[] DefaultReplicaIds = ["SGN", "TYO", "SFO"];

    private static readonly string[][] SixPermutations =
    [
        ["SGN", "TYO", "SFO"],
        ["SGN", "SFO", "TYO"],
        ["TYO", "SGN", "SFO"],
        ["TYO", "SFO", "SGN"],
        ["SFO", "SGN", "TYO"],
        ["SFO", "TYO", "SGN"]
    ];

    private readonly Dictionary<string, MoveTreeReplica> _replicas = new(StringComparer.Ordinal)
    {
        ["SGN"] = new MoveTreeReplica("SGN", "Saigon-Edge"),
        ["TYO"] = new MoveTreeReplica("TYO", "Tokyo-Studio"),
        ["SFO"] = new MoveTreeReplica("SFO", "SanFrancisco-HQ")
    };

    public bool Partitioned { get; private set; }
    public MoveTreeReplica Saigon => _replicas["SGN"];
    public MoveTreeReplica Tokyo => _replicas["TYO"];
    public MoveTreeReplica SanFrancisco => _replicas["SFO"];

    public MoveTreeReplica GetReplica(string replicaId) =>
        _replicas.TryGetValue(replicaId, out var r)
            ? r
            : throw new ArgumentException($"Unknown replica '{replicaId}'.", nameof(replicaId));

    public void SeedArchitectureHierarchy()
    {
        Partitioned = false;
        var seedOps = new List<MoveTreeOperation>
        {
            Saigon.LocalMove("NODE-A", MoveTreeReplica.RootId, "Module A // Ingress", 1),
            Saigon.LocalMove("NODE-B", MoveTreeReplica.RootId, "Module B // Consensus", 2),
            Saigon.LocalMove("NODE-C", MoveTreeReplica.RootId, "Module C // Storage", 3),
            Saigon.LocalMove("NODE-A1", "NODE-A", "Edge Router", 4),
            Saigon.LocalMove("NODE-B1", "NODE-B", "Raft Quorum", 5)
        };

        Tokyo.ApplyBatch(seedOps);
        SanFrancisco.ApplyBatch(seedOps);
    }

    public void SeverLinks() => Partitioned = true;

    /// <summary>
    /// Fires the classic Kleppmann concurrent hierarchy cycle race while partitioned:
    ///   - SGN moves NODE-A under NODE-B (Lamport 10@SGN)
    ///   - TYO concurrently moves NODE-B under NODE-A (Lamport 10@TYO)
    ///   - SFO concurrently reparents NODE-C under NODE-A1 (Lamport 10@SFO)
    /// </summary>
    public MoveTreeClusterSnapshot FireConcurrentCycleRace(bool healImmediately = false)
    {
        if (Saigon.Log.Count == 0)
        {
            SeedArchitectureHierarchy();
        }

        SeverLinks();
        var raceLamport = Math.Max(10, Math.Max(Saigon.LamportClock, Math.Max(Tokyo.LamportClock, SanFrancisco.LamportClock)) + 1);

        Saigon.LocalMove("NODE-A", "NODE-B", "Module A // Ingress", raceLamport);
        Tokyo.LocalMove("NODE-B", "NODE-A", "Module B // Consensus", raceLamport);
        SanFrancisco.LocalMove("NODE-C", "NODE-A1", "Module C // Storage", raceLamport);

        return healImmediately ? HealAndConverge() : GetSnapshot();
    }

    /// <summary>
    /// Fires a 3-way circular dependency race across all 3 replicas:
    ///   SGN: A -> B, TYO: B -> C, SFO: C -> A
    /// </summary>
    public MoveTreeClusterSnapshot FireThreeWayRingRace(bool healImmediately = false)
    {
        if (Saigon.Log.Count == 0)
        {
            SeedArchitectureHierarchy();
        }

        SeverLinks();
        var raceLamport = Math.Max(10, Math.Max(Saigon.LamportClock, Math.Max(Tokyo.LamportClock, SanFrancisco.LamportClock)) + 1);

        Saigon.LocalMove("NODE-A", "NODE-B", "Module A // Ingress", raceLamport);
        Tokyo.LocalMove("NODE-B", "NODE-C", "Module B // Consensus", raceLamport);
        SanFrancisco.LocalMove("NODE-C", "NODE-A", "Module C // Storage", raceLamport);

        return healImmediately ? HealAndConverge() : GetSnapshot();
    }

    public MoveTreeClusterSnapshot HealAndConverge()
    {
        Partitioned = false;
        var allOps = CollectAllUniqueMoves();
        foreach (var id in DefaultReplicaIds)
        {
            _replicas[id].ApplyBatch(allOps);
        }

        return GetSnapshot();
    }

    public List<MoveTreeOperation> CollectAllUniqueMoves()
    {
        var map = new Dictionary<string, MoveTreeOperation>(StringComparer.Ordinal);
        foreach (var id in DefaultReplicaIds)
        {
            foreach (var entry in _replicas[id].Log)
            {
                map.TryAdd(entry.Operation.OpId, entry.Operation);
            }
        }

        return map.Values
            .OrderBy(o => o.Lamport)
            .ThenBy(o => o.ReplicaId, StringComparer.Ordinal)
            .ToList();
    }

    public MoveTreeClusterSnapshot GetSnapshot()
    {
        var snaps = new Dictionary<string, MoveTreeReplicaSnapshot>(StringComparer.Ordinal);
        foreach (var id in DefaultReplicaIds)
        {
            snaps[id] = _replicas[id].GetSnapshot();
        }

        var hashes = snaps.Values.Select(s => s.TreeHash).Distinct(StringComparer.Ordinal).ToList();
        var converged = hashes.Count == 1;
        var allAcyclic = snaps.Values.All(s => s.IsAcyclic);

        return new MoveTreeClusterSnapshot(
            Partitioned: Partitioned,
            Converged: converged,
            AllReplicasAcyclic: allAcyclic,
            ConvergedTreeHash: converged ? hashes[0] : null,
            TotalUniqueMoves: CollectAllUniqueMoves().Count,
            Replicas: snaps);
    }

    public static MoveTreeVerificationResult VerifyAllPermutations(IReadOnlyList<MoveTreeOperation> operations)
    {
        var grouped = new Dictionary<string, List<MoveTreeOperation>>(StringComparer.Ordinal)
        {
            ["SGN"] = [],
            ["TYO"] = [],
            ["SFO"] = []
        };
        var extras = new List<MoveTreeOperation>();

        foreach (var op in operations)
        {
            if (grouped.TryGetValue(op.ReplicaId, out var bucket))
            {
                bucket.Add(op);
            }
            else
            {
                extras.Add(op);
            }
        }

        var entries = new List<MoveTreePermutationEntry>(8);
        string? canonicalHash = null;

        foreach (var perm in SixPermutations)
        {
            var fresh = new MoveTreeReplica("VERIFIER", "MoveTree-Verifier");
            var applied = 0;
            foreach (var rId in perm)
            {
                applied += fresh.ApplyBatch(grouped[rId]);
            }

            if (extras.Count > 0)
            {
                applied += fresh.ApplyBatch(extras);
            }

            var snap = fresh.GetSnapshot();
            canonicalHash ??= snap.TreeHash;

            entries.Add(new MoveTreePermutationEntry(
                OrderLabel: string.Join(" -> ", perm),
                OperationsApplied: applied,
                SkippedCycleMoves: snap.SkippedCycleMoves,
                IsAcyclic: snap.IsAcyclic,
                TreeHash: snap.TreeHash,
                MatchesCanonical: string.Equals(snap.TreeHash, canonicalHash, StringComparison.Ordinal)));
        }

        // Reverse operation stream (forces maximum undo/redo replay!)
        var rev = new MoveTreeReplica("VERIFIER-REV", "Reverse");
        var revApplied = rev.ApplyBatch(operations.AsEnumerable().Reverse());
        var revSnap = rev.GetSnapshot();
        var revMatch = string.Equals(revSnap.TreeHash, canonicalHash, StringComparison.Ordinal);
        entries.Add(new MoveTreePermutationEntry(
            OrderLabel: "REVERSE-OP-STREAM",
            OperationsApplied: revApplied,
            SkippedCycleMoves: revSnap.SkippedCycleMoves,
            IsAcyclic: revSnap.IsAcyclic,
            TreeHash: revSnap.TreeHash,
            MatchesCanonical: revMatch));

        // Double replay (idempotence)
        var idemp = new MoveTreeReplica("VERIFIER-IDEMP", "Idempotent");
        var pass1 = idemp.ApplyBatch(operations);
        var pass2 = idemp.ApplyBatch(operations);
        var idempSnap = idemp.GetSnapshot();
        var idempOk = pass2 == 0 && string.Equals(idempSnap.TreeHash, canonicalHash, StringComparison.Ordinal);
        entries.Add(new MoveTreePermutationEntry(
            OrderLabel: "DOUBLE-REPLAY (A ⊔ A)",
            OperationsApplied: pass1 + pass2,
            SkippedCycleMoves: idempSnap.SkippedCycleMoves,
            IsAcyclic: idempSnap.IsAcyclic,
            TreeHash: idempSnap.TreeHash,
            MatchesCanonical: idempOk));

        return new MoveTreeVerificationResult(
            AllPermutationsConverged: entries.Take(6).All(e => e.MatchesCanonical),
            AllPermutationsAcyclic: entries.All(e => e.IsAcyclic),
            IdempotenceVerified: idempOk,
            ReverseOrderVerified: revMatch,
            CanonicalTreeHash: canonicalHash ?? string.Empty,
            TotalOperationsVerified: operations.Count,
            Permutations: entries);
    }
}
