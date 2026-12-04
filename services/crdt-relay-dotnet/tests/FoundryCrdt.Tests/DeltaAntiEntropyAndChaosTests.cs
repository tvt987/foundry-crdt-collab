using FoundryCrdt.Core.Cluster;
using Xunit;

namespace FoundryCrdt.Tests;

public sealed class DeltaAntiEntropyAndChaosTests
{
    [Fact]
    public void MerkleClockDigest_IdenticalAcrossConvergedReplicas_AndDeterministic()
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();

        var mSgn = DeltaAntiEntropyEngine.ComputeMerkleClockDigest(cluster.Saigon);
        var mTyo = DeltaAntiEntropyEngine.ComputeMerkleClockDigest(cluster.Tokyo);
        var mSfo = DeltaAntiEntropyEngine.ComputeMerkleClockDigest(cluster.SanFrancisco);

        Assert.Equal(16, mSgn.BucketCount);
        Assert.Equal(mSgn.RootHash, mTyo.RootHash);
        Assert.Equal(mTyo.RootHash, mSfo.RootHash);
        Assert.Empty(DeltaAntiEntropyEngine.FindDivergentBuckets(mSgn, mTyo));
        Assert.Empty(DeltaAntiEntropyEngine.FindDivergentBuckets(mTyo, mSfo));
    }

    [Fact]
    public void MerkleClockDigest_PinpointsExactDivergentBucketsUnderSplitBrain()
    {
        var cluster = new SplitBrainCluster();
        cluster.SeedBaselineBlueprint();
        cluster.SeverAllLinks();

        cluster.Saigon.LocalInsertText(0, "EDGE-DELTA", 1_770_000_050_000L);
        cluster.Tokyo.LocalRenameSpatial("NODE-GATEWAY", "TYO-GW", 1_770_000_050_100L);

        var mSgn = DeltaAntiEntropyEngine.ComputeMerkleClockDigest(cluster.Saigon);
        var mTyo = DeltaAntiEntropyEngine.ComputeMerkleClockDigest(cluster.Tokyo);

        Assert.NotEqual(mSgn.RootHash, mTyo.RootHash);
        var divergent = DeltaAntiEntropyEngine.FindDivergentBuckets(mSgn, mTyo);
        Assert.NotEmpty(divergent);
        Assert.True(divergent.Count <= mSgn.BucketCount);
    }

    [Fact]
    public void DeltaAntiEntropySync_TransfersOnlyMissingOpsAndLocksIdenticalSha256()
    {
        var cluster = new SplitBrainCluster();
        cluster.SeedBaselineBlueprint();
        cluster.SeverAllLinks();

        // Saigon performs a small incremental offline edit relative to full baseline
        var extraOps = cluster.Saigon.LocalInsertText(0, "DELTA-", 1_770_000_060_000L);

        var sync = DeltaAntiEntropyEngine.SyncDeltaAntiEntropy(cluster.Saigon, cluster.Tokyo);

        Assert.True(sync.DivergentBucketCount > 0);
        Assert.Equal(extraOps.Count, sync.OpsTransferred);
        Assert.Equal(extraOps.Count, sync.OpsNewlyApplied);
        Assert.True(sync.DeltaCompactBytes < sync.FullStateBytes);
        Assert.True(sync.WireReductionPercent > 70.0);
        Assert.True(sync.ConvergedAfterMerge);
        Assert.Equal(sync.SourceStateHash, sync.TargetStateHash);
    }

    [Fact]
    public void DeltaAntiEntropySync_SecondPassIsIdempotentWithZeroNewOps()
    {
        var cluster = new SplitBrainCluster();
        cluster.SeedBaselineBlueprint();
        cluster.SeverAllLinks();
        cluster.Saigon.LocalInsertText(0, "IDEMP-", 1_770_000_061_000L);

        var pass1 = DeltaAntiEntropyEngine.SyncDeltaAntiEntropy(cluster.Saigon, cluster.Tokyo);
        var pass2 = DeltaAntiEntropyEngine.SyncDeltaAntiEntropy(cluster.Saigon, cluster.Tokyo);

        Assert.True(pass1.OpsNewlyApplied > 0);
        Assert.Equal(0, pass2.DivergentBucketCount);
        Assert.Equal(0, pass2.OpsTransferred);
        Assert.Equal(0, pass2.OpsNewlyApplied);
        Assert.Equal(pass1.TargetStateHash, pass2.TargetStateHash);
    }

    [Fact]
    public void BandwidthBenchmark_Spans100To50000OpsMonotonically()
    {
        var bench = DeltaAntiEntropyEngine.RunBandwidthBenchmark(churnRate: 0.05, replicaCount: 3);

        Assert.Equal(8, bench.Curve.Count);
        Assert.Equal(100, bench.Curve[0].TotalOps);
        Assert.Equal(50_000, bench.Curve[^1].TotalOps);

        for (var i = 1; i < bench.Curve.Count; i++)
        {
            Assert.True(bench.Curve[i].NaiveFullStateBytes > bench.Curve[i - 1].NaiveFullStateBytes);
            Assert.True(bench.Curve[i].DeltaCompactBytes > bench.Curve[i - 1].DeltaCompactBytes);
            Assert.True(bench.Curve[i].MeshFullStateBytes > bench.Curve[i].MeshDeltaCompactBytes);
        }
    }

    [Fact]
    public void BandwidthBenchmark_Achieves85To99PercentReductionAcross1To15PercentChurn()
    {
        var lowChurn = DeltaAntiEntropyEngine.RunBandwidthBenchmark(churnRate: 0.01);
        var midChurn = DeltaAntiEntropyEngine.RunBandwidthBenchmark(churnRate: 0.05);
        var highChurn = DeltaAntiEntropyEngine.RunBandwidthBenchmark(churnRate: 0.15);

        Assert.True(lowChurn.PeakCompactReductionPercent >= 97.0);
        Assert.True(midChurn.AverageCompactReductionPercent >= 95.0);
        Assert.True(highChurn.AverageCompactReductionPercent >= 92.0);
        Assert.All(midChurn.Curve, pt => Assert.True(pt.CompactReductionPercent >= 85.0));
    }

    [Fact]
    public void BandwidthBenchmark_HigherChurnIncreasesDeltaBytesWhileFullStateStaysInvariant()
    {
        var churn1 = DeltaAntiEntropyEngine.RunBandwidthBenchmark(churnRate: 0.01);
        var churn30 = DeltaAntiEntropyEngine.RunBandwidthBenchmark(churnRate: 0.30);

        var p1 = churn1.Curve.Single(c => c.TotalOps == 10_000);
        var p30 = churn30.Curve.Single(c => c.TotalOps == 10_000);

        Assert.Equal(p1.NaiveFullStateBytes, p30.NaiveFullStateBytes);
        Assert.True(p30.DeltaCompactBytes > p1.DeltaCompactBytes);
        Assert.True(p30.DeltaCompactBytes < p30.NaiveFullStateBytes);
        Assert.True(p30.CompactReductionPercent >= 85.0);
    }

    [Fact]
    public void BandwidthBenchmark_CompactBinaryFramingBeatsRawJsonDeltaWireBytes()
    {
        var bench = DeltaAntiEntropyEngine.RunBandwidthBenchmark(churnRate: 0.10);

        Assert.All(bench.Curve, pt =>
        {
            Assert.True(pt.DeltaCompactBytes < pt.DeltaJsonBytes);
            Assert.True(pt.DeltaJsonBytes < pt.NaiveFullStateBytes);
            Assert.True(pt.CompactReductionPercent > pt.JsonReductionPercent);
        });
    }

    [Fact]
    public void ChaoticNetworkSimulator_ReorderingAnd3xDuplication_ConvergesIdenticallyAcrossAll3Replicas()
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();
        var ops = cluster.CollectAllUniqueOperations();

        var proof = DeltaAntiEntropyEngine.SimulateChaoticDelivery(
            operations: ops,
            seed: 424242,
            duplicationFactor: 3,
            dropRate: 0.0,
            reorderIntensity: 1.0);

        Assert.True(proof.AllReplicasConverged);
        Assert.Equal(3, proof.Replicas.Count);
        Assert.Equal(cluster.Saigon.ComputeCanonicalStateDigest(), proof.CanonicalStateHash);
        Assert.All(proof.Replicas, r =>
        {
            Assert.True(r.MatchesCanonical);
            Assert.Equal(proof.CanonicalStateHash, r.FinalStateHash);
            Assert.Equal(ops.Count, r.OpsNewlyApplied);
            Assert.True(r.DuplicatesIgnoredByIdempotence >= ops.Count * 2);
            Assert.True(r.OutOfOrderDeliveries > 0);
        });
    }

    [Fact]
    public void ChaoticNetworkSimulator_30PercentDroppedFrames_RepairsViaMerkleAntiEntropyToExactSha256()
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();
        var ops = cluster.CollectAllUniqueOperations();

        var proof = DeltaAntiEntropyEngine.SimulateChaoticDelivery(
            operations: ops,
            seed: 987654,
            duplicationFactor: 2,
            dropRate: 0.30,
            reorderIntensity: 0.90);

        Assert.True(proof.AllReplicasConverged);
        Assert.True(proof.Replicas.Sum(r => r.PacketsDropped) > 0);
        Assert.All(proof.Replicas, r =>
        {
            Assert.True(r.MatchesCanonical);
            Assert.Equal(proof.CanonicalStateHash, r.FinalStateHash);
            Assert.Equal(proof.CanonicalVisibleText, r.VisibleText);
        });
    }

    [Fact]
    public void ChaoticNetworkSimulator_FixedSeed_ProducesBitIdenticalReproducibleTraces()
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();
        var ops = cluster.CollectAllUniqueOperations();

        var runA = DeltaAntiEntropyEngine.SimulateChaoticDelivery(ops, seed: 202604, duplicationFactor: 3, dropRate: 0.25, reorderIntensity: 0.85);
        var runB = DeltaAntiEntropyEngine.SimulateChaoticDelivery(ops, seed: 202604, duplicationFactor: 3, dropRate: 0.25, reorderIntensity: 0.85);

        Assert.Equal(runA.CanonicalStateHash, runB.CanonicalStateHash);
        for (var i = 0; i < 3; i++)
        {
            Assert.Equal(runA.Replicas[i].PacketsSent, runB.Replicas[i].PacketsSent);
            Assert.Equal(runA.Replicas[i].PacketsDropped, runB.Replicas[i].PacketsDropped);
            Assert.Equal(runA.Replicas[i].OutOfOrderDeliveries, runB.Replicas[i].OutOfOrderDeliveries);
            Assert.Equal(runA.Replicas[i].AntiEntropyRepairRounds, runB.Replicas[i].AntiEntropyRepairRounds);
            Assert.Equal(runA.Replicas[i].FinalStateHash, runB.Replicas[i].FinalStateHash);
        }
    }

    [Fact]
    public void ChaoticNetworkSimulator_Extreme50PercentLossAnd4xDup_PreservesCrossRuntimeParityDigest()
    {
        var source = new CrdtReplica("SGN", "Saigon-Edge", 1_770_000_000_000L);
        source.LocalInsertText(0, "CRDT", 1_770_000_000_100L);
        source.LocalUpsertSpatial("BLK-1", 120.5, 80, 160, 64, "Relay", "#3730A3", 1_770_000_000_200L);

        var proof = DeltaAntiEntropyEngine.SimulateChaoticDelivery(
            operations: source.OpLog,
            seed: 777123,
            duplicationFactor: 4,
            dropRate: 0.50,
            reorderIntensity: 1.0);

        Assert.True(proof.AllReplicasConverged);
        Assert.Equal("e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a", proof.CanonicalStateHash);
        Assert.All(proof.Replicas, r =>
            Assert.Equal("e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a", r.FinalStateHash));
    }
}
