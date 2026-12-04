using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using FoundryCrdt.Core.Clocks;
using FoundryCrdt.Core.Crdt;

namespace FoundryCrdt.Core.Cluster;

public sealed record ReplicaSnapshot(
    string ReplicaId,
    string DisplayName,
    long LamportClock,
    HlcTimestamp Hlc,
    Dictionary<string, long> VectorClock,
    string VisibleText,
    int RgaTotalNodes,
    int RgaLiveNodes,
    int RgaTombstones,
    int RgaEstimatedBytes,
    List<SpatialElementSnapshot> SpatialElements,
    int SpatialTombstones,
    int AppliedOpCount,
    string StateHash);

/// <summary>
/// Local-first CRDT replica combining RGA Sequence + LWW-Element-Set Spatial Canvas
/// + Hybrid Logical Clock + Vector Clock + Causal Operation DAG.
/// </summary>
public sealed class CrdtReplica
{
    private readonly HashSet<string> _appliedOpIds = new(StringComparer.Ordinal);
    private readonly List<CrdtOperation> _opLog = [];
    private readonly HashSet<string> _causalFrontier = new(StringComparer.Ordinal);
    private long _clockCounter;

    public CrdtReplica(string replicaId, string displayName, long initialPhysicalMs = 1_770_000_000_000L)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(replicaId);
        ReplicaId = replicaId;
        DisplayName = displayName;
        Hlc = new HlcTimestamp(initialPhysicalMs, 0, replicaId);
        _clockCounter = initialPhysicalMs;
    }

    public string ReplicaId { get; }
    public string DisplayName { get; }
    public long LamportClock { get; private set; }
    public HlcTimestamp Hlc { get; private set; }
    public VectorClock VectorClock { get; } = new();
    public RgaSequence Rga { get; } = new();
    public LwwSpatialSet Spatial { get; } = new();
    public IReadOnlyList<CrdtOperation> OpLog => _opLog;
    public IReadOnlyCollection<string> AppliedOpIds => _appliedOpIds;
    public IReadOnlyCollection<string> CausalFrontier => _causalFrontier;

    public CrdtOperation LocalInsertChar(int visibleIndex, string ch, long? physicalNowMs = null)
    {
        var originLeft = Rga.GetOriginLeftIdForIndex(visibleIndex);
        return LocalInsertAfter(originLeft, ch, physicalNowMs);
    }

    public CrdtOperation LocalInsertAfter(string originLeftId, string ch, long? physicalNowMs = null)
    {
        var (lamport, hlc, parents, vcSnap) = NextLocalMeta(physicalNowMs);
        var op = new CrdtOperation
        {
            OpId = new LamportId(lamport, ReplicaId).Key,
            ReplicaId = ReplicaId,
            Lamport = lamport,
            Hlc = hlc,
            VectorClockSnapshot = vcSnap,
            ParentOpIds = parents,
            Kind = CrdtOpKind.RgaInsert,
            OriginLeftId = originLeftId,
            CharValue = ch
        };

        ApplyOperation(op, physicalNowMs);
        return op;
    }

    public List<CrdtOperation> LocalInsertText(int startVisibleIndex, string text, long? physicalNowMs = null)
    {
        var emitted = new List<CrdtOperation>(text.Length);
        var cursorOrigin = Rga.GetOriginLeftIdForIndex(startVisibleIndex);
        for (var i = 0; i < text.Length; i++)
        {
            var tickMs = physicalNowMs.HasValue ? physicalNowMs.Value + i : (long?)null;
            var op = LocalInsertAfter(cursorOrigin, text[i].ToString(), tickMs);
            cursorOrigin = op.OpId;
            emitted.Add(op);
        }

        return emitted;
    }

    public CrdtOperation? LocalDeleteAt(int visibleIndex, long? physicalNowMs = null)
    {
        var targetId = Rga.GetVisibleNodeIdAt(visibleIndex);
        if (targetId is null)
        {
            return null;
        }

        return LocalDeleteNode(targetId, physicalNowMs);
    }

    public CrdtOperation LocalDeleteNode(string targetNodeId, long? physicalNowMs = null)
    {
        var (lamport, hlc, parents, vcSnap) = NextLocalMeta(physicalNowMs);
        var op = new CrdtOperation
        {
            OpId = new LamportId(lamport, ReplicaId).Key,
            ReplicaId = ReplicaId,
            Lamport = lamport,
            Hlc = hlc,
            VectorClockSnapshot = vcSnap,
            ParentOpIds = parents,
            Kind = CrdtOpKind.RgaDelete,
            TargetNodeId = targetNodeId
        };

        ApplyOperation(op, physicalNowMs);
        return op;
    }

    public CrdtOperation LocalUpsertSpatial(
        string elementId,
        double x,
        double y,
        double width,
        double height,
        string label,
        string fill,
        long? physicalNowMs = null)
    {
        var (lamport, hlc, parents, vcSnap) = NextLocalMeta(physicalNowMs);
        var op = new CrdtOperation
        {
            OpId = new LamportId(lamport, ReplicaId).Key,
            ReplicaId = ReplicaId,
            Lamport = lamport,
            Hlc = hlc,
            VectorClockSnapshot = vcSnap,
            ParentOpIds = parents,
            Kind = CrdtOpKind.SpatialUpsert,
            ElementId = elementId,
            X = x,
            Y = y,
            Width = width,
            Height = height,
            Label = label,
            Fill = fill
        };

        ApplyOperation(op, physicalNowMs);
        return op;
    }

    public CrdtOperation LocalMoveSpatial(string elementId, double x, double y, long? physicalNowMs = null)
    {
        var (lamport, hlc, parents, vcSnap) = NextLocalMeta(physicalNowMs);
        var op = new CrdtOperation
        {
            OpId = new LamportId(lamport, ReplicaId).Key,
            ReplicaId = ReplicaId,
            Lamport = lamport,
            Hlc = hlc,
            VectorClockSnapshot = vcSnap,
            ParentOpIds = parents,
            Kind = CrdtOpKind.SpatialMove,
            ElementId = elementId,
            X = x,
            Y = y
        };

        ApplyOperation(op, physicalNowMs);
        return op;
    }

    public CrdtOperation LocalRenameSpatial(string elementId, string label, long? physicalNowMs = null)
    {
        var (lamport, hlc, parents, vcSnap) = NextLocalMeta(physicalNowMs);
        var op = new CrdtOperation
        {
            OpId = new LamportId(lamport, ReplicaId).Key,
            ReplicaId = ReplicaId,
            Lamport = lamport,
            Hlc = hlc,
            VectorClockSnapshot = vcSnap,
            ParentOpIds = parents,
            Kind = CrdtOpKind.SpatialRename,
            ElementId = elementId,
            Label = label
        };

        ApplyOperation(op, physicalNowMs);
        return op;
    }

    public CrdtOperation LocalStyleSpatial(
        string elementId,
        string fill,
        double? width = null,
        double? height = null,
        long? physicalNowMs = null)
    {
        var (lamport, hlc, parents, vcSnap) = NextLocalMeta(physicalNowMs);
        var op = new CrdtOperation
        {
            OpId = new LamportId(lamport, ReplicaId).Key,
            ReplicaId = ReplicaId,
            Lamport = lamport,
            Hlc = hlc,
            VectorClockSnapshot = vcSnap,
            ParentOpIds = parents,
            Kind = CrdtOpKind.SpatialStyle,
            ElementId = elementId,
            Fill = fill,
            Width = width,
            Height = height
        };

        ApplyOperation(op, physicalNowMs);
        return op;
    }

    public CrdtOperation LocalRemoveSpatial(string elementId, long? physicalNowMs = null)
    {
        var (lamport, hlc, parents, vcSnap) = NextLocalMeta(physicalNowMs);
        var op = new CrdtOperation
        {
            OpId = new LamportId(lamport, ReplicaId).Key,
            ReplicaId = ReplicaId,
            Lamport = lamport,
            Hlc = hlc,
            VectorClockSnapshot = vcSnap,
            ParentOpIds = parents,
            Kind = CrdtOpKind.SpatialRemove,
            ElementId = elementId
        };

        ApplyOperation(op, physicalNowMs);
        return op;
    }

    /// <summary>
    /// Idempotent, order-independent application of any CRDT operation (local or remote).
    /// Returns true if newly applied, false if duplicate replay.
    /// </summary>
    public bool ApplyOperation(CrdtOperation op, long? physicalNowMs = null)
    {
        if (!_appliedOpIds.Add(op.OpId))
        {
            return false; // Idempotent replay
        }

        // Advance logical clocks
        LamportClock = Math.Max(LamportClock, op.Lamport);
        if (op.ReplicaId != ReplicaId)
        {
            var now = physicalNowMs ?? (_clockCounter += 10);
            Hlc = Hlc.Receive(op.Hlc, now, ReplicaId);
        }

        VectorClock.SetAtLeast(op.ReplicaId, op.Lamport);
        foreach (var kv in op.VectorClockSnapshot)
        {
            VectorClock.SetAtLeast(kv.Key, kv.Value);
        }

        switch (op.Kind)
        {
            case CrdtOpKind.RgaInsert:
                Rga.ApplyInsert(
                    LamportId.Parse(op.OpId),
                    op.OriginLeftId ?? LamportId.RootKey,
                    op.CharValue ?? string.Empty,
                    op.Hlc);
                break;

            case CrdtOpKind.RgaDelete:
                if (!string.IsNullOrEmpty(op.TargetNodeId))
                {
                    Rga.ApplyDelete(op.TargetNodeId, op.Lamport, op.Hlc);
                }

                break;

            case CrdtOpKind.SpatialUpsert:
                if (!string.IsNullOrEmpty(op.ElementId))
                {
                    Spatial.UpsertElement(
                        op.ElementId,
                        op.X ?? 0,
                        op.Y ?? 0,
                        op.Width ?? 140,
                        op.Height ?? 64,
                        op.Label ?? string.Empty,
                        op.Fill ?? "#3730A3",
                        op.Hlc);
                }

                break;

            case CrdtOpKind.SpatialMove:
                if (!string.IsNullOrEmpty(op.ElementId) && op.X.HasValue && op.Y.HasValue)
                {
                    Spatial.MoveElement(op.ElementId, op.X.Value, op.Y.Value, op.Hlc);
                }

                break;

            case CrdtOpKind.SpatialRename:
                if (!string.IsNullOrEmpty(op.ElementId) && op.Label is not null)
                {
                    Spatial.RenameElement(op.ElementId, op.Label, op.Hlc);
                }

                break;

            case CrdtOpKind.SpatialStyle:
                if (!string.IsNullOrEmpty(op.ElementId) && op.Fill is not null)
                {
                    Spatial.StyleElement(op.ElementId, op.Fill, op.Width, op.Height, op.Hlc);
                }

                break;

            case CrdtOpKind.SpatialRemove:
                if (!string.IsNullOrEmpty(op.ElementId))
                {
                    Spatial.RemoveElement(op.ElementId, op.Hlc);
                }

                break;
        }

        // Update causal DAG frontier
        foreach (var parentId in op.ParentOpIds)
        {
            _causalFrontier.Remove(parentId);
        }

        _causalFrontier.Add(op.OpId);
        _opLog.Add(op);
        return true;
    }

    public int ApplyBatch(IEnumerable<CrdtOperation> operations)
    {
        var applied = 0;
        foreach (var op in operations)
        {
            if (ApplyOperation(op))
            {
                applied++;
            }
        }

        return applied;
    }

    public List<CrdtOperation> GetDeltaMissingFrom(IReadOnlyCollection<string> remoteKnownOpIds) =>
        _opLog.Where(op => !remoteKnownOpIds.Contains(op.OpId)).ToList();

    /// <summary>
    /// Builds exact canonical state payload identical byte-for-byte with TypeScript twin.
    /// Encodes only logical converged state so tombstone GC preserves digest invariance.
    /// </summary>
    public string BuildCanonicalStatePayload()
    {
        var visible = Rga.LinearizeVisible();
        var visibleText = string.Concat(visible.Select(n => n.Value));
        var sb = new StringBuilder();
        sb.Append("FOUNDRY_CRDT_V1\n");
        sb.Append(CultureInfo.InvariantCulture, $"TEXT_LEN:{visibleText.Length}\n");
        sb.Append("TEXT:").Append(visibleText).Append('\n');
        sb.Append("RGA_LIVE:");

        for (var i = 0; i < visible.Count; i++)
        {
            if (i > 0)
            {
                sb.Append(',');
            }

            sb.Append(visible[i].Id.Key).Append(':').Append(ToUtf8Hex(visible[i].Value));
        }

        sb.Append('\n');
        sb.Append("SPATIAL_LIVE:");

        var liveElements = Spatial.GetLiveElements();
        for (var i = 0; i < liveElements.Count; i++)
        {
            if (i > 0)
            {
                sb.Append(';');
            }

            var e = liveElements[i];
            sb.Append(e.Id).Append('|')
              .Append(FormatNumber(e.X)).Append('|')
              .Append(FormatNumber(e.Y)).Append('|')
              .Append(FormatNumber(e.Width)).Append('|')
              .Append(FormatNumber(e.Height)).Append('|')
              .Append(ToUtf8Hex(e.Label)).Append('|')
              .Append(ToUtf8Hex(e.Fill)).Append('|')
              .Append(e.AddedAt.Key);
        }

        return sb.ToString();
    }

    public string ComputeCanonicalStateDigest()
    {
        var payload = BuildCanonicalStatePayload();
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(payload));
        return Convert.ToHexStringLower(hashBytes);
    }

    public ReplicaSnapshot GetSnapshot() => new(
        ReplicaId: ReplicaId,
        DisplayName: DisplayName,
        LamportClock: LamportClock,
        Hlc: Hlc,
        VectorClock: VectorClock.ToDictionary(),
        VisibleText: Rga.GetVisibleText(),
        RgaTotalNodes: Rga.TotalNodeCount,
        RgaLiveNodes: Rga.LiveNodeCount,
        RgaTombstones: Rga.TombstoneCount,
        RgaEstimatedBytes: Rga.EstimatedMemoryBytes,
        SpatialElements: Spatial.GetLiveElements(),
        SpatialTombstones: Spatial.TombstonedElementCount,
        AppliedOpCount: _appliedOpIds.Count,
        StateHash: ComputeCanonicalStateDigest());

    private (long Lamport, HlcTimestamp Hlc, List<string> Parents, Dictionary<string, long> VcSnap) NextLocalMeta(
        long? physicalNowMs)
    {
        LamportClock++;
        var now = physicalNowMs ?? (_clockCounter += 15);
        Hlc = Hlc.Tick(now, ReplicaId);
        VectorClock.SetAtLeast(ReplicaId, LamportClock);

        var parents = _causalFrontier.OrderBy(id => id, StringComparer.Ordinal).ToList();
        var vcSnap = VectorClock.ToDictionary();
        return (LamportClock, Hlc, parents, vcSnap);
    }

    private static string ToUtf8Hex(string value)
    {
        var bytes = Encoding.UTF8.GetBytes(value);
        return Convert.ToHexStringLower(bytes);
    }

    private static string FormatNumber(double value)
    {
        var rounded = Math.Round(value, 4, MidpointRounding.AwayFromZero);
        if (rounded == 0)
        {
            rounded = 0; // Eliminate -0
        }

        return rounded.ToString("0.####", CultureInfo.InvariantCulture);
    }
}
