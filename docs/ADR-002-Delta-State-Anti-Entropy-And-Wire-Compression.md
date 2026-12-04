# ADR-002: Delta-State Causal Anti-Entropy, Merkle-Clock Bucketing, and Wire Compression

- **Status**: Accepted
- **Date**: 2026-12-04
- **Author**: Truong Van Tinh (Principal Systems Architect)
- **Supersedes / Extends**: [ADR-001](ADR-001-Local-First-RGA-And-HLC-Convergence.md)
- **Scope**: `FoundryCrdt.Core.Cluster.DeltaAntiEntropyEngine` (.NET 10), `POST /api/v1/crdt/delta-benchmark`, and `deltaAntiEntropyEngine.ts` (TypeScript Twin)

## 1. Context

ADR-001 established Strong Eventual Consistency (SEC) across multi-region replicas (`SGN`, `TYO`, `SFO`) via pure join-semilattice RGA Causal Trees, field-level LWW-Element-Set spatial maps, HLC/Vector Clocks, and Safe Causal Tombstone GC.

However, shipping complete state-based CRDT snapshots (`Naive Full-State Sync`) across WAN links incurs $O(N)$ wire traffic per sync round, where $N$ is the entire historical document size (live RGA nodes + structural tombstones + spatial registers). On a collaborative specification document holding $N = 50{,}000$ operations, a single peer-to-peer sync round transfers over $10.2\text{ MB}$ — even when only $1\%$–$5\%$ of the document mutated while offline. Across a 3-replica full mesh ($6$ directed links), naive full-state sync consumes $>61\text{ MB}$ per reconciliation wave.

Additionally, real WAN links routinely drop, duplicate, and reorder frames. Production anti-entropy protocols must prove convergence under adversarial delivery while minimizing retransmission overhead.

## 2. Decision

We introduce a deterministic **Merkle-Clock Delta-State Anti-Entropy** layer implemented with exact mathematical parity in both `.NET 10` (`FoundryCrdt.Core`) and `TypeScript` (`foundry-workbench`):

### 2.1 Fixed-Width Merkle-Clock Bucket Digest (`FOUNDRY_MERKLE_V2`)
- Every replica hashes its applied operation IDs (`OpId`) into $B = 16$ deterministic buckets via **FNV-1a 32-bit** (`hash(opId) mod B`).
- Within each bucket, `OpId`s are sorted ordinally and hashed with **FIPS 180-4 SHA-256**. The root digest hashes all $B$ bucket hashes under prefix `FOUNDRY_MERKLE_V2`.
- Handshake metadata cost is strictly $O(R + B)$ (`64B header + 24B * R vector clock + 16B * B truncated bucket hashes = 392 bytes` for $R=3, B=16$), completely independent of total document size $N$.
- Converged peers detect equality in a single round-trip (`RootHash_A == RootHash_B`) with **0 operation bytes transmitted**.

### 2.2 Vector-Clock Frontier & Causal Delta Extraction
- When `RootHash_A != RootHash_B`, `FindDivergentBuckets` pinpoints the exact divergent bucket subset, and `ExtractCausalDelta` filters source operations exceeding the remote replica's Vector Clock watermark (`op.Lamport > remoteVC[op.ReplicaId]`) or absent from `remoteKnownOpIds`.
- Operations are serialized in compact binary delta frames (`54 bytes/op` average vs `214 bytes/op` naive full-state record, or `142 bytes/op` raw JSON delta).
- Across $N \in [100, 50{,}000]$ operations and offline churn $c \in [1\%, 30\%]$:
  - At $5\%$ churn ($N = 50{,}000$), wire transfer drops from **$10.20\text{ MB}$ to $132.2\text{ KB}$** (**$98.73\%$ reduction**).
  - Across $1\%$–$15\%$ typical offline churn, compact delta anti-entropy consistently delivers **$85\%$–$98.7\%$ wire-byte reduction**.

### 2.3 Adversarial WAN Convergence Proof & Anti-Entropy Repair Loop
- To verify resilience beyond benign FIFO delivery, `SimulateChaoticDelivery` drives a deterministic **Mulberry32** 32-bit PRNG (bit-identical in C# `uint` and TypeScript `Math.imul(...) >>> 0`) across `SGN`, `TYO`, and `SFO`:
  - Duplicates every frame $D \in [1, 6]$ times (default $3\times$),
  - Reorders frames via Fisher-Yates shuffle gated by `reorderIntensity`,
  - Stochastically drops frames at `dropRate` (up to $50\%+$ loss),
  - Runs iterative **Merkle-Clock Anti-Entropy Repair Rounds** transferring only missing causal deltas until all divergent buckets close.
- Because `CrdtReplica.ApplyOperation` is strictly commutative, associative, and idempotent, all duplicate frames are rejected with zero side effects and all 3 replicas lock to the exact identical canonical SHA-256 digest (including the shared `.NET 10 <-> TypeScript` parity vector `e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a`).

### 2.4 SHA-256 Sealed Convergence Audit Certificate (`v2`)
- The workbench exports a self-verifying JSON audit artifact (`foundry.crdt.convergence-audit-certificate.v2`) sealing live replica hashes, 8-way SEC proof status, bandwidth benchmark curve, and chaotic WAN trace under a deterministic `certificateSealSha256`.

## 3. Consequences

### Positive
- Reduces WAN synchronization bandwidth by **$85\%$–$98.7\%$** at enterprise document scale (`10K–50K` ops) with constant-size (`392 B`) Merkle-Clock handshake overhead.
- Proves deterministic convergence under lossy, reordered, and duplicated WAN delivery via automated `.NET 10` xUnit and Vitest suites plus REST API endpoint `POST /api/v1/crdt/delta-benchmark`.
- Produces auditable JSON convergence certificates suitable for compliance pipelines and distributed systems post-mortems.

### Trade-offs & Mitigations
- **Bucket Collision Granularity**: With $B = 16$ buckets, a single missing op flags 1/16th of the hash ring during bucket inspection. Pairing Merkle buckets with the exact Vector-Clock frontier ensures only strictly missing operations are transmitted over the wire.
- **Repair Round Latency Under Extreme Loss**: At $50\%$ packet loss, anti-entropy requires multiple gossip rounds to close remaining gaps. Telemetry surfaces exact `antiEntropyRepairRounds` and `divergentMerkleBucketsRepaired` per replica.
