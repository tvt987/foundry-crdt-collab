using System.Globalization;

namespace FoundryCrdt.Core.Clocks;

/// <summary>
/// Deterministic causal node/operation identifier (LamportTimestamp, ReplicaId).
/// Provides total tie-breaking ordering for RGA sequence sibling resolution.
/// </summary>
public readonly record struct LamportId(long Lamport, string ReplicaId) : IComparable<LamportId>
{
    public const string RootKey = "0@ROOT";
    public static readonly LamportId Root = new(0, "ROOT");

    public string Key => string.Create(CultureInfo.InvariantCulture, $"{Lamport}@{ReplicaId}");

    public static LamportId Parse(string key)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(key);
        var idx = key.IndexOf('@', StringComparison.Ordinal);
        if (idx <= 0 || idx >= key.Length - 1)
        {
            throw new FormatException($"Invalid LamportId key: '{key}'. Expected '<lamport>@<replicaId>'.");
        }

        var lamport = long.Parse(key.AsSpan(0, idx), CultureInfo.InvariantCulture);
        var replicaId = key[(idx + 1)..];
        return new LamportId(lamport, replicaId);
    }

    public int CompareTo(LamportId other)
    {
        var cmp = Lamport.CompareTo(other.Lamport);
        if (cmp != 0)
        {
            return cmp;
        }

        return string.CompareOrdinal(ReplicaId ?? string.Empty, other.ReplicaId ?? string.Empty);
    }

    public static bool operator >(LamportId left, LamportId right) => left.CompareTo(right) > 0;
    public static bool operator <(LamportId left, LamportId right) => left.CompareTo(right) < 0;
    public static bool operator >=(LamportId left, LamportId right) => left.CompareTo(right) >= 0;
    public static bool operator <=(LamportId left, LamportId right) => left.CompareTo(right) <= 0;
}
