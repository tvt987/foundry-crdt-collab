# ADR-001: Local-First RGA Sequence CRDT, LWW-Element-Set Spatial Canvas, and HLC Convergence

- **Status**: Accepted
- **Date**: 2026-12-04
- **Author**: Truong Van Tinh (Principal Systems Architect)
- **Scope**: `FoundryCrdt.Core` (.NET 10) and `foundry-workbench` TypeScript Engine Twin

## 1. Context

Multiplayer collaborative editors and architectural diagramming tools routinely suffer from two failure modes when implemented with server-authoritative Operational Transformation (OT):

1. **Centralized Coordination Bottleneck**: OT requires a single total-ordering authority to transform concurrent edits against a canonical server revision. Multi-region edge replicas (`Saigon-Edge`, `Tokyo-Studio`, `SanFrancisco-HQ`) incur cross-Pacific RTT penalties on every mutation and cannot operate safely during prolonged offline partitions.
2. **State Divergence Under Reordering & Retries**: Real WAN gossip links drop, duplicate, and reorder frames. Any state machine lacking mathematical **Commutativity** ($A \sqcup B = B \sqcup A$), **Associativity** ($(A \sqcup B) \sqcup C = A \sqcup (B \sqcup C)$), and **Idempotence** ($A \sqcup A = A$) silently drifts into split-brain corruption.

## 2. Decision

We adopt a pure **Strong Eventual Consistency (SEC)** local-first architecture combining three orthogonal CRDT structures backed by deterministic Hybrid Logical Clocks (HLC) and Vector Clocks:

### 2.1 Hybrid Logical Clocks (HLC) & Vector Clocks
- **HLC** `(physicalMs, logical, replicaId)` follows Kulkarni et al. (2014): monotonic under negative wall-clock skew, bounded drift near physical time, and strictly totally ordered via ordinal `replicaId` tie-breaking.
- **Vector Clocks** track per-replica causal watermarks (`VC[k]`), enabling exact happens-before detection, concurrency diagnostics, and computation of the **Global Causal Stability Vector** $\text{Stable}[k] = \min_{r \in R} \text{VC}_r[k]$.

### 2.2 Pure Join-Semilattice RGA Causal Tree
- Rather than mutating an in-place linked list (which breaks under out-of-causal-order op arrival), RGA state is represented as a join-semilattice pair `(NodesMap, DeletesMap)`:
  - Each character node carries an immutable `LamportId = (lamport, replicaId)` and `originLeftId`.
  - Deletes arriving *before* their corresponding inserts are recorded in `DeletesMap` and immediately materialize as tombstones once the insert arrives.
  - Linearization groups nodes by `originLeftId`, sorts siblings **descending** by `LamportId`, and performs deterministic pre-order DFS traversal. This guarantees both **zero character interleaving** for concurrent multi-character word edits at identical indices and **100% order-independent convergence** across all $3! = 6$ replica permutations and reversed op streams.

### 2.3 Safe Causal-Stability Tombstone Garbage Collection
- Tombstones accumulate memory over long editing sessions. Pruning tombstones naively breaks ordering invariants when a deleted node acts as a causal anchor between competing siblings.
- Our GC algorithm prunes tombstones below $\text{Stable}[\text{deleteReplica}]$ iteratively bottom-up iff:
  1. The node is a **causal leaf** (0 children), OR
  2. The node is the **sole child** of its parent (re-parenting its children to its `originLeftId` preserves exact pre-order DFS linearization).
- Nodes with both competing siblings AND live descendants are retained as **structural ordering bridges**.
- Because the **Canonical State Digest (SHA-256)** hashes strictly the logical converged document state (visible RGA sequence + live element IDs + live LWW spatial registers), GC reclaims memory while keeping `SHA256(before) == SHA256(after)`.

### 2.4 Field-Level LWW-Element-Set for Spatial Blueprint Elements
- Blueprint blocks (`x, y, width, height, label, fill`) use an LWW-Element-Set for membership (`AddSet`, `RemoveSet`) combined with **per-field LWW-Registers**.
- Concurrent offline mutations to disjoint fields of the same element (e.g., Saigon drags `x/y`, Tokyo renames `label`, San Francisco updates `fill`) merge cleanly without lost updates.

### 2.5 Byte-for-Byte Cross-Runtime Determinism (.NET 10 <-> TypeScript)
- Both `FoundryCrdt.Core` (C# / .NET 10) and `src/engines/crdtEngine.ts` (TypeScript + FIPS 180-4 SHA-256) serialize canonical state via an explicit versioned wire format (`FOUNDRY_CRDT_V1`) with UTF-8 hex string encoding and invariant 4-decimal numeric normalization.
- Both test suites pin the exact identical 64-character SHA-256 digest (`e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a`) on the shared parity vector.

## 3. Consequences

### Positive
- Zero central server lock-in; edge replicas apply edits in $<1\text{ ms}$ locally while offline.
- Mathematical SEC convergence proven automatically across 6 batch permutations, reverse-order delivery, and duplicate replay.
- Zero backend cold-start required for interactive browser simulation while retaining full `.NET 10` server relay compatibility.

### Trade-offs & Mitigations
- **Structural Bridge Tombstones**: A small fraction of tombstones sitting at concurrent branch points remain in memory until their subtrees are also deleted. Telemetry explicitly surfaces `StructuralBridgesRetained` alongside reclaimed bytes.
- **LWW Same-Field Conflict Resolution**: When two replicas concurrently edit the *exact same* spatial property (e.g., both rename the same block while partitioned), the higher HLC timestamp wins deterministically. Field-level register granularity minimizes collision surface.
