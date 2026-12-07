# 03 // CÔNG NGHỆ BÊN TRONG — TECH STACK & ARCHITECTURE

> Tài liệu mổ xẻ kiến trúc kỹ thuật của **Foundry CRDT Collab (v3.0)** dựa trực tiếp trên mã nguồn thực tế: phiên bản thư viện từ `package.json` và `.csproj`, cấu trúc monorepo bản song sinh xác định `.NET 10` + `TypeScript`, các bộ máy thuật toán CRDT, đường ống đồ họa Three.js + 5 shader GLSL + 26 texture PBR, chiến lược chống giật lag 60 FPS / SwiftShader và hàng rào bảo mật OWASP Strict CSP.

---

## 1. Ngăn Xếp Công Nghệ Chính Xác (Verified Tech Stack)

### 1.1. Frontend Workbench (`web/foundry-workbench/package.json`)
| Thành phần / Package | Phiên bản / Version | Vai trò kiến trúc / Architectural Role |
| :--- | :--- | :--- |
| **`react` & `react-dom`** | `^18.3.1` | Giao diện phản ứng, `React.lazy` + `Suspense`, `createPortal` cho Docs Reader |
| **`three` & `@types/three`** | `^0.172.0` | Động cơ WebGL2/Three.js, `InstancedMesh`, `PMREMGenerator`, `ShaderMaterial`, `DataTexture` |
| **`typescript`** | `^5.7.3` | Chế độ `strict: true`, `noUnusedLocals`, `noUnusedParameters`, `ES2022`, `bundler` resolution |
| **`vite` & `@vitejs/plugin-react`** | `^6.0.11` / `^4.3.4` | Đóng gói Rollup với `manualChunks` tách rõ 5 phân vùng tải trễ và import `?raw` tài liệu |
| **`vitest`** | `^3.0.4` (runtime `3.2.7`) | Bộ kiểm thử đơn vị & đối chiếu vector chuẩn vàng (`environment: 'node'`) |
| **CSS / i18n / PDF / Markdown** | Zero-dependency tự xây dựng | `src/styles/blueprint.css`, `translations.ts` (EN/VI), `%PDF-1.4` thuần, trình render JSX Markdown thuần |

### 1.2. Backend CRDT Relay & CI/CD (`services/crdt-relay-dotnet`, `.github/workflows`, `docker-compose.yml`)
| Thành phần / Layer | Cấu hình thực tế / Actual Spec | Vai trò kiến trúc / Architectural Role |
| :--- | :--- | :--- |
| **`.NET 10` (`net10.0`)** | `FoundryCrdt.Core` + `FoundryCrdt.Api` (`Nullable=enable`, `TreatWarningsAsErrors=true`) | Thư viện lõi CRDT và Minimal API song sinh với TypeScript, 0 cảnh báo biên dịch |
| **OpenAPI Contract** | `openapi/openapi.yaml` (`OpenAPI 3.1.0`, API `v3.0.0`) | Đặc tả 7 endpoint (`/health`, `/simulate-partition`, `/merge-ops`, `/gc-tombstones`, `/verify-sec`, `/delta-benchmark`, `/tree-move`) |
| **Golden Vectors Parity** | `tests/golden_vectors.json` (`foundry.crdt.golden-vectors.v1`) | Khóa chặt tương đương từng bit SHA-256 giữa xUnit (`.NET 10`) và Vitest (`TypeScript`) |
| **Containers & CI/CD** | `docker-compose.yml` (`:8080` API, `node:22-alpine` `:4173`), GitHub Actions (`ci-and-deploy.yml`) | Chạy song song `.NET 10 Release tests` và `Node 22 Vitest + Vite build`, triển khai tự động lên GitHub Pages |

---

## 2. Kiến Trúc Mô-Đun Monorepo (Modular Monorepo Topology)

