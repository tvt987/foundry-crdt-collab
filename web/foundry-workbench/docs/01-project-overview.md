# 01 // TỔNG QUAN DỰ ÁN — PROJECT OVERVIEW

> **Foundry CRDT Collab (v3.0 / Wave 18 Living World Edition)**
> Local-First Multiplayer CRDT (`YATA/RGA`, `LWW-Element-Set`, `Kleppmann Cycle-Free Move-Tree`) & Offline Split-Brain Convergence Studio với bản song sinh xác định `.NET 10` + `TypeScript 5.7` và sân khấu 3D `Chronology Loom` tương tác thời gian thực.

---

## 1. Bối Cảnh & Bài Toán Thực Tế (Domain Problem)

### Tiếng Việt
Các nền tảng cộng tác thời gian thực hiện đại (Figma, Linear, Notion, CAD đa kỹ sư, hệ thống POS/kho ngoại tuyến đa khu vực) đối mặt với bốn điểm nghẽn cốt lõi khi triển khai xuyên châu lục giữa các vùng như **Saigon (`SGN`)**, **Tokyo (`TYO`)** và **San Francisco (`SFO`)**:

1. **Độ trễ mạng WAN & nút cổ chai máy chủ trung tâm (OT Centralization Bottleneck)**: Kiến trúc Operational Transformation (OT) truyền thống đòi hỏi một máy chủ điều phối trung tâm để xếp hàng toàn bộ thao tác. Khi người dùng làm việc ngoại tuyến hoặc mất kết nối xuyên biển, thao tác bị treo hoặc xung đột nghiêm trọng khi nối lại mạng.
2. **Phân vùng Split-Brain & mất dữ liệu khi hợp nhất**: Khi ba chi nhánh đồng thời sửa cùng một văn bản, di chuyển cùng một khối kiến trúc CAD (tọa độ, tên gọi, màu sắc) trong lúc đứt liên kết mạng, cơ chế "Last-Write-Wins toàn đối tượng" làm ghi đè mất công sức của người khác.
3. **Phình bộ nhớ bia mộ (Tombstone Bloat) & băng thông đồng bộ Full-State**: Các CRDT chuỗi ký tự giữ lại nút đã xóa (tombstone) để bảo toàn thứ tự nhân quả; nếu không có thu gom rác an toàn theo đường chân trời ổn định (Causal Stability Horizon) và không đồng bộ theo gói delta, bộ nhớ RAM và chi phí băng thông tăng tuyến tính theo lịch sử toàn cục.
4. **Chu trình phá hỏng cấu trúc cây phân cấp (Hierarchy Cycle Corruption)**: Khi hai kỹ sư ngoại tuyến đồng thời thực hiện phép di chuyển ngược nhau (`A -> B` tại Saigon và `B -> A` tại Tokyo, hoặc vòng 3 nhánh `A -> B / B -> C / C -> A`), thuật toán reparent thông thường tạo thành đồ thị có chu trình tách rời khỏi gốc `ROOT`, phá hủy toàn bộ cấu trúc thư mục/layer.

### English
Modern distributed collaboration platforms (multiplayer CAD, design studios, local-first document editors, and multi-region retail/edge systems) face four structural challenges across high-latency intercontinental links such as **Saigon (`SGN`)**, **Tokyo (`TYO`)**, and **San Francisco (`SFO`)**:

1. **WAN Latency & Centralized OT Contention**: Classic Operational Transformation requires a central sequencing authority. Offline sessions or cross-region jitter stall local edits and introduce brittle transform matrices upon reconnection.
2. **Split-Brain Divergence & Coarse Overwrites**: When isolated replicas concurrently edit the same text buffer and mutate distinct attributes of the same spatial blueprint element (position, label, color), coarse object-level overwrites silently drop valid user work.
3. **Tombstone Memory Growth & Full-State Wire Waste**: Sequence CRDTs retain deletion tombstones to anchor concurrent inserts. Without causally safe tombstone garbage collection and delta-state anti-entropy, heap footprint and gossip bandwidth degrade rapidly at scale.
4. **Concurrent Move Cycles in Tree Hierarchies**: Concurrent offline reparenting (`A -> B` vs `B -> A`, or 3-way rings `A -> B / B -> C / C -> A`) creates detached cycles unless resolved by a deterministic causal undo/redo log-replay protocol.

