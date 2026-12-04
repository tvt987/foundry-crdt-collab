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

public sealed record DeltaBenchmarkRequest(
    double ChurnRate = 0.05,
    int ReplicaCount = 3,
    int MerkleBucketCount = 16,
    List<int>? OperationCounts = null,
    bool IncludeChaosProof = true,
    int ChaosSeed = 202604,
    int DuplicationFactor = 3,
    double DropRate = 0.25,
    double ReorderIntensity = 0.85,
    List<CrdtOperation>? Operations = null);

public sealed record DeltaBenchmarkResponse(
    string SchemaVersion,
    DeltaBandwidthBenchmarkResult BandwidthBenchmark,
    ChaosNetworkProofResult? ChaosNetworkProof);

public sealed record TreeMoveRequest(
    string? Scenario = "cycle-race",
    bool HealAfterRace = true,
    bool VerifyAllPermutations = true,
    List<MoveTreeOperation>? CustomOperations = null);

public sealed record TreeMoveResponse(
    string SchemaVersion,
    string Scenario,
    MoveTreeClusterSnapshot? DivergedSnapshot,
    MoveTreeClusterSnapshot ConvergedSnapshot,
    List<MoveTreeOperation> AllOperations,
    MoveTreeVerificationResult? PermutationProof);
