# 04 // KỸ NĂNG KỸ THUẬT ĐÃ DÙNG — ENGINEERING SKILLS MATRIX

> Bảng tổng hợp các năng lực **Solution Architect & Principal/Senior Full-Stack Systems Engineer** được chứng minh trực tiếp bằng mã nguồn, thuật toán toán học, hệ thống đồ họa 3D thời gian thực và quy trình kiểm thử tự động trong dự án **Foundry CRDT Collab**.

---

## 1. Kiến Trúc Hệ Phân Tán & Thuật Toán CRDT (Distributed Systems & Formal Algorithms)

| Năng lực kỹ thuật / Engineering Skill | Ứng dụng thực tế trong dự án / Concrete Implementation | Tệp nguồn minh chứng / Evidence Files |
| :--- | :--- | :--- |
| **Hybrid Logical Clocks (HLC) & Total Causal Ordering** | Triển khai đồng hồ lai `{ physicalMs, logical, replicaId }` (`tickHlc`, `receiveHlc`, `compareHlc`) xử lý lệch đồng hồ vật lý xác định trên đa khu vực | `src/engines/crdtEngine.ts`, `FoundryCrdt.Core/Clocks/HlcTimestamp.cs` |
| **Vector Clocks & Join-Semilattice Stability** | Cài đặt phép hợp dàn bán thứ tự (`VectorClock.join`), quan hệ nhân quả `happensBefore`, đồng thời `isConcurrentWith` và mốc ổn định toàn cục `min_r(VC_r[k])` | `src/engines/crdtEngine.ts`, `FoundryCrdt.Core/Clocks/VectorClock.cs` |
| **YATA / RGA Sequence CRDT & Safe Tombstone GC** | Thiết kế cây tuyến tính hóa chuỗi ký tự chống đan xen từ đồng thời và cơ chế cắt tỉa bia mộ giữ cầu nối cấu trúc bảo toàn bất biến `SHA256(before) == SHA256(after)` | `src/engines/crdtEngine.ts`, `FoundryCrdt.Core/Crdt/RgaSequence.cs` |
| **Field-Level LWW-Element-Set Spatial CRDT** | Phân rã bản vẽ CAD thành 6 `LwwRegister` độc lập theo từng trường (`x`, `y`, `width`, `height`, `label`, `fill`) cho phép hợp nhất không mất thuộc tính khi sửa song song | `src/engines/crdtEngine.ts`, `FoundryCrdt.Core/Crdt/LwwSpatialSet.cs` |
| **Kleppmann Cycle-Free Move-Tree CRDT (IEEE TPDS 2022)** | Hiện thực nhật ký Undo/Redo nhân quả theo thứ tự Lamport toàn phần và bộ kiểm tra tổ tiên (`CYCLE_PREVENTED`, `SELF_PARENT`, `IMMUTABLE_ROOT`) bảo toàn cây phi chu trình 100% | `src/engines/moveTreeEngine.ts`, `FoundryCrdt.Core/Crdt/MoveTreeCrdtEngine.cs` |
| **Merkle-Clock Delta-State Anti-Entropy & Chaos WAN** | Bắt tay Merkle 16 xô (`FOUNDRY_MERKLE_V2`) giảm 85%–98.7% băng thông, kết hợp mô phỏng WAN hỗn loạn PRNG `Mulberry32` (lặp 4x, rớt 50%, đảo gói) hội tụ 100% | `src/engines/deltaAntiEntropyEngine.ts`, `FoundryCrdt.Core/Cluster/DeltaAntiEntropyEngine.cs` |
| **8-Way SEC Formal Verification & FIPS 180-4 SHA-256** | Kiểm chứng tự động 8 kịch bản (6 hoán vị bản sao + đảo ngược + phát lại kép) cùng hàm băm SHA-256 đồng bộ thuần TypeScript khớp từng byte với `.NET` `SHA256` | `src/engines/sha256.ts`, `FoundryCrdt.Core/Cluster/SecProofVerifier.cs` |

---

## 2. Kiến Trúc Song Sinh Đa Ngôn Ngữ & Backend `.NET 10` (Polyglot Twin & Backend Engineering)

