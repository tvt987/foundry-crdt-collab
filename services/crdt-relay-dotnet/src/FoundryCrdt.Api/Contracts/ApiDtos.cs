using FoundryCrdt.Core.Cluster;
using FoundryCrdt.Core.Crdt;

namespace FoundryCrdt.Api.Contracts;

public sealed record HealthResponse(
    string Service,
    string Status,
    string Version,
    string Engine,
    DateTimeOffset TimestampUtc);

public sealed record SimulatePartitionRequest(
    string? BaselineText = null,
    string? SaigonInsertPrefix = null,
    string? TokyoInsertPrefix = null,
    string? SanFranciscoInsertPrefix = null,
    bool HealAfterDivergence = true);

public sealed record SimulatePartitionResponse(
    ClusterConvergenceSnapshot DivergedSnapshot,
    ClusterConvergenceSnapshot? ConvergedSnapshot,
    List<CrdtOperation> AllOperations,
    bool PartitionDivergedAsExpected,
    bool PostHealConverged);

public sealed record MergeOpsRequest(
    List<CrdtOperation> Operations,
    string? TargetReplicaId = null);

public sealed record MergeOpsResponse(
    int OperationsReceived,
    int OperationsNewlyApplied,
    int DuplicateOpsIgnored,
    ReplicaSnapshot ResultingSnapshot);

public sealed record GcTombstonesRequest(
    List<CrdtOperation> Operations,
    long? ExplicitStabilityHorizon = null);

public sealed record GcTombstonesResponse(
    long StabilityHorizon,
    string StateHashBeforeGc,
    string StateHashAfterGc,
    bool StateHashPreserved,
    RgaGcReport Report,
    string VisibleText);

public sealed record VerifySecRequest(
    List<CrdtOperation>? Operations = null,
    bool UseDefaultPartitionScenario = false);