```text
foundry-crdt-collab/
|-- docs/                                # ADR-001..003 + 01..04 Wave 18 Dossier (mirror SHA-256)
|-- openapi/openapi.yaml                 # Hợp đồng OpenAPI 3.1.0 cho 7 endpoint Relay
|-- tests/golden_vectors.json            # Bộ vector chuẩn vàng kiểm chứng liên runtime
|-- docker-compose.yml                   # Điều phối container .NET 10 (:8080) & Workbench (:4173)
|-- services/crdt-relay-dotnet/
|   |-- src/FoundryCrdt.Core/
|   |   |-- Clocks/                      # HlcTimestamp, LamportId, VectorClock
|   |   |-- Crdt/                        # CrdtOperation, LwwRegister, LwwSpatialSet, RgaSequence, MoveTreeCrdtEngine
|   |   '-- Cluster/                     # CrdtReplica, SplitBrainCluster, SecProofVerifier, DeltaAntiEntropyEngine
|   |-- src/FoundryCrdt.Api/             # Program.cs (Minimal API) + Contracts/ApiDtos.cs
|   '-- tests/FoundryCrdt.Tests/         # 7 tệp xUnit kiểm thử lõi, API, Chaos WAN & Golden Parity
'-- web/foundry-workbench/
    |-- docs/                            # 4 tệp Markdown độc lập nạp trực tiếp qua Vite ?raw
    |-- src/engines/                     # crdtEngine, deltaAntiEntropyEngine, moveTreeEngine, sha256,
    |                                    # collabActivityDirector, loomGuidedTour, loomAudioFoley
    |-- src/graphics/                    # studioStageRuntime, foundryShaders, proceduralPbrFoundry, proceduralPmrem,
    |                                    # horologicalLoomAutomata, clientPerfTelemetryGuard, wave11GraphicsAndPerf.test.ts
    |-- src/components/                  # ChronologyLoomStage3D, WorkbenchDeepLabs, 5 Deep Labs, ProjectDocsDrawer
    |-- src/docs/                        # markdown.d.ts + projectDocsCatalog.ts (bộ phân tích Markdown AST thuần)
    '-- src/utils/                       # convergenceReportPdf.ts (%PDF-1.4), studioMotion.ts
```

---

## 3. Các Bộ Máy CRDT & Thuật Toán Phân Tán Lõi (Core CRDT Engines)

### 3.1. Đồng Hồ Logic & Dàn Bán Thứ Tự (`crdtEngine.ts` <-> `FoundryCrdt.Core/Clocks`)
- **Hybrid Logical Clock (`HlcTimestamp`)**: Bộ ba `{ physicalMs, logical, replicaId }` so sánh theo thứ tự toàn phần (`compareHlc`), đảm bảo mọi nút đều đồng thuận khóa thắng khi độ lệch đồng hồ vật lý xảy ra (`tickHlc` & `receiveHlc`).
- **Lamport ID (`lamport@replicaId`)**: Định danh duy nhất bất biến cho từng ô ký tự RGA và lệnh Move-Tree, dùng gốc neo `0@ROOT`.
- **VectorClock Join-Semilattice (`VectorClock`)**: Lưu véc-tơ tiến độ từng bản sao, hỗ trợ kiểm tra quan hệ nhân quả `happensBefore`, phát hiện đồng thời `isConcurrentWith`, phép hợp `join` và tính véc-tơ ổn định toàn cục `computeGlobalStabilityVector`: `Stable[k] = min(VC_SGN[k], VC_TYO[k], VC_SFO[k])`.

### 3.2. RGA Sequence, LWW-Element-Set & Safe Tombstone GC
- **YATA / RGA Sequence (`RgaSequence`)**: Duy trì danh sách liên kết nhân quả các ô ký tự. Các thao tác chèn đồng thời tại cùng nút trái được sắp xếp xác định theo `compareLamportId` giảm dần để tránh đan xen ký tự rời rạc khi nhiều kỹ sư gõ cùng vị trí (ví dụ `TOKYO-SAIGON-SFHQ-` trong `golden_vectors.json`).
- **LWW-Element-Set + Per-Field LWW-Register (`LwwSpatialSet`)**: Tách trạng thái tồn tại của khối CAD khỏi 6 thanh ghi trường độc lập (`x`, `y`, `width`, `height`, `label`, `fill`), cho phép 3 trạm sửa song song vị trí, tên và màu trên cùng khối mà không bao giờ ghi đè lẫn nhau.
- **Safe Causal Tombstone GC**: Chỉ thu hồi nút bia mộ có `lamport <= stabilityHorizon` và không còn là cầu nối thứ tự cho nhánh con đang sống, giữ bất biến tuyệt đối `SHA256(beforeGC) == SHA256(afterGC)`.
- **Băm chính tắc FIPS 180-4 SHA-256 (`sha256.ts`)**: Triển khai SHA-256 thuần đồng bộ không phụ thuộc `crypto.subtle` (hoạt động tức thì cả trong bối cảnh non-HTTPS/Node test) với định dạng khung `FOUNDRY_CRDT_V1`, khóa chính xác vector chuẩn `e610c2089e0574ca081209d29a18ba0d9c1bacfc14e1485a006c6b6880e47d5a`.

