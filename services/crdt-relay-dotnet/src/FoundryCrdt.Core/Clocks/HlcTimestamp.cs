using System.Globalization;

namespace FoundryCrdt.Core.Clocks;

/// <summary>
/// Hybrid Logical Clock (HLC) timestamp combining physical wall-clock milliseconds,
/// bounded logical counter, and replica identifier for strict total deterministic ordering.
/// Satisfies join-semilattice properties: Commutative, Associative, Idempotent.
/// </summary>
public readonly record struct HlcTimestamp(long PhysicalMs, int Logical, string ReplicaId)
    : IComparable<HlcTimestamp>
{
    public static readonly HlcTimestamp Zero = new(0, 0, string.Empty);

    public string Key => string.Create(
        CultureInfo.InvariantCulture,
        $"{PhysicalMs}:{Logical}:{ReplicaId}");

    public int CompareTo(HlcTimestamp other)
    {
        var physCmp = PhysicalMs.CompareTo(other.PhysicalMs);
        if (physCmp != 0)
        {
            return physCmp;
        }

        var logCmp = Logical.CompareTo(other.Logical);
        if (logCmp != 0)
        {
            return logCmp;
        }

        return string.CompareOrdinal(ReplicaId ?? string.Empty, other.ReplicaId ?? string.Empty);
    }

    public static bool operator >(HlcTimestamp left, HlcTimestamp right) => left.CompareTo(right) > 0;
    public static bool operator <(HlcTimestamp left, HlcTimestamp right) => left.CompareTo(right) < 0;
    public static bool operator >=(HlcTimestamp left, HlcTimestamp right) => left.CompareTo(right) >= 0;
    public static bool operator <=(HlcTimestamp left, HlcTimestamp right) => left.CompareTo(right) <= 0;

    public static HlcTimestamp Max(HlcTimestamp a, HlcTimestamp b) => a.CompareTo(b) >= 0 ? a : b;

    /// <summary>
    /// Advances local HLC for a locally generated mutation at physicalNowMs.
    /// </summary>
    public HlcTimestamp Tick(long physicalNowMs, string selfReplicaId)
    {
        var nextPhys = Math.Max(PhysicalMs, physicalNowMs);
        var nextLogical = nextPhys == PhysicalMs ? Logical + 1 : 0;
        return new HlcTimestamp(nextPhys, nextLogical, selfReplicaId);
    }

    /// <summary>
    /// Merges a remote HLC timestamp into the local clock per Kulkarni et al. (2014).
    /// </summary>
    public HlcTimestamp Receive(HlcTimestamp remote, long physicalNowMs, string selfReplicaId)
    {
        var nextPhys = Math.Max(Math.Max(PhysicalMs, remote.PhysicalMs), physicalNowMs);
        int nextLogical;

        if (nextPhys == PhysicalMs && nextPhys == remote.PhysicalMs)
        {
            nextLogical = Math.Max(Logical, remote.Logical) + 1;
        }
        else if (nextPhys == PhysicalMs)
        {
            nextLogical = Logical + 1;
        }
        else if (nextPhys == remote.PhysicalMs)
        {
            nextLogical = remote.Logical + 1;
        }
        else
        {
            nextLogical = 0;
        }

        return new HlcTimestamp(nextPhys, nextLogical, selfReplicaId);
    }
}