- **Deterministic Cross-Runtime Twin (`.NET 10` <-> `TypeScript 5.7`)**: Thiết kế song song hai hiện thực hoàn chỉnh bằng C# và TypeScript theo cùng đặc tả khung `FOUNDRY_CRDT_V1`, đối chiếu chặt qua tập vector chuẩn `tests/golden_vectors.json` cho cả RGA+LWW (`e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a`) và Move-Tree (`d7201dbdc283eadfec662de89ed2965785a76d6c26c36c5795dd813c7cd470d7`).
- **ASP.NET Core `.NET 10` Minimal API & Contract-First Design**: Xây dựng 7 endpoint REST với `Nullable=enable`, `TreatWarningsAsErrors=true`, `JsonStringEnumConverter`, kiểm tra ràng buộc đầu vào nghiêm ngặt (`ChurnRate`, `ReplicaCount`, `Scenario`) và tài liệu hóa trọn vẹn bằng **OpenAPI 3.1.0 (`openapi/openapi.yaml`)**.
- **Architecture Decision Records (ADRs)**: Ghi nhận có hệ thống các đánh đổi kiến trúc trong `docs/ADR-001`, `docs/ADR-002` và `docs/ADR-003` (RGA/HLC, Delta Anti-Entropy, Kleppmann Move-Tree & OWASP CSP).
- **Containerization**: Cấu hình `docker-compose.yml` phối hợp dịch vụ `foundry-crdt-relay` (có HTTP healthcheck `/health` trên cổng `:8080`) và `foundry-workbench-dev` (`node:22-alpine` trên cổng `:4173`).

---

## 3. Đồ Họa 3D Thời Gian Thực, Toán Học Shader GLSL & Procedural PBR

| Năng lực đồ họa / Graphics & Math Skill | Chi tiết kỹ thuật đã triển khai / Real Implementation Details |
| :--- | :--- |
| **Custom GLSL Vertex & Fragment Shaders (5 Shaders)** | Viết tay 5 bộ shader GLSL thuần (`AirlockGateShockwaveGLSL`, `GossipMergeWaveGLSL` Arch+Disk, `SectionCutawayGLSL`, `CausalLatticeBeamGLSL`, `StudioBackdropCycloramaGLSL`) ứng dụng phản xạ Fresnel, khoảng cách hình học có dấu SDF (`signedBoxDist`), hàm `fwidth()` chống răng cưa lưới, lục giác `hexEdge()` và `#include <tonemapping_fragment>` / `<colorspace_fragment>` |
| **Procedural PBR Texture Synthesis (26 DataTextures)** | Sinh hoàn toàn bằng toán học 7 chồng vật liệu PBR (`map`, `normalMap`, `roughnessMap`, `metalnessMap`) cho đá travertine, 4 hợp kim kim loại chải xước, bàn quang học và đá phiến hầm; kết hợp chuẩn hóa UV không gian thế giới `applyWorldSpaceBoxUvs` |
| **Dual Pre-Baked PMREM IBL Pipeline** | Xây dựng `DualStudioPmremRig` nướng sẵn 2 hộp môi trường `ClinicalDaylightPMREM` và `ObsidianLabPMREM` bằng `THREE.PMREMGenerator`, dirty-check để 0 bao giờ tái tạo IBL trong `rAF` |
| **3D Horological Sculpting, Kinematics & State Machines** | Dựng hình đồng hồ cơ khí Thụy Sĩ bằng `LatheGeometry` (thân con thoi dệt & quả lắc lenticular), `ExtrudeGeometry` (14 bánh răng 12 răng có nan hở trong 1 `InstancedMesh`), `TubeGeometry` trên `QuadraticBezierCurve3` và `TorusGeometry`; thiết kế máy trạng thái thuần chức năng `collabActivityDirector.ts` điều phối cặp con thoi dệt `Replica-A / Replica-B`, cửa chống nổ phân vùng có khớp răng cơ khí, cặp quả lắc `Vector-Clock` lệch pha/đồng pha và ấn chứng `SHA-256` |
| **3D Spatial Interaction, Guided Tour & Procedural Audio** | Triển khai chọn trực tiếp `InstancedMesh` (`instanceId`), trụ Monolith, cặp giàn con thoi và cửa chống nổ bằng `THREE.Raycaster`; hành trình camera 4 điểm dừng C2 quintic smoothstep (`loomGuidedTour.ts`) và bộ tổng hợp âm thanh cơ khí Web Audio 0 tệp ngoài (`loomAudioFoley.ts`) |

---

## 4. Kỹ Thuật Hiệu Năng Frontend & Tối Ưu Khung Hình 60 FPS (Performance Engineering)

