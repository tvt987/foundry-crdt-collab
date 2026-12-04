using FoundryCrdt.Core.Crdt;
using Xunit;

namespace FoundryCrdt.Tests;

public sealed class MoveTreeCrdtTests
{
    public const string SharedParityDigest = "d7201dbdc283eadfec662de89ed2965785a76d6c26c36c5795dd813c7cd470d7";

    [Fact]
    public void MoveTree_BaselineHierarchy_IsAcyclicAndDeterministicSha256()
    {
        var engine = new MoveTreeCrdtEngine();
        engine.SeedArchitectureHierarchy();
        var snap = engine.GetSnapshot();

        Assert.False(snap.Partitioned);
        Assert.True(snap.Converged);
        Assert.True(snap.AllReplicasAcyclic);
        Assert.NotNull(snap.ConvergedTreeHash);
        Assert.Equal(64, snap.ConvergedTreeHash!.Length);
        Assert.Equal(5, snap.Replicas["SGN"].NodeCount);
        Assert.Equal(snap.Replicas["SGN"].TreeHash, snap.Replicas["TYO"].TreeHash);
        Assert.Equal(snap.Replicas["TYO"].TreeHash, snap.Replicas["SFO"].TreeHash);
    }

    [Fact]
    public void MoveTree_ConcurrentABvsBA_CycleRace_ResolvesToIdenticalAcyclicTreeAcrossAllReplicas()
    {
        var engine = new MoveTreeCrdtEngine();
        var diverged = engine.FireConcurrentCycleRace(healImmediately: false);

        Assert.True(diverged.Partitioned);
        Assert.False(diverged.Converged);
        Assert.True(diverged.AllReplicasAcyclic);
        Assert.NotEqual(diverged.Replicas["SGN"].TreeHash, diverged.Replicas["TYO"].TreeHash);

        var converged = engine.HealAndConverge();
        Assert.False(converged.Partitioned);
        Assert.True(converged.Converged);
        Assert.True(converged.AllReplicasAcyclic);

        var sgnNodes = converged.Replicas["SGN"].Nodes.ToDictionary(n => n.NodeId);
        Assert.Equal("NODE-B", sgnNodes["NODE-A"].ParentId);
        Assert.Equal(MoveTreeReplica.RootId, sgnNodes["NODE-B"].ParentId);
        Assert.Equal("NODE-A1", sgnNodes["NODE-C"].ParentId);

        Assert.Equal(converged.Replicas["SGN"].TreeHash, converged.Replicas["TYO"].TreeHash);
        Assert.Equal(converged.Replicas["TYO"].TreeHash, converged.Replicas["SFO"].TreeHash);
        Assert.All(converged.Replicas.Values, r => Assert.Equal(1, r.SkippedCycleMoves));
    }

    [Fact]
    public void MoveTree_OutOfOrderArrival_TriggersUndoRedoReplayAndFlipsLateCycleToNoOp()
    {
        var tokyo = new MoveTreeReplica("TYO", "Tokyo-Studio");
        tokyo.ApplyMove(new MoveTreeOperation("1@SGN", 1, "SGN", "ROOT", "Alpha", "NODE-A"));
        tokyo.ApplyMove(new MoveTreeOperation("2@SGN", 2, "SGN", "ROOT", "Beta", "NODE-B"));

        // TYO applies its own move B -> A first (timestamp 10@TYO)
        var tyoMove = tokyo.LocalMove("NODE-B", "NODE-A", "Beta", explicitLamport: 10);
        Assert.Equal("NODE-A", tokyo.GetSortedNodes().Single(n => n.NodeId == "NODE-B").ParentId);

        // Earlier-timestamp conflicting move 10@SGN (A -> B) arrives out-of-order!
        var outcome = tokyo.ApplyMove(new MoveTreeOperation("10@SGN", 10, "SGN", "NODE-B", "Alpha", "NODE-A"));

        Assert.True(outcome.NewlyApplied);
        Assert.Equal(1, outcome.UndoCount); // Rewound 10@TYO
        Assert.Equal(1, outcome.RedoCount); // Replayed 10@TYO after 10@SGN
        Assert.True(outcome.AppliedWithoutCycle);
        Assert.True(tokyo.VerifyAcyclicInvariant());

        // 10@TYO must now be marked CYCLE_PREVENTED in the causal log
        var tyoLogEntry = tokyo.Log.Single(e => e.Operation.OpId == tyoMove.OpId);
        Assert.False(tyoLogEntry.Applied);
        Assert.Equal(MoveTreeReplica.ReasonCyclePrevented, tyoLogEntry.SkipReason);
        Assert.Equal(SharedParityDigest, tokyo.ComputeCanonicalTreeDigest());
    }

