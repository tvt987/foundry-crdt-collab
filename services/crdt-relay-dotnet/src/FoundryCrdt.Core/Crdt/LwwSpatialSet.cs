using FoundryCrdt.Core.Clocks;

namespace FoundryCrdt.Core.Crdt;

public sealed record SpatialElementSnapshot(
    string Id,
    double X,
    double Y,
    double Width,
    double Height,
    string Label,
    string Fill,
    HlcTimestamp AddedAt,
    HlcTimestamp LastModifiedAt);

public sealed class SpatialElementEntry
{
    public required string Id { get; init; }
    public LwwRegister<double> X { get; set; }
    public LwwRegister<double> Y { get; set; }
    public LwwRegister<double> Width { get; set; }
    public LwwRegister<double> Height { get; set; }
    public LwwRegister<string> Label { get; set; }
    public LwwRegister<string> Fill { get; set; }

    public HlcTimestamp MaxTimestamp()
    {
        var max = HlcTimestamp.Max(X.Timestamp, Y.Timestamp);
        max = HlcTimestamp.Max(max, Width.Timestamp);
        max = HlcTimestamp.Max(max, Height.Timestamp);
        max = HlcTimestamp.Max(max, Label.Timestamp);
        max = HlcTimestamp.Max(max, Fill.Timestamp);
        return max;
    }

    public SpatialElementEntry Clone() => new()
    {
        Id = Id,
        X = X,
        Y = Y,
        Width = Width,
        Height = Height,
        Label = Label,
        Fill = Fill
    };
}

/// <summary>
/// LWW-Element-Set combined with a per-field LWW-Register Map for collaborative
/// architectural blueprint canvas elements (x, y, width, height, label, fill).
/// Supports independent field-level concurrent conflict-free merges (e.g. concurrent drag + rename + recolor).
/// </summary>
public sealed class LwwSpatialSet
{
    private readonly Dictionary<string, HlcTimestamp> _addSet = new(StringComparer.Ordinal);
    private readonly Dictionary<string, HlcTimestamp> _removeSet = new(StringComparer.Ordinal);
    private readonly Dictionary<string, SpatialElementEntry> _fields = new(StringComparer.Ordinal);

    public int TotalTrackedCount => _fields.Count;

    public void UpsertElement(
        string id,
        double x,
        double y,
        double width,
        double height,
        string label,
        string fill,
        HlcTimestamp hlc)
    {
        MergeTimestamp(_addSet, id, hlc);
        var entry = GetOrCreateEntry(id);
        entry.X = entry.X.Merge(new LwwRegister<double>(x, hlc));
        entry.Y = entry.Y.Merge(new LwwRegister<double>(y, hlc));
        entry.Width = entry.Width.Merge(new LwwRegister<double>(width, hlc));
        entry.Height = entry.Height.Merge(new LwwRegister<double>(height, hlc));
        entry.Label = entry.Label.Merge(new LwwRegister<string>(label, hlc));
        entry.Fill = entry.Fill.Merge(new LwwRegister<string>(fill, hlc));
    }

    public void MoveElement(string id, double x, double y, HlcTimestamp hlc)
    {
        var entry = GetOrCreateEntry(id);
        entry.X = entry.X.Merge(new LwwRegister<double>(x, hlc));
        entry.Y = entry.Y.Merge(new LwwRegister<double>(y, hlc));
    }

    public void RenameElement(string id, string label, HlcTimestamp hlc)
    {
        var entry = GetOrCreateEntry(id);
        entry.Label = entry.Label.Merge(new LwwRegister<string>(label, hlc));
    }

    public void StyleElement(string id, string fill, double? width, double? height, HlcTimestamp hlc)
    {
        var entry = GetOrCreateEntry(id);
        entry.Fill = entry.Fill.Merge(new LwwRegister<string>(fill, hlc));
        if (width.HasValue)
        {
            entry.Width = entry.Width.Merge(new LwwRegister<double>(width.Value, hlc));
        }

        if (height.HasValue)
        {
            entry.Height = entry.Height.Merge(new LwwRegister<double>(height.Value, hlc));
        }
    }

    public void RemoveElement(string id, HlcTimestamp hlc)
    {
        MergeTimestamp(_removeSet, id, hlc);
    }

    public bool IsLive(string id)
    {
        if (!_addSet.TryGetValue(id, out var addTs))
        {
            return false;
        }

        if (_removeSet.TryGetValue(id, out var remTs) && remTs > addTs)
        {
            return false;
        }

        return _fields.ContainsKey(id);
    }

    public List<SpatialElementSnapshot> GetLiveElements()
    {
        var list = new List<SpatialElementSnapshot>();
        foreach (var id in _addSet.Keys.OrderBy(k => k, StringComparer.Ordinal))
        {
            if (!IsLive(id))
            {
                continue;
            }

            var e = _fields[id];
            var addTs = _addSet[id];
            var modTs = HlcTimestamp.Max(addTs, e.MaxTimestamp());
            list.Add(new SpatialElementSnapshot(
                Id: id,
                X: e.X.Value,
                Y: e.Y.Value,
                Width: e.Width.Value,
                Height: e.Height.Value,
                Label: e.Label.Value ?? string.Empty,
                Fill: e.Fill.Value ?? "#3730A3",
                AddedAt: addTs,
                LastModifiedAt: modTs));
        }

        return list;
    }

    public int TombstonedElementCount =>
        _removeSet.Keys.Count(id => !IsLive(id));

    public void MergeFrom(LwwSpatialSet other)
    {
        foreach (var kv in other._addSet)
        {
            MergeTimestamp(_addSet, kv.Key, kv.Value);
        }

        foreach (var kv in other._removeSet)
        {
            MergeTimestamp(_removeSet, kv.Key, kv.Value);
        }

        foreach (var kv in other._fields)
        {
            var target = GetOrCreateEntry(kv.Key);
            var src = kv.Value;
            target.X = target.X.Merge(src.X);
            target.Y = target.Y.Merge(src.Y);
            target.Width = target.Width.Merge(src.Width);
            target.Height = target.Height.Merge(src.Height);
            target.Label = target.Label.Merge(src.Label);
            target.Fill = target.Fill.Merge(src.Fill);
        }
    }

    public LwwSpatialSet Clone()
    {
        var copy = new LwwSpatialSet();
        foreach (var kv in _addSet)
        {
            copy._addSet[kv.Key] = kv.Value;
        }

        foreach (var kv in _removeSet)
        {
            copy._removeSet[kv.Key] = kv.Value;
        }

        foreach (var kv in _fields)
        {
            copy._fields[kv.Key] = kv.Value.Clone();
        }

        return copy;
    }

    private SpatialElementEntry GetOrCreateEntry(string id)
    {
        if (!_fields.TryGetValue(id, out var entry))
        {
            entry = new SpatialElementEntry
            {
                Id = id,
                X = new LwwRegister<double>(0, HlcTimestamp.Zero),
                Y = new LwwRegister<double>(0, HlcTimestamp.Zero),
                Width = new LwwRegister<double>(140, HlcTimestamp.Zero),
                Height = new LwwRegister<double>(64, HlcTimestamp.Zero),
                Label = new LwwRegister<string>(string.Empty, HlcTimestamp.Zero),
                Fill = new LwwRegister<string>("#3730A3", HlcTimestamp.Zero)
            };
            _fields[id] = entry;
        }

        return entry;
    }

    private static void MergeTimestamp(Dictionary<string, HlcTimestamp> map, string key, HlcTimestamp incoming)
    {
        if (!map.TryGetValue(key, out var existing) || incoming > existing)
        {
            map[key] = incoming;
        }
    }
}