---

## 2. Mục Tiêu Hệ Thống & Bất Biến Toán Học (System Goals & Invariants)

**Foundry CRDT Collab** được thiết kế như một phòng thí nghiệm kỹ thuật sản xuất (production-grade engineering workbench) chứng minh trực tiếp các bảo chứng toán học của hệ phân tán local-first trên cả hai runtime độc lập (`.NET 10` và `TypeScript`):

| Bảo chứng / Guarantee | Cơ chế lõi / Core Mechanism | Bằng chứng kiểm chứng / Verification Artifact |
| :--- | :--- | :--- |
| **Strong Eventual Consistency (SEC)** | Tính giao hoán, kết hợp và lũy đẳng (`join(A, A) == A`) trên RGA + LWW-Element-Set + HLC/VC | Kiểm chứng 8 chiều: `3! = 6` hoán vị bản sao + thứ tự đảo ngược + phát lại kép (`SecProofVerifier`) |
| **Cross-Runtime Bit-Identical Parity** | Thuật toán băm chính tắc `FOUNDRY_CRDT_V1` bằng FIPS 180-4 SHA-256 trên `.NET 10` và `TypeScript` | Neo mã băm chung trong `tests/golden_vectors.json`: RGA+LWW `e610c208...` và Move-Tree `d7201dbd...` |
| **Field-Level Spatial CAD Merge** | Mỗi trường `x`, `y`, `width`, `height`, `label`, `fill` sở hữu một `LwwRegister` độc lập gắn mốc HLC | Di chuyển từ `SGN`, đổi tên từ `TYO`, đổi màu từ `SFO` hợp nhất trọn vẹn 100% không mất trường nào |
| **Safe Causal Tombstone GC** | Cắt tỉa bia mộ dưới mốc ổn định toàn cục `Stable[k] = min_r(VC_r[k])`, giữ cầu nối cấu trúc | Chứng minh bất biến mật mã `SHA256(beforeGC) == SHA256(afterGC)` |
| **Merkle-Clock Delta Anti-Entropy** | Bắt tay tóm lược Merkle 16 xô (`FOUNDRY_MERKLE_V2`) + Vector-Clock watermark | Giảm **85% đến 98.7%** lượng byte truyền tải trên quy mô `100 -> 50,000` thao tác (`1%-30%` churn) |
| **Kleppmann Cycle-Free Move-Tree** | Nhật ký hoàn tác/phát lại nhân quả theo thứ tự Lamport toàn phần (IEEE TPDS 2022) | Lệnh gây chu trình tự động chuyển thành `CYCLE_PREVENTED` no-op; cây phi chu trình 100% trên mọi hoán vị |

---

## 3. Các Năng Lực Chủ Lực (Flagship Capabilities)

### 3.1. Sân Khấu 3D Persistent Chronology Loom (`ChronologyLoomStage3D.tsx`)
- **Khung Dệt Nhân Quả 3 Làn Quang Học (`SGN` / `TYO` / `SFO`)**: Hiển thị trực tiếp các thao tác HLC dưới dạng khối tinh thể đa diện (`InstancedMesh`, tối đa 96 khối), dây bện nhân quả (`LineSegments`), trụ State-Root Monolith với vòng gimbal đồng hồ Thụy Sĩ và con trỏ đa người chơi chạy theo đường biên thao tác.
- **Cửa Phân Vùng & Cầu Gossip Động**: Cửa chắn phân vùng màu đỏ son dùng shader `AirlockGateShockwaveGLSL` khi ngắt mạng; vòm hội tụ ngọc lục bảo và sóng lan tỏa `GossipMergeWaveGLSL` khi hàn gắn cụm.
- **Mặt Cắt Hầm Bia Mộ (`SectionCutawayGLSL`)**: Cắt mượt mặt bàn titan chải xước để lộ hầm đá phiến bên dưới chứa 27 tinh thể bia mộ RGA và thanh quét đường chân trời ổn định (`Stability-Horizon Sweeper Rail`).
- **Hệ Ánh Sáng Kép Pre-Baked PMREM IBL**: Chuyển tức thì giữa **Daylight Studio (`ClinicalDaylightPMREM`)** và **Obsidian Night (`ObsidianLabPMREM`)** với 26 bản đồ vật liệu PBR sinh theo thủ tục.