- **SwiftShader & Real-GPU Adaptive Runtime (`studioStageRuntime.ts`)**:
  - Phân loại tự động `high-gpu` vs `balanced-swiftshader` qua `WEBGL_debug_renderer_info`.
  - Áp dụng kiến trúc **0 PointLights**, `preserveDrawingBuffer: false`, `shadowMap.autoUpdate = false` + `512px` shadow map + `145ms` pacing + WebGL2 `fenceSync` back-pressure trên SwiftShader để tránh kẹt khung hình và giúp chụp ảnh headless Playwright nhanh dưới 2 giây.
  - Tự động giảm bậc chất lượng (`stepDownHardwareQuality`: tắt auto shadow + giảm `hwDprScale` về `0.85`/`0.72`) khi phát hiện chuỗi khung chậm trên GPU tích hợp, đồng thời nhường khung 220ms khi người dùng cuộn trang (`handleScrollBurst`).
- **Lifecycle & Zero-Leak VRAM Hygiene**:
  - Ngủ tự động khi khuất màn hình (`IntersectionObserver`), khi chuyển tab (`visibilitychange`), và khi mở modal đọc tài liệu (`tvt:pause-bg-webgl` đưa GPU về 0%).
  - Thu hồi 100% tài nguyên WebGL thông qua `DisposableRegistry` + duyệt đồ thị cảnh (`geometry`, `material`, mọi khe texture PBR, `WebGLSync`, `renderer.dispose()`).
- **Zero Per-Frame Garbage Collection**: Cấp phát trước toàn bộ đối tượng `Object3D`, `Vector3`, `Color`, `Spherical`, `QuadraticBezierCurve3` ngoài vòng `rAF`; gom lô toàn bộ vật thể lặp vào `InstancedMesh` và `LineSegments`.
- **Bundle Architecture & Zero-Dependency Utilities**:
  - Phân tách chunk chủ động trong `vite.config.ts` (`react-vendor`, `three-vendor`, `stage-3d`, `workbench-deep`, `project-docs`), trì hoãn tải `workbench-deep` đúng `+200ms` (Rule 5) và chỉ tải `project-docs` khi người dùng bấm mở.
  - Viết trực tiếp trình sinh tệp nhị phân `%PDF-1.4` khổ A4 (`convergenceReportPdf.ts`) và trình phân tích/render Markdown AST sang React JSX thuần (`projectDocsCatalog.ts` + `ProjectDocsDrawer.tsx`) hoàn toàn không cần gói npm nặng ngoài.

---

## 5. Bảo Mật, Trải Nghiệm Người Dùng, Kiểm Thử & CI/CD (Security, UX & Quality Rigor)

| Trụ cột / Pillar | Thực hành kỹ thuật đã nghiệm thu / Verified Practices |
| :--- | :--- |
| **OWASP Strict CSP & Zero-XSS** | Khóa `default-src 'self'; script-src 'self'; object-src 'none'` trong `index.html`, 0 CDN bên thứ ba, 0 `dangerouslySetInnerHTML` / `innerHTML` / `eval`, kiểm tra an toàn giao thức URL trong bộ phân tích Markdown |
| **Accessible Bilingual UI/UX** | 100% đồng bộ khóa ngôn ngữ `EN / VI` (kiểm chứng tự động trong test), 0 emoji/dingbat rác trên UI, hỗ trợ bàn phím đầy đủ (`1-5`, `Space`, `R`, `L`, `?`, `Esc`, `Ctrl+Scroll`), `role="dialog"` / `role="tablist"` / `aria-live`, tôn trọng `prefers-reduced-motion`, `0px` tràn ngang trên cả Desktop (`1440x900`) và Mobile (`390x844`) |
| **Multi-Layer Automated Testing** | Kiểm thử toàn diện cả `.NET 10` xUnit (`7` tệp kiểm thử lõi, API, Chaos WAN, Move-Tree và Golden Parity) lẫn `Vitest` (`8` tệp gồm `crdtEngine`, `deltaAntiEntropyEngine`, `moveTreeEngine`, `goldenVectorsParity`, `collabActivityDirector`, `studioMotion`, `wave11GraphicsAndPerf`, và `projectDocs`) |
| **Playwright Visual & DOM QA + CI/CD** | Kiểm chứng trực tiếp bằng trình duyệt thật ở `1440x900` và `390x844` (0 console/page errors, 0 overflow, tương tác mở modal và chuyển đủ 4 tab tài liệu) cùng pipeline GitHub Actions (`ci-and-deploy.yml`) tự động test `.NET 10` + `Node 22` và xuất bản GitHub Pages |
