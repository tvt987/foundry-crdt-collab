using FoundryCrdt.Core.Clocks;
using Xunit;

namespace FoundryCrdt.Tests;

public sealed class ClockAndLatticeTests
{
    [Fact]
    public void Hlc_Tick_AdvancesLogicalWhenPhysicalStagnates_AndResetsWhenPhysicalAdvances()
    {
        var clock = new HlcTimestamp(1_770_000_000_000L, 0, "SGN");

        var t1 = clock.Tick(1_770_000_000_000L, "SGN");
        Assert.Equal(1_770_000_000_000L, t1.PhysicalMs);
        Assert.Equal(1, t1.Logical);
        Assert.True(t1 > clock);

        var t2 = t1.Tick(1_769_999_999_000L, "SGN"); // Wall clock skewed backwards
        Assert.Equal(1_770_000_000_000L, t2.PhysicalMs);
        Assert.Equal(2, t2.Logical);
        Assert.True(t2 > t1);

        var t3 = t2.Tick(1_770_000_000_050L, "SGN"); // Wall clock moved forward
        Assert.Equal(1_770_000_000_050L, t3.PhysicalMs);
        Assert.Equal(0, t3.Logical);
        Assert.True(t3 > t2);
    }

    [Fact]
    public void Hlc_TotalOrder_BreaksTiesDeterministicallyByReplicaId()
    {
        var sfo = new HlcTimestamp(1_770_000_000_500L, 3, "SFO");
        var sgn = new HlcTimestamp(1_770_000_000_500L, 3, "SGN");
        var tyo = new HlcTimestamp(1_770_000_000_500L, 3, "TYO");

        Assert.True(sfo < sgn);
        Assert.True(sgn < tyo);
        Assert.Equal(tyo, HlcTimestamp.Max(sgn, tyo));
        Assert.Equal(tyo, HlcTimestamp.Max(tyo, sgn));
    }

    [Fact]
    public void Hlc_Receive_StrictlyDominatesBothLocalAndRemoteTimestamps()
    {
        var local = new HlcTimestamp(1_770_000_001_000L, 4, "SGN");
        var remote = new HlcTimestamp(1_770_000_001_000L, 7, "TYO");

        var merged = local.Receive(remote, 1_770_000_000_900L, "SGN");
        Assert.Equal(1_770_000_001_000L, merged.PhysicalMs);
        Assert.Equal(8, merged.Logical);
        Assert.True(merged > local);
        Assert.True(merged > remote);
    }

    [Fact]
    public void VectorClock_SatisfiesJoinSemilatticeLaws_CommutativeAssociativeIdempotent()
    {
        var a = new VectorClock(new Dictionary<string, long> { ["SGN"] = 5, ["TYO"] = 2 });
        var b = new VectorClock(new Dictionary<string, long> { ["SGN"] = 3, ["TYO"] = 7, ["SFO"] = 1 });
        var c = new VectorClock(new Dictionary<string, long> { ["SGN"] = 4, ["SFO"] = 9 });

        // Commutativity: A ⊔ B = B ⊔ A
        Assert.True(VectorClock.Join(a, b).EqualsClock(VectorClock.Join(b, a)));

        // Associativity: (A ⊔ B) ⊔ C = A ⊔ (B ⊔ C)
        var leftAssoc = VectorClock.Join(VectorClock.Join(a, b), c);
        var rightAssoc = VectorClock.Join(a, VectorClock.Join(b, c));
        Assert.True(leftAssoc.EqualsClock(rightAssoc));

        // Idempotence: A ⊔ A = A
        Assert.True(VectorClock.Join(a, a).EqualsClock(a));
    }

    [Fact]
    public void VectorClock_DetectsHappensBeforeAndConcurrentDivergence()
    {
        var v1 = new VectorClock(new Dictionary<string, long> { ["SGN"] = 2, ["TYO"] = 1 });
        var v2 = new VectorClock(new Dictionary<string, long> { ["SGN"] = 2, ["TYO"] = 3 });
        var v3 = new VectorClock(new Dictionary<string, long> { ["SGN"] = 4, ["TYO"] = 1 });

        Assert.True(v1.HappensBefore(v2));
        Assert.False(v2.HappensBefore(v1));
        Assert.True(v2.IsConcurrentWith(v3));
        Assert.True(v3.IsConcurrentWith(v2));
    }

    [Fact]
    public void VectorClock_ComputesGlobalCausalStabilityHorizon()
    {
        var sgn = new VectorClock(new Dictionary<string, long> { ["SGN"] = 12, ["TYO"] = 8, ["SFO"] = 6 });
        var tyo = new VectorClock(new Dictionary<string, long> { ["SGN"] = 10, ["TYO"] = 9, ["SFO"] = 7 });
        var sfo = new VectorClock(new Dictionary<string, long> { ["SGN"] = 11, ["TYO"] = 5, ["SFO"] = 9 });

        var horizon = VectorClock.ComputeGlobalStabilityHorizon([sgn, tyo, sfo], ["SGN", "TYO", "SFO"]);
        Assert.Equal(5, horizon);
    }

    [Fact]
    public void LamportId_ParseAndCompare_PreservesStrictDeterministicOrder()
    {
        var parsed = LamportId.Parse("42@SGN");
        Assert.Equal(42, parsed.Lamport);
        Assert.Equal("SGN", parsed.ReplicaId);
        Assert.Equal("42@SGN", parsed.Key);

        Assert.True(new LamportId(43, "SFO") > new LamportId(42, "TYO"));
        Assert.True(new LamportId(42, "TYO") > new LamportId(42, "SGN"));
    }
}