### 3.3. Merkle-Clock Delta Anti-Entropy & Chaotic WAN (`deltaAntiEntropyEngine.ts`)
- **Merkle-Clock 16 Xô (`DEFAULT_MERKLE_BUCKETS = 16`)**: Băm phân vùng tập thao tác thành 16 xô cố định kết hợp Vector-Clock watermark để hai bản sao chỉ trao đổi đúng các xô bị phân kỳ.
- **Mô hình băng thông định lượng**: So sánh gói Full-State (`256 + 214 B/op`) với Delta JSON (`142 B/op`) và Delta Compact Binary (`54 B/op`) trên 8 mốc quy mô `[100, 500, 1000, 2500, 5000, 10000, 25000, 50000]` thao tác, đạt mức tiết kiệm **85%–98.7%**.
- **Giả lập mạng WAN hỗn loạn**: Dùng bộ sinh số giả ngẫu nhiên xác định `Mulberry32` tiêm đảo thứ tự gói, nhân bản tới `4x` và rớt khung tới `50%`, sau đó thực hiện các vòng sửa lỗi chống entropy bằng Merkle-Clock tới khi `SGN / TYO / SFO` đồng nhất 100% SHA-256.

### 3.4. Kleppmann Cycle-Free Move-Tree CRDT (`moveTreeEngine.ts`)
- Dựa trên thuật toán IEEE TPDS 2022 của Martin Kleppmann: duy trì nhật ký các thao tác `MoveTreeOperation` sắp theo thứ tự toàn phần `(lamport, replicaId)`.
- Khi nhận một lệnh đến trễ có mốc thời gian nhỏ hơn đuôi nhật ký, động cơ thực hiện **Undo** ngược về vị trí chèn, áp dụng lệnh mới kèm kiểm tra tổ tiên (`isAncestor`), sau đó **Redo** tuần tự các lệnh phía sau.
- Mọi lệnh cố gán nút làm con của chính nó (`SELF_PARENT`), di chuyển gốc (`IMMUTABLE_ROOT`) hoặc tạo chu trình (`CYCLE_PREVENTED`) bị đánh dấu an toàn thành no-op nhưng vẫn lưu trong log để mọi bản sao phát lại giống hệt nhau — khóa vector chuẩn `d7201dbdc283eadfec662de89ed2965785a76d6c26c36c5795dd813c7cd470d7`.

---

## 4. Kiến Trúc Đồ Họa 3D, GLSL Shaders & Living World

### 4.1. Bộ 5 Shader GLSL Tùy Biến (`src/graphics/foundryShaders.ts`)
Mỗi shader đều gắn thẻ kiểm toán `userData.tvtCustomShader` (6 biến thể vật liệu kiểm chứng trong `wave11GraphicsAndPerf.test.ts`):
1. **`AirlockGateShockwaveGLSL`**: Cửa chắn phân vùng kính mờ đỏ son có hiệu ứng Fresnel, nan quang học chéo, lưới lục giác `hexEdge()` và vòng sóng xung kích xuyên tâm khi ngắt mạng.
2. **`GossipMergeWaveGLSL` (Arch & Disk)**: Gồm biến thể vòm cung truyền hai luồng gói xanh ngọc ngược chiều và biến thể đĩa sóng lan tỏa `GossipMergeWaveGLSL:Disk` phủ trên mặt bàn khi hàn gắn cụm.
3. **`SectionCutawayGLSL`**: Cắt bỏ hình chữ nhật chính xác bằng `discard` trên mặt bàn titan chải xước, vẽ nét gạch mặt cắt kiến trúc (`poche hatching`) mặt sau và viền vát ánh đồng thau (`#d4a052`) lộ ra hầm đá phiến 27 tinh thể bia mộ.
4. **`CausalLatticeBeamGLSL`**: Ống dẫn sóng quang học dọc 3 làn `SGN / TYO / SFO` có vạch chia milimet, xung sáng HLC chạy liên tục và điểm phát sáng bám sát con trỏ đa người chơi `uCursorU`.
5. **`StudioBackdropCycloramaGLSL`**: Vòm studio vô cực chuyển mượt giữa nền Porcelain ấm ban ngày và nền Obsidian xanh đen ban đêm kèm quầng hắt đèn trần mềm.

