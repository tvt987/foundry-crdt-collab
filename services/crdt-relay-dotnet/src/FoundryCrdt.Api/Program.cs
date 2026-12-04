using System.Text.Json.Serialization;
using FoundryCrdt.Api.Contracts;
using FoundryCrdt.Core.Cluster;
using FoundryCrdt.Core.Crdt;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod());
});

var app = builder.Build();
app.UseCors();

app.MapGet("/health", () => Results.Ok(new HealthResponse(
    Service: "foundry-crdt-relay",
    Status: "healthy",
    Version: "3.0.0",
    Engine: "RGA+LWW-Element-Set+HLC/VC+DeltaAntiEntropy+KleppmannMoveTree",
    TimestampUtc: DateTimeOffset.UtcNow)));

app.MapPost("/api/v1/crdt/simulate-partition", (SimulatePartitionRequest? request) =>
{
    var req = request ?? new SimulatePartitionRequest();
    var cluster = new SplitBrainCluster();

    if (!string.IsNullOrEmpty(req.BaselineText))
    {
        var baseOps = cluster.Saigon.LocalInsertText(0, req.BaselineText, 1_770_000_000_100L);
        var spatialOps = new[]
        {
            cluster.Saigon.LocalUpsertSpatial("NODE-GATEWAY", 60, 50, 170, 68, "API Gateway", "#3730A3", 1_770_000_000_200L),
            cluster.Saigon.LocalUpsertSpatial("NODE-LEDGER", 290, 50, 170, 68, "CRDT Relay", "#059669", 1_770_000_000_220L)
        };
        cluster.PropagateIfConnected("SGN", [.. baseOps, .. spatialOps]);
    }
    else
    {
        cluster.SeedBaselineBlueprint();
    }

    cluster.SeverAllLinks();

    var sgnPrefix = req.SaigonInsertPrefix ?? "[SGN] ";
    var tyoPrefix = req.TokyoInsertPrefix ?? "[TYO] ";
    var sfoPrefix = req.SanFranciscoInsertPrefix ?? "[SFO] ";

    cluster.Saigon.LocalInsertText(0, sgnPrefix, 1_770_000_010_000L);
    cluster.Saigon.LocalMoveSpatial("NODE-GATEWAY", 95, 72, 1_770_000_010_100L);

    cluster.Tokyo.LocalInsertText(0, tyoPrefix, 1_770_000_010_005L);
    cluster.Tokyo.LocalRenameSpatial("NODE-GATEWAY", "APAC Ingress GW", 1_770_000_010_120L);

    cluster.SanFrancisco.LocalInsertText(0, sfoPrefix, 1_770_000_010_010L);
    cluster.SanFrancisco.LocalStyleSpatial("NODE-GATEWAY", "#DC2626", 200, 76, 1_770_000_010_140L);

    var diverged = cluster.GetSnapshot();
    ClusterConvergenceSnapshot? converged = req.HealAfterDivergence
        ? cluster.HealAndConverge()
        : null;

    var allOps = cluster.CollectAllUniqueOperations();
    return Results.Ok(new SimulatePartitionResponse(
        DivergedSnapshot: diverged,
        ConvergedSnapshot: converged,
        AllOperations: allOps,
        PartitionDivergedAsExpected: !diverged.Converged,
        PostHealConverged: converged?.Converged ?? false));
});

app.MapPost("/api/v1/crdt/merge-ops", (MergeOpsRequest request) =>
{
    if (request.Operations is null)
    {
        return Results.BadRequest(new { error = "Operations list is required." });
    }

    var targetId = string.IsNullOrWhiteSpace(request.TargetReplicaId) ? "RELAY-NODE" : request.TargetReplicaId;
    var replica = new CrdtReplica(targetId, $"{targetId}-Relay");
    var applied = replica.ApplyBatch(request.Operations);
    var ignored = request.Operations.Count - applied;

    return Results.Ok(new MergeOpsResponse(
        OperationsReceived: request.Operations.Count,
        OperationsNewlyApplied: applied,
        DuplicateOpsIgnored: ignored,
        ResultingSnapshot: replica.GetSnapshot()));
});

app.MapPost("/api/v1/crdt/gc-tombstones", (GcTombstonesRequest request) =>
{
    if (request.Operations is null)
    {
        return Results.BadRequest(new { error = "Operations list is required." });
    }

    var replica = new CrdtReplica("GC-ENGINE", "Tombstone-GC");
    replica.ApplyBatch(request.Operations);

    var horizon = request.ExplicitStabilityHorizon ?? replica.LamportClock;
    var hashBefore = replica.ComputeCanonicalStateDigest();
    var report = replica.Rga.CollectTombstones(horizon);
    var hashAfter = replica.ComputeCanonicalStateDigest();

    return Results.Ok(new GcTombstonesResponse(
        StabilityHorizon: horizon,
        StateHashBeforeGc: hashBefore,
        StateHashAfterGc: hashAfter,
        StateHashPreserved: hashBefore == hashAfter,
        Report: report,
        VisibleText: replica.Rga.GetVisibleText()));
});

