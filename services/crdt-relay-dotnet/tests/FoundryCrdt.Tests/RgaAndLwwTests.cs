using FoundryCrdt.Core.Clocks;
using FoundryCrdt.Core.Cluster;
using FoundryCrdt.Core.Crdt;
using Xunit;

namespace FoundryCrdt.Tests;

public sealed class RgaAndLwwTests
{
    [Fact]
    public void Rga_SequentialInsertAndDelete_ProducesExactVisibleText()
    {
        var replica = new CrdtReplica("SGN", "Saigon-Edge");
        replica.LocalInsertText(0, "FOUNDRY-CRDT");
        Assert.Equal("FOUNDRY-CRDT", replica.Rga.GetVisibleText());

        // Delete '-' at index 7
        var delOp = replica.LocalDeleteAt(7);
        Assert.NotNull(delOp);
        Assert.Equal("FOUNDRYCRDT", replica.Rga.GetVisibleText());
        Assert.Equal(1, replica.Rga.TombstoneCount);
        Assert.Equal(11, replica.Rga.LiveNodeCount);
    }

    [Fact]
    public void Rga_ConcurrentSameIndexInsertion_ConvergesIdenticallyAcrossDeliveryOrders()
    {
        var sgn = new CrdtReplica("SGN", "Saigon-Edge");
        var tyo = new CrdtReplica("TYO", "Tokyo-Studio");

        // Shared baseline "BASE"
        var baseOps = sgn.LocalInsertText(0, "BASE", 1_770_000_000_000L);
        tyo.ApplyBatch(baseOps);

        // Concurrent single-char insert at index 0
        var opSgn = sgn.LocalInsertChar(0, "A", 1_770_000_001_000L);
        var opTyo = tyo.LocalInsertChar(0, "B", 1_770_000_001_000L);

        sgn.ApplyOperation(opTyo);
        tyo.ApplyOperation(opSgn);

        Assert.Equal(sgn.Rga.GetVisibleText(), tyo.Rga.GetVisibleText());
        Assert.Equal("BABASE", sgn.Rga.GetVisibleText()); // TYO > SGN at equal lamport
        Assert.Equal(sgn.ComputeCanonicalStateDigest(), tyo.ComputeCanonicalStateDigest());
    }

    [Fact]
    public void Rga_ConcurrentMultiCharWordsAtSameIndex_PreservesWordCoherenceWithoutInterleaving()
    {
        var sgn = new CrdtReplica("SGN", "Saigon-Edge");
        var tyo = new CrdtReplica("TYO", "Tokyo-Studio");

        var sgnOps = sgn.LocalInsertText(0, "SAIGON-", 1_770_000_001_000L);
        var tyoOps = tyo.LocalInsertText(0, "TOKYO-", 1_770_000_001_000L);

        sgn.ApplyBatch(tyoOps);
        tyo.ApplyBatch(sgnOps);

        Assert.Equal("TOKYO-SAIGON-", sgn.Rga.GetVisibleText());
        Assert.Equal(sgn.Rga.GetVisibleText(), tyo.Rga.GetVisibleText());
        Assert.Equal(sgn.ComputeCanonicalStateDigest(), tyo.ComputeCanonicalStateDigest());
    }

    [Fact]
    public void Rga_OutOfOrderDelivery_DeleteBeforeInsertAndChildBeforeParent_ConvergesIdentically()
    {
        var source = new CrdtReplica("SGN", "Saigon-Edge");
        var ops = source.LocalInsertText(0, "ALPHA", 1_770_000_001_000L);
        var delOp = source.LocalDeleteAt(2, 1_770_000_002_000L)!; // deletes 'P'
        ops.Add(delOp);

        // Deliver in completely reversed order (delete arrives before insert, 'A' arrives before 'H')
        var target = new CrdtReplica("TYO", "Tokyo-Studio");
        target.ApplyBatch(ops.AsEnumerable().Reverse());

        Assert.Equal("ALHA", source.Rga.GetVisibleText());
        Assert.Equal(source.Rga.GetVisibleText(), target.Rga.GetVisibleText());
        Assert.Equal(source.ComputeCanonicalStateDigest(), target.ComputeCanonicalStateDigest());
    }

    [Fact]
    public void Rga_TombstoneGc_ReclaimsMemoryAndPreservesCanonicalStateHash()
    {
        var replica = new CrdtReplica("SGN", "Saigon-Edge");
        replica.LocalInsertText(0, "LOCAL-FIRST-ENGINE", 1_770_000_001_000L);

        // Delete "-FIRST" (6 characters)
        for (var i = 0; i < 6; i++)
        {
            replica.LocalDeleteAt(5, 1_770_000_002_000L + i);
        }

        Assert.Equal("LOCAL-ENGINE", replica.Rga.GetVisibleText());
        Assert.Equal(6, replica.Rga.TombstoneCount);

        var hashBefore = replica.ComputeCanonicalStateDigest();
        var bytesBefore = replica.Rga.EstimatedMemoryBytes;

        var report = replica.Rga.CollectTombstones(replica.LamportClock);
        var hashAfter = replica.ComputeCanonicalStateDigest();

        Assert.Equal(6, report.TombstonesPruned);
        Assert.Equal(0, report.TombstonesRemaining);
        Assert.True(report.BytesReclaimed > 0);
        Assert.True(replica.Rga.EstimatedMemoryBytes < bytesBefore);
        Assert.Equal("LOCAL-ENGINE", replica.Rga.GetVisibleText());
        Assert.Equal(hashBefore, hashAfter);
    }