### 4.2. Xưởng Vật Liệu PBR Thủ Tục (`proceduralPbrFoundry.ts` & `proceduralPmrem.ts`)
- **26 Bản Đồ `THREE.DataTexture` Độc Lập**: Sinh hoàn toàn bằng toán học trên CPU tại thời điểm khởi tạo (0 ảnh tải từ mạng ngoài), bao gồm 7 bộ vật liệu PBR đầy đủ (`map`, `normalMap`, `roughnessMap`, và `metalnessMap` cho kim loại): `WarmPorcelainTravertine`, `brushed-titanium`, `anodized-bronze`, `champagne-gold`, `anodized-obsidian`, `OpticalDraftingDeck`, và `TombstoneVaultSlate`.
- **World-Space Box UVs & `DisposableRegistry`**: Hàm `applyWorldSpaceBoxUvs` chuẩn hóa tỉ lệ vân vật liệu đồng đều trên mọi mặt hộp; mọi geometry, material và texture đều được đăng ký vào `DisposableRegistry` để thu hồi 100% VRAM khi unmount.
- **Dual Pre-Baked PMREM IBL (`DualStudioPmremRig`)**: Nướng sẵn một lần duy nhất hai bản đồ môi trường `ClinicalDaylightPMREM` và `ObsidianLabPMREM`, kiểm tra cờ dirty khi chuyển theme để tuyệt đối không bao giờ tính toán lại `scene.environment` trong vòng `rAF`.

### 4.3. Kiến Trúc Tối Ưu Draw Call & Cơ Khí Khung Dệt Đồng Hồ (`horologicalLoomAutomata.ts`)
- **Gom Lô `InstancedMesh` Toàn Diện**:
  - `prismInstanced` (96 khối tinh thể HLC tiện `LatheGeometry` 12 cạnh) + `stemInstanced` (96 trụ đồng tiếp đất)
  - `tombInstanced` (36 khoang bia mộ trong hầm) + `vaultRibs` (4 sườn đồng) + `perimeterRails` (2 ray viền) + `caliperInstanced` (7 chốt vàng) + `stanchionsInst` (12 chân đỡ làn)
  - `clockworkGears` (14 bánh răng đồng hồ 12 răng có nan hở `ExtrudeGeometry` quay ngược chiều đồng bộ trên cầu đo lường, cửa chống nổ và hai ray con thoi — chỉ tốn đúng 1 draw call!)
  - `packetInstanced` (48 gói delta quang học từ cặp con thoi `Replica-A` & `Replica-B`) + `tickPips` (8 vạch Vector Clock trên bộ hồi SHA-256)
  - `causalBraids` (1 đối tượng `LineSegments` duy nhất cho toàn bộ cung nối nhân quả)
- **Zero Per-Frame Allocations**: Mọi biến tạm (`scratchDummy`, `scratchStreamPos`, `scratchOrbitPos`, `scratchCol`, `scratchQuat`, `scratchMat4`, `scratchCurve`) được cấp phát sẵn một lần ngoài vòng lặp `tick()` để triệt tiêu rác Garbage Collector trên luồng chính.

---

## 5. Chiến Lược Chống Lag 60 FPS & Tối Ưu SwiftShader (`studioStageRuntime.ts`)

