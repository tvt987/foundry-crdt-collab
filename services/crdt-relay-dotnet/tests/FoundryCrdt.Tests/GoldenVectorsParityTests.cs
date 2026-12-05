using System.Text.Json;
using FoundryCrdt.Core.Clocks;
using FoundryCrdt.Core.Cluster;
using FoundryCrdt.Core.Crdt;
using Xunit;

namespace FoundryCrdt.Tests;

public sealed class GoldenVectorsParityTests
{
    private static readonly JsonDocument GoldenDoc = LoadGoldenDocument();

    private static JsonDocument LoadGoldenDocument()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, "tests", "golden_vectors.json");
            if (File.Exists(candidate))
            {
                return JsonDocument.Parse(File.ReadAllText(candidate));
            }
            dir = dir.Parent;
        }

        throw new FileNotFoundException("Could not locate shared tests/golden_vectors.json from test output directory.");
    }

    private static JsonElement Root => GoldenDoc.RootElement;

    [Fact]
    public void GoldenVector_CanonicalV1Digest_MatchesPinnedSha256ByteForByte()
    {
        var vec = Root.GetProperty("canonicalV1Digest");
        var replica = new CrdtReplica(
            vec.GetProperty("replicaId").GetString()!,
            vec.GetProperty("displayName").GetString()!,
            vec.GetProperty("initialPhysicalMs").GetInt64());

        replica.LocalInsertText(
            0,
            vec.GetProperty("insertText").GetString()!,
            vec.GetProperty("insertPhysicalMs").GetInt64());

        var sp = vec.GetProperty("spatial");
        replica.LocalUpsertSpatial(
            sp.GetProperty("elementId").GetString()!,
            sp.GetProperty("x").GetDouble(),
            sp.GetProperty("y").GetDouble(),
            sp.GetProperty("width").GetDouble(),
            sp.GetProperty("height").GetDouble(),
            sp.GetProperty("label").GetString()!,
            sp.GetProperty("fill").GetString()!,
            sp.GetProperty("physicalMs").GetInt64());

        var payload = replica.BuildCanonicalStatePayload();
        var digest = replica.ComputeCanonicalStateDigest();

        foreach (var sub in vec.GetProperty("expectedPayloadSubstrings").EnumerateArray())
        {
            Assert.Contains(sub.GetString()!, payload, StringComparison.Ordinal);
        }

        Assert.Equal(vec.GetProperty("expectedSha256").GetString()!, digest);
    }

    public static IEnumerable<object[]> RgaPermutationScenarioIds()
    {
        foreach (var item in Root.GetProperty("rgaConcurrentPermutations").EnumerateArray())
        {
            yield return [item.GetProperty("id").GetString()!];
        }
    }

    [Theory]
    [MemberData(nameof(RgaPermutationScenarioIds))]
    public void GoldenVector_RgaConcurrentInsertions_CommuteAssociateAndIdempotentlyConvergeAcrossAllPermutations(string scenarioId)
    {
        var scenario = Root.GetProperty("rgaConcurrentPermutations")
            .EnumerateArray()
            .Single(e => e.GetProperty("id").GetString() == scenarioId);

        var sgn = new CrdtReplica("SGN", "Saigon-Edge", 1_770_000_000_000L);
        var tyo = new CrdtReplica("TYO", "Tokyo-Studio", 1_770_000_000_004L);
        var sfo = new CrdtReplica("SFO", "SanFrancisco-HQ", 1_770_000_000_008L);
        var map = new Dictionary<string, CrdtReplica>(StringComparer.Ordinal)
        {
            ["SGN"] = sgn,
            ["TYO"] = tyo,
            ["SFO"] = sfo,
        };

        var allOps = new List<CrdtOperation>();
        var baseline = scenario.GetProperty("baselineText").GetString()!;
        if (baseline.Length > 0)
        {
            var baseOps = sgn.LocalInsertText(0, baseline, 1_770_000_000_100L);
            tyo.ApplyBatch(baseOps);
            sfo.ApplyBatch(baseOps);
            allOps.AddRange(baseOps);
        }

        if (scenario.TryGetProperty("deletesBySgn", out var deletes))
        {
            var step = 0;
            foreach (var delIdx in deletes.EnumerateArray())
            {
                var delOp = sgn.LocalDeleteAt(delIdx.GetInt32(), 1_770_000_002_500L + step * 10);
                Assert.NotNull(delOp);
                allOps.Add(delOp!);
                step++;
            }
        }

        foreach (var ins in scenario.GetProperty("concurrentInserts").EnumerateArray())
        {
            var rId = ins.GetProperty("replicaId").GetString()!;
            var idx = ins.GetProperty("index").GetInt32();
            var txt = ins.GetProperty("text").GetString()!;
            var phys = ins.GetProperty("physicalMs").GetInt64();
            var ops = map[rId].LocalInsertText(idx, txt, phys);
            allOps.AddRange(ops);
        }

        var proof = SecProofVerifier.VerifyOperations(allOps);

        Assert.True(proof.AllPermutationsConverged);
        Assert.True(proof.ReverseOrderVerified);
        Assert.True(proof.IdempotenceVerified);
        Assert.Equal(scenario.GetProperty("expectedPermutationCount").GetInt32(), proof.Permutations.Count);
        Assert.Equal(scenario.GetProperty("expectedVisibleText").GetString()!, proof.CanonicalVisibleText);
        Assert.All(proof.Permutations, p => Assert.Equal(proof.CanonicalStateHash, p.StateHash));
    }

    [Fact]
    public void GoldenVector_LwwHlcAndLamportTieBreaking_MatchesExactTotalOrder()
    {
        var section = Root.GetProperty("lwwRegisterTieBreaking");

        foreach (var c in section.GetProperty("hlcOrderingCases").EnumerateArray())
        {
            var aEl = c.GetProperty("a");
            var bEl = c.GetProperty("b");
            var a = new HlcTimestamp(
                aEl.GetProperty("physicalMs").GetInt64(),
                aEl.GetProperty("logical").GetInt32(),
                aEl.GetProperty("replicaId").GetString()!);
            var b = new HlcTimestamp(
                bEl.GetProperty("physicalMs").GetInt64(),
                bEl.GetProperty("logical").GetInt32(),
                bEl.GetProperty("replicaId").GetString()!);

            var expectedSign = c.GetProperty("expectedSign").GetInt32();
            Assert.Equal(expectedSign, Math.Sign(a.CompareTo(b)));
            Assert.Equal(-expectedSign, Math.Sign(b.CompareTo(a)));
        }

        foreach (var c in section.GetProperty("lamportTieBreakCases").EnumerateArray())
        {
            var aEl = c.GetProperty("a");
            var bEl = c.GetProperty("b");
            var a = new LamportId(aEl.GetProperty("lamport").GetInt64(), aEl.GetProperty("replicaId").GetString()!);
            var b = new LamportId(bEl.GetProperty("lamport").GetInt64(), bEl.GetProperty("replicaId").GetString()!);
            var expectedSign = c.GetProperty("expectedSign").GetInt32();

            Assert.Equal(expectedSign, Math.Sign(a.CompareTo(b)));
        }
    }

    [Fact]
    public void GoldenVector_LwwSpatialFieldLevelMerge_PreservesAllIndependentMutations()
    {
        var sp = Root.GetProperty("lwwRegisterTieBreaking").GetProperty("spatialFieldLevelMerge");
        var seed = sp.GetProperty("seed");
        var sgnMove = sp.GetProperty("sgnMove");
        var tyoRename = sp.GetProperty("tyoRename");
        var sfoStyle = sp.GetProperty("sfoStyle");
        var expected = sp.GetProperty("expected");

        var sgn = new CrdtReplica("SGN", "Saigon-Edge");
        var tyo = new CrdtReplica("TYO", "Tokyo-Studio");
        var sfo = new CrdtReplica("SFO", "SanFrancisco-HQ");

        var id = seed.GetProperty("id").GetString()!;
        var seedOp = sgn.LocalUpsertSpatial(
            id,
            seed.GetProperty("x").GetDouble(),
            seed.GetProperty("y").GetDouble(),
            seed.GetProperty("width").GetDouble(),
            seed.GetProperty("height").GetDouble(),
            seed.GetProperty("label").GetString()!,
            seed.GetProperty("fill").GetString()!,
            seed.GetProperty("physicalMs").GetInt64());
        tyo.ApplyOperation(seedOp);
        sfo.ApplyOperation(seedOp);

        var opMove = sgn.LocalMoveSpatial(id, sgnMove.GetProperty("x").GetDouble(), sgnMove.GetProperty("y").GetDouble(), sgnMove.GetProperty("physicalMs").GetInt64());
        var opRename = tyo.LocalRenameSpatial(id, tyoRename.GetProperty("label").GetString()!, tyoRename.GetProperty("physicalMs").GetInt64());
        var opStyle = sfo.LocalStyleSpatial(
            id,
            sfoStyle.GetProperty("fill").GetString()!,
            sfoStyle.GetProperty("width").GetDouble(),
            sfoStyle.GetProperty("height").GetDouble(),
            sfoStyle.GetProperty("physicalMs").GetInt64());

        sgn.ApplyBatch([opRename, opStyle]);
        tyo.ApplyBatch([opStyle, opMove]);
        sfo.ApplyBatch([opMove, opRename]);

        var el = sgn.Spatial.GetLiveElements().Single();
        Assert.Equal(expected.GetProperty("x").GetDouble(), el.X);
        Assert.Equal(expected.GetProperty("y").GetDouble(), el.Y);
        Assert.Equal(expected.GetProperty("width").GetDouble(), el.Width);
        Assert.Equal(expected.GetProperty("height").GetDouble(), el.Height);
        Assert.Equal(expected.GetProperty("label").GetString()!, el.Label);
        Assert.Equal(expected.GetProperty("fill").GetString()!, el.Fill);
        Assert.Equal(sgn.ComputeCanonicalStateDigest(), tyo.ComputeCanonicalStateDigest());
        Assert.Equal(tyo.ComputeCanonicalStateDigest(), sfo.ComputeCanonicalStateDigest());
    }

    public static IEnumerable<object[]> VectorClockPairIds()
    {
        foreach (var item in Root.GetProperty("vectorClockPartialOrdering").GetProperty("pairs").EnumerateArray())
        {
            yield return [item.GetProperty("id").GetString()!];
        }
    }

    private static VectorClock ParseVc(JsonElement el)
    {
        var dict = new Dictionary<string, long>(StringComparer.Ordinal);
        foreach (var prop in el.EnumerateObject())
        {
            dict[prop.Name] = prop.Value.GetInt64();
        }
        return new VectorClock(dict);
    }

    [Theory]
    [MemberData(nameof(VectorClockPairIds))]
    public void GoldenVector_VectorClockPartialOrderingAndJoin_MatchesExactExpectedRelations(string pairId)
    {
        var pair = Root.GetProperty("vectorClockPartialOrdering")
            .GetProperty("pairs")
            .EnumerateArray()
            .Single(p => p.GetProperty("id").GetString() == pairId);

        var a = ParseVc(pair.GetProperty("a"));
        var b = ParseVc(pair.GetProperty("b"));
        var expectedJoin = ParseVc(pair.GetProperty("join"));

        Assert.Equal(pair.GetProperty("aHappensBeforeB").GetBoolean(), a.HappensBefore(b));
        Assert.Equal(pair.GetProperty("bHappensBeforeA").GetBoolean(), b.HappensBefore(a));
        Assert.Equal(pair.GetProperty("concurrent").GetBoolean(), a.IsConcurrentWith(b));
        Assert.Equal(pair.GetProperty("equal").GetBoolean(), a.EqualsClock(b));
        Assert.True(VectorClock.Join(a, b).EqualsClock(expectedJoin));
        Assert.True(VectorClock.Join(b, a).EqualsClock(expectedJoin));
    }

    [Fact]
    public void GoldenVector_VectorClockStabilityVectors_MatchExactHorizon()
    {
        var vectors = Root.GetProperty("vectorClockPartialOrdering").GetProperty("stabilityVectors");
        foreach (var vec in vectors.EnumerateArray())
        {
            var replicaIds = vec.GetProperty("replicaIds").EnumerateArray().Select(e => e.GetString()!).ToList();
            var clocks = vec.GetProperty("clocks").EnumerateArray().Select(ParseVc).ToList();

            var actualVec = VectorClock.ComputeGlobalStabilityVector(clocks, replicaIds);
            var actualHorizon = VectorClock.ComputeGlobalStabilityHorizon(clocks, replicaIds);

            foreach (var prop in vec.GetProperty("expectedStabilityVector").EnumerateObject())
            {
                Assert.Equal(prop.Value.GetInt64(), actualVec[prop.Name]);
            }

            Assert.Equal(vec.GetProperty("expectedScalarHorizon").GetInt64(), actualHorizon);
        }
    }

    [Fact]
    public void GoldenVector_TombstoneGcInvariance_MatchesPrunedCountsAndPreservesSha256()
    {
        var gcVec = Root.GetProperty("tombstoneGcInvariance");
        var lin = gcVec.GetProperty("linearPrune");

        var replica = new CrdtReplica("SGN", "Saigon-Edge");
        replica.LocalInsertText(0, lin.GetProperty("initialText").GetString()!, 1_770_000_001_000L);
        var delIdx = lin.GetProperty("deleteAtIndex").GetInt32();
        var delCount = lin.GetProperty("deleteCount").GetInt32();
        for (var i = 0; i < delCount; i++)
        {
            replica.LocalDeleteAt(delIdx, 1_770_000_002_000L + i);
        }

        var hashBefore = replica.ComputeCanonicalStateDigest();
        var report = replica.Rga.CollectTombstones(replica.LamportClock);
        var hashAfter = replica.ComputeCanonicalStateDigest();

        Assert.Equal(lin.GetProperty("expectedText").GetString()!, replica.Rga.GetVisibleText());
        Assert.Equal(lin.GetProperty("expectedPruned").GetInt32(), report.TombstonesPruned);
        Assert.Equal(lin.GetProperty("expectedRemaining").GetInt32(), report.TombstonesRemaining);
        Assert.Equal(lin.GetProperty("expectedBytesReclaimed").GetInt32(), report.BytesReclaimed);
        Assert.Equal(hashBefore, hashAfter);

        var bridge = gcVec.GetProperty("structuralBridgeRetention");
        var rga = new RgaSequence();
        var hlc = new HlcTimestamp(1_770_000_001_000L, 0, "SGN");
        rga.ApplyInsert(new LamportId(1, "SGN"), LamportId.RootKey, "S", hlc);
        rga.ApplyInsert(new LamportId(2, "TYO"), LamportId.RootKey, "T", hlc);
        rga.ApplyInsert(new LamportId(3, "SGN"), "2@TYO", "X", hlc);
        rga.ApplyDelete("2@TYO", 4, hlc);

        var bridgeReport = rga.CollectTombstones(100);
        Assert.Equal(bridge.GetProperty("expectedText").GetString()!, rga.GetVisibleText());
        Assert.Equal(bridge.GetProperty("expectedPruned").GetInt32(), bridgeReport.TombstonesPruned);
        Assert.Equal(bridge.GetProperty("expectedBridgesRetained").GetInt32(), bridgeReport.StructuralBridgesRetained);
    }

    [Fact]
    public void GoldenVector_KleppmannMoveTreeInvariants_MatchPinnedSha256AndRingAcyclicity()
    {
        var mt = Root.GetProperty("moveTreeInvariants");
        var ab = mt.GetProperty("abVsBaParity");

        var sgn = new MoveTreeReplica("SGN", "Saigon-Edge");
        var tyo = new MoveTreeReplica("TYO", "Tokyo-Studio");
        var seedA = sgn.LocalMove("NODE-A", "ROOT", "Alpha", 1);
        var seedB = sgn.LocalMove("NODE-B", "ROOT", "Beta", 2);
        tyo.ApplyBatch([seedA, seedB]);

        var moveA = sgn.LocalMove("NODE-A", "NODE-B", "Alpha", 10);
        var moveB = tyo.LocalMove("NODE-B", "NODE-A", "Beta", 10);
        sgn.ApplyMove(moveB);
        tyo.ApplyMove(moveA);

        Assert.Equal(ab.GetProperty("expectedPayload").GetString()!, sgn.BuildCanonicalTreePayload());
        Assert.Equal(ab.GetProperty("expectedSha256").GetString()!, sgn.ComputeCanonicalTreeDigest());
        Assert.Equal(sgn.ComputeCanonicalTreeDigest(), tyo.ComputeCanonicalTreeDigest());
        Assert.Equal(ab.GetProperty("expectedSkippedCycles").GetInt32(), sgn.GetSnapshot().SkippedCycleMoves);
        Assert.Equal(ab.GetProperty("expectedParentOfA").GetString()!, sgn.GetSortedNodes().Single(n => n.NodeId == "NODE-A").ParentId);
        Assert.Equal(ab.GetProperty("expectedParentOfB").GetString()!, sgn.GetSortedNodes().Single(n => n.NodeId == "NODE-B").ParentId);

        var ring = mt.GetProperty("threeWayRingRace");
        var ringEngine = new MoveTreeCrdtEngine();
        ringEngine.FireThreeWayRingRace(healImmediately: true);
        var ringProof = MoveTreeCrdtEngine.VerifyAllPermutations(ringEngine.CollectAllUniqueMoves());
        Assert.Equal(ring.GetProperty("expectedAllAcyclic").GetBoolean(), ringProof.AllPermutationsAcyclic);
        Assert.Equal(ring.GetProperty("expectedAllPermutationsConverged").GetBoolean(), ringProof.AllPermutationsConverged);
        Assert.All(ringProof.Permutations, p => Assert.Equal(ring.GetProperty("expectedSkippedCycles").GetInt32(), p.SkippedCycleMoves));
    }

    public static IEnumerable<object[]> DeltaBenchmarkIndices()
    {
        var count = Root.GetProperty("deltaCompressionRatios").GetProperty("benchmarkPoints").GetArrayLength();
        for (var i = 0; i < count; i++)
        {
            yield return [i];
        }
    }

    [Theory]
    [MemberData(nameof(DeltaBenchmarkIndices))]
    public void GoldenVector_DeltaCompressionRatio_MatchesExactWireReductionPercentages(int index)
    {
        var pt = Root.GetProperty("deltaCompressionRatios").GetProperty("benchmarkPoints")[index];
        var churn = pt.GetProperty("churnRate").GetDouble();
        var replicas = pt.GetProperty("replicaCount").GetInt32();
        var buckets = pt.GetProperty("merkleBuckets").GetInt32();
        var totalOps = pt.GetProperty("totalOps").GetInt32();

        var bench = DeltaAntiEntropyEngine.RunBandwidthBenchmark(churn, replicas, buckets, [totalOps]);
        var actual = Assert.Single(bench.Curve);

        Assert.Equal(pt.GetProperty("expectedDeltaOps").GetInt32(), actual.DeltaOps);
        Assert.Equal(pt.GetProperty("expectedFullBytes").GetInt64(), actual.NaiveFullStateBytes);
        Assert.Equal(pt.GetProperty("expectedDeltaCompactBytes").GetInt64(), actual.DeltaCompactBytes);
        Assert.Equal(pt.GetProperty("expectedDeltaJsonBytes").GetInt64(), actual.DeltaJsonBytes);
        Assert.Equal(pt.GetProperty("expectedCompactReductionPct").GetDouble(), actual.CompactReductionPercent);
        Assert.Equal(pt.GetProperty("expectedJsonReductionPct").GetDouble(), actual.JsonReductionPercent);
    }

    [Fact]
    public void GoldenVector_DeltaHandshakeAndChaosConvergence_MatchesExactExpectations()
    {
        var delta = Root.GetProperty("deltaCompressionRatios");
        foreach (var h in delta.GetProperty("handshakeCases").EnumerateArray())
        {
            var actual = DeltaAntiEntropyEngine.ComputeDeltaHandshakeBytes(
                h.GetProperty("replicaCount").GetInt32(),
                h.GetProperty("merkleBuckets").GetInt32());
            Assert.Equal(h.GetProperty("expectedBytes").GetInt32(), actual);
        }

        var chaos = delta.GetProperty("chaosProofSeed");
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();
        var ops = cluster.CollectAllUniqueOperations();
        var res = DeltaAntiEntropyEngine.SimulateChaoticDelivery(
            ops,
            chaos.GetProperty("seed").GetInt32(),
            chaos.GetProperty("duplicationFactor").GetInt32(),
            chaos.GetProperty("dropRate").GetDouble(),
            chaos.GetProperty("reorderIntensity").GetDouble());

        Assert.Equal(chaos.GetProperty("expectedAllConverged").GetBoolean(), res.AllReplicasConverged);
        Assert.Equal(3, res.Replicas.Count);
        Assert.All(res.Replicas, r => Assert.True(r.MatchesCanonical));
    }
}
