# ADR-003: Kleppmann Cycle-Free Move-Tree CRDT with Causal Undo/Redo Log-Replay

- **Status**: Accepted
- **Date**: 2026-12-04
- **Author**: Truong Van Tinh (Principal Systems Architect)
- **Extends**: [ADR-001](ADR-001-Local-First-RGA-And-HLC-Convergence.md), [ADR-002](ADR-002-Delta-State-Anti-Entropy-And-Wire-Compression.md)
- **Scope**: `FoundryCrdt.Core.Crdt.MoveTreeCrdtEngine` (.NET 10), `POST /api/v1/crdt/tree-move`, and `moveTreeEngine.ts` (TypeScript Twin)

## 1. Context

Collaborative architectural canvases, IDE file explorers, and multiplayer hierarchical documents require a **Move** primitive (`move(childId, newParentId, label)`) that reparents entire subtrees while offline. Naive LWW-Register parent pointers fail catastrophically under concurrent split-brain edits:

1. Suppose the shared baseline tree has `ROOT -> [NODE-A, NODE-B]`.
2. While partitioned:
   - **Saigon (`SGN`)** moves `NODE-A` under `NODE-B` (`10@SGN: A -> B`).
   - **Tokyo (`TYO`)** concurrently moves `NODE-B` under `NODE-A` (`10@TYO: B -> A`).
3. Merging naive LWW parent registers yields `parent(A) = B` and `parent(B) = A` — creating a **disconnected cycle** (`A <-> B`) completely detached from `ROOT`! Even worse, 3-way races (`A -> B`, `B -> C`, `C -> A`) construct arbitrary multi-hop transitive cycles.

## 2. Decision

We adopt **Martin Kleppmann, Dominic P. Mulligan, Victor B. F. Gomes, and Alastair R. Beresford's Cycle-Free Move-Tree CRDT** (*IEEE Transactions on Parallel and Distributed Systems*, 2022) with exact cross-runtime parity between `.NET 10` (`MoveTreeCrdtEngine.cs`) and `TypeScript` (`moveTreeEngine.ts`):

### 2.1 Total Causal Timestamp Order & Ancestor Cycle Guard
- Every move operation carries a globally unique Lamport timestamp `(lamport, replicaId)` totally ordered ascending by `lamport` with ordinal `replicaId` tie-breaking.
- Forward application (`do_op`) checks:
  1. `childId == "ROOT"` -> rejected as `IMMUTABLE_ROOT` no-op.
  2. `childId == parentId` -> rejected as `SELF_PARENT` no-op.
  3. **`isAncestor(childId, parentId)`**: walks upward from `parentId` to `ROOT`. If `childId` appears along the ancestor chain, applying the move would close a cycle; therefore the move is recorded as **`Applied = false, SkipReason = "CYCLE_PREVENTED"`** (safe no-op).

### 2.2 Causal Undo / Redo Log-Replay on Out-of-Order Arrival
- Each replica maintains a timestamp-sorted `Log` of `MoveTreeLogEntry(op, oldParentId, oldLabel, applied, skipReason)`.
- When a move `op` arrives out-of-order with a timestamp strictly earlier than existing log tail entries:
  1. **Undo**: Rewind every tail entry `e` with `e.timestamp > op.timestamp`, restoring `e.oldParentId` / `e.oldLabel`.
  2. **Do**: Execute `do_op(op)` at its canonical causal position.
  3. **Redo**: Re-execute all rewound operations in ascending timestamp order via `do_op`. Any previously applied move that now introduces a cycle deterministically flips to a `CYCLE_PREVENTED` no-op!
- Because the final tree is a pure function of the totally-ordered set of operations, **Commutativity, Associativity, Idempotence, and the Acyclic Tree Invariant** hold unconditionally across all $3! = 6$ replica permutations, reverse-chronological streams, and duplicate replays.

### 2.3 Cross-Runtime Canonical Tree Digest (`FOUNDRY_MOVETREE_V3`)
- Both `.NET 10` (`MoveTreeCrdtTests`) and `Vitest` (`moveTreeEngine.test.ts`) serialize the live parent map sorted ordinally by `nodeId`:
  ```text
  FOUNDRY_MOVETREE_V3
  NODES:<nodeId>|<parentId>|<utf8Hex(label)>;...
  ```
- Both test suites pin the exact identical 64-character FIPS 180-4 SHA-256 digest (`d7201dbdc283eadfec662de89ed2965785a76d6c26c36c5795dd813c7cd470d7`) for the canonical `A->B vs B->A` race vector.

### 2.4 Frontend Security & Code-Splitting Hardening (v3.0)
- `CausalDag3D` (Three.js ~480 kB) and all 4 secondary workbench tabs (`RgaSpatialInspector`, `SecProofWorkbench`, `DeltaAntiEntropyWorkbench`, `MoveTreeWorkbench`) are loaded on demand via `React.lazy` + `Suspense` with blueprint skeleton fallbacks.
- `index.html` enforces a strict OWASP `<meta http-equiv="Content-Security-Policy">` prohibiting `unsafe-eval`, prohibiting inline script execution (`script-src 'self'`), and locking `object-src 'none'`.

## 3. Consequences

### Positive
- Eliminates cyclic/orphaned subtrees mathematically across arbitrary concurrent multi-region moves (2-way `A->B vs B->A` and 3-way transitive rings `A->B / B->C / C->A`).
- Exposed both via `.NET 10` Minimal API (`POST /api/v1/crdt/tree-move`) and interactive Tab 05 SVG Hierarchy Visualizer with live undo/redo trace inspection.
- Initial synchronous JS entry payload shrinks dramatically through lazy Three.js and lazy tab chunking.

### Trade-offs & Mitigations
- **Worst-Case Out-of-Order Replay Cost**: Delivering $N$ operations in strictly reversed timestamp order triggers $O(N^2)$ undo/redo steps. In practice WAN gossip delivers operations near-causally, bounding rewound tail length to the concurrent partition window, and log compaction below the Global Causal Stability Horizon bounds log memory cleanly.