| Kỹ thuật tối ưu / Strategy | Chi tiết triển khai thực tế trong mã nguồn |
| :--- | :--- |
| **0 PointLights (Zero Per-Fragment Point-Light Loops)** | Toàn cảnh chỉ dùng đúng `1 HemisphereLight` + `2 DirectionalLight` (key + rim) kết hợp `PMREM IBL` nướng sẵn — triệt tiêu hoàn toàn vòng lặp ánh sáng điểm tốn kém trên WebGL2/SwiftShader |
| **Phân Tầng Phần Cứng Tự Động (`detectRenderTier`)** | Đọc `WEBGL_debug_renderer_info` để phân biệt `high-gpu` (`maxDpr <= 1.5` GPU rời / `1.25` GPU tích hợp, `shadowMapSize: 2048`) và `balanced-swiftshader` (`maxDpr: 1.0`, `shadowMapSize: 512`, `shadowAutoUpdate: false`, `minFrameIntervalMs: 145ms`, `PCFShadowMap`) |
| **WebGL2 `fenceSync` Back-Pressure** | Trên SwiftShader, chèn `gl.fenceSync(SYNC_GPU_COMMANDS_COMPLETE)` + `gl.flush()` và kiểm tra `clientWaitSync` không chặn trước khi gửi khung hình tiếp theo để ngăn nghẽn hàng đợi lệnh GPU |
| **Tự Thích Nghi GPU Tích Hợp (`stepDownHardwareQuality`)** | Nếu GPU thật gặp `hwSlowStreak >= 6` khung chậm (>24ms), tự động tắt `shadowMap.autoUpdate` và hạ bậc `hwDprScale` (`1.0 -> 0.85 -> 0.72`) giữ mượt 60 FPS |
| **Nhường Luồng Khi Cuộn & Sự Kiện Tạm Dừng Modal** | Tạm nhường render `220ms` khi cuộn (`handleScrollBurst`), tự ngủ khi ra khỏi màn hình (`IntersectionObserver`) hoặc ẩn tab (`visibilitychange`), và lắng nghe `tvt:pause-bg-webgl` để đưa GPU về **0%** khi người dùng mở Tài Liệu Dự Án |
| **Đo Lường Thống Nhất (`UnifiedPerfTelemetryGuard`)** | Bỏ qua 3 khung hình đầu biên dịch shader trên SwiftShader (`skipFirstN: 3`), làm sạch giá trị `NaN`/`Infinity`, khóa nhất quán công thức `displayedFps <= min(60, ceil(1000 / ms) + 2)` |
| **5-Ray Hero Sightline Stencil & Rule 5 Code-Splitting** | Kiểm chứng 5 tia tầm nhìn không bị che khuất tới chủ thể chính (`evaluateHeroFrustumSightline`); tách `react-vendor`, `three-vendor`, `stage-3d`, `workbench-deep` (+200ms deferral) và `project-docs` (chỉ tải khi bấm mở) |

---

## 6. Bảo Mật & OWASP Strict CSP (`index.html` & Zero-XSS Rendering)

- **Strict Content Security Policy (CSP)** thiết lập ngay trong `web/foundry-workbench/index.html`:
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self';
  object-src 'none'; base-uri 'self'; form-action 'self';
  ```
- **0 External CDN & 0 Inline Scripts**: Mọi phông chữ dùng ngăn xếp hệ thống (`Segoe UI`, `Cascadia Mono`), mọi texture PBR sinh bằng code, 0 yêu cầu mạng ra bên ngoài khi chạy cục bộ hoặc trên GitHub Pages.
- **0 `dangerouslySetInnerHTML`, 0 `innerHTML`, 0 `eval`**: Toàn bộ trình đọc tài liệu `ProjectDocsDrawer.tsx` phân tích cú pháp Markdown sang cây AST thuần TypeScript và render bằng phần tử React JSX thật, chặn đứng hoàn toàn XSS và chỉ cho phép liên kết `https://`, `http://` hoặc neo nội bộ `#` (từ chối mọi lược đồ URI thực thi script hoặc dữ liệu nội tuyến).
- **0 `backdrop-filter` CSS Blur**: Toàn bộ HUD và khung modal dùng bề mặt màu đặc có độ tương phản cao theo quy chuẩn Rule 11 để loại bỏ hiện tượng tụt khung hình composite trên WebGL.
