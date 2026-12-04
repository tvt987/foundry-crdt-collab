using FoundryCrdt.Core.Clocks;

namespace FoundryCrdt.Core.Crdt;

public sealed record RgaNode
{
    public required LamportId Id { get; init; }
    public required string OriginLeftId { get; set; }
    public required string Value { get; init; }
    public required HlcTimestamp CreatedHlc { get; init; }
    public bool Deleted { get; set; }
    public long? DeletedLamport { get; set; }
    public HlcTimestamp? DeletedHlc { get; set; }

    public RgaNode Copy() => this with { };
}

public sealed record RgaDeleteRecord(long Lamport, HlcTimestamp Hlc);

public sealed record RgaGcReport(
    long StabilityHorizon,
    int TombstonesBefore,
    int TombstonesPruned,
    int TombstonesRemaining,
    int StructuralBridgesRetained,
    int BytesReclaimed);

/// <summary>
/// Replicated Growable Array (RGA) Sequence CRDT.
/// Implemented as a pure join-semilattice causal tree (NodesMap ⊔ DeletesMap) with
/// descending LamportId sibling ordering and pre-order DFS linearization.
/// Guarantees 100% Commutativity, Associativity, and Idempotence even under arbitrary
/// out-of-order op delivery and concurrent identical-index insertions.
/// </summary>
public sealed class RgaSequence
{
    public const int EstimatedBytesPerNode = 128;

    private readonly Dictionary<string, RgaNode> _nodes = new(StringComparer.Ordinal);
    private readonly Dictionary<string, RgaDeleteRecord> _deletes = new(StringComparer.Ordinal);
    private int _totalPrunedEver;

    public int TotalNodeCount => _nodes.Count;
    public int LiveNodeCount => _nodes.Values.Count(n => !n.Deleted);
    public int TombstoneCount => _nodes.Values.Count(n => n.Deleted);
    public int TotalPrunedEver => _totalPrunedEver;
    public int EstimatedMemoryBytes => _nodes.Count * EstimatedBytesPerNode;

    public bool ApplyInsert(LamportId id, string originLeftId, string value, HlcTimestamp hlc)
    {
        var key = id.Key;
        if (_nodes.ContainsKey(key))
        {
            return false; // Idempotent replay
        }

        var node = new RgaNode
        {
            Id = id,
            OriginLeftId = string.IsNullOrEmpty(originLeftId) ? LamportId.RootKey : originLeftId,
            Value = value,
            CreatedHlc = hlc,
            Deleted = false
        };

        // Out-of-order delete arrived before insert
        if (_deletes.TryGetValue(key, out var delRec))
        {
            node.Deleted = true;
            node.DeletedLamport = delRec.Lamport;
            node.DeletedHlc = delRec.Hlc;
        }

        _nodes[key] = node;
        return true;
    }

    public bool ApplyDelete(string targetNodeId, long deleteLamport, HlcTimestamp deleteHlc)
    {
        if (string.IsNullOrWhiteSpace(targetNodeId) || targetNodeId == LamportId.RootKey)
        {
            return false;
        }

        var updated = false;
        if (_deletes.TryGetValue(targetNodeId, out var existing))
        {
            // Keep earliest causal delete lamport deterministically (or highest HLC? Earliest delete timestamp is symmetric under min)
            if (deleteLamport < existing.Lamport ||
                (deleteLamport == existing.Lamport && deleteHlc.CompareTo(existing.Hlc) < 0))
            {
                _deletes[targetNodeId] = new RgaDeleteRecord(deleteLamport, deleteHlc);
                updated = true;
            }
        }
        else
        {
            _deletes[targetNodeId] = new RgaDeleteRecord(deleteLamport, deleteHlc);
            updated = true;
        }

        if (_nodes.TryGetValue(targetNodeId, out var node))
        {
            if (!node.Deleted)
            {
                node.Deleted = true;
                updated = true;
            }

            var rec = _deletes[targetNodeId];
            node.DeletedLamport = rec.Lamport;
            node.DeletedHlc = rec.Hlc;
        }

        return updated;
    }

    /// <summary>
    /// State-based semilattice merge: this = this ⊔ other.
    /// </summary>
    public void MergeFrom(RgaSequence other)
    {
        foreach (var kv in other._deletes)
        {
            ApplyDelete(kv.Key, kv.Value.Lamport, kv.Value.Hlc);
        }

        foreach (var kv in other._nodes)
        {
            var n = kv.Value;
            ApplyInsert(n.Id, n.OriginLeftId, n.Value, n.CreatedHlc);
            if (n.Deleted && n.DeletedLamport.HasValue && n.DeletedHlc.HasValue)
            {
                ApplyDelete(n.Id.Key, n.DeletedLamport.Value, n.DeletedHlc.Value);
            }
        }
    }

    /// <summary>
    /// Linearizes all nodes (including tombstones) in exact deterministic RGA order.
    /// Siblings sharing the same OriginLeftId are sorted DESC by LamportId (higher Lamport, then higher ReplicaId).
    /// </summary>
    public List<RgaNode> LinearizeAll()
    {
        var childrenMap = new Dictionary<string, List<RgaNode>>(StringComparer.Ordinal);
        foreach (var node in _nodes.Values)
        {
            var parentKey = _nodes.ContainsKey(node.OriginLeftId) || node.OriginLeftId == LamportId.RootKey
                ? node.OriginLeftId
                : LamportId.RootKey;

            if (!childrenMap.TryGetValue(parentKey, out var list))
            {
                list = [];
                childrenMap[parentKey] = list;
            }

            list.Add(node);
        }

        foreach (var list in childrenMap.Values)
        {
            // Descending LamportId: higher Lamport wins left-most immediate position after OriginLeft
            list.Sort((a, b) => b.Id.CompareTo(a.Id));
        }

        var result = new List<RgaNode>(_nodes.Count);
        var stack = new Stack<RgaNode>();

        if (childrenMap.TryGetValue(LamportId.RootKey, out var rootChildren))
        {
            for (var i = rootChildren.Count - 1; i >= 0; i--)
            {
                stack.Push(rootChildren[i]);
            }
        }

        var visited = new HashSet<string>(StringComparer.Ordinal);
        while (stack.Count > 0)
        {
            var curr = stack.Pop();
            if (!visited.Add(curr.Id.Key))
            {
                continue;
            }

            result.Add(curr);
            if (childrenMap.TryGetValue(curr.Id.Key, out var kids))
            {
                for (var i = kids.Count - 1; i >= 0; i--)
                {
                    stack.Push(kids[i]);
                }
            }
        }

        return result;
    }

