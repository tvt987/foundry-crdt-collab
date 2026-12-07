# 02 // HƯỚNG DẪN SỬ DỤNG — INTERACTIVE USER GUIDE

> Tài liệu hướng dẫn vận hành từng bước **Foundry CRDT Collab** trên trình duyệt (và tích hợp backend `.NET 10`), từ điều khiển sân khấu 3D `Chronology Loom`, 4 pha vũ điệu đồng tác `Living World`, đến thực thi kiểm chứng SEC, Merkle Delta, Chaotic WAN và Kleppmann Move-Tree.

---

## 1. Bố Cục Không Gian Làm Việc (Workspace Layout)

Giao diện Studio được chia thành ba vùng chức năng luôn giữ nguyên sân khấu 3D không bị unmount khi chuyển phòng lab:

1. **Thanh Tiêu Đề Studio (`studio-topbar`, cao 48px)**:
   - **Cụm chỉ số thời gian thực**: `OPS` (tổng số thao tác duy nhất toàn cụm), `TOMBS` (số bia mộ RGA lớn nhất trên 3 bản sao), `HORIZON` (đường chân trời ổn định Lamport `L-n`), và nhãn trạng thái hội tụ (`SHA-256 LOCKED` màu xanh ngọc / `SPLIT-BRAIN` màu đỏ son / `SYNC READY` màu hổ phách).
   - **Nút chuyển ánh sáng IBL**: Chuyển trực tiếp giữa `DAYLIGHT STUDIO` (Porcelain ban ngày) và `OBSIDIAN NIGHT` (phòng đo lường ban đêm), đồng thời thay đổi toàn bộ bảng màu UI và môi trường phản xạ `PMREM`.
   - **Chuyển ngôn ngữ `EN / VI`**: Chuyển tức thì toàn bộ nhãn điều khiển, thanh Living World và 5 phòng thí nghiệm giữa Tiếng Anh và Tiếng Việt.
   - **Nút Tài Liệu `DOCS & TECH` / `TÀI LIỆU`**: Mở trình đọc tài liệu kỹ thuật tích hợp 4 tab, đồng thời tự động tạm dừng WebGL nền (`tvt:pause-bg-webgl`) để tiết kiệm 100% GPU khi đọc.
   - **Nút `?`**: Bật/tắt bảng tra cứu phím tắt nhanh.
2. **Khu Vực Sân Khấu Chính Phía Trên (`hero-stage-grid`)**:
   - **Bên trái (`ChronologyLoomStage3D`)**: Sân khấu 3D Khung Dệt Nhân Quả 3 làn (`SGN`, `TYO`, `SFO`) kết hợp cặp con thoi dệt đồng thau tự hành (`Replica-A` & `Replica-B`), cửa chống nổ phân vùng mạng và cầu quả lắc đồng hồ `Vector-Clock` + bộ hồi `SHA-256`.
   - **Bên phải (`hero-command-rail`)**: Thanh điều khiển phân vùng/hàn gắn, trạm soạn thảo trực tiếp 3 bản sao và bảng thanh tra `HLC / Vector-Clock`.
3. **5 Phòng Thí Nghiệm Kiểm Chứng Phía Dưới (`WorkbenchDeepLabs`)**: Tải trễ có kiểm soát (+200ms theo Rule 5) gồm `01 Spatial Arena`, `02 RGA & GC Lab`, `03 SEC 6-Perm Proof`, `04 Merkle Delta`, `05 Move-Tree CRDT` và nút xuất `A4 PROOF BRIEF`.

---

## 2. Điều Khiển Sân Khấu 3D & Camera (3D Stage Controls)

### 2.1. Điều khiển chuột & thu phóng an toàn (Rule 12 Modifier-Gated Wheel)
- **Kéo chuột trái trên nền 3D**: Xoay quỹ đạo camera quanh Khung Dệt Nhân Quả (giới hạn góc ngẩng `pitch` để không xuyên qua mặt bàn).
- **Cuộn chuột thường (không giữ phím bổ trợ)**: Cuộn trang web tự nhiên xuống 5 phòng thí nghiệm phía dưới — sân khấu 3D **không bao giờ chiếm quyền cuộn trang** và tự nhường khung hình (`220ms` scroll-burst yield) để cuộn mượt tuyệt đối.
- **Giữ `Ctrl + Cuộn` (hoặc `Alt + Cuộn` / `Cmd + Cuộn`)**: Thu phóng sân khấu 3D mượt từ `67%` đến `154%`. Có thể dùng trực tiếp nút **`+`** và **`-`** ở góc trên bên phải khung 3D.
- **Nút `RESET` (phím `R`)**: Đưa camera về góc `LOOM HERO` mặc định, độ phóng `100%`.
- **Nút `PAUSE / PLAY` (phím `Space`)**: Tạm dừng hoặc tiếp tục vòng render 3D (nhãn góc trên trái chuyển sang `PAUSED · 0.0ms`).