app.MapPost("/api/v1/crdt/verify-sec", (VerifySecRequest? request) =>
{
    var req = request ?? new VerifySecRequest(UseDefaultPartitionScenario: true);
    var ops = req.Operations;

    if (ops is null || ops.Count == 0 || req.UseDefaultPartitionScenario)
    {
        var cluster = new SplitBrainCluster();
        cluster.RunDivergentPartitionScenario();
        ops = cluster.CollectAllUniqueOperations();
    }

    var result = SecProofVerifier.VerifyOperations(ops);
    return Results.Ok(result);
});

app.MapPost("/api/v1/crdt/delta-benchmark", (DeltaBenchmarkRequest? request) =>
{
    var req = request ?? new DeltaBenchmarkRequest();

    if (double.IsNaN(req.ChurnRate) || req.ChurnRate <= 0 || req.ChurnRate > 1.0)
    {
        return Results.BadRequest(new { error = "ChurnRate must be in the interval (0, 1]." });
    }

    if (req.ReplicaCount is < 2 or > 64)
    {
        return Results.BadRequest(new { error = "ReplicaCount must be between 2 and 64." });
    }

    if (req.OperationCounts is { Count: > 0 } && req.OperationCounts.Any(c => c <= 0))
    {
        return Results.BadRequest(new { error = "All OperationCounts entries must be positive integers." });
    }

    var benchmark = DeltaAntiEntropyEngine.RunBandwidthBenchmark(
        churnRate: req.ChurnRate,
        replicaCount: req.ReplicaCount,
        merkleBuckets: req.MerkleBucketCount,
        operationCounts: req.OperationCounts);

    ChaosNetworkProofResult? chaosProof = null;
    if (req.IncludeChaosProof)
    {
        var ops = req.Operations;
        if (ops is null || ops.Count == 0)
        {
            var cluster = new SplitBrainCluster();
            cluster.RunDivergentPartitionScenario();
            ops = cluster.CollectAllUniqueOperations();
        }

        chaosProof = DeltaAntiEntropyEngine.SimulateChaoticDelivery(
            operations: ops,
            seed: req.ChaosSeed,
            duplicationFactor: req.DuplicationFactor,
            dropRate: req.DropRate,
            reorderIntensity: req.ReorderIntensity);
    }

    return Results.Ok(new DeltaBenchmarkResponse(
        SchemaVersion: "foundry.crdt.delta-benchmark.v2",
        BandwidthBenchmark: benchmark,
        ChaosNetworkProof: chaosProof));
});

app.MapPost("/api/v1/crdt/tree-move", (TreeMoveRequest? request) =>
{
    var req = request ?? new TreeMoveRequest();
    var scenario = string.IsNullOrWhiteSpace(req.Scenario) ? "cycle-race" : req.Scenario.Trim().ToLowerInvariant();

    var engine = new MoveTreeCrdtEngine();
    MoveTreeClusterSnapshot? diverged = null;
    MoveTreeClusterSnapshot finalSnap;
    List<MoveTreeOperation> allOps;

    if (req.CustomOperations is { Count: > 0 })
    {
        scenario = "custom";
        foreach (var id in MoveTreeCrdtEngine.DefaultReplicaIds)
        {
            engine.GetReplica(id).ApplyBatch(req.CustomOperations);
        }

        allOps = engine.CollectAllUniqueMoves();
        finalSnap = engine.GetSnapshot();
    }
    else
    {
        switch (scenario)
        {
            case "cycle-race":
                diverged = engine.FireConcurrentCycleRace(healImmediately: false);
                break;
            case "three-way-ring":
                diverged = engine.FireThreeWayRingRace(healImmediately: false);
                break;
            default:
                return Results.BadRequest(new
                {
                    error = $"Unsupported scenario '{scenario}'. Expected 'cycle-race' or 'three-way-ring'."
                });
        }

        finalSnap = req.HealAfterRace ? engine.HealAndConverge() : diverged;
        allOps = engine.CollectAllUniqueMoves();
    }

    var proof = req.VerifyAllPermutations
        ? MoveTreeCrdtEngine.VerifyAllPermutations(allOps)
        : null;

    return Results.Ok(new TreeMoveResponse(
        SchemaVersion: "foundry.crdt.move-tree.v3",
        Scenario: scenario,
        DivergedSnapshot: diverged,
        ConvergedSnapshot: finalSnap,
        AllOperations: allOps,
        PermutationProof: proof));
});

app.Run();

public partial class Program;
