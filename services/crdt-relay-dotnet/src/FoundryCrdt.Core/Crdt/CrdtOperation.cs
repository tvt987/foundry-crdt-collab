using FoundryCrdt.Core.Clocks;

namespace FoundryCrdt.Core.Crdt;

public enum CrdtOpKind
{
    RgaInsert,
    RgaDelete,
    SpatialUpsert,
    SpatialMove,
    SpatialRename,
    SpatialStyle,
    SpatialRemove
}

/// <summary>
/// Immutable operation emitted by a CRDT replica with HLC timestamp,
/// Lamport ID, Vector Clock snapshot, and causal parent op references forming the 3D Causal DAG.
/// </summary>
public sealed record CrdtOperation
{
    public required string OpId { get; init; }
    public required string ReplicaId { get; init; }
    public required long Lamport { get; init; }
    public required HlcTimestamp Hlc { get; init; }
    public required Dictionary<string, long> VectorClockSnapshot { get; init; }
    public required List<string> ParentOpIds { get; init; }
    public required CrdtOpKind Kind { get; init; }

    // RGA payload
    public string? OriginLeftId { get; init; }
    public string? CharValue { get; init; }
    public string? TargetNodeId { get; init; }

    // LWW Spatial payload
    public string? ElementId { get; init; }
    public double? X { get; init; }
    public double? Y { get; init; }
    public double? Width { get; init; }
    public double? Height { get; init; }
    public string? Label { get; init; }
    public string? Fill { get; init; }
}
