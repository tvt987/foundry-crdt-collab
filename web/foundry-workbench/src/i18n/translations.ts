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
  tabExport: string;
  loadingModule: string;
  loading3dScene: string;
  // Stage & Command Rail
  arena3dTitle: string;
  btnSeverLinks: string;
  btnRunStorm: string;
  btnHealConverge: string;
  btnResetBaseline: string;
  btnCutawayChamber: string;
  btnModeObsidian: string;
  btnModeDaylight: string;
  btnProjectDocs: string;
  btnExportBrief: string;
  railCommandTitle: string;
  railReplicaTitle: string;
  railInspectorTitle: string;
  deepLabsTitle: string;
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
  camShutterMacro: string;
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
  // Living World CRDT Live Collaboration Bar
  collabBarTitle: string;
  collabAutoCycle: string;
  collabAutoActive: string;
  // Wave 19G Guided Tour & Procedural Web Audio Foley
  tourStart: string;
  tourStop: string;
  tourBadgePrefix: string;
  tourNextStop: string;
  soundOff: string;
  soundOn: string;
  soundUnavailable: string;
  // OpLog Chart
  chartTitle: string;
  chartUniqueOps: string;
  chartLiveNodes: string;
  chartTombstones: string;
  chartMemory: string;
  // Inspector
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
  // SEC Proof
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
  // Delta-State Anti-Entropy & Chaos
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
  // Kleppmann Move-Tree CRDT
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
    kicker: 'FOUNDRY CRDT V11 // LOCAL-FIRST CHRONOLOGY LOOM',
    title: 'FOUNDRY CRDT',
    subtitle: 'Local-First YATA/RGA & Split-Brain Convergence Studio',
    statusConverged: 'SHA-256 LOCKED',
    statusPartitioned: 'SPLIT-BRAIN',
    statusSyncRequired: 'SYNC READY',
    digestConvergedPrefix: 'SHA-256:',
    digestDivergedPrefix: 'DRIFT:',
    kpiMeshTopology: 'MESH',
    kpiSevered: 'SEVERED',
    kpiFullMesh: 'FULL MESH',
    kpiConvergenceParity: 'PARITY',
    kpiLocked: 'CONVERGED',
    kpiDrift: '3-WAY DRIFT',
    kpiUniqueOps: 'OPS',
    kpiStabilityHorizon: 'HORIZON',
    kpiRgaTombstones: 'TOMBS',
    kpiRgaHeap: 'HEAP',
    tabArena: '01 // SPATIAL ARENA',
    tabInspector: '02 // RGA & GC LAB',
    tabProof: '03 // SEC 6-PERM PROOF',
    tabDelta: '04 // MERKLE DELTA',
    tabMoveTree: '05 // MOVE-TREE CRDT',
    tabExport: '06 // WIRE & A4 PDF',
    loadingModule: 'LOADING DEEP CRDT WORKBENCH...',
    loading3dScene: 'INITIALIZING 3D CHRONOLOGY LOOM...',
    arena3dTitle: '3-LANE OPTICAL CHRONOLOGY LOOM & CAUSAL DAG',
    btnSeverLinks: 'SEVER LINKS',
    btnRunStorm: 'EDIT STORM',
    btnHealConverge: 'HEAL & MERGE',
    btnResetBaseline: 'RESET',
    btnCutawayChamber: 'CUTAWAY VAULT',
    btnModeObsidian: 'OBSIDIAN NIGHT',
    btnModeDaylight: 'DAYLIGHT STUDIO',
    btnProjectDocs: 'DOCS & TECH',
    btnExportBrief: 'A4 PROOF BRIEF',
    railCommandTitle: 'PARTITION & MERGE THEATER',
    railReplicaTitle: 'LIVE 3-REPLICA STATIONS',
    railInspectorTitle: 'HLC / VECTOR-CLOCK INSPECTOR',
    deepLabsTitle: 'ENGINEERING PROOF & VERIFICATION WORKBENCH',
    meshLinksLabel: 'LINKS:',
    stabilityVectorLabel: 'STABILITY VC:',
    linkUp: 'UP',
    linkSevered: 'CUT',
    badgePartitioned: 'ISOLATED',
    badgeOnline: 'SYNCED',
    digestLocked: '[LOCKED]',
    digestDiverged: '[DRIFT]',
    rgaBufferLabel: 'RGA SEQUENCE',
    spatialBlueprintLabel: 'LWW SPATIAL CAD',
    fieldLevelMerge: 'FIELD MERGE',
    btnPrefix: '+PREFIX',
    btnDel: '-DEL',
    btnDrag: 'MOVE',
    btnRename: 'RENAME',
    btnRecolor: 'TINT',
    btnAddBlock: '+NODE',
    camCausalDag: 'LOOM HERO',
    camShutterMacro: 'BLAST-DOOR',
    camReplicaTop: 'TOP-DOWN',
    camMergeBridge: 'MERGE BRIDGE',
    legendCausal: 'CAUSAL BRAID',
    legendTombstone: 'TOMBSTONE',
    legendBarrier: 'BLAST-DOOR GATE',
    legendGossip: 'GOSSIP ARCH',
    hudMeshTelemetry: '3D MESH TELEMETRY',
    hudLanes: 'LANES: SGN / TYO / SFO',
    hudClickHint: 'Click any 3D prism, monolith, shuttle, or blast-door to mutate',
    hudOrbitHint: 'Drag to orbit · Ctrl+Scroll to zoom',
    hudSyncArcs: 'SYNC ARCS:',
    hudOpsGossiped: 'OPS',
    hudClearSelection: 'CLEAR',
    collabBarTitle: 'LOOM AUTOMATA',
    collabAutoCycle: 'AUTO-CYCLE',
    collabAutoActive: 'AUTO ON',
    tourStart: 'Tour',
    tourStop: 'Stop Tour',
    tourBadgePrefix: 'TOUR',
    tourNextStop: 'NEXT',
    soundOff: 'Sound: OFF',
    soundOn: 'Sound: ON',
    soundUnavailable: 'Audio N/A',
    chartTitle: 'OP-LOG GROWTH & TOMBSTONE MEMORY PROFILE',
    chartUniqueOps: 'UNIQUE OPS',
    chartLiveNodes: 'LIVE RGA',
    chartTombstones: 'TOMBSTONES',
    chartMemory: 'HEAP (BYTES)',
    inspectorLabel: 'REPLICA:',
    btnTriggerGc: 'RUN TOMBSTONE GC',
    gcExecutedBanner: 'TOMBSTONE GC COMPLETE',
    gcShaInvariant: 'SHA-256 INVARIANT:',
    gcPreserved: '100% PRESERVED',
    gcMismatch: 'MISMATCH',
    rgaTreeHeading: 'RGA CHARACTER-CELL CAUSAL TREE',
    rgaTreeHint: 'Click any live cell to emit RgaDelete tombstone',
    rgaTableHeading: 'RGA CAUSAL ORDER TABLE',
    spatialTableHeading: 'LWW-ELEMENT-SET SPATIAL REGISTERS',
    btnRemove: 'DEL',
    secTitle: 'STRONG EVENTUAL CONSISTENCY (SEC) // 6-PERMUTATION VERIFIER',
    btnRerunProof: 'RERUN 6-PERM PROOF',
    secStatusLabel: 'CONVERGENCE STATUS:',
    secPass: 'PROVEN 8 / 8 PASS',
    secFail: 'DIVERGENCE DETECTED',
    secVerifiedDetail: 'OPS ACROSS ALL 3! = 6 ORDERS + REVERSE + DOUBLE REPLAY',
    secExportTitle: 'CANONICAL FOUNDRY_CRDT_V1 WIRE EXPORTER',
    btnCopyPayload: 'COPY PAYLOAD',
    btnDownloadSnapshot: 'DOWNLOAD SNAPSHOT',
    copiedToast: 'COPIED',
    clipboardUnavailable: 'CLIPBOARD BLOCKED',
    deltaTitle: 'DELTA-STATE ANTI-ENTROPY & MERKLE-CLOCK BENCHMARK',
    deltaSubtitle:
      'Compares Full-State Snapshot Sync against Merkle-Clock Delta Anti-Entropy across 100 to 50,000 ops and 1%-30% churn.',
    churnLabel: 'OFFLINE CHURN',
    replicasLabel: 'REPLICAS',
    liveSavingsLabel: 'LIVE WIRE SAVINGS',
    avgReductionLabel: 'AVG REDUCTION',
    peakReductionLabel: 'PEAK (50K OPS)',
    at50kOpsLabel: '50K OPS WIRE',
    wireCurveTitle: 'WIRE-BYTES SCALING CURVE (100 -> 50,000 OPS)',
    legendNaiveFull: 'FULL-STATE SNAPSHOT',
    legendDeltaJson: 'DELTA JSON',
    legendDeltaCompact: 'DELTA COMPACT BINARY',
    curveTableTitle: 'BANDWIDTH SCALING MATRIX',
    chaosTitle: 'CHAOTIC WAN PACKET DELIVERY SIMULATOR',
    chaosSubtitle:
      'Subjects SGN, TYO, and SFO to reordering, duplication, and frame drops repaired via Merkle-Clock anti-entropy.',
    chaosSeedLabel: 'PRNG SEED',
    chaosDupLabel: 'DUPLICATION',
    chaosDropLabel: 'DROP RATE',
    chaosReorderLabel: 'REORDER',
    btnRunChaos: 'RUN CHAOS',
    btnRandomizeSeed: 'NEW SEED',
    presetMild: 'MILD WAN',
    presetStandard: '3X DUP + 25% DROP',
    presetExtreme: '4X DUP + 50% LOSS',
    chaosVerdictPass: 'CHAOTIC CONVERGENCE PROVEN // SHA-256 LOCKED',
    chaosVerdictFail: 'CONVERGENCE MISMATCH',
    certTitle: 'SHA-256 SEALED CONVERGENCE AUDIT CERTIFICATE',
    btnDownloadCert: 'EXPORT AUDIT JSON',
    btnCopyCert: 'COPY AUDIT JSON',
    certSealLabel: 'SEAL SHA-256:',
    moveTreeTitle: 'KLEPPMANN CYCLE-FREE MOVE-TREE CRDT',
    moveTreeSubtitle:
      'Resolves concurrent A->B vs B->A moves using causal undo/redo replay in total Lamport order, preventing cycles deterministically.',
    btnFireCycleRace: 'FIRE A->B VS B->A RACE',
    btnFireRingRace: '3-WAY RING RACE',
    btnHealTree: 'HEAL TREE',
    btnResetTree: 'RESET TREE',
    btnApplyMove: 'APPLY MOVE',
    manualMoveTitle: 'REPARENT INJECTOR:',
    moveTreeStatusLocked: 'ACYCLIC TREE LOCKED // IDENTICAL SHA-256',
    moveTreeStatusDiverged: 'OFFLINE RACE ACTIVE — CLICK HEAL TO REPLAY',
    acyclicVerifiedBadge: 'ACYCLIC 100%',
    undoLogTitle: 'CAUSAL UNDO / REDO LOG TRACE',
    moveTreeProofTitle: '8-WAY MOVE-TREE SEC & ACYCLICITY PROOF',
    footerLeft: 'FOUNDRY CRDT COLLAB // .NET 10 + TYPESCRIPT DETERMINISTIC TWIN',
    footerRight: 'RGA + LWW + HLC/VC + MERKLE DELTA + KLEPPMANN MOVE-TREE + SHA-256',
  },
  VI: {
    kicker: 'FOUNDRY CRDT V11 // KHUNG DỆT NHÂN QUẢ LOCAL-FIRST',
    title: 'FOUNDRY CRDT',
    subtitle: 'Studio Hội Tụ YATA/RGA & Split-Brain Ngoại Tuyến',
    statusConverged: 'KHÓA SHA-256',
    statusPartitioned: 'PHÂN VÙNG',
    statusSyncRequired: 'CHỜ GỘP',
    digestConvergedPrefix: 'SHA-256:',
    digestDivergedPrefix: 'PHÂN KỲ:',
    kpiMeshTopology: 'LƯỚI',
    kpiSevered: 'NGẮT MẠNG',
    kpiFullMesh: 'TOÀN LƯỚI',
    kpiConvergenceParity: 'HỘI TỤ',
    kpiLocked: 'ĐỒNG NHẤT',
    kpiDrift: 'LỆCH 3 NHÁNH',
    kpiUniqueOps: 'LỆNH',
    kpiStabilityHorizon: 'MỐC ỔN',
    kpiRgaTombstones: 'BIA MỘ',
    kpiRgaHeap: 'BỘ NHỚ',
    tabArena: '01 // KHÔNG GIAN CAD',
    tabInspector: '02 // RGA & THU GOM GC',
    tabProof: '03 // CHỨNG MINH SEC',
    tabDelta: '04 // MERKLE DELTA',
    tabMoveTree: '05 // CÂY MOVE-TREE',
    tabExport: '06 // WIRE & BẢN IN A4',
    loadingModule: 'ĐANG TẢI PHÂN HỆ CRDT...',
    loading3dScene: 'ĐANG KHỞI TẠO KHUNG 3D...',
    arena3dTitle: 'KHUNG DỆT QUANG HỌC 3 LÀN & DAG NHÂN QUẢ',
    btnSeverLinks: 'NGẮT MẠNG',
    btnRunStorm: 'BÃO CHỈNH SỬA',
    btnHealConverge: 'HÀN GẮN & GỘP',
    btnResetBaseline: 'ĐẶT LẠI',
    btnCutawayChamber: 'MẶT CẮT HẦM',
    btnModeObsidian: 'ĐÊM OBSIDIAN',
    btnModeDaylight: 'SÁNG NGÀY',
    btnProjectDocs: 'TÀI LIỆU',
    btnExportBrief: 'BẢN IN A4',
    railCommandTitle: 'ĐIỀU KHIỂN PHÂN VÙNG & GỘP',
    railReplicaTitle: '3 TRẠM BẢN SAO TRỰC TIẾP',
    railInspectorTitle: 'THANH TRA HLC / VECTOR-CLOCK',
    deepLabsTitle: 'PHÒNG KIỂM CHỨNG & PHÂN TÍCH CHUYÊN SÂU',
    meshLinksLabel: 'KẾT NỐI:',
    stabilityVectorLabel: 'VECTOR ỔN ĐỊNH:',
    linkUp: 'MỞ',
    linkSevered: 'NGẮT',
    badgePartitioned: 'CÔ LẬP',
    badgeOnline: 'ĐỒNG BỘ',
    digestLocked: '[KHÓA]',
    digestDiverged: '[LỆCH]',
    rgaBufferLabel: 'CHUỖI RGA',
    spatialBlueprintLabel: 'BẢN VẼ LWW CAD',
    fieldLevelMerge: 'GỘP TRƯỜNG',
    btnPrefix: '+TIỀN TỐ',
    btnDel: '-XÓA',
    btnDrag: 'DỊCH',
    btnRename: 'ĐỔI TÊN',
    btnRecolor: 'MÀU',
    btnAddBlock: '+KHỐI',
    camCausalDag: 'TOÀN CẢNH',
    camShutterMacro: 'CỬA PHÂN VÙNG',
    camReplicaTop: 'NHÌN TRÊN',
    camMergeBridge: 'CẦU HỘI TỤ',
    legendCausal: 'NHÂN QUẢ',
    legendTombstone: 'BIA MỘ',
    legendBarrier: 'CỬA CHỐNG NỔ',
    legendGossip: 'CẦU GOSSIP',
    hudMeshTelemetry: 'ĐO LƯỜNG 3D',
    hudLanes: 'LÀN: SGN / TYO / SFO',
    hudClickHint: 'Nhấn khối 3D, trụ, con thoi hay cửa phân vùng để thao tác',
    hudOrbitHint: 'Kéo xoay · Ctrl+Cuộn để thu phóng',
    hudSyncArcs: 'CUNG SYNC:',
    hudOpsGossiped: 'LỆNH',
    hudClearSelection: 'BỎ CHỌN',
    collabBarTitle: 'CƠ KHÍ KHUNG DỆT',
    collabAutoCycle: 'TỰ ĐỘNG',
    collabAutoActive: 'ĐANG TỰ ĐỘNG',
    tourStart: 'Tham Quan',
    tourStop: 'Dừng Tour',
    tourBadgePrefix: 'THAM QUAN',
    tourNextStop: 'TIẾP',
    soundOff: 'Âm Thanh: TẮT',
    soundOn: 'Âm Thanh: BẬT',
    soundUnavailable: 'Không Có Âm',
    chartTitle: 'TĂNG TRƯỞNG OP-LOG & BỘ NHỚ BIA MỘ',
    chartUniqueOps: 'LỆNH DUY NHẤT',
    chartLiveNodes: 'NÚT SỐNG',
    chartTombstones: 'BIA MỘ',
    chartMemory: 'BỘ NHỚ (B)',
    inspectorLabel: 'BẢN SAO:',
    btnTriggerGc: 'CHẠY THU GOM GC',
    gcExecutedBanner: 'HOÀN TẤT THU GOM BIA MỘ',
    gcShaInvariant: 'BẤT BIẾN SHA-256:',
    gcPreserved: 'BẢO TOÀN 100%',
    gcMismatch: 'SAI LỆCH',
    rgaTreeHeading: 'CÂY KÝ TỰ NHÂN QUẢ RGA',
    rgaTreeHint: 'Nhấn ô sống để phát bia mộ RgaDelete',
    rgaTableHeading: 'BẢNG THỨ TỰ NHÂN QUẢ RGA',
    spatialTableHeading: 'THANH GHI KHÔNG GIAN LWW',
    btnRemove: 'XÓA',
    secTitle: 'NHẤT QUÁN CUỐI CÙNG MẠNH (SEC) // 6 HOÁN VỊ',
    btnRerunProof: 'CHẠY LẠI 6 HOÁN VỊ',
    secStatusLabel: 'TRẠNG THÁI HỘI TỤ:',
    secPass: 'CHỨNG MINH 8 / 8 ĐẠT',
    secFail: 'PHÁT HIỆN LỆCH',
    secVerifiedDetail: 'LỆNH TRÊN 6 THỨ TỰ + ĐẢO NGƯỢC + LẶP KÉP',
    secExportTitle: 'XUẤT KHUNG FOUNDRY_CRDT_V1',
    btnCopyPayload: 'SAO CHÉP',
    btnDownloadSnapshot: 'TẢI SNAPSHOT',
    copiedToast: 'ĐÃ SAO CHÉP',
    clipboardUnavailable: 'KHÔNG SAO CHÉP ĐƯỢC',
    deltaTitle: 'ĐO BĂNG THÔNG DELTA-STATE & MERKLE-CLOCK',
    deltaSubtitle:
      'So sánh Full-State với Delta-State Merkle-Clock trên quy mô 100 đến 50.000 thao tác (biến động 1%-30%).',
    churnLabel: 'BIẾN ĐỘNG',
    replicasLabel: 'BẢN SAO',
    liveSavingsLabel: 'TIẾT KIỆM CỤM',
    avgReductionLabel: 'GIẢM TRUNG BÌNH',
    peakReductionLabel: 'ĐỈNH (50K LỆNH)',
    at50kOpsLabel: 'TẢI 50K LỆNH',
    wireCurveTitle: 'BIỂU ĐỒ BYTE TRUYỀN TẢI (100 -> 50.000 LỆNH)',
    legendNaiveFull: 'FULL-STATE CỔ ĐIỂN',
    legendDeltaJson: 'DELTA JSON',
    legendDeltaCompact: 'DELTA NHỊ PHÂN',
    curveTableTitle: 'MA TRẬN MỞ RỘNG BĂNG THÔNG',
    chaosTitle: 'MÔ PHỎNG MẠNG WAN HỖN LOẠN',
    chaosSubtitle:
      'Kiểm chứng SGN, TYO, SFO chịu đảo gói, nhân bản và rớt khung, tự phục hồi bằng Merkle-Clock.',
    chaosSeedLabel: 'HẠT GIỐNG',
    chaosDupLabel: 'NHÂN BẢN',
    chaosDropLabel: 'RỚT GÓI',
    chaosReorderLabel: 'ĐẢO GÓI',
    btnRunChaos: 'CHẠY CHAOS',
    btnRandomizeSeed: 'ĐỔI SEED',
    presetMild: 'NHIỄU NHẸ',
    presetStandard: '3X LẶP + 25% RỚT',
    presetExtreme: '4X LẶP + 50% MẤT',
    chaosVerdictPass: 'HỘI TỤ HỖN LOẠN ĐẠT // KHÓA SHA-256',
    chaosVerdictFail: 'SAI LỆCH HỘI TỤ',
    certTitle: 'CHỨNG CHỈ KIỂM TOÁN HỘI TỤ SHA-256',
    btnDownloadCert: 'TẢI CHỨNG CHỈ JSON',
    btnCopyCert: 'SAO CHÉP JSON',
    certSealLabel: 'NIÊM PHONG:',
    moveTreeTitle: 'CÂY MOVE-TREE PHI CHU TRÌNH KLEPPMANN',
    moveTreeSubtitle:
      'Giải quyết đua A->B và B->A bằng nhật ký undo/redo theo thứ tự Lamport toàn phần, triệt tiêu chu trình.',
    btnFireCycleRace: 'ĐUA A->B VS B->A',
    btnFireRingRace: 'ĐUA VÒNG 3 NHÁNH',
    btnHealTree: 'HÀN GẮN CÂY',
    btnResetTree: 'ĐẶT LẠI CÂY',
    btnApplyMove: 'ÁP DỤNG',
    manualMoveTitle: 'CHÈN LỆNH CHUYỂN:',
    moveTreeStatusLocked: 'KHÓA CÂY PHI CHU TRÌNH // SHA-256 ĐỒNG NHẤT',
    moveTreeStatusDiverged: 'ĐANG ĐUA NGOẠI TUYẾN — NHẤN HÀN GẮN ĐỂ PHÁT LẠI',
    acyclicVerifiedBadge: 'PHI CHU TRÌNH 100%',
    undoLogTitle: 'NHẬT KÝ HOÀN TÁC / PHÁT LẠI NHÂN QUẢ',
    moveTreeProofTitle: 'CHỨNG MINH 8 CHIỀU SEC & PHI CHU TRÌNH',
    footerLeft: 'FOUNDRY CRDT COLLAB // .NET 10 + BẢN SONG SINH TYPESCRIPT',
    footerRight: 'RGA + LWW + HLC/VC + MERKLE DELTA + MOVE-TREE + SHA-256',
  },
};
