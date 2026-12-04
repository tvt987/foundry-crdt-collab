# Foundry CRDT Collab

[![CI and Deploy](https://github.com/tvt987/foundry-crdt-collab/actions/workflows/ci-and-deploy.yml/badge.svg)](https://github.com/tvt987/foundry-crdt-collab/actions/workflows/ci-and-deploy.yml)
[![Live Workbench](https://img.shields.io/badge/Live_Demo-GitHub_Pages-059669?style=flat-square)](https://tvt987.github.io/foundry-crdt-collab/)
[![.NET 10](https://img.shields.io/badge/.NET-10.0-3730A3?style=flat-square)](services/crdt-relay-dotnet/FoundryCrdt.sln)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7_Deterministic_Twin-1C1917?style=flat-square)](web/foundry-workbench/src/engines/crdtEngine.ts)

**Local-First Multiplayer CRDT (`RGA / LWW-Element-Set`) & Offline Split-Brain Convergence Engine** featuring deterministic `.NET 10` backend parity, an exact TypeScript browser twin with byte-identical FIPS 180-4 SHA-256 canonical digests, and an interactive Three.js 3D Causal Vector-Clock DAG & 3-Replica Sync Mesh.

**Live Interactive Workbench:** [https://tvt987.github.io/foundry-crdt-collab/](https://tvt987.github.io/foundry-crdt-collab/)

---

## Architecture Overview

```text
+---------------------------------------------------------------------------------+
|                    FOUNDRY CRDT COLLAB // MONOREPO ARCHITECTURE                 |
+---------------------------------------------------------------------------------+
|                                                                                 |
|  [web/foundry-workbench] (React 18 + Three.js + TypeScript Deterministic Twin)  |
|   |-- Tab 01: 3D Causal Vector-Clock DAG & Split-Brain Arena (SGN / TYO / SFO)  |
|   |-- Tab 02: RGA Character-Cell Tombstone Inspector & Causal Tombstone GC      |
|   |-- Tab 03: 6-Permutation SEC Proof Verifier & Binary/JSON Delta Export       |
|   '-- src/engines/crdtEngine.ts  <== Byte-Identical SHA-256 Parity ==>          |
|                                                                                 |
|  [services/crdt-relay-dotnet] (.NET 10 Minimal API + Core CRDT Library)         |
|   |-- Clocks: HlcTimestamp, LamportId, VectorClock (Join-Semilattice)           |
|   |-- Crdt:   RgaSequence (Causal Tree + Safe Tombstone GC), LwwSpatialSet      |
|   |-- Cluster: SplitBrainCluster (SGN, TYO, SFO), SecProofVerifier (8-Way)      |
|   '-- API:    /health, /simulate-partition, /merge-ops, /gc-tombstones,         |
|               /verify-sec (OpenAPI 3.1.0 at openapi/openapi.yaml)               |
+---------------------------------------------------------------------------------+
```

## Mathematical Guarantees (Strong Eventual Consistency)

Every replicated structure in both `FoundryCrdt.Core` (.NET 10) and `crdtEngine.ts` (TypeScript) forms a **Join-Semilattice** satisfying:

- **Commutativity**: $A \sqcup B = B \sqcup A$ — verified across all $3! = 6$ replica batch delivery permutations (`SGN`, `TYO`, `SFO`) plus complete reverse-chronological op streams.
- **Associativity**: $(A \sqcup B) \sqcup C = A \sqcup (B \sqcup C)$ — gossip merges across arbitrary pairwise topologies lock onto identical state.
- **Idempotence**: $A \sqcup A = A$ — duplicate retransmission produces zero newly applied operations and invariant SHA-256 digest.
- **Safe Causal Tombstone GC**: Prunes tombstones below the per-replica Global Causal Stability Vector $\text{Stable}[k] = \min_r \text{VC}_r[k]$ while retaining structural ordering bridges at concurrent branch points, guaranteeing `SHA256(beforeGC) == SHA256(afterGC)`.
- **Cross-Runtime Digest Parity**: Both `.NET 10` (`FoundryCrdt.Tests`) and `Vitest` (`crdtEngine.test.ts`) pin the identical 64-character SHA-256 canonical digest (`e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a`) on the shared parity test vector.

## REST API Surface (`.NET 10` Minimal API)

Full OpenAPI 3.1.0 contract: [openapi/openapi.yaml](openapi/openapi.yaml)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health and CRDT engine metadata |
| `POST` | `/api/v1/crdt/simulate-partition` | Sever `SGN/TYO/SFO`, inject conflicting concurrent edits, optionally heal & prove `hash(SGN)==hash(TYO)==hash(SFO)` |
| `POST` | `/api/v1/crdt/merge-ops` | Idempotently apply a batch of CRDT operations with deduplication counters |
| `POST` | `/api/v1/crdt/gc-tombstones` | Execute safe causal stability tombstone GC and prove SHA-256 state hash invariance |
| `POST` | `/api/v1/crdt/verify-sec` | Execute 8-way Strong Eventual Consistency proof (6 permutations + reverse + double-replay) |

## Quickstart

### Run `.NET 10` Backend & xUnit Suite (26 Tests, Warnings as Errors)

```bash
cd services/crdt-relay-dotnet
dotnet test FoundryCrdt.sln -c Release
dotnet run --project src/FoundryCrdt.Api/FoundryCrdt.Api.csproj
```

### Run Frontend Workbench & Vitest Suite (24 Tests)

```bash
cd web/foundry-workbench
npm ci
npm test
npm run build
npm run dev
```

### Docker Compose

```bash
docker compose up --build
```

## Architecture Decision Record

See [docs/ADR-001-Local-First-RGA-And-HLC-Convergence.md](docs/ADR-001-Local-First-RGA-And-HLC-Convergence.md) for detailed trade-off analysis covering RGA causal-tree linearization, structural bridge retention during tombstone garbage collection, field-level LWW-Register spatial merges, and cross-runtime canonical hashing.

## Author

**Truong Van Tinh** — Principal Full-Stack Systems Architect  
GitHub: [github.com/tvt987](https://github.com/tvt987)
