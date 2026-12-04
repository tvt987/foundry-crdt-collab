namespace FoundryCrdt.Core.Clocks;

/// <summary>
/// Join-semilattice Vector Clock tracking causal knowledge across distributed replicas.
/// Supports happens-before, concurrency detection, lattice merge (A ⊔ B), and causal stability horizon.
/// </summary>
public sealed class VectorClock
{
    private readonly SortedDictionary<string, long> _entries;

    public VectorClock()
    {
        _entries = new SortedDictionary<string, long>(StringComparer.Ordinal);
    }

    public VectorClock(IDictionary<string, long> initial)
    {
        _entries = new SortedDictionary<string, long>(StringComparer.Ordinal);
        foreach (var kv in initial)
        {
            if (kv.Value > 0)
            {
                _entries[kv.Key] = kv.Value;
            }
        }
    }

    public IReadOnlyDictionary<string, long> Entries => _entries;

    public long Get(string replicaId) => _entries.TryGetValue(replicaId, out var v) ? v : 0;

    public long Increment(string replicaId)
    {
        var next = Get(replicaId) + 1;
        _entries[replicaId] = next;
        return next;
    }

    public void SetAtLeast(string replicaId, long value)
    {
        if (value > Get(replicaId))
        {
            _entries[replicaId] = value;
        }
    }

    /// <summary>
    /// Pointwise join-semilattice merge: this = this ⊔ other.
    /// Commutative, associative, and idempotent.
    /// </summary>
    public void MergeInPlace(VectorClock other)
    {
        foreach (var kv in other._entries)
        {
            SetAtLeast(kv.Key, kv.Value);
        }
    }

    public static VectorClock Join(VectorClock a, VectorClock b)
    {
        var merged = a.Clone();
        merged.MergeInPlace(b);
        return merged;
    }

    public VectorClock Clone() => new(_entries);

    public Dictionary<string, long> ToDictionary() =>
        new(_entries, StringComparer.Ordinal);

    /// <summary>
    /// Returns true iff every entry in this clock is <= other AND at least one is strictly <.
    /// </summary>
    public bool HappensBefore(VectorClock other)
    {
        var strictlyLess = false;
        var allKeys = new HashSet<string>(_entries.Keys, StringComparer.Ordinal);
        allKeys.UnionWith(other._entries.Keys);

        foreach (var key in allKeys)
        {
            var a = Get(key);
            var b = other.Get(key);
            if (a > b)
            {
                return false;
            }

            if (a < b)
            {
                strictlyLess = true;
            }
        }

        return strictlyLess;
    }

    public bool DominatesOrEquals(VectorClock other)
    {
        foreach (var kv in other._entries)
        {
            if (Get(kv.Key) < kv.Value)
            {
                return false;
            }
        }

        return true;
    }

    public bool IsConcurrentWith(VectorClock other) =>
        !EqualsClock(other) && !HappensBefore(other) && !other.HappensBefore(this);

    public bool EqualsClock(VectorClock other)
    {
        if (_entries.Count != other._entries.Count)
        {
            return false;
        }

        foreach (var kv in _entries)
        {
            if (other.Get(kv.Key) != kv.Value)
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// Computes the per-replica causal stability vector across all active replicas:
    /// Stable[k] = min_{r in replicas} VC_r[k].
    /// Any operation from replica k with Lamport <= Stable[k] has been observed by every replica.
    /// </summary>
    public static Dictionary<string, long> ComputeGlobalStabilityVector(
        IReadOnlyList<VectorClock> replicaClocks,
        IReadOnlyList<string> replicaIds)
    {
        var result = new Dictionary<string, long>(StringComparer.Ordinal);
        if (replicaClocks.Count == 0 || replicaIds.Count == 0)
        {
            return result;
        }

        foreach (var id in replicaIds)
        {
            var minForOrigin = long.MaxValue;
            foreach (var clock in replicaClocks)
            {
                var v = clock.Get(id);
                if (v < minForOrigin)
                {
                    minForOrigin = v;
                }
            }

            result[id] = minForOrigin == long.MaxValue ? 0 : minForOrigin;
        }

        return result;
    }

    /// <summary>
    /// Computes the scalar causal stability watermark across all active replicas:
    /// minimum known Lamport watermark observed across every replica entry.
    /// </summary>
    public static long ComputeGlobalStabilityHorizon(IReadOnlyList<VectorClock> replicaClocks, IReadOnlyList<string> replicaIds)
    {
        var vector = ComputeGlobalStabilityVector(replicaClocks, replicaIds);
        return vector.Count == 0 ? 0 : vector.Values.Min();
    }
}