    [Fact]
    public void MoveTree_ThreeWayRingRace_AB_BC_CA_PreventsCycleAcrossAllSixPermutations()
    {
        var engine = new MoveTreeCrdtEngine();
        var converged = engine.FireThreeWayRingRace(healImmediately: true);

        Assert.True(converged.Converged);
        Assert.True(converged.AllReplicasAcyclic);

        var ops = engine.CollectAllUniqueMoves();
        var proof = MoveTreeCrdtEngine.VerifyAllPermutations(ops);

        Assert.True(proof.AllPermutationsConverged);
        Assert.True(proof.AllPermutationsAcyclic);
        Assert.True(proof.ReverseOrderVerified);
        Assert.True(proof.IdempotenceVerified);
        Assert.All(proof.Permutations, p => Assert.Equal(1, p.SkippedCycleMoves));
    }

    [Fact]
    public void MoveTree_SelfParentAndRootMove_SafelyRejectedAsNoOp()
    {
        var rep = new MoveTreeReplica("SGN", "Saigon-Edge");
        rep.LocalMove("NODE-A", "ROOT", "Alpha", 1);

        var selfOutcome = rep.ApplyMove(new MoveTreeOperation("2@SGN", 2, "SGN", "NODE-A", "Alpha", "NODE-A"));
        var rootOutcome = rep.ApplyMove(new MoveTreeOperation("3@SGN", 3, "SGN", "NODE-A", "Root", "ROOT"));

        Assert.False(selfOutcome.AppliedWithoutCycle);
        Assert.Equal(MoveTreeReplica.ReasonSelfParent, selfOutcome.SkipReason);
        Assert.False(rootOutcome.AppliedWithoutCycle);
        Assert.Equal(MoveTreeReplica.ReasonImmutableRoot, rootOutcome.SkipReason);
        Assert.True(rep.VerifyAcyclicInvariant());
        Assert.Equal("ROOT", rep.GetSortedNodes().Single(n => n.NodeId == "NODE-A").ParentId);
    }

    [Fact]
    public void MoveTree_DeepSubtreeReparenting_PreventsDescendantCycle()
    {
        var rep = new MoveTreeReplica("SGN", "Saigon-Edge");
        rep.LocalMove("N1", "ROOT", "Level 1", 1);
        rep.LocalMove("N2", "N1", "Level 2", 2);
        rep.LocalMove("N3", "N2", "Level 3", 3);
        rep.LocalMove("N4", "N3", "Level 4", 4);

        // Moving N1 under its great-grandchild N4 would create a 4-node cycle N1->N2->N3->N4->N1
        var cycleAttempt = rep.ApplyMove(new MoveTreeOperation("5@TYO", 5, "TYO", "N4", "Level 1", "N1"));

        Assert.True(cycleAttempt.NewlyApplied);
        Assert.False(cycleAttempt.AppliedWithoutCycle);
        Assert.Equal(MoveTreeReplica.ReasonCyclePrevented, cycleAttempt.SkipReason);
        Assert.True(rep.VerifyAcyclicInvariant());
        Assert.Equal("ROOT", rep.GetSortedNodes().Single(n => n.NodeId == "N1").ParentId);
    }

    [Fact]
    public void MoveTree_DuplicateReplay_IsStrictlyIdempotentWithZeroExtraUndos()
    {
        var engine = new MoveTreeCrdtEngine();
        engine.FireConcurrentCycleRace(healImmediately: true);
        var ops = engine.CollectAllUniqueMoves();

        var fresh = new MoveTreeReplica("IDEMP", "Idempotent-Test");
        var first = fresh.ApplyBatch(ops);
        var hash1 = fresh.ComputeCanonicalTreeDigest();
        var undos1 = fresh.TotalUndoOps;

        var second = fresh.ApplyBatch(ops);
        var hash2 = fresh.ComputeCanonicalTreeDigest();

        Assert.Equal(ops.Count, first);
        Assert.Equal(0, second);
        Assert.Equal(hash1, hash2);
        Assert.Equal(undos1, fresh.TotalUndoOps);
    }

    [Fact]
    public void MoveTree_AllSixPermutationsAndReverseStream_ProduceIdenticalTreeSha256()
    {
        var engine = new MoveTreeCrdtEngine();
        engine.FireConcurrentCycleRace(healImmediately: true);
        var ops = engine.CollectAllUniqueMoves();

        var proof = MoveTreeCrdtEngine.VerifyAllPermutations(ops);

        Assert.True(proof.AllPermutationsConverged);
        Assert.True(proof.AllPermutationsAcyclic);
        Assert.True(proof.ReverseOrderVerified);
        Assert.True(proof.IdempotenceVerified);
        Assert.Equal(8, proof.Permutations.Count);
        Assert.All(proof.Permutations, p => Assert.True(p.MatchesCanonical));
    }

