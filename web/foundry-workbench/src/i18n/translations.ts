export type Locale = 'EN' | 'VI';

export interface WorkbenchCopy {
  kicker: string;
  title: string;
  subtitle: string;
  statusConverged: string;
  statusPartitioned: string;
  statusSyncRequired: string;
  digestConvergedPrefix: string;
  digestDivergedPrefix: string;
  kpiMeshTopology: string;
  kpiSevered: string;
  kpiFullMesh: string;
  kpiConvergenceParity: string;
  kpiLocked: string;
  kpiDrift: string;
  kpiUniqueOps: string;
  kpiStabilityHorizon: string;
  kpiRgaTombstones: string;
  kpiRgaHeap: string;
  tabArena: string;
  tabInspector: string;
  tabProof: string;
  tabDelta: string;
  tabMoveTree: string;
  loadingModule: string;
  loading3dScene: string;
  // Tab 01: Arena
  arena3dTitle: string;
  btnSeverLinks: string;
  btnRunStorm: string;
  btnHealConverge: string;
  btnResetBaseline: string;
  meshLinksLabel: string;
  stabilityVectorLabel: string;
  linkUp: string;
  linkSevered: string;
  badgePartitioned: string;
  badgeOnline: string;
  digestLocked: string;
  digestDiverged: string;
  rgaBufferLabel: string;
  spatialBlueprintLabel: string;
  fieldLevelMerge: string;
  btnPrefix: string;
  btnDel: string;
  btnDrag: string;
  btnRename: string;
  btnRecolor: string;
  btnAddBlock: string;
  // 3D HUD
  camCausalDag: string;
  camReplicaTop: string;
  camMergeBridge: string;
  legendCausal: string;
  legendTombstone: string;
  legendBarrier: string;
  legendGossip: string;
  hudMeshTelemetry: string;
  hudLanes: string;
  hudClickHint: string;
  hudOrbitHint: string;
  hudSyncArcs: string;
  hudOpsGossiped: string;
  hudClearSelection: string;
  // OpLog Chart
  chartTitle: string;
  chartUniqueOps: string;
  chartLiveNodes: string;
  chartTombstones: string;
  chartMemory: string;
  // Tab 02: Inspector
  inspectorLabel: string;
  btnTriggerGc: string;
  gcExecutedBanner: string;
  gcShaInvariant: string;
  gcPreserved: string;
  gcMismatch: string;
  rgaTreeHeading: string;
  rgaTreeHint: string;
  rgaTableHeading: string;
  spatialTableHeading: string;
  btnRemove: string;
  // Tab 03: SEC Proof
  secTitle: string;
  btnRerunProof: string;
  secStatusLabel: string;
  secPass: string;
  secFail: string;
  secVerifiedDetail: string;
  secExportTitle: string;
  btnCopyPayload: string;
  btnDownloadSnapshot: string;
  copiedToast: string;
  clipboardUnavailable: string;
  // Tab 04: Delta-State Anti-Entropy & Chaos
  deltaTitle: string;
  deltaSubtitle: string;
  churnLabel: string;
  replicasLabel: string;
  liveSavingsLabel: string;
  avgReductionLabel: string;
  peakReductionLabel: string;
  at50kOpsLabel: string;
  wireCurveTitle: string;
  legendNaiveFull: string;
  legendDeltaJson: string;
  legendDeltaCompact: string;
  curveTableTitle: string;
  chaosTitle: string;
  chaosSubtitle: string;
  chaosSeedLabel: string;
  chaosDupLabel: string;
  chaosDropLabel: string;
  chaosReorderLabel: string;
  btnRunChaos: string;
  btnRandomizeSeed: string;
  presetMild: string;
  presetStandard: string;
  presetExtreme: string;
  chaosVerdictPass: string;
  chaosVerdictFail: string;
  certTitle: string;
  btnDownloadCert: string;
  btnCopyCert: string;
  certSealLabel: string;
  // Tab 05: Kleppmann Cycle-Free Move-Tree CRDT
  moveTreeTitle: string;
  moveTreeSubtitle: string;
  btnFireCycleRace: string;
  btnFireRingRace: string;
  btnHealTree: string;
  btnResetTree: string;
  btnApplyMove: string;
  manualMoveTitle: string;
  moveTreeStatusLocked: string;
  moveTreeStatusDiverged: string;
  acyclicVerifiedBadge: string;
  undoLogTitle: string;
  moveTreeProofTitle: string;
  // Footer
  footerLeft: string;
  footerRight: string;
}