### 2.2. 4 Góc Máy Đặt Sẵn & Chế Độ Mặt Cắt Hầm (Camera Presets & Vault Cutaway)
Thanh góc trên bên trái khung 3D cung cấp nhãn đo FPS thống nhất (`60 FPS · x.xms | GPU/SW`) cùng 5 nút chuyên dụng:

| Nút / Button | Tác dụng trực quan / Visual Purpose |
| :--- | :--- |
| **`LOOM HERO` / `TOÀN CẢNH`** | Góc toàn cảnh 3/4 nhìn trọn 3 làn `SGN / TYO / SFO`, cặp con thoi đồng thau `Replica-A / Replica-B`, cửa chống nổ trung tâm và cầu quả lắc `Vector-Clock` |
| **`BLAST-DOOR` / `CỬA PHÂN VÙNG`** | Cận cảnh cửa chống nổ phân vùng cơ khí (`Air-Gap Isolation Gate`), cặp bánh răng truyền động và quả lắc `Vector-Clock` |
| **`MERGE BRIDGE` / `CẦU HỘI TỤ`** | Phóng sát 3 trụ State-Root Monolith với vòng gimbal đồng hồ, con thoi `Replica-B` và 3 vòm Gossip màu ngọc lục bảo |
| **`TOP-DOWN` / `NHÌN TRÊN`** | Góc chiếu bằng nhìn rõ trục thời gian Lamport, dây bện nhân quả và 3 làn song song |
| **`CUTAWAY VAULT` / `MẶT CẮT HẦM`** | Kích hoạt shader `SectionCutawayGLSL` mở cửa sổ cắt viền đồng thau trên mặt bàn titan, soi trực tiếp 27 tinh thể bia mộ bên dưới và thanh quét `Stability Horizon` |

### 2.3. Tương Tác Nhấn Trực Tiếp Vào Vật Thể 3D (Direct 3D Click-to-Mutate)
Hệ thống Raycaster cho phép bạn nhấn chuột trực tiếp (di chuyển chuột dưới 6px) vào các thành phần 3D:
- **Nhấn vào bất kỳ khối tinh thể HLC nào**: Khóa vòng vàng xoay (`selectionHalo`) quanh thao tác đó, đồng thời hiển thị đầy đủ `opId`, `kind`, `HLC` (`physicalMs:logical:replicaId`), `VectorClock` và `parentOpIds` trên thẻ **HLC / Vector-Clock Inspector** bên phải.
- **Nhấn vào trụ State-Root Monolith hoặc giàn Con Thoi Dệt `Replica-A` / `Replica-B`**: Chuyển ngay trạm bản sao đang chọn (`SGN`, `TYO`, hoặc `SFO`) trên thanh điều khiển bên phải.
- **Nhấn vào Cửa Chống Nổ Phân Vùng (`Air-Gap Blast-Doors`) hoặc Cửa Làn (`Partition Shutter`)**: Đóng/mở ngay lập tức trạng thái phân vùng mạng (`SEVER LINKS` <-> `HEAL & MERGE`).

---

## 3. Vũ Điệu Cơ Khí 4 Pha, Tham Quan 4 Điểm Nhấn & Âm Thanh Thủ Tục

Thanh **`LOOM AUTOMATA` / `CƠ KHÍ KHUNG DỆT`** nằm ở đáy khung 3D điều khiển đồng thời cả cụm CRDT thực, 3 cụm cơ khí đồng hồ Thụy Sĩ, chế độ **Guided Camera Tour (4 điểm dừng)** và **Procedural Web Audio Foley** (tắt mặc định):

