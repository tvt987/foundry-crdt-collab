using FoundryCrdt.Core.Crdt;

namespace FoundryCrdt.Core.Cluster;

public sealed record PermutationProofEntry(
    string OrderLabel,
    int OperationsApplied,
    string StateHash,
    string VisibleText,
    int LiveSpatialCount,
    bool MatchesCanonical);

public sealed record SecVerificationResult(
    bool AllPermutationsConverged,
    bool IdempotenceVerified,
    bool ReverseOrderVerified,
    string CanonicalStateHash,
    string CanonicalVisibleText,
    int TotalOperationsVerified,
    List<PermutationProofEntry> Permutations);

/// <summary>
/// Mathematically verifies Strong Eventual Consistency (SEC):
///   - Commutativity across all 3! = 6 replica batch delivery permutations
///   - Reverse-order individual operation delivery convergence
///   - Idempotence under duplicate replay: M(M(empty, Delta), Delta) == M(empty, Delta)
/// </summary>
public static class SecProofVerifier
{
    private static readonly string[][] SixPermutations =
    [
        ["SGN", "TYO", "SFO"],
        ["SGN", "SFO", "TYO"],
        ["TYO", "SGN", "SFO"],
        ["TYO", "SFO", "SGN"],
        ["SFO", "SGN", "TYO"],
        ["SFO", "TYO", "SGN"]
    ];

    public static SecVerificationResult VerifyOperations(IReadOnlyList<CrdtOperation> operations)
    {
        var grouped = new Dictionary<string, List<CrdtOperation>>(StringComparer.Ordinal)
        {
            ["SGN"] = [],
            ["TYO"] = [],
            ["SFO"] = []
        };

        var extraReplicas = new List<CrdtOperation>();
        foreach (var op in operations)
        {
            if (grouped.TryGetValue(op.ReplicaId, out var bucket))
            {
                bucket.Add(op);
            }
            else
            {
                extraReplicas.Add(op);
            }
        }

        var entries = new List<PermutationProofEntry>(8);
        string? canonicalHash = null;
        string canonicalText = string.Empty;

        // 1. All 6 replica-order permutations
        foreach (var perm in SixPermutations)
        {
            var fresh = new CrdtReplica("VERIFIER", "SEC-Verifier");
            var applied = 0;
            foreach (var replicaId in perm)
            {
                applied += fresh.ApplyBatch(grouped[replicaId]);
            }

            if (extraReplicas.Count > 0)
            {
                applied += fresh.ApplyBatch(extraReplicas);
            }

            var hash = fresh.ComputeCanonicalStateDigest();
            var text = fresh.Rga.GetVisibleText();
            canonicalHash ??= hash;
            if (entries.Count == 0)
            {
                canonicalText = text;
            }

            entries.Add(new PermutationProofEntry(
                OrderLabel: string.Join(" -> ", perm),
                OperationsApplied: applied,
                StateHash: hash,
                VisibleText: text,
                LiveSpatialCount: fresh.Spatial.GetLiveElements().Count,
                MatchesCanonical: hash == canonicalHash));
        }

        // 2. Reverse individual operation order (out-of-causal-order stress test)
        var reversedReplica = new CrdtReplica("VERIFIER-REV", "Reverse-Order");
        var revApplied = reversedReplica.ApplyBatch(operations.Reverse());
        var revHash = reversedReplica.ComputeCanonicalStateDigest();
        var reverseOk = revHash == canonicalHash;
        entries.Add(new PermutationProofEntry(
            OrderLabel: "REVERSE-OP-STREAM",
            OperationsApplied: revApplied,
            StateHash: revHash,
            VisibleText: reversedReplica.Rga.GetVisibleText(),
            LiveSpatialCount: reversedReplica.Spatial.GetLiveElements().Count,
            MatchesCanonical: reverseOk));

        // 3. Idempotent duplicate replay (apply twice)
        var idempReplica = new CrdtReplica("VERIFIER-IDEMP", "Idempotent-Replay");
        var firstPass = idempReplica.ApplyBatch(operations);
        var secondPass = idempReplica.ApplyBatch(operations);
        var idempHash = idempReplica.ComputeCanonicalStateDigest();
        var idempOk = secondPass == 0 && idempHash == canonicalHash;
        entries.Add(new PermutationProofEntry(
            OrderLabel: "DOUBLE-REPLAY (A ⊔ A)",
            OperationsApplied: firstPass + secondPass,
            StateHash: idempHash,
            VisibleText: idempReplica.Rga.GetVisibleText(),
            LiveSpatialCount: idempReplica.Spatial.GetLiveElements().Count,
            MatchesCanonical: idempOk));

        var allSixOk = entries.Take(6).All(e => e.MatchesCanonical);

        return new SecVerificationResult(
            AllPermutationsConverged: allSixOk,
            IdempotenceVerified: idempOk,
            ReverseOrderVerified: reverseOk,
            CanonicalStateHash: canonicalHash ?? string.Empty,
            CanonicalVisibleText: canonicalText,
            TotalOperationsVerified: operations.Count,
            Permutations: entries);
    }
}