### 3.2. Horological Jacquard Chronology-Loom Automata (`horologicalLoomAutomata.ts` & `collabActivityDirector.ts`)
Thay vì để mô hình 3D tĩnh, tầng tự động hóa cơ khí đồng hồ Thụy Sĩ (Swiss Horological Jacquard Loom) tích hợp ba cụm cơ khí tương tác trực tiếp với trạng thái CRDT của hệ thống bằng vật liệu gỗ óc chó ấm, sứ alabaster, đồng thau chải xước và thép gunmetal:
- **Cặp Con Thoi Dệt Đồng Thau Tự Hành (`Replica-A · SGN` Indigo/Gold & `Replica-B · SFO` Emerald/Brass)**: Hai con thoi khí động học trượt trên cặp ray đồng thau nâng cao hai bên khung dệt, tích hợp ống chỉ quang học xoay theo vận tốc trượt, kim laser sợi quang quét trực tiếp vào dải tinh thể DAG và đèn hiệu đóng dấu thao tác (`Operation-Stamp Beacon`) cho từng gói delta `RGA` / `LWW`.
- **Cửa Chống Nổ Phân Vùng Mạng & Cổng Cách Ly Không Khí (`Network-Partition Blast-Doors & Air-Gap Isolation Gate`)**: Hai cánh cửa thép obsidian viền đồng thau có khớp răng cơ khí đặt ngay giữa cầu Gossip liên bản sao. Khi kích hoạt phân vùng (`OFFLINE_SPLIT`), hai cánh cửa lập tức sập kín với vạch cảnh báo hổ phách-đỏ rực sáng, chặn đứng các gói delta bay giữa không trung để đẩy về cuộn lưu cục bộ 0ms; khi hàn gắn (`CRDT_MERGE`), hai cánh trượt mở song song cùng xung cầu quang học màu ngọc lục bảo.
- **Cầu Quả Lắc Vector-Clock & Bộ Hồi Hội Tụ SHA-256 (`Vector-Clock Pendulum Arms & SHA-256 Convergence Escapement`)**: Cặp quả lắc đồng thau gắn trên cầu đo lường obsidian-đồng thau cùng **14 bánh răng đồng hồ ngược chiều (`InstancedMesh`)** và hai tia pha quang học nối vào đồng hồ hồi trung tâm. Trong trạng thái phân vùng ngoại tuyến, hai quả lắc dao động lệch pha rõ rệt trong sắc hổ phách; ngay khi đạt Strong Eventual Consistency (`BIT_IDENTICAL`), cả hai khóa chặt đồng pha ngọc lục bảo dưới **Ấn Chứng SHA-256 Đồng Nhất (`Identical SHA-256 Seal`)** và vòng cung hội tụ nối liền hai giàn con thoi.