| Pha / Phase | Hoạt ảnh cơ khí 3D | Thao tác thực hiện trên cụm CRDT |
| :--- | :--- | :--- |
| **`01 Loom Weaving`** (`Dệt Khung Song Song`) | Con thoi `Replica-A` (chàm/vàng) & `Replica-B` (ngọc lục bảo/đồng thau) trượt nhịp nhàng trên cặp ray nâng cao; kim laser sợi quang quét làn DAG; 48 gói delta bay qua cổng mở | Nếu cụm đang bị ngắt mạng, tự động hàn gắn về lưới thông suốt (`FULL MESH`) |
| **`02 Blast-Door Split`** (`Sập Cửa Phân Vùng`) | Cửa chống nổ phân vùng sập kín bằng khớp răng đồng thau với vạch cảnh báo hổ phách-đỏ; cặp quả lắc `Vector-Clock` dao động lệch pha rõ rệt trong sắc hổ phách; gói delta dội về cuộn cục bộ 0ms | Ngắt toàn bộ liên kết giữa `SGN`, `TYO`, `SFO` và (khi nhấn thủ công) kích hoạt bão chỉnh sửa đồng thời (`runConcurrentEditStorm(true)`) |
| **`03 CRDT Merge`** (`Hợp Nhất CRDT`) | Cửa chống nổ rút mở hai bên cùng xung cầu quang học ngọc lục bảo; 14 bánh răng đồng hồ tăng tốc (`2.15x`); luồng delta mật độ cực đại đan xen không mất dữ liệu | Hợp nhất chống entropy giữa các bản sao, thu về trạng thái đồng nhất không xung đột |
| **`04 SHA-256 Lock`** (`Khóa SHA-256`) | Cặp quả lắc `Vector-Clock` khóa đồng pha ngọc lục bảo tuyệt đối; Ấn Chứng `Identical SHA-256 Seal` nâng cao phát sáng cùng vòm hội tụ nối liền hai giàn con thoi | Khóa 3 bản sao ở mã băm SHA-256 giống hệt từng bit |
| **`AUTO-CYCLE` / `TỰ ĐỘNG`** | Tự động luân chuyển tuần hoàn qua cả 4 pha mỗi **5.5 giây** (dừng ngay khi nhấn thủ công pha bất kỳ hoặc nhấn `Space`) | Minh họa khép kín vòng đời Local-First Split-Brain -> Convergence |
| **`Tour` / `Tham Quan`** | Trình chiếu 4 điểm camera C2 smoothstep: `01 Con Thoi & Cầu Quả Lắc` -> `02 Cửa Chống Nổ` -> `03 Cầu Hợp Nhất` -> `04 Ấn Chứng SHA-256` (kéo chuột để thoát mượt) | Tự động đồng bộ pha CRDT tương ứng với từng góc quay |
| **`Sound: OFF / ON`** | Âm thanh cơ khí Web Audio sinh 100% theo thủ tục (nhịp con thoi đồng hồ, tiếng sập cửa chống nổ, xung hợp nhất, hợp âm Dmaj9 khi khóa SHA-256); tắt mặc định | Tự động tắt tiếng khi mở Tài Liệu (`tvt:pause-bg-webgl`), ẩn tab hoặc tạm dừng cảnh 3D |

---

## 4. Quy Trình Thực Hành Từng Bước (Core Engineering Workflows)

### Quy trình A: Mô Phỏng Split-Brain & Kiểm Chứng Hợp Nhất Không Mất Dữ Liệu
1. Trên **Partition & Merge Theater** bên phải, nhấn **`SEVER LINKS` (`NGẮT MẠNG`)** hoặc **`EDIT STORM` (`BÃO CHỈNH SỬA`)**. Quan sát cửa phân vùng đỏ son dựng lên và 3 mã SHA-256 chuyển sang trạng thái `[DRIFT]` (màu hổ phách).
2. Tại thẻ **Live 3-Replica Stations**, lần lượt chọn tab **`SGN`**, **`TYO`**, **`SFO`**:
   - Gõ văn bản trực tiếp vào ô RGA hoặc nhấn **`+PREFIX`**, **`-DEL`**.
   - Nhấn **`MOVE`** hoặc **`+NODE`** để sửa tọa độ / thêm khối trên bản vẽ CAD cục bộ.
3. Nhấn **`HEAL & MERGE` (`HÀN GẮN & GỘP`)**. Cửa phân vùng rút xuống, vòm Gossip xanh ngọc bùng sáng và cả 3 trạm lập tức hội tụ về cùng một chuỗi văn bản, cùng tọa độ/tên/màu CAD và **cùng mã băm SHA-256**.

### Quy trình B: Thanh Tra RGA & Thu Gom Bia Mộ An Toàn (`Tab 02`)
1. Cuộn xuống hoặc nhấn nút **`RGA INSPECTOR` (`SOI RGA`)** (hoặc phím `2`).
2. Nhấn vào bất kỳ ô ký tự sống nào trong **RGA Character-Cell Causal Tree** để phát thao tác `RgaDelete` (ô chuyển viền đứt nét đỏ với chữ gạch ngang — tombstone).
3. Bật **`CUTAWAY VAULT`** trên sân khấu 3D để nhìn tinh thể bia mộ trong hầm.
4. Nhấn **`RUN TOMBSTONE GC` (`CHẠY THU GOM GC`)**. Xác nhận biểu ngữ hiển thị **`SHA-256 INVARIANT: 100% PRESERVED`** — chứng minh các nút bia mộ an toàn đã bị xóa khỏi RAM trong khi cầu nối thứ tự vẫn bảo toàn trạng thái.

