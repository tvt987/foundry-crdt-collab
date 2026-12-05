# Foundry CRDT Collab (Wave 11 AAA)

[![CI and Deploy](https://github.com/tvt987/foundry-crdt-collab/actions/workflows/ci-and-deploy.yml/badge.svg)](https://github.com/tvt987/foundry-crdt-collab/actions/workflows/ci-and-deploy.yml)
[![Live Workbench](https://img.shields.io/badge/Live_Demo-GitHub_Pages-059669?style=flat-square)](https://tvt987.github.io/foundry-crdt-collab/)
[![.NET 10](https://img.shields.io/badge/.NET-10.0-3730A3?style=flat-square)](services/crdt-relay-dotnet/FoundryCrdt.sln)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7_Deterministic_Twin-1C1917?style=flat-square)](web/foundry-workbench/src/engines/crdtEngine.ts)
[![Tests](https://img.shields.io/badge/CI_Tests-184_Passing_(78_.NET_+_106_Vitest)-059669?style=flat-square)](#quickstart)

**Local-First Multiplayer CRDT (`YATA/RGA / LWW-Element-Set / Kleppmann Cycle-Free Move-Tree`) & Offline Split-Brain Convergence Studio** featuring deterministic `.NET 10` backend parity verified against shared `tests/golden_vectors.json`, byte-identical FIPS 180-4 SHA-256 digests, persistent Three.js 3D **3-Lane Optical-Glass Chronology Loom** (`ClinicalDaylightPMREM` & `ObsidianLabPMREM`, `5` custom GLSL shaders, `26+` procedural PBR textures, cutaway Lamport/Vector-Clock Tombstone Chamber), Strict OWASP CSP (`0` external CDN), Merkle-Clock Delta-State Anti-Entropy Benchmarking, Chaotic WAN Convergence Simulation, Bilingual `EN / VI` support, and A4 Convergence Proof PDF export.

**Live Interactive Workbench:** [https://tvt987.github.io/foundry-crdt-collab/](https://tvt987.github.io/foundry-crdt-collab/)

---

## Architecture Overview (v3.0)

```text
+---------------------------------------------------------------------------------+
|                   FOUNDRY CRDT COLLAB V3.0 // MONOREPO ARCHITECTURE             |
+---------------------------------------------------------------------------------+
|                                                                                 |
|  [web/foundry-workbench] (React 18 + Lazy Three.js + Strict OWASP CSP + EN/VI)  |
|   |-- Tab 01: 3D Causal Vector-Clock DAG (Lazy) & Split-Brain Arena             |
|   |-- Tab 02: RGA Character-Cell Tombstone Inspector & Causal Tombstone GC      |
|   |-- Tab 03: 6-Permutation SEC Proof Verifier & Binary/JSON Delta Export       |
|   |-- Tab 04: Merkle-Clock Delta Anti-Entropy Benchmark (100 -> 50K ops),       |
|   |           Chaotic Fuzzy WAN Simulator & SHA-256 Audit Certificate Exporter  |
|   |-- Tab 05: Kleppmann Cycle-Free Move-Tree CRDT SVG Visualizer (A->B vs B->A  |
|   |           & 3-Way Ring Races + Causal Undo/Redo Log-Replay Trace)           |
|   '-- src/engines/{crdt,deltaAntiEntropy,moveTree}Engine.ts <== Exact Parity => |
|                                                                                 |
|  [services/crdt-relay-dotnet] (.NET 10 Minimal API + Core CRDT Library)         |
|   |-- Clocks:  HlcTimestamp, LamportId, VectorClock (Join-Semilattice)          |
|   |-- Crdt:    RgaSequence, LwwSpatialSet, MoveTreeCrdtEngine (Kleppmann 2022)  |
|   |-- Cluster: SplitBrainCluster, SecProofVerifier (8-Way),                     |
|   |            DeltaAntiEntropyEngine (Merkle-16 + Bandwidth + Chaos WAN)       |
|   '-- API:     /health, /simulate-partition, /merge-ops, /gc-tombstones,        |
|                /verify-sec, /delta-benchmark, /tree-move (OpenAPI 3.1.0 v3.0.0) |
+---------------------------------------------------------------------------------+
```

## Mathematical Guarantees (SEC, Delta Anti-Entropy & Acyclic Move-Tree)

Every replicated structure in both `FoundryCrdt.Core` (.NET 10) and `web/foundry-workbench/src/engines` (TypeScript) guarantees:

- **Commutativity, Associativity & Idempotence**: Verified across all $3! = 6$ replica batch permutations (`SGN`, `TYO`, `SFO`), complete reverse-chronological op streams, and duplicate replays ($A \sqcup A = A$).
- **Kleppmann Cycle-Free Move-Tree CRDT (IEEE TPDS 2022)**: Resolves concurrent hierarchy races (`Saigon` moves `A -> B` while `Tokyo` moves `B -> A`, plus 3-way rings `A -> B / B -> C / C -> A`) via causal undo/redo log-replay in total Lamport order. Cycle-inducing moves flip deterministically to `CYCLE_PREVENTED` no-ops, preserving a 100% acyclic tree invariant and exact cross-runtime SHA-256 digest (`d7201dbdc283eadfec662de89ed2965785a76d6c26c36c5795dd813c7cd470d7`).
- **Merkle-Clock Delta-State Anti-Entropy**: Fixed-width 16-bucket FNV-1a/SHA-256 Merkle digests (`FOUNDRY_MERKLE_V2`) + Vector Clock watermarks achieve **$85\%$–$98.7\%$ wire-byte reduction** across `100 -> 50,000` ops and `1% -> 30%` offline churn.
- **Chaotic Lossy WAN Resilience**: Deterministic seeded Mulberry32 adversarial delivery (reordering + $3\times$–$4\times$ duplication + $25\%$–$50\%$ dropped frames) recovers via iterative Merkle-Clock anti-entropy rounds to **100% identical SHA-256 across `SGN / TYO / SFO`**.
- **Safe Causal Tombstone GC**: Prunes tombstones below $\text{Stable}[k] = \min_r \text{VC}_r[k]$ while retaining structural ordering bridges at branch points, keeping `SHA256(beforeGC) == SHA256(afterGC)`.
- **Cross-Runtime Digest Parity**: Both `.NET 10` (`58` xUnit tests) and `Vitest` (`54` tests) pin byte-identical FIPS 180-4 SHA-256 vectors for both RGA+LWW (`e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a`) and Move-Tree (`d7201dbdc283eadfec662de89ed2965785a76d6c26c36c5795dd813c7cd470d7`).

## REST API Surface (`.NET 10` Minimal API — OpenAPI `3.0.0`)

Full OpenAPI 3.1.0 contract: [openapi/openapi.yaml](openapi/openapi.yaml)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health and v3.0 CRDT engine metadata |
| `POST` | `/api/v1/crdt/simulate-partition` | Sever `SGN/TYO/SFO`, inject conflicting concurrent edits, optionally heal & prove `hash(SGN)==hash(TYO)==hash(SFO)` |
| `POST` | `/api/v1/crdt/merge-ops` | Idempotently apply a batch of CRDT operations with deduplication counters |
| `POST` | `/api/v1/crdt/gc-tombstones` | Execute safe causal stability tombstone GC and prove SHA-256 state hash invariance |
| `POST` | `/api/v1/crdt/verify-sec` | Execute 8-way Strong Eventual Consistency proof (6 permutations + reverse + double-replay) |
| `POST` | `/api/v1/crdt/delta-benchmark` | Benchmark Naive Full-State vs Merkle-Clock Delta-State wire bytes (`100 -> 50,000` ops) + chaotic WAN proof |
| `POST` | `/api/v1/crdt/tree-move` | Execute Kleppmann Cycle-Free Move-Tree race (`cycle-race` / `three-way-ring` / custom ops) + 8-way acyclic convergence proof |

## Quickstart

### Run `.NET 10` Backend & xUnit Suite (58 Tests, Warnings as Errors)

```bash
cd services/crdt-relay-dotnet
dotnet test FoundryCrdt.sln -c Release
dotnet run --project src/FoundryCrdt.Api/FoundryCrdt.Api.csproj
```

### Run Frontend Workbench & Vitest Suite (54 Tests)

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
- [docs/ADR-002-Delta-State-Anti-Entropy-And-Wire-Compression.md](docs/ADR-002-Delta-State-Anti-Entropy-And-Wire-Compression.md) — Merkle-Clock 16-bucket digest handshakes, Vector-Clock delta extraction (`85%–98.7%` reduction), chaotic WAN repair, and SHA-256 sealed Convergence Audit Certificates.
- [docs/ADR-003-Kleppmann-CycleFree-MoveTree-CRDT.md](docs/ADR-003-Kleppmann-CycleFree-MoveTree-CRDT.md) — Kleppmann cycle-free Move-Tree CRDT with causal undo/redo log-replay, ancestor cycle guards, cross-runtime SHA-256 tree parity, lazy code-splitting, and strict OWASP CSP hardening.

## Author

**Truong Van Tinh** — Principal Full-Stack Systems Architect  
GitHub: [github.com/tvt987](https://github.com/tvt987)