    public List<RgaNode> LinearizeVisible() =>
        LinearizeAll().Where(n => !n.Deleted).ToList();

    public string GetVisibleText()
    {
        var visible = LinearizeVisible();
        return string.Concat(visible.Select(n => n.Value));
    }

    /// <summary>
    /// Resolves the OriginLeftId for inserting at visible cursor index [0..visibleCount].
    /// </summary>
    public string GetOriginLeftIdForIndex(int visibleIndex)
    {
        var visible = LinearizeVisible();
        if (visibleIndex <= 0 || visible.Count == 0)
        {
            return LamportId.RootKey;
        }

        var clamped = Math.Min(visibleIndex, visible.Count);
        return visible[clamped - 1].Id.Key;
    }

    public string? GetVisibleNodeIdAt(int visibleIndex)
    {
        var visible = LinearizeVisible();
        if (visibleIndex < 0 || visibleIndex >= visible.Count)
        {
            return null;
        }

        return visible[visibleIndex].Id.Key;
    }

    /// <summary>
    /// Safe Causal Stability Tombstone Garbage Collector using a scalar stability horizon.
    /// </summary>
    public RgaGcReport CollectTombstones(long stabilityHorizon) =>
        CollectTombstonesInternal(
            stabilityHorizon,
            node => (node.DeletedLamport ?? node.Id.Lamport) <= stabilityHorizon);

    /// <summary>
    /// Safe Causal Stability Tombstone Garbage Collector using per-replica stability vector
    /// Stable[k] = min_{r} VC_r[k].
    /// </summary>
    public RgaGcReport CollectTombstones(IReadOnlyDictionary<string, long> stabilityVector)
    {
        var summaryHorizon = stabilityVector.Count == 0 ? 0 : stabilityVector.Values.Min();
        return CollectTombstonesInternal(
            summaryHorizon,
            node =>
            {
                var delLamport = node.DeletedLamport ?? node.Id.Lamport;
                var delReplica = node.DeletedHlc?.ReplicaId ?? node.Id.ReplicaId;
                return stabilityVector.TryGetValue(delReplica, out var stableWatermark) && delLamport <= stableWatermark;
            });
    }

    private RgaGcReport CollectTombstonesInternal(long reportedHorizon, Func<RgaNode, bool> isCausallyStable)
    {
        var before = TombstoneCount;
        var pruned = 0;

        while (true)
        {
            var childrenCount = new Dictionary<string, int>(StringComparer.Ordinal);
            var childrenByParent = new Dictionary<string, List<RgaNode>>(StringComparer.Ordinal);

            foreach (var node in _nodes.Values)
            {
                childrenCount[node.OriginLeftId] = childrenCount.GetValueOrDefault(node.OriginLeftId) + 1;
                if (!childrenByParent.TryGetValue(node.OriginLeftId, out var list))
                {
                    list = [];
                    childrenByParent[node.OriginLeftId] = list;
                }

                list.Add(node);
            }

            var toRemove = new List<RgaNode>();
            foreach (var node in _nodes.Values)
            {
                if (!node.Deleted || !isCausallyStable(node))
                {
                    continue;
                }

                var numChildren = childrenCount.GetValueOrDefault(node.Id.Key);
                var numSiblingsIncludingSelf = childrenCount.GetValueOrDefault(node.OriginLeftId);

                if (numChildren == 0 || numSiblingsIncludingSelf == 1)
                {
                    toRemove.Add(node);
                }
            }

            if (toRemove.Count == 0)
            {
                break;
            }

            // Deterministic removal order
            toRemove.Sort((a, b) => a.Id.CompareTo(b.Id));
            var victim = toRemove[0];
            if (childrenByParent.TryGetValue(victim.Id.Key, out var victimKids))
            {
                foreach (var child in victimKids)
                {
                    child.OriginLeftId = victim.OriginLeftId;
                }
            }

            _nodes.Remove(victim.Id.Key);
            _deletes.Remove(victim.Id.Key);
            pruned++;
        }

        _totalPrunedEver += pruned;
        var remaining = TombstoneCount;

        var bridges = _nodes.Values.Count(n => n.Deleted && isCausallyStable(n));

        return new RgaGcReport(
            StabilityHorizon: reportedHorizon,
            TombstonesBefore: before,
            TombstonesPruned: pruned,
            TombstonesRemaining: remaining,
            StructuralBridgesRetained: bridges,
            BytesReclaimed: pruned * EstimatedBytesPerNode);
    }

    public RgaSequence Clone()
    {
        var copy = new RgaSequence
        {
            _totalPrunedEver = _totalPrunedEver
        };
        foreach (var kv in _nodes)
        {
            copy._nodes[kv.Key] = kv.Value.Copy();
        }

        foreach (var kv in _deletes)
        {
            copy._deletes[kv.Key] = kv.Value;
        }

        return copy;
    }
}