### Quy trình C: Chứng Minh SEC 6 Hoán Vị & Xuất Gói Wire (`Tab 03`)
1. Chuyển sang **`03 // SEC 6-PERM PROOF`** (phím `3`) và nhấn **`RERUN 6-PERM PROOF`**.
2. Kiểm tra bảng kết quả **`PROVEN 8 / 8 PASS`**: cả 6 hoán vị phát gói (`SGN-TYO-SFO`, `SGN-SFO-TYO`, `TYO-SGN-SFO`, `TYO-SFO-SGN`, `SFO-SGN-TYO`, `SFO-TYO-SGN`), luồng đảo ngược hoàn toàn (`REVERSE`) và phát lại kép (`DOUBLE REPLAY`) đều cho ra cùng một chuỗi băm SHA-256 64 ký tự hex.
3. Dùng **`COPY PAYLOAD`** hoặc **`DOWNLOAD SNAPSHOT`** để xuất gói chính tắc `FOUNDRY_CRDT_V1` (JSON và nhị phân nén Base64/Hex), hoặc nhấn **`A4 PROOF BRIEF`** ở đầu thanh phòng lab để tải xuống báo cáo PDF A4.

### Quy trình D: Đo Băng Thông Merkle Delta & Thử Nghiệm Mạng WAN Hỗn Loạn (`Tab 04`)
1. Chuyển sang **`04 // MERKLE DELTA`** (phím `4`).
2. Kéo thanh trượt **`OFFLINE CHURN` (1% -> 30%)** và **`REPLICAS`** để quan sát đường cong tiết kiệm băng thông trên dải `100 -> 50,000` thao tác (đạt **85% đến 98.7%** tiết kiệm byte với Delta Compact Binary).
3. Tại phần **Chaotic WAN Packet Delivery Simulator**, chọn preset **`MILD WAN`**, **`3X DUP + 25% DROP`**, hoặc **`4X DUP + 50% LOSS`**, điều chỉnh `PRNG SEED` rồi nhấn **`RUN CHAOS`**. Xác nhận kết luận **`CHAOTIC CONVERGENCE PROVEN // SHA-256 LOCKED`** và tải **Convergence Audit Certificate JSON** đã niêm phong SHA-256.

### Quy trình E: Giải Quyết Đua Chu Trình Trên Cây Kleppmann Move-Tree (`Tab 05`)
1. Chuyển sang **`05 // MOVE-TREE CRDT`** (phím `5`).
2. Nhấn **`FIRE A->B VS B->A RACE`** (Saigon chuyển `A` làm con `B`, Tokyo đồng thời chuyển `B` làm con `A`) hoặc **`3-WAY RING RACE`** (`A -> B`, `B -> C`, `C -> A`).
3. Nhấn **`HEAL TREE` (`HÀN GẮN CÂY`)** để chạy phát lại nhật ký Undo/Redo nhân quả. Quan sát nhãn **`ACYCLIC 100%`**, lệnh gây chu trình bị đánh dấu **`CYCLE_PREVENTED`** trong bảng log và chứng minh 8 chiều đạt đồng nhất mã băm SHA-256.
4. Có thể tự chọn nút nguồn và nút cha mới trong **`REPARENT INJECTOR`** rồi nhấn **`APPLY MOVE`** để thử nghiệm mọi kịch bản phân cấp tùy biến.

---

## 5. Bảng Phím Tắt Nhanh (Keyboard Shortcuts Reference)

| Phím / Key | Chức năng (VI) | Function (EN) |
| :--- | :--- | :--- |
| **`1` .. `5`** | Chuyển nhanh giữa 5 phòng thí nghiệm chuyên sâu | Switch directly between Deep Labs 01 to 05 |
| **`Space`** | Tạm dừng / Tiếp tục vòng render 3D | Toggle Play / Pause on 3D Chronology Loom |
| **`R`** | Đặt lại camera về góc `LOOM HERO` và zoom `100%` | Reset 3D camera to `LOOM HERO` & `100%` zoom |
| **`L`** | Chuyển đổi ngôn ngữ `EN` <-> `VI` | Toggle Bilingual Locale `EN` <-> `VI` |
| **`?`** | Mở / Đóng bảng gợi ý phím tắt Studio | Toggle Studio Keyboard Shortcuts dialog |
| **`Esc`** | Đóng trình đọc tài liệu hoặc bảng phím tắt | Close Project Docs Reader or Shortcuts dialog |
| **`Ctrl/Alt + Scroll`** | Thu phóng sân khấu 3D mà không chặn cuộn trang | Modifier-gated 3D zoom without hijacking scroll |

> **Lưu ý khởi chạy Backend `.NET 10` cục bộ (Tùy chọn)**:
> Chạy `dotnet run --project services/crdt-relay-dotnet/src/FoundryCrdt.Api/FoundryCrdt.Api.csproj` (hoặc `docker compose up --build`) để mở REST API trên `http://localhost:8080` và kiểm thử toàn bộ 7 endpoint OpenAPI 3.1.0 cùng bộ 78 test xUnit (`dotnet test services/crdt-relay-dotnet/FoundryCrdt.sln -c Release`).
