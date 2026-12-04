using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FoundryCrdt.Api.Contracts;
using FoundryCrdt.Core.Cluster;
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
}
