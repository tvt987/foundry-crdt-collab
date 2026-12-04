using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FoundryCrdt.Api.Contracts;
using FoundryCrdt.Core.Cluster;
using FoundryCrdt.Core.Crdt;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace FoundryCrdt.Tests;

public sealed class ApiEndpointTests : IClassFixture<WebApplicationFactory<Program>>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly HttpClient _client;

    public ApiEndpointTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task HealthEndpoint_ReturnsHealthyServiceMetadata()
    {
        var response = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var body = await response.Content.ReadFromJsonAsync<HealthResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.Equal("foundry-crdt-relay", body!.Service);
        Assert.Equal("healthy", body.Status);
        Assert.Equal("3.0.0", body.Version);
        Assert.Contains("DeltaAntiEntropy", body.Engine, StringComparison.Ordinal);
        Assert.Contains("KleppmannMoveTree", body.Engine, StringComparison.Ordinal);
    }

    [Fact]
    public async Task SimulatePartitionEndpoint_DivergesThenConvergesToIdenticalSha256()
    {
        var req = new SimulatePartitionRequest(
            BaselineText: "MESH-DOC",
            SaigonInsertPrefix: "SGN:",
            TokyoInsertPrefix: "TYO:",
            SanFranciscoInsertPrefix: "SFO:",
            HealAfterDivergence: true);

        var response = await _client.PostAsJsonAsync("/api/v1/crdt/simulate-partition", req, JsonOptions);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var body = await response.Content.ReadFromJsonAsync<SimulatePartitionResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.True(body!.PartitionDivergedAsExpected);
        Assert.True(body.PostHealConverged);
        Assert.NotNull(body.ConvergedSnapshot);
        Assert.True(body.ConvergedSnapshot!.Converged);
        Assert.Equal(
            body.ConvergedSnapshot.Replicas["SGN"].StateHash,
            body.ConvergedSnapshot.Replicas["SFO"].StateHash);
    }

    [Fact]
    public async Task MergeOpsEndpoint_MergesAndDeduplicatesOperationsIdempotently()
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();
        var ops = cluster.CollectAllUniqueOperations();
        var duplicated = ops.Concat(ops).ToList();

        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/merge-ops",
            new MergeOpsRequest(duplicated, "EDGE-MERGE"),
            JsonOptions);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<MergeOpsResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.Equal(duplicated.Count, body!.OperationsReceived);
        Assert.Equal(ops.Count, body.OperationsNewlyApplied);
        Assert.Equal(ops.Count, body.DuplicateOpsIgnored);
        Assert.Equal(cluster.Saigon.ComputeCanonicalStateDigest(), body.ResultingSnapshot.StateHash);
    }

    [Fact]
    public async Task GcTombstonesEndpoint_ReclaimsTombstonesAndPreservesStateHash()
    {
        var replica = new CrdtReplica("SGN", "Saigon-Edge");
        replica.LocalInsertText(0, "DELETE-ME-KEEP", 1_770_000_001_000L);
        for (var i = 0; i < 10; i++)
        {
            replica.LocalDeleteAt(0, 1_770_000_002_000L + i);
        }

        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/gc-tombstones",
            new GcTombstonesRequest(replica.OpLog.ToList(), replica.LamportClock),
            JsonOptions);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<GcTombstonesResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.True(body!.StateHashPreserved);
        Assert.Equal(body.StateHashBeforeGc, body.StateHashAfterGc);
        Assert.Equal(10, body.Report.TombstonesPruned);
        Assert.Equal("KEEP", body.VisibleText);
    }

    [Fact]
    public async Task VerifySecEndpoint_ProvesAllSixPermutationsAndIdempotence()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/verify-sec",
            new VerifySecRequest(UseDefaultPartitionScenario: true),
            JsonOptions);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<SecVerificationResult>(JsonOptions);
        Assert.NotNull(body);
        Assert.True(body!.AllPermutationsConverged);
        Assert.True(body.IdempotenceVerified);
        Assert.True(body.ReverseOrderVerified);
        Assert.Equal(8, body.Permutations.Count);
    }

    [Fact]
    public async Task DeltaBenchmarkEndpoint_DefaultRequest_ReturnsFullCurveAndConvergedChaosProof()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/delta-benchmark",
            new DeltaBenchmarkRequest(),
            JsonOptions);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<DeltaBenchmarkResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.Equal("foundry.crdt.delta-benchmark.v2", body!.SchemaVersion);
        Assert.Equal(8, body.BandwidthBenchmark.Curve.Count);
        Assert.Equal(100, body.BandwidthBenchmark.Curve[0].TotalOps);
        Assert.Equal(50_000, body.BandwidthBenchmark.Curve[^1].TotalOps);
        Assert.True(body.BandwidthBenchmark.AverageCompactReductionPercent >= 90.0);
        Assert.NotNull(body.ChaosNetworkProof);
        Assert.True(body.ChaosNetworkProof!.AllReplicasConverged);
        Assert.Equal(3, body.ChaosNetworkProof.Replicas.Count);
    }

    [Fact]
    public async Task DeltaBenchmarkEndpoint_CustomChurnAndCustomOps_PreservesCrossRuntimeDigest()
    {
        var source = new CrdtReplica("SGN", "Saigon-Edge", 1_770_000_000_000L);
        source.LocalInsertText(0, "CRDT", 1_770_000_000_100L);
        source.LocalUpsertSpatial("BLK-1", 120.5, 80, 160, 64, "Relay", "#3730A3", 1_770_000_000_200L);

        var req = new DeltaBenchmarkRequest(
            ChurnRate: 0.20,
            ReplicaCount: 5,
            MerkleBucketCount: 16,
            OperationCounts: [200, 5000, 50000],
            IncludeChaosProof: true,
            ChaosSeed: 551122,
            DuplicationFactor: 3,
            DropRate: 0.35,
            ReorderIntensity: 1.0,
            Operations: source.OpLog.ToList());

        var response = await _client.PostAsJsonAsync("/api/v1/crdt/delta-benchmark", req, JsonOptions);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var body = await response.Content.ReadFromJsonAsync<DeltaBenchmarkResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.Equal(3, body!.BandwidthBenchmark.Curve.Count);
        Assert.Equal(5, body.BandwidthBenchmark.ReplicaCount);
        Assert.True(body.BandwidthBenchmark.AverageCompactReductionPercent >= 85.0);
        Assert.Equal(
            "e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a",
            body.ChaosNetworkProof!.CanonicalStateHash);
        Assert.True(body.ChaosNetworkProof.AllReplicasConverged);
    }

    [Fact]
    public async Task DeltaBenchmarkEndpoint_RejectsInvalidChurnRateWithBadRequest()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/delta-benchmark",
            new DeltaBenchmarkRequest(ChurnRate: 0.0),
            JsonOptions);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task DeltaBenchmarkEndpoint_RejectsNegativeOpCountWithBadRequest()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/delta-benchmark",
            new DeltaBenchmarkRequest(ChurnRate: 0.05, OperationCounts: [100, -50]),
            JsonOptions);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task TreeMoveEndpoint_DefaultCycleRace_ProvesAcyclicConvergenceAcrossAllReplicas()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/tree-move",
            new TreeMoveRequest(Scenario: "cycle-race", HealAfterRace: true, VerifyAllPermutations: true),
            JsonOptions);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<TreeMoveResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.Equal("foundry.crdt.move-tree.v3", body!.SchemaVersion);
        Assert.NotNull(body.DivergedSnapshot);
        Assert.False(body.DivergedSnapshot!.Converged);
        Assert.True(body.ConvergedSnapshot.Converged);
        Assert.True(body.ConvergedSnapshot.AllReplicasAcyclic);
        Assert.NotNull(body.PermutationProof);
        Assert.True(body.PermutationProof!.AllPermutationsConverged);
        Assert.True(body.PermutationProof.AllPermutationsAcyclic);
    }

    [Fact]
    public async Task TreeMoveEndpoint_ThreeWayRingScenario_PreventsTransitiveCycle()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/tree-move",
            new TreeMoveRequest(Scenario: "three-way-ring", HealAfterRace: true, VerifyAllPermutations: true),
            JsonOptions);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<TreeMoveResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.Equal("three-way-ring", body!.Scenario);
        Assert.True(body.ConvergedSnapshot.Converged);
        Assert.True(body.ConvergedSnapshot.AllReplicasAcyclic);
        Assert.True(body.PermutationProof!.AllPermutationsConverged);
        Assert.True(body.PermutationProof.ReverseOrderVerified);
    }

    [Fact]
    public async Task TreeMoveEndpoint_CustomOperations_PreservesExactCrossRuntimeSha256Parity()
    {
        var customOps = new List<MoveTreeOperation>
        {
            new("1@SGN", 1, "SGN", "ROOT", "Alpha", "NODE-A"),
            new("2@SGN", 2, "SGN", "ROOT", "Beta", "NODE-B"),
            new("10@TYO", 10, "TYO", "NODE-A", "Beta", "NODE-B"),
            new("10@SGN", 10, "SGN", "NODE-B", "Alpha", "NODE-A")
        };

        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/tree-move",
            new TreeMoveRequest(CustomOperations: customOps, VerifyAllPermutations: true),
            JsonOptions);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<TreeMoveResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.Equal(MoveTreeCrdtTests.SharedParityDigest, body!.ConvergedSnapshot.ConvergedTreeHash);
        Assert.True(body.PermutationProof!.AllPermutationsConverged);
        Assert.True(body.PermutationProof.AllPermutationsAcyclic);
    }

    [Fact]
    public async Task TreeMoveEndpoint_UnsupportedScenario_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/v1/crdt/tree-move",
            new TreeMoveRequest(Scenario: "invalid-mode"),
            JsonOptions);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