### 3.3. 5 Phòng Thí Nghiệm Kiểm Chứng Chuyên Sâu (`WorkbenchDeepLabs.tsx`)
1. **Tab 01 — Spatial Arena (`ARENA`)**: Soạn thảo RGA song song trên 3 trạm `SGN / TYO / SFO`, bảng vẽ SVG CAD hợp nhất cấp trường (MOVE, RENAME, TINT, +NODE) và biểu đồ `OpLogMetricsChart` theo dõi tăng trưởng op-log, nút sống, bia mộ và heap.
2. **Tab 02 — RGA & Tombstone GC Lab (`INSPECTOR`)**: Thanh tra từng ô ký tự RGA (live cell và tombstone), nhấn để phát lệnh `RgaDelete`, chạy `RUN TOMBSTONE GC` và đối chiếu trực tiếp mã băm trước/sau thu gom.
3. **Tab 03 — SEC 6-Permutation Proof (`PROOF`)**: Kiểm chứng 8 kịch bản hội tụ (6 hoán vị bản sao + đảo ngược + phát lại kép) và xuất gói wire `FOUNDRY_CRDT_V1` dạng JSON hoặc nhị phân nén Base64/Hex.
4. **Tab 04 — Merkle Delta & Chaotic WAN (`DELTA`)**: Biểu đồ và ma trận băng thông `100 -> 50,000` ops (Full-State vs Delta JSON vs Delta Compact Binary), trình giả lập mạng WAN hỗn loạn dùng PRNG `Mulberry32` có hạt giống (nhân bản `1x-4x`, rớt gói `0%-50%`, đảo thứ tự), cùng chứng chỉ kiểm toán niêm phong SHA-256 (`foundry.crdt.convergence-audit-certificate.v2`).
5. **Tab 05 — Kleppmann Move-Tree CRDT (`MOVETREE`)**: Trực quan hóa cây phân cấp SVG, nút bắn đua chu trình `A->B vs B->A`, đua vòng 3 nhánh `A->B / B->C / C->A`, bộ chèn lệnh reparent thủ công, nhật ký Undo/Redo nhân quả và chứng minh phi chu trình 8 chiều.
6. **Xuất Bản In Kỹ Thuật A4 PDF (`convergenceReportPdf.ts`)**: Tạo trực tiếp tệp nhị phân `%PDF-1.4` khổ A4 `[0 0 595 842]` không cần thư viện ngoài, đóng gói đầy đủ trạng thái cụm, Vector Clock và mã băm chứng minh hội tụ.

### 3.4. Dịch Vụ Relay `.NET 10` Song Sinh (`services/crdt-relay-dotnet`)
Backend ASP.NET Core `.NET 10` Minimal API cung cấp 7 endpoint theo chuẩn **OpenAPI 3.1.0 (v3.0.0)**: `GET /health`, `POST /api/v1/crdt/simulate-partition`, `/merge-ops`, `/gc-tombstones`, `/verify-sec`, `/delta-benchmark`, và `/tree-move`, chia sẻ cùng tập kiểm thử chuẩn vàng `tests/golden_vectors.json`.

---

## 4. Giá Trị Kinh Doanh & Hiệu Quả Kỹ Thuật (Business & Engineering ROI)

| Hạng mục / Dimension | Trước khi áp dụng CRDT Local-First | Sau khi áp dụng kiến trúc Foundry CRDT |
| :--- | :--- | :--- |
| **Độ trễ tương tác người dùng (Write Latency)** | 120–350 ms RTT xuyên lục địa chờ khóa máy chủ | **0 ms cục bộ** (Local-First write), hoạt động liên tục cả khi mất mạng |
| **Chi phí băng thông đồng bộ mạng WAN** | Truyền toàn bộ trạng thái (`214 B/op` full snapshot) | **Giảm 85%–98.7% byte truyền tải** nhờ Merkle-16 + Compact Delta (`54 B/op`) |
| **Rủi ro xung đột & mất dữ liệu Split-Brain** | Ghi đè thô ở cấp bản ghi hoặc lỗi kẹt khóa phân tán | **0% mất dữ liệu**, hội tụ xác định 100% đồng nhất SHA-256 không cần trọng tài |
| **Tính toàn vẹn cây phân cấp & kiểm toán** | Dễ phát sinh vòng lặp mồ côi khi reparent song song | **100% phi chu trình** (Kleppmann Move-Tree) + chứng chỉ kiểm toán JSON & A4 PDF |
| **Chi phí vận hành frontend & đồ họa 3D** | CDN bên thứ ba, rò rỉ GPU, tụt FPS trên máy không có card rời | **0 CDN ngoài**, CSP nghiêm ngặt OWASP, tự thích nghi 60 FPS GPU & SwiftShader mượt |
