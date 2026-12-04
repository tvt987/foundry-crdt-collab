# Foundry CRDT Collab (v2.0)

[![CI and Deploy](https://github.com/tvt987/foundry-crdt-collab/actions/workflows/ci-and-deploy.yml/badge.svg)](https://github.com/tvt987/foundry-crdt-collab/actions/workflows/ci-and-deploy.yml)
[![Live Workbench](https://img.shields.io/badge/Live_Demo-GitHub_Pages-059669?style=flat-square)](https://tvt987.github.io/foundry-crdt-collab/)
[![.NET 10](https://img.shields.io/badge/.NET-10.0-3730A3?style=flat-square)](services/crdt-relay-dotnet/FoundryCrdt.sln)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7_Deterministic_Twin-1C1917?style=flat-square)](web/foundry-workbench/src/engines/crdtEngine.ts)
[![Tests](https://img.shields.io/badge/CI_Tests-80_Passing_(42_.NET_+_38_Vitest)-059669?style=flat-square)](#quickstart)

**Local-First Multiplayer CRDT (`RGA / LWW-Element-Set`) & Offline Split-Brain Convergence Engine** featuring deterministic `.NET 10` backend parity, an exact TypeScript browser twin with byte-identical FIPS 180-4 SHA-256 canonical digests, an interactive Three.js 3D Causal Vector-Clock DAG, Merkle-Clock Delta-State Anti-Entropy Bandwidth Benchmarking, Chaotic WAN Convergence Simulation, Bilingual `EN / VI` support, and SHA-256 sealed JSON Convergence Audit Certificates.

**Live Interactive Workbench:** [https://tvt987.github.io/foundry-crdt-collab/](https://tvt987.github.io/foundry-crdt-collab/)

---

## Architecture Overview (v2.0)

```text
+---------------------------------------------------------------------------------+
|                   FOUNDRY CRDT COLLAB V2.0 // MONOREPO ARCHITECTURE             |
+---------------------------------------------------------------------------------+
|                                                                                 |
|  [web/foundry-workbench] (React 18 + Three.js + TypeScript Twin + EN/VI i18n)   |
|   |-- Tab 01: 3D Causal Vector-Clock DAG & Split-Brain Arena (SGN / TYO / SFO)  |
|   |-- Tab 02: RGA Character-Cell Tombstone Inspector & Causal Tombstone GC      |
|   |-- Tab 03: 6-Permutation SEC Proof Verifier & Binary/JSON Delta Export       |
|   |-- Tab 04: Delta-State Anti-Entropy Bandwidth Benchmark (100 -> 50K ops),    |
|   |           Chaotic Fuzzy WAN Simulator (Reorder + 3x Dup + Drop), &          |
|   |           1-Click SHA-256 Sealed JSON Convergence Audit Certificate         |
|   '-- src/engines/{crdtEngine,deltaAntiEntropyEngine}.ts <== Exact Parity ==>   |
|                                                                                 |
|  [services/crdt-relay-dotnet] (.NET 10 Minimal API + Core CRDT Library)         |
|   |-- Clocks:  HlcTimestamp, LamportId, VectorClock (Join-Semilattice)          |
|   |-- Crdt:    RgaSequence (Causal Tree + Safe Tombstone GC), LwwSpatialSet     |
|   |-- Cluster: SplitBrainCluster, SecProofVerifier (8-Way),                     |
|   |            DeltaAntiEntropyEngine (Merkle-16 + Bandwidth + Chaos WAN)       |
|   '-- API:     /health, /simulate-partition, /merge-ops, /gc-tombstones,        |
|                /verify-sec, /delta-benchmark (OpenAPI 3.1.0 v2.0.0)             |
+---------------------------------------------------------------------------------+
```

## Mathematical Guarantees (Strong Eventual Consistency & Delta Anti-Entropy)

Every replicated structure in both `FoundryCrdt.Core` (.NET 10) and `crdtEngine.ts` / `deltaAntiEntropyEngine.ts` (TypeScript) forms a **Join-Semilattice** satisfying:

- **Commutativity**: $A \sqcup B = B \sqcup A$ — verified across all $3! = 6$ replica batch delivery permutations (`SGN`, `TYO`, `SFO`) plus complete reverse-chronological op streams.
- **Associativity**: $(A \sqcup B) \sqcup C = A \sqcup (B \sqcup C)$ — gossip merges across arbitrary pairwise topologies lock onto identical state.
- **Idempotence**: $A \sqcup A = A$ — duplicate retransmission (tested up to $4\times$ adversarial duplication) produces zero newly applied operations and invariant SHA-256 digest.
- **Merkle-Clock Delta-State Anti-Entropy**: Fixed-width 16-bucket FNV-1a/SHA-256 Merkle digests (`FOUNDRY_MERKLE_V2`) paired with Vector Clock watermarks achieve **$85\%$–$98.7\%$ wire-byte reduction** across `100 -> 50,000` operations and `1% -> 30%` offline churn compared to Naive Full-State Snapshot Sync.
- **Chaotic Lossy WAN Resilience**: Deterministic seeded Mulberry32 adversarial delivery (reordering + $3\times$ duplication + $25\%$–$50\%$ dropped frames) recovers via iterative Merkle-Clock anti-entropy rounds to **100% identical SHA-256 across `SGN / TYO / SFO`**.
- **Safe Causal Tombstone GC**: Prunes tombstones below $\text{Stable}[k] = \min_r \text{VC}_r[k]$ while retaining structural ordering bridges at concurrent branch points, guaranteeing `SHA256(beforeGC) == SHA256(afterGC)`.
- **Cross-Runtime Digest Parity**: Both `.NET 10` (`FoundryCrdt.Tests`) and `Vitest` pin the identical 64-character SHA-256 canonical digest (`e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a`) on the shared parity vector, including under extreme chaotic delivery.

## REST API Surface (`.NET 10` Minimal API — OpenAPI `2.0.0`)

Full OpenAPI 3.1.0 contract: [openapi/openapi.yaml](openapi/openapi.yaml)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health and v2.0 CRDT engine metadata |
| `POST` | `/api/v1/crdt/simulate-partition` | Sever `SGN/TYO/SFO`, inject conflicting concurrent edits, optionally heal & prove `hash(SGN)==hash(TYO)==hash(SFO)` |
| `POST` | `/api/v1/crdt/merge-ops` | Idempotently apply a batch of CRDT operations with deduplication counters |
| `POST` | `/api/v1/crdt/gc-tombstones` | Execute safe causal stability tombstone GC and prove SHA-256 state hash invariance |
| `POST` | `/api/v1/crdt/verify-sec` | Execute 8-way Strong Eventual Consistency proof (6 permutations + reverse + double-replay) |
| `POST` | `/api/v1/crdt/delta-benchmark` | Benchmark Naive Full-State vs Merkle-Clock Delta-State wire bytes (`100 -> 50,000` ops) + chaotic WAN convergence proof |

## Quickstart

### Run `.NET 10` Backend & xUnit Suite (42 Tests, Warnings as Errors)

```bash
cd services/crdt-relay-dotnet
dotnet test FoundryCrdt.sln -c Release
dotnet run --project src/FoundryCrdt.Api/FoundryCrdt.Api.csproj
```

### Run Frontend Workbench & Vitest Suite (38 Tests)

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

## Architecture Decision Records

- [docs/ADR-001-Local-First-RGA-And-HLC-Convergence.md](docs/ADR-001-Local-First-RGA-And-HLC-Convergence.md) — RGA causal-tree linearization, structural bridge retention during tombstone GC, field-level LWW-Register spatial merges, and cross-runtime canonical hashing.
- [docs/ADR-002-Delta-State-Anti-Entropy-And-Wire-Compression.md](docs/ADR-002-Delta-State-Anti-Entropy-And-Wire-Compression.md) — Merkle-Clock 16-bucket digest handshakes, Vector-Clock delta extraction vs naive full-state snapshot sync, wire framing compression (`85%–98.7%` reduction), adversarial chaotic WAN repair, and SHA-256 sealed Convergence Audit Certificates.

## Author

**Truong Van Tinh** — Principal Full-Stack Systems Architect  
GitHub: [github.com/tvt987](https://github.com/tvt987)
