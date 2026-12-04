using FoundryCrdt.Core.Cluster;
using Xunit;

namespace FoundryCrdt.Tests;

public sealed class SplitBrainAndSecTests
{
    [Fact]
    public void SplitBrainCluster_SeverDivergeHeal_ProvesExactSha256ParityAcrossAllThreeReplicas()
    {
        var cluster = new SplitBrainCluster();
        var (diverged, converged) = cluster.RunDivergentPartitionScenario();

        // While partitioned, all 3 replicas must diverge into 3 distinct hashes
        Assert.True(diverged.Partitioned);
        Assert.False(diverged.Converged);
        var distinctDivergedHashes = diverged.Replicas.Values.Select(r => r.StateHash).Distinct().Count();
        Assert.Equal(3, distinctDivergedHashes);

        // After Heal & Merge, all 3 replicas must lock into identical SHA-256 hash
        Assert.False(converged.Partitioned);
        Assert.True(converged.Converged);
        Assert.NotNull(converged.ConvergedHash);
        Assert.Equal(64, converged.ConvergedHash!.Length);

        var hSgn = converged.Replicas["SGN"].StateHash;
        var hTyo = converged.Replicas["TYO"].StateHash;
        var hSfo = converged.Replicas["SFO"].StateHash;

        Assert.Equal(hSgn, hTyo);
        Assert.Equal(hTyo, hSfo);
        Assert.Equal(converged.Replicas["SGN"].VisibleText, converged.Replicas["TYO"].VisibleText);
        Assert.Equal(converged.Replicas["TYO"].VisibleText, converged.Replicas["SFO"].VisibleText);
        Assert.NotEmpty(converged.SyncArcs);
    }

    [Fact]
    public void SecProofVerifier_AllSixPermutationsAndReverseAndIdempotence_ConvergeToSameSha256()
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();
        var allOps = cluster.CollectAllUniqueOperations();

        var proof = SecProofVerifier.VerifyOperations(allOps);

        Assert.True(proof.AllPermutationsConverged);
        Assert.True(proof.IdempotenceVerified);
        Assert.True(proof.ReverseOrderVerified);
        Assert.Equal(8, proof.Permutations.Count); // 6 replica permutations + reverse + double-replay
        Assert.All(proof.Permutations, p => Assert.True(p.MatchesCanonical));
        Assert.All(proof.Permutations, p => Assert.Equal(proof.CanonicalStateHash, p.StateHash));
    }

    [Fact]
    public void Replica_DuplicateReplay_IsStrictlyIdempotent()
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();
        var ops = cluster.CollectAllUniqueOperations();

        var replica = new CrdtReplica("IDEMP", "Idempotence-Check");
        var first = replica.ApplyBatch(ops);
        var hashAfterFirst = replica.ComputeCanonicalStateDigest();

        var second = replica.ApplyBatch(ops);
        var hashAfterSecond = replica.ComputeCanonicalStateDigest();

        Assert.Equal(ops.Count, first);
        Assert.Equal(0, second);
        Assert.Equal(hashAfterFirst, hashAfterSecond);
    }

    [Fact]
    public void SplitBrainCluster_PartialPartition_SyncsConnectedPairWhileIsolatingThird()
    {
        var cluster = new SplitBrainCluster();
        cluster.SeedBaselineBlueprint();

        // Isolate SFO only (SGN <-> TYO stays up)
        cluster.SetLink("TYO", "SFO", false);
        cluster.SetLink("SGN", "SFO", false);

        var sgnOps = cluster.Saigon.LocalInsertText(0, "SYNCED-", 1_770_000_020_000L);
        var delivered = cluster.PropagateIfConnected("SGN", sgnOps);

        Assert.Equal(sgnOps.Count, delivered);
        Assert.Equal(cluster.Saigon.ComputeCanonicalStateDigest(), cluster.Tokyo.ComputeCanonicalStateDigest());
        Assert.NotEqual(cluster.Saigon.ComputeCanonicalStateDigest(), cluster.SanFrancisco.ComputeCanonicalStateDigest());

        var healed = cluster.HealAndConverge();
        Assert.True(healed.Converged);
        Assert.Equal(healed.Replicas["SGN"].StateHash, healed.Replicas["SFO"].StateHash);
    }

    [Fact]
    public void SplitBrainCluster_ClusterWideTombstoneGc_PreservesConvergedHashAcrossAllReplicas()
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();

        // Add leaf deletes on SGN & heal so tombstones are causally stable across all 3 replicas
        var del1 = cluster.Saigon.LocalDeleteAt(cluster.Saigon.Rga.LiveNodeCount - 1, 1_770_000_030_000L)!;
        var del2 = cluster.Saigon.LocalDeleteAt(cluster.Saigon.Rga.LiveNodeCount - 1, 1_770_000_030_010L)!;
        cluster.PropagateIfConnected("SGN", [del1, del2]);
        cluster.HealAndConverge();

        var gc = cluster.CollectTombstonesAcrossCluster();

        Assert.True(gc.HashPreserved);
        Assert.Equal(gc.HashBeforeGc, gc.HashAfterGc);
        Assert.All(gc.ReportsByReplica.Values, r => Assert.True(r.TombstonesPruned >= 3));
        Assert.True(cluster.GetSnapshot().Converged);
    }

    [Fact]
    public void CanonicalDigest_KnownParityVector_ProducesDeterministicSha256()
    {
        var replica = new CrdtReplica("SGN", "Saigon-Edge", 1_770_000_000_000L);
        replica.LocalInsertText(0, "CRDT", 1_770_000_000_100L);
        replica.LocalUpsertSpatial("BLK-1", 120.5, 80, 160, 64, "Relay", "#3730A3", 1_770_000_000_200L);

        var payload = replica.BuildCanonicalStatePayload();
        var digest = replica.ComputeCanonicalStateDigest();

        Assert.Contains("FOUNDRY_CRDT_V1", payload, StringComparison.Ordinal);
        Assert.Contains("TEXT:CRDT", payload, StringComparison.Ordinal);
        Assert.Contains("BLK-1|120.5|80|160|64|52656c6179|23333733304133|1770000000200:0:SGN", payload, StringComparison.Ordinal);
        Assert.Equal("e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a", digest);
    }
}