    [Fact]
    public void MoveTree_LwwMetadataRenameWithMove_PreservesWinningLabelDeterministically()
    {
        var sgn = new MoveTreeReplica("SGN", "Saigon-Edge");
        var tyo = new MoveTreeReplica("TYO", "Tokyo-Studio");

        var seed = sgn.LocalMove("NODE-X", "ROOT", "Initial", 1);
        tyo.ApplyMove(seed);

        var op1 = sgn.LocalMove("NODE-X", "ROOT", "Saigon Title", 5);
        var op2 = tyo.LocalMove("NODE-X", "ROOT", "Tokyo Final", 5); // 5@TYO > 5@SGN

        sgn.ApplyMove(op2);
        tyo.ApplyMove(op1);

        Assert.Equal("Tokyo Final", sgn.GetSortedNodes().Single().Label);
        Assert.Equal("Tokyo Final", tyo.GetSortedNodes().Single().Label);
        Assert.Equal(sgn.ComputeCanonicalTreeDigest(), tyo.ComputeCanonicalTreeDigest());
    }

    [Fact]
    public void MoveTree_CrossRuntimeParityVector_MatchesExactSha256WithTypeScriptTwin()
    {
        var sgn = new MoveTreeReplica("SGN", "Saigon-Edge");
        var tyo = new MoveTreeReplica("TYO", "Tokyo-Studio");

        var seedA = sgn.LocalMove("NODE-A", "ROOT", "Alpha", 1);
        var seedB = sgn.LocalMove("NODE-B", "ROOT", "Beta", 2);
        tyo.ApplyBatch([seedA, seedB]);

        var moveAtoB = sgn.LocalMove("NODE-A", "NODE-B", "Alpha", 10);
        var moveBtoA = tyo.LocalMove("NODE-B", "NODE-A", "Beta", 10);

        sgn.ApplyMove(moveBtoA);
        tyo.ApplyMove(moveAtoB);

        Assert.Equal("FOUNDRY_MOVETREE_V3\nNODES:NODE-A|NODE-B|416c706861;NODE-B|ROOT|42657461", sgn.BuildCanonicalTreePayload());
        Assert.Equal(SharedParityDigest, sgn.ComputeCanonicalTreeDigest());
        Assert.Equal(SharedParityDigest, tyo.ComputeCanonicalTreeDigest());
    }

    [Fact]
    public void MoveTree_ClusterRaceScenario_DivergesOfflineAndLocksOnHeal()
    {
        var engine = new MoveTreeCrdtEngine();
        var diverged = engine.FireConcurrentCycleRace(healImmediately: false);

        Assert.True(diverged.Partitioned);
        Assert.False(diverged.Converged);
        var distinctBefore = diverged.Replicas.Values.Select(r => r.TreeHash).Distinct().Count();
        Assert.Equal(3, distinctBefore);

        var healed = engine.HealAndConverge();
        Assert.False(healed.Partitioned);
        Assert.True(healed.Converged);
        Assert.Single(healed.Replicas.Values.Select(r => r.TreeHash).Distinct());
    }

    [Fact]
    public void MoveTree_UndoRedoCounters_TrackExactRewoundAndReplayedOperations()
    {
        var rep = new MoveTreeReplica("REV", "Reverse-Replay");
        var ops = new List<MoveTreeOperation>
        {
            new("1@SGN", 1, "SGN", "ROOT", "A", "A"),
            new("2@SGN", 2, "SGN", "ROOT", "B", "B"),
            new("3@SGN", 3, "SGN", "A", "C", "C"),
            new("4@TYO", 4, "TYO", "B", "A", "A")
        };

        // Delivering strictly descending forces 1 + 2 + 3 = 6 total undo/redo replays
        rep.ApplyBatch(ops.AsEnumerable().Reverse());

        Assert.Equal(6, rep.TotalUndoOps);
        Assert.Equal(6, rep.TotalRedoOps);
        Assert.True(rep.VerifyAcyclicInvariant());
        Assert.Equal("B", rep.GetSortedNodes().Single(n => n.NodeId == "A").ParentId);
        Assert.Equal("A", rep.GetSortedNodes().Single(n => n.NodeId == "C").ParentId);
    }
}