export const TRANSLATIONS: Record<Locale, WorkbenchCopy> = {
  EN: {
    kicker: 'FOUNDRY CRDT V3.0 // LOCAL-FIRST ENGINE (RGA + LWW + HLC/VC + MERKLE DELTA + KLEPPMANN MOVE-TREE)',
    title: 'Offline Split-Brain Convergence Workbench',
    subtitle:
      'Deterministic state-based & delta-state CRDT engine with zero central OT lock-in. Partition Saigon-Edge, Tokyo-Studio, and SanFrancisco-HQ, resolve concurrent A->B vs B->A Move-Tree cycle races, benchmark Merkle wire savings, and prove byte-identical SHA-256 convergence.',
    statusConverged: 'HASH(SGN) == HASH(TYO) == HASH(SFO)',
    statusPartitioned: 'SPLIT-BRAIN PARTITION ACTIVE',
    statusSyncRequired: 'SYNC REQUIRED',
    digestConvergedPrefix: 'CONVERGED SHA-256:',
    digestDivergedPrefix: 'DIVERGED HASHES:',
    kpiMeshTopology: 'MESH TOPOLOGY',
    kpiSevered: 'SEVERED (3x)',
    kpiFullMesh: 'FULL MESH',
    kpiConvergenceParity: 'CONVERGENCE PARITY',
    kpiLocked: '100% LOCKED',
    kpiDrift: '3-WAY DRIFT',
    kpiUniqueOps: 'UNIQUE CAUSAL OPS',
    kpiStabilityHorizon: 'STABILITY HORIZON',
    kpiRgaTombstones: 'RGA TOMBSTONES',
    kpiRgaHeap: 'RGA HEAP FOOTPRINT',
    tabArena: '01 // 3D DAG & ARENA',
    tabInspector: '02 // RGA & LWW',
    tabProof: '03 // SEC PROOF',
    tabDelta: '04 // DELTA & CHAOS',
    tabMoveTree: '05 // MOVE-TREE CRDT',
    loadingModule: 'LOADING ARCHITECTURAL WORKBENCH MODULE...',
    loading3dScene: 'INITIALIZING THREE.JS CAUSAL DAG VIEWPORT...',
    arena3dTitle: '3D CAUSAL VECTOR-CLOCK DAG & 3-REPLICA SYNC MESH',
    btnSeverLinks: 'SEVER NETWORK LINKS',
    btnRunStorm: 'RUN CONCURRENT EDIT STORM',
    btnHealConverge: 'HEAL PARTITION & CONVERGE',
    btnResetBaseline: 'RESET BASELINE',
    meshLinksLabel: 'MESH LINKS:',
    stabilityVectorLabel: 'STABILITY VECTOR:',
    linkUp: 'UP',
    linkSevered: 'SEVERED',
    badgePartitioned: 'PARTITIONED',
    badgeOnline: 'MESH ONLINE',
    digestLocked: '[LOCKED IDENTICAL]',
    digestDiverged: '[DIVERGED]',
    rgaBufferLabel: 'RGA SEQUENCE BUFFER',
    spatialBlueprintLabel: 'LWW-ELEMENT-SET BLUEPRINT',
    fieldLevelMerge: 'FIELD-LEVEL MERGE',
    btnPrefix: '+PREFIX',
    btnDel: '-DEL',
    btnDrag: 'DRAG',
    btnRename: 'RENAME',
    btnRecolor: 'RECOLOR',
    btnAddBlock: '+BLOCK',
    camCausalDag: 'CAM // CAUSAL DAG',
    camReplicaTop: 'CAM // REPLICA TOP',
    camMergeBridge: 'CAM // MERGE BRIDGE',
    legendCausal: 'CAUSAL EDGES & SPATIAL',
    legendTombstone: 'TOMBSTONE / SEVER',
    legendBarrier: 'PARTITION BARRIER',
    legendGossip: 'GOSSIP SYNC & SHA-256 LOCK',
    hudMeshTelemetry: '3D MESH TELEMETRY',
    hudLanes: 'LANES: SGN / TYO / SFO',
    hudClickHint: 'CLICK ANY 3D NODE TO INSPECT HLC',
    hudOrbitHint: 'DRAG VIEWPORT TO ORBIT CAMERA',
    hudSyncArcs: 'SYNC ARCS:',
    hudOpsGossiped: 'OPS GOSSIPED',
    hudClearSelection: 'CLEAR SELECTION',
    chartTitle: 'ANALYTICAL TELEMETRY // OP-LOG GROWTH & TOMBSTONE MEMORY PROFILE',
    chartUniqueOps: 'UNIQUE OPS',
    chartLiveNodes: 'LIVE RGA NODES',
    chartTombstones: 'TOMBSTONES',
    chartMemory: 'MEMORY (BYTES)',
    inspectorLabel: 'REPLICA INSPECTOR:',
    btnTriggerGc: 'TRIGGER CAUSAL TOMBSTONE GC',
    gcExecutedBanner: 'TOMBSTONE GC EXECUTED',
    gcShaInvariant: 'SHA-256 INVARIANT:',
    gcPreserved: 'PRESERVED 100%',
    gcMismatch: 'MISMATCH',
    rgaTreeHeading: 'RGA CHARACTER-CELL CAUSAL TREE',
    rgaTreeHint: 'CLICK ANY LIVE CELL TO EMIT REAL RgaDelete TOMBSTONE',
    rgaTableHeading: 'RGA CAUSAL ORDERING TABLE',
    spatialTableHeading: 'LWW-ELEMENT-SET SPATIAL REGISTERS',
    btnRemove: 'REMOVE',
    secTitle: 'STRONG EVENTUAL CONSISTENCY (SEC) // 6-PERMUTATION COMMUTATIVITY & IDEMPOTENCE VERIFIER',
    btnRerunProof: 'RUN 6-PERMUTATION PROOF NOW',
    secStatusLabel: 'MATHEMATICAL CONVERGENCE STATUS:',
    secPass: 'PROVEN 8 / 8 PASS',
    secFail: 'DIVERGENCE DETECTED',
    secVerifiedDetail: 'UNIQUE CRDT OPS ACROSS ALL 3! = 6 REPLICA ORDERS + REVERSE STREAM + DOUBLE REPLAY',
    secExportTitle: 'DELTA-CRDT SYNC SNAPSHOT EXPORTER',
    btnCopyPayload: 'COPY PAYLOAD',
    btnDownloadSnapshot: 'DOWNLOAD SNAPSHOT',
    copiedToast: 'COPIED TO CLIPBOARD',
    clipboardUnavailable: 'CLIPBOARD UNAVAILABLE',
    deltaTitle: 'DELTA-STATE ANTI-ENTROPY BANDWIDTH & MERKLE-CLOCK BENCHMARK',
    deltaSubtitle:
      'Compares Naive Full-State Snapshot Sync against Merkle-Clock Delta-State Causal Anti-Entropy across 100 to 50,000 operations and 1% to 30% offline churn.',
    churnLabel: 'OFFLINE CHURN RATE',
    replicasLabel: 'MESH REPLICAS',
    liveSavingsLabel: 'LIVE CLUSTER DELTA SAVINGS',
    avgReductionLabel: 'AVG WIRE REDUCTION',
    peakReductionLabel: 'PEAK REDUCTION (50K OPS)',
    at50kOpsLabel: '50K OPS TRANSFER (FULL VS DELTA)',
    wireCurveTitle: 'WIRE-BYTES COMPARISON CURVE (100 -> 50,000 OPS // LOG-SCALED AXIS)',
    legendNaiveFull: 'NAIVE FULL-STATE SNAPSHOT',
    legendDeltaJson: 'DELTA-STATE JSON ANTI-ENTROPY',
    legendDeltaCompact: 'DELTA-STATE COMPACT BINARY',
    curveTableTitle: 'BANDWIDTH SCALING MATRIX (SINGLE PEER & FULL-MESH ROUNDS)',
    chaosTitle: 'INTERACTIVE CHAOTIC FUZZY NETWORK DELIVERY SIMULATOR',
    chaosSubtitle:
      'Subjects SGN, TYO, and SFO to adversarial packet reordering, Nx frame duplication, and stochastic frame drops recovered via Merkle-Clock anti-entropy rounds to prove 100% identical SHA-256 convergence.',
    chaosSeedLabel: 'PRNG SEED',
    chaosDupLabel: 'DUPLICATION FACTOR',
    chaosDropLabel: 'FRAME DROP RATE',
    chaosReorderLabel: 'REORDER INTENSITY',
    btnRunChaos: 'EXECUTE CHAOS PROOF',
    btnRandomizeSeed: 'NEW SEED',
    presetMild: 'MILD WAN JITTER',
    presetStandard: '3X DUP + 25% DROP',
    presetExtreme: '4X DUP + 50% LOSS',
    chaosVerdictPass: 'CHAOTIC CONVERGENCE PROVEN // HASH(SGN) == HASH(TYO) == HASH(SFO)',
    chaosVerdictFail: 'CHAOTIC CONVERGENCE MISMATCH',
    certTitle: 'CONVERGENCE AUDIT CERTIFICATE EXPORTER (SHA-256 SEALED JSON)',
    btnDownloadCert: 'EXPORT AUDIT CERTIFICATE (.JSON)',
    btnCopyCert: 'COPY AUDIT JSON',
    certSealLabel: 'CERTIFICATE SEAL (SHA-256):',
    moveTreeTitle: 'KLEPPMANN CYCLE-FREE MOVE-TREE CRDT // CONCURRENT HIERARCHY REPARENTING',
    moveTreeSubtitle:
      'Resolves concurrent distributed tree moves (Saigon moves A->B while Tokyo moves B->A) using causal undo/redo log-replay in total Lamport order. Cycle-inducing moves flip deterministically to safe no-ops, guaranteeing an acyclic tree and identical SHA-256 across all replicas.',
    btnFireCycleRace: 'FIRE CONCURRENT A->B VS B->A CYCLE RACE',
    btnFireRingRace: '3-WAY RING RACE (A->B / B->C / C->A)',
    btnHealTree: 'HEAL & CONVERGE 3 REPLICAS',
    btnResetTree: 'RESET HIERARCHY',
    btnApplyMove: 'APPLY MOVE',
    manualMoveTitle: 'CUSTOM REPARENT OPERATION INJECTOR:',
    moveTreeStatusLocked: 'ACYCLIC TREE LOCKED // TREE_HASH(SGN) == TREE_HASH(TYO) == TREE_HASH(SFO)',
    moveTreeStatusDiverged: 'OFFLINE HIERARCHY RACE ACTIVE — CLICK HEAL TO EXECUTE UNDO/REDO REPLAY',
    acyclicVerifiedBadge: 'ACYCLIC: 100%',
    undoLogTitle: 'CAUSAL UNDO / REDO LOG-REPLAY TRACE',
    moveTreeProofTitle: '8-WAY MOVE-TREE SEC & ACYCLICITY PERMUTATION PROOF',
    footerLeft: 'FOUNDRY CRDT COLLAB V3.0 // .NET 10 RELAY + TYPESCRIPT DETERMINISTIC ENGINE TWIN',
    footerRight: 'PARITY: RGA + LWW + HLC/VC + MERKLE DELTA + KLEPPMANN MOVE-TREE + FIPS 180-4 SHA-256'
  },
  VI: {
    kicker: 'FOUNDRY CRDT V3.0 // ĐỘNG CƠ LOCAL-FIRST (RGA + LWW + HLC/VC + MERKLE DELTA + KLEPPMANN MOVE-TREE)',
    title: 'Bàn Thử Nghiệm Hội Tụ Split-Brain Ngoại Tuyến',
    subtitle:
      'Động cơ CRDT xác định trạng thái & delta-state không phụ thuộc máy chủ OT trung tâm. Chia cắt Saigon-Edge, Tokyo-Studio và SanFrancisco-HQ, giải quyết xung đột chu trình Move-Tree A->B vs B->A, đo băng thông Merkle và chứng minh hội tụ SHA-256 trùng khớp từng byte.',
    statusConverged: 'HASH(SGN) == HASH(TYO) == HASH(SFO)',
    statusPartitioned: 'ĐANG CHIA CẮT SPLIT-BRAIN',
    statusSyncRequired: 'CẦN ĐỒNG BỘ MẠNG',
    digestConvergedPrefix: 'SHA-256 HỘI TỤ:',
    digestDivergedPrefix: 'MÃ BĂM PHÂN KỲ:',
    kpiMeshTopology: 'CẤU TRÚC MẠNG',
    kpiSevered: 'NGẮT KẾT NỐI (3x)',
    kpiFullMesh: 'LƯỚI TOÀN PHẦN',
    kpiConvergenceParity: 'ĐỘ HỘI TỤ',
    kpiLocked: 'KHÓA 100%',
    kpiDrift: 'PHÂN KỲ 3 NHÁNH',
    kpiUniqueOps: 'THAO TÁC NHÂN QUẢ',
    kpiStabilityHorizon: 'NGƯỠNG ỔN ĐỊNH',
    kpiRgaTombstones: 'NÚT BIA MỘ RGA',
    kpiRgaHeap: 'BỘ NHỚ HEAP RGA',
    tabArena: '01 // DAG 3D & ARENA',
    tabInspector: '02 // RGA & LWW',
    tabProof: '03 // CHỨNG MINH SEC',
    tabDelta: '04 // DELTA & CHAOS',
    tabMoveTree: '05 // MOVE-TREE CRDT',
    loadingModule: 'ĐANG TẢI PHÂN HỆ KIẾN TRÚC...',
    loading3dScene: 'ĐANG KHỞI TẠO KHUNG NHÌN DAG 3D THREE.JS...',
    arena3dTitle: 'ĐỒ THỊ NHÂN QUẢ VECTOR-CLOCK 3D & LƯỚI ĐỒNG BỘ 3 BẢN SAO',
    btnSeverLinks: 'NGẮT KẾT NỐI MẠNG',
    btnRunStorm: 'CHẠY BÃO SỬA ĐỒNG THỜI',
    btnHealConverge: 'HÀN GẮN & HỘI TỤ MẠNG',
    btnResetBaseline: 'ĐẶT LẠI MỐC GỐC',
    meshLinksLabel: 'LIÊN KẾT LƯỚI:',
    stabilityVectorLabel: 'VECTOR ỔN ĐỊNH:',
    linkUp: 'KẾT NỐI',
    linkSevered: 'BỊ NGẮT',
    badgePartitioned: 'BỊ CHIA CẮT',
    badgeOnline: 'TRỰC TUYẾN',
    digestLocked: '[KHÓA TRÙNG KHỚP]',
    digestDiverged: '[PHÂN KỲ]',
    rgaBufferLabel: 'BỘ ĐỆM CHUỖI RGA',
    spatialBlueprintLabel: 'BẢN VẼ KHÔNG GIAN LWW-ELEMENT-SET',
    fieldLevelMerge: 'GỘP CẤP TRƯỜNG',
    btnPrefix: '+TIỀN TỐ',
    btnDel: '-XÓA',
    btnDrag: 'DI CHUYỂN',
    btnRename: 'ĐỔI TÊN',
    btnRecolor: 'ĐỔI MÀU',
    btnAddBlock: '+THÊM KHỐI',
    camCausalDag: 'CAM // DAG NHÂN QUẢ',
    camReplicaTop: 'CAM // NHÌN TỪ TRÊN',
    camMergeBridge: 'CAM // CẦU HỢP NHẤT',
    legendCausal: 'CẠNH NHÂN QUẢ & KHÔNG GIAN',
    legendTombstone: 'BIA MỘ / NGẮT MẠNG',
    legendBarrier: 'RÀO CHẮN PHÂN VÙNG',
    legendGossip: 'ĐỒNG BỘ GOSSIP & KHÓA SHA-256',
    hudMeshTelemetry: 'ĐO LƯỜNG LƯỚI 3D',
    hudLanes: 'LÀN BẢN SAO: SGN / TYO / SFO',
    hudClickHint: 'CHỌN NÚT 3D ĐỂ XEM CHI TIẾT HLC',
    hudOrbitHint: 'KÉO KHUNG HÌNH ĐỂ XOAY CAMERA',
    hudSyncArcs: 'CUNG ĐỒNG BỘ:',
    hudOpsGossiped: 'THAO TÁC ĐÃ TRUYỀN',
    hudClearSelection: 'BỎ CHỌN',
    chartTitle: 'PHÂN TÍCH ĐO LƯỜNG // TĂNG TRƯỞNG OP-LOG & BỘ NHỚ BIA MỘ',
    chartUniqueOps: 'THAO TÁC DUY NHẤT',
    chartLiveNodes: 'NÚT RGA SỐNG',
    chartTombstones: 'NÚT BIA MỘ',
    chartMemory: 'BỘ NHỚ (BYTES)',
    inspectorLabel: 'THANH TRA BẢN SAO:',
    btnTriggerGc: 'CHẠY THU GOM BIA MỘ (GC)',
    gcExecutedBanner: 'ĐÃ THỰC THI THU GOM BIA MỘ',
    gcShaInvariant: 'BẤT BIẾN SHA-256:',
    gcPreserved: 'BẢO TOÀN 100%',
    gcMismatch: 'SAI LỆCH',
    rgaTreeHeading: 'CÂY NHÂN QUẢ KÝ TỰ RGA',
    rgaTreeHint: 'NHẤN VÀO Ô KÝ TỰ SỐNG ĐỂ PHÁT THAO TÁC RgaDelete',
    rgaTableHeading: 'BẢNG THỨ TỰ NHÂN QUẢ RGA',
    spatialTableHeading: 'THANH GHI KHÔNG GIAN LWW-ELEMENT-SET',
    btnRemove: 'GỠ BỎ',
    secTitle: 'NHẤT QUÁN CUỐI CÙNG MẠNH (SEC) // KIỂM CHỨNG 6 HOÁN VỊ & LŨY ĐẲNG',
    btnRerunProof: 'CHẠY LẠI KIỂM CHỨNG 6 HOÁN VỊ',
    secStatusLabel: 'TRẠNG THÁI CHỨNG MINH TOÁN HỌC:',
    secPass: 'CHỨNG MINH ĐẠT 8 / 8',
    secFail: 'PHÁT HIỆN PHÂN KỲ',
    secVerifiedDetail: 'THAO TÁC CRDT TRÊN TẤT CẢ 3! = 6 THỨ TỰ BẢN SAO + ĐẢO NGƯỢC + LẶP KÉP',
    secExportTitle: 'XUẤT BẢN GHI ĐỒNG BỘ DELTA-CRDT',
    btnCopyPayload: 'SAO CHÉP DỮ LIỆU',
    btnDownloadSnapshot: 'TẢI XUỐNG SNAPSHOT',
    copiedToast: 'ĐÃ SAO CHÉP',
    clipboardUnavailable: 'KHÔNG THỂ SAO CHÉP',
    deltaTitle: 'ĐO HIỆU NĂNG BĂNG THÔNG DELTA-STATE ANTI-ENTROPY & MERKLE-CLOCK',
    deltaSubtitle:
      'So sánh đồng bộ toàn bộ trạng thái (Full-State) với Delta-State Anti-Entropy dùng Merkle-Clock trên quy mô 100 đến 50.000 thao tác và mức biến động ngoại tuyến 1% đến 30%.',
    churnLabel: 'TỶ LỆ BIẾN ĐỘNG NGOẠI TUYẾN',
    replicasLabel: 'SỐ BẢN SAO LƯỚI',
    liveSavingsLabel: 'TIẾT KIỆM THỰC TẾ TRÊN CỤM',
    avgReductionLabel: 'GIẢM BĂNG THÔNG TRUNG BÌNH',
    peakReductionLabel: 'GIẢM TỐI ĐA (50K OPS)',
    at50kOpsLabel: 'TRUYỀN TẢI 50K OPS (FULL VS DELTA)',
    wireCurveTitle: 'BIỂU ĐỒ SO SÁNH BYTE TRUYỀN TẢI (100 -> 50.000 OPS // TRỤC LOG)',
    legendNaiveFull: 'ĐỒNG BỘ FULL-STATE CỔ ĐIỂN',
    legendDeltaJson: 'DELTA-STATE JSON ANTI-ENTROPY',
    legendDeltaCompact: 'DELTA-STATE NHỊ PHÂN NÉN',
    curveTableTitle: 'MA TRẬN MỞ RỘNG BĂNG THÔNG (1 LIÊN KẾT & TOÀN LƯỚI)',
    chaosTitle: 'MÔ PHỎNG MẠNG HỖN LOẠN (ĐẢO THỨ TỰ + LẶP GÓI + RỚT KHUNG)',
    chaosSubtitle:
      'Đẩy SGN, TYO và SFO qua mạng WAN bất ổn: xáo trộn thứ tự gói, nhân bản Nx khung và làm rớt gói ngẫu nhiên, sau đó phục hồi bằng vòng sửa Merkle-Clock để chứng minh hội tụ SHA-256 100%.',
    chaosSeedLabel: 'HẠT GIỐNG PRNG',
    chaosDupLabel: 'HỆ SỐ NHÂN BẢN',
    chaosDropLabel: 'TỶ LỆ RỚT GÓI',
    chaosReorderLabel: 'MỨC ĐẢO THỨ TỰ',
    btnRunChaos: 'CHẠY KIỂM CHỨNG HỖN LOẠN',
    btnRandomizeSeed: 'ĐỔI HẠT GIỐNG',
    presetMild: 'NHIỄU WAN NHẸ',
    presetStandard: 'LẶP 3X + RỚT 25%',
    presetExtreme: 'LẶP 4X + MẤT 50%',
    chaosVerdictPass: 'CHỨNG MINH HỘI TỤ HỖN LOẠN // HASH(SGN) == HASH(TYO) == HASH(SFO)',
    chaosVerdictFail: 'PHÁT HIỆN SAI LỆCH HỘI TỤ',
    certTitle: 'XUẤT CHỨNG CHỈ KIỂM TOÁN HỘI TỤ (JSON NIÊM PHONG SHA-256)',
    btnDownloadCert: 'XUẤT CHỨNG CHỈ (.JSON)',
    btnCopyCert: 'SAO CHÉP JSON CHỨNG CHỈ',
    certSealLabel: 'DẤU NIÊM PHONG CHỨNG CHỈ (SHA-256):',
    moveTreeTitle: 'CÂY DI CHUYỂN PHI CHU TRÌNH KLEPPMANN // PHÂN CẤP ĐỒNG THỜI',
    moveTreeSubtitle:
      'Giải quyết cuộc đua di chuyển phân cấp (Saigon chuyển A->B đồng thời Tokyo chuyển B->A) bằng nhật ký hoàn tác/phát lại nhân quả theo thứ tự Lamport toàn phần. Thao tác gây chu trình bị bỏ qua an toàn, bảo toàn cây phi chu trình và mã băm SHA-256 đồng nhất trên 3 bản sao.',
    btnFireCycleRace: 'KÍCH HOẠT ĐUA CHU TRÌNH A->B VS B->A',
    btnFireRingRace: 'ĐUA VÒNG 3 NHÁNH (A->B / B->C / C->A)',
    btnHealTree: 'HÀN GẮN & HỘI TỤ 3 BẢN SAO',
    btnResetTree: 'ĐẶT LẠI CÂY PHÂN CẤP',
    btnApplyMove: 'ÁP DỤNG DI CHUYỂN',
    manualMoveTitle: 'CHÈN THAO TÁC CHUYỂN NHÁNH TÙY CHỌN:',
    moveTreeStatusLocked: 'KHÓA CÂY PHI CHU TRÌNH // TREE_HASH(SGN) == TREE_HASH(TYO) == TREE_HASH(SFO)',
    moveTreeStatusDiverged: 'ĐANG XUNG ĐỘT PHÂN CẤP NGOẠI TUYẾN — NHẤN HÀN GẮN ĐỂ CHẠY UNDO/REDO REPLAY',
    acyclicVerifiedBadge: 'PHI CHU TRÌNH: 100%',
    undoLogTitle: 'NHẬT KÝ HOÀN TÁC / PHÁT LẠI NHÂN QUẢ (UNDO / REDO TRACE)',
    moveTreeProofTitle: 'CHỨNG MINH 8 CHIỀU SEC & BẤT BIẾN PHI CHU TRÌNH MOVE-TREE',
    footerLeft: 'FOUNDRY CRDT COLLAB V3.0 // .NET 10 RELAY + ĐỘNG CƠ SONG SINH TYPESCRIPT',
    footerRight: 'TƯƠNG ĐỒNG: RGA + LWW + HLC/VC + MERKLE DELTA + KLEPPMANN MOVE-TREE + SHA-256'
  }
};