    [Fact]
    public void Rga_TombstoneGc_RetainsStructuralBridgeWhenCompetingSiblingsExist()
    {
        var rga = new RgaSequence();
        var hlc = new HlcTimestamp(1_770_000_001_000L, 0, "SGN");

        // Two competing siblings under ROOT: 2@TYO ('T') and 1@SGN ('S')
        // And child 3@SGN ('X') attached under 2@TYO
        rga.ApplyInsert(new LamportId(1, "SGN"), LamportId.RootKey, "S", hlc);
        rga.ApplyInsert(new LamportId(2, "TYO"), LamportId.RootKey, "T", hlc);
        rga.ApplyInsert(new LamportId(3, "SGN"), "2@TYO", "X", hlc);

        // Delete bridge 2@TYO: visible text is "XS" (X comes before S because 2@TYO > 1@SGN)
        rga.ApplyDelete("2@TYO", 4, hlc);
        Assert.Equal("XS", rga.GetVisibleText());

        // GC must retain 2@TYO as structural ordering bridge because it has both sibling (1@SGN) and child (3@SGN)
        var gc = rga.CollectTombstones(100);
        Assert.Equal(0, gc.TombstonesPruned);
        Assert.Equal(1, gc.StructuralBridgesRetained);
        Assert.Equal("XS", rga.GetVisibleText());
    }

    [Fact]
    public void LwwSpatialSet_MergesConcurrentIndependentFieldEditsWithoutLostUpdates()
    {
        var sgn = new CrdtReplica("SGN", "Saigon-Edge");
        var tyo = new CrdtReplica("TYO", "Tokyo-Studio");
        var sfo = new CrdtReplica("SFO", "SanFrancisco-HQ");

        var seed = sgn.LocalUpsertSpatial("NODE-1", 10, 20, 140, 60, "Core", "#3730A3", 1_770_000_000_100L);
        tyo.ApplyOperation(seed);
        sfo.ApplyOperation(seed);

        // Concurrent edits on DIFFERENT fields of NODE-1 while partitioned
        var moveOp = sgn.LocalMoveSpatial("NODE-1", 250, 180, 1_770_000_005_000L);
        var renameOp = tyo.LocalRenameSpatial("NODE-1", "Distributed Core", 1_770_000_005_001L);
        var styleOp = sfo.LocalStyleSpatial("NODE-1", "#DC2626", 220, 88, 1_770_000_005_002L);

        // Merge in different orders
        sgn.ApplyBatch([renameOp, styleOp]);
        tyo.ApplyBatch([styleOp, moveOp]);
        sfo.ApplyBatch([moveOp, renameOp]);

        var el = sgn.Spatial.GetLiveElements().Single();
        Assert.Equal(250, el.X);
        Assert.Equal(180, el.Y);
        Assert.Equal("Distributed Core", el.Label);
        Assert.Equal("#DC2626", el.Fill);
        Assert.Equal(220, el.Width);
        Assert.Equal(88, el.Height);

        Assert.Equal(sgn.ComputeCanonicalStateDigest(), tyo.ComputeCanonicalStateDigest());
        Assert.Equal(tyo.ComputeCanonicalStateDigest(), sfo.ComputeCanonicalStateDigest());
    }

    [Fact]
    public void LwwSpatialSet_AddRemoveReAddLifecycle_ResolvesDeterministicallyByHlc()
    {
        var setA = new LwwSpatialSet();
        var setB = new LwwSpatialSet();

        var tAdd = new HlcTimestamp(1_770_000_001_000L, 0, "SGN");
        var tRem = new HlcTimestamp(1_770_000_002_000L, 0, "TYO");
        var tReAdd = new HlcTimestamp(1_770_000_003_000L, 0, "SFO");

        setA.UpsertElement("BOX-1", 10, 10, 100, 50, "Draft", "#3730A3", tAdd);
        setA.RemoveElement("BOX-1", tRem);
        Assert.False(setA.IsLive("BOX-1"));

        setB.UpsertElement("BOX-1", 40, 60, 120, 60, "Restored", "#059669", tReAdd);
        setB.RemoveElement("BOX-1", tRem);

        setA.MergeFrom(setB);
        setB.MergeFrom(setA);

        Assert.True(setA.IsLive("BOX-1"));
        Assert.True(setB.IsLive("BOX-1"));
        Assert.Equal("Restored", setA.GetLiveElements().Single().Label);
        Assert.Equal("Restored", setB.GetLiveElements().Single().Label);
    }
}
