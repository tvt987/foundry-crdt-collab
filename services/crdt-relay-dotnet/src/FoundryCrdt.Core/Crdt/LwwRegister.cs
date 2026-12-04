using FoundryCrdt.Core.Clocks;

namespace FoundryCrdt.Core.Crdt;

/// <summary>
/// Last-Write-Wins Register (LWW-Register) backed by Hybrid Logical Clock total ordering.
/// Lattice Join: merge(a, b) = (a.Timestamp >= b.Timestamp) ? a : b.
/// </summary>
public readonly record struct LwwRegister<T>(T Value, HlcTimestamp Timestamp)
{
    public LwwRegister<T> Merge(LwwRegister<T> incoming) =>
        incoming.Timestamp.CompareTo(Timestamp) > 0 ? incoming : this;

    public static LwwRegister<T> Join(LwwRegister<T> a, LwwRegister<T> b) =>
        a.Timestamp.CompareTo(b.Timestamp) >= 0 ? a : b;
}
