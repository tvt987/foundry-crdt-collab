import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClusterGcSummary,
  SplitBrainCluster,
  verifyStrongEventualConsistency
} from './engines/crdtEngine';
import { Locale, TRANSLATIONS } from './i18n/translations';
import { SplitBrainArena } from './components/SplitBrainArena';
import { matchStudioShortcut } from './utils/studioMotion';

const LazyRgaSpatialInspector = lazy(() =>
  import('./components/RgaSpatialInspector').then((m) => ({ default: m.RgaSpatialInspector }))
);
const LazySecProofWorkbench = lazy(() =>
  import('./components/SecProofWorkbench').then((m) => ({ default: m.SecProofWorkbench }))
);
const LazyDeltaAntiEntropyWorkbench = lazy(() =>
  import('./components/DeltaAntiEntropyWorkbench').then((m) => ({
    default: m.DeltaAntiEntropyWorkbench
  }))
);
const LazyMoveTreeWorkbench = lazy(() =>
  import('./components/MoveTreeWorkbench').then((m) => ({ default: m.MoveTreeWorkbench }))
);

type WorkbenchTab = 'ARENA' | 'INSPECTOR' | 'PROOF' | 'DELTA' | 'MOVETREE';
const WORKBENCH_TABS: readonly WorkbenchTab[] = ['ARENA', 'INSPECTOR', 'PROOF', 'DELTA', 'MOVETREE'];

const COLOR_CYCLE = ['#3730A3', '#059669', '#DC2626', '#D97706', '#0F766E'];
const RENAME_BANK: Record<string, string[]> = {
  SGN: ['Saigon Edge Ingress', 'SGN Mesh Router', 'VN Gateway Core'],
  TYO: ['Tokyo Studio Relay', 'APAC Ingress GW', 'TYO Sync Hub'],
  SFO: ['SF HQ Control Plane', 'US-West Core GW', 'SFO Consensus Hub']
};

function createInitialCluster(): SplitBrainCluster {
  const cluster = new SplitBrainCluster();
  cluster.seedBaselineBlueprint();
  cluster.runConcurrentEditStorm(true);
  return cluster;
}

export const App: React.FC = () => {
  const clusterRef = useRef<SplitBrainCluster | null>(null);
  if (!clusterRef.current) {
    clusterRef.current = createInitialCluster();
  }

  const [revision, setRevision] = useState(0);
  const [locale, setLocale] = useState<Locale>('EN');
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('ARENA');
  const [selectedReplicaId, setSelectedReplicaId] = useState<string>('SGN');
  const [healPulseId, setHealPulseId] = useState(0);
  const [lastGcSummary, setLastGcSummary] = useState<ClusterGcSummary | null>(null);
  const [isScenePaused, setIsScenePaused] = useState(false);
  const [cameraResetSeq, setCameraResetSeq] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const action = matchStudioShortcut(ev, WORKBENCH_TABS.length);
      if (!action) return;
      switch (action.type) {
        case 'tab':
          setActiveTab(WORKBENCH_TABS[action.index]);
          break;
        case 'togglePlay':
          ev.preventDefault();
          setIsScenePaused((prev) => !prev);
          break;
        case 'resetCamera':
          setCameraResetSeq((n) => n + 1);
          break;
        case 'toggleLocale':
          setLocale((prev) => (prev === 'EN' ? 'VI' : 'EN'));
          break;
        case 'toggleShortcuts':
          setShowShortcuts((prev) => !prev);
          break;
        case 'closeShortcuts':
          setShowShortcuts(false);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const renameIdxRef = useRef<Record<string, number>>({ SGN: 0, TYO: 0, SFO: 0 });
  const colorIdxRef = useRef<Record<string, number>>({ SGN: 0, TYO: 1, SFO: 2 });
  const addedBlockCounterRef = useRef(1);

  const bump = () => setRevision((r) => r + 1);
  const copy = TRANSLATIONS[locale];
  const cluster = clusterRef.current;

  const snapshot = useMemo(() => {
    void revision;
    return cluster.getSnapshot();
  }, [cluster, revision]);

  const allOperations = useMemo(() => {
    void revision;
    return cluster.collectAllUniqueOperations();
  }, [cluster, revision]);

  const metricsHistory = useMemo(() => {
    void revision;
    return [...cluster.metricsHistory];
  }, [cluster, revision]);

  const selectedRgaNodes = useMemo(() => {
    void revision;
    if (activeTab !== 'INSPECTOR') return [];
    return cluster.replicas[selectedReplicaId]?.rga.linearizeAll() ?? [];
  }, [cluster, selectedReplicaId, activeTab, revision]);

  const secProof = useMemo(() => {
    void revision;
    if (activeTab !== 'PROOF' && activeTab !== 'DELTA') return null;
    return verifyStrongEventualConsistency(allOperations);
  }, [allOperations, activeTab, revision]);

  const jsonExport = useMemo(() => {
    void revision;
    if (activeTab !== 'PROOF') return '';
    return cluster.exportDeltaSnapshotJson();
  }, [cluster, activeTab, revision]);

  const binaryExport = useMemo(() => {
    void revision;
    if (activeTab !== 'PROOF') return { byteLength: 0, base64: '', hexPreview: '' };
    return cluster.exportCompactBinaryBase64();
  }, [cluster, activeTab, revision]);

  const handleSeverLinks = () => {
    cluster.severAllLinks();
    bump();
  };

  const handleRunStorm = () => {
    cluster.runConcurrentEditStorm(true);
    bump();
  };

  const handleHealConverge = () => {
    cluster.healAndConverge();
    setHealPulseId((n) => n + 1);
    bump();
  };

  const handleResetBaseline = () => {
    const fresh = new SplitBrainCluster();
    fresh.seedBaselineBlueprint();
    clusterRef.current = fresh;
    setLastGcSummary(null);
    setHealPulseId((n) => n + 1);
    bump();
  };

  const handleReplicaTextChange = (replicaId: string, nextText: string) => {
    cluster.applyReplicaTextEdit(replicaId, nextText);
    bump();
  };

  const handleQuickPrefix = (replicaId: string) => {
    const rep = cluster.replicas[replicaId];
    if (!rep) return;
    const ops = rep.localInsertText(0, `${replicaId}::`);
    cluster.propagateIfConnected(replicaId, ops);
    bump();
  };

  const handleQuickDeleteLast = (replicaId: string) => {
    const rep = cluster.replicas[replicaId];
    if (!rep || rep.rga.liveNodeCount === 0) return;
    const op = rep.localDeleteAt(rep.rga.liveNodeCount - 1);
    if (op) {
      cluster.propagateIfConnected(replicaId, [op]);
      bump();
    }
  };

  const handleSpatialNudge = (replicaId: string, elementId: string) => {
    const rep = cluster.replicas[replicaId];
    const current = rep?.spatial.getLiveElements().find((e) => e.id === elementId);
    if (!current) return;
    const nx = ((current.x + 28) % 240) + 18;
    const ny = ((current.y + 22) % 165) + 18;
    cluster.applyReplicaSpatialMove(replicaId, elementId, nx, ny);
    bump();
  };

  const handleSpatialRename = (replicaId: string, elementId: string) => {
    const bank = RENAME_BANK[replicaId] ?? ['Blueprint Module'];
    const idx = (renameIdxRef.current[replicaId] ?? 0) % bank.length;
    renameIdxRef.current[replicaId] = idx + 1;
    cluster.applyReplicaSpatialRename(replicaId, elementId, bank[idx]);
    bump();
  };

  const handleSpatialColor = (replicaId: string, elementId: string) => {
    const idx = (colorIdxRef.current[replicaId] ?? 0) % COLOR_CYCLE.length;
    colorIdxRef.current[replicaId] = idx + 1;
    cluster.applyReplicaSpatialStyle(replicaId, elementId, COLOR_CYCLE[idx]);
    bump();
  };

  const handleSpatialAdd = (replicaId: string) => {
    const num = addedBlockCounterRef.current++;
    const x = 24 + ((num * 53) % 220);
    const y = 30 + ((num * 37) % 155);
    const fill = COLOR_CYCLE[num % COLOR_CYCLE.length];
    cluster.applyReplicaSpatialUpsert(
      replicaId,
      `NODE-${replicaId}-${num}`,
      x,
      y,
      146,
      58,
      `${replicaId} Unit #${num}`,
      fill
    );
    bump();
  };

  const handleTombstoneNode = (replicaId: string, nodeKey: string) => {
    const rep = cluster.replicas[replicaId];
    if (!rep) return;
    const op = rep.localDeleteNode(nodeKey);
    cluster.propagateIfConnected(replicaId, [op]);
    bump();
  };

  const handleTriggerGc = () => {
    const summary = cluster.collectTombstonesAcrossCluster();
    setLastGcSummary(summary);
    bump();
  };

  const handleDeleteSpatial = (replicaId: string, elementId: string) => {
    cluster.applyReplicaSpatialRemove(replicaId, elementId);
    bump();
  };

  const maxTombstones = Math.max(
    snapshot.replicas.SGN.rgaTombstones,
    snapshot.replicas.TYO.rgaTombstones,
    snapshot.replicas.SFO.rgaTombstones
  );

  const maxBytes = Math.max(
    snapshot.replicas.SGN.rgaEstimatedBytes,
    snapshot.replicas.TYO.rgaEstimatedBytes,
    snapshot.replicas.SFO.rgaEstimatedBytes
  );

  const tabFallback = (
    <div className="spec-sheet">
      <div className="blueprint-skeleton tab-skeleton" role="status" aria-live="polite">
        <div className="skeleton-badge">{copy.loadingModule}</div>
      </div>
    </div>
  );

  return (
    <div className="workbench-shell">
      {/* Top Architectural Title Block */}
      <header className="title-block">
        <div>
          <div className="title-kicker">{copy.kicker}</div>
          <h1 className="title-heading">{copy.title}</h1>
          <p className="title-sub">{copy.subtitle}</p>
        </div>

        <div className="title-meta">
          <div className="title-meta-row">
            <div className="lang-toggle" role="group" aria-label="Language switch">
              <button
                type="button"
                className={`lang-btn ${locale === 'EN' ? 'active' : ''}`}
                aria-pressed={locale === 'EN'}
                onClick={() => setLocale('EN')}
              >
                EN
              </button>
              <button
                type="button"
                className={`lang-btn ${locale === 'VI' ? 'active' : ''}`}
                aria-pressed={locale === 'VI'}
                onClick={() => setLocale('VI')}
              >
                VI
              </button>
            </div>

            <button
              type="button"
              className={`shortcut-trigger-btn ${showShortcuts ? 'active' : ''}`}
              aria-expanded={showShortcuts}
              aria-label={locale === 'VI' ? 'Phím tắt Studio (?)' : 'Studio Keyboard Shortcuts (?)'}
              title={locale === 'VI' ? 'Phím tắt (?)' : 'Keyboard Shortcuts (?)'}
              onClick={() => setShowShortcuts((prev) => !prev)}
            >
              ?
            </button>

            <div
              className={`status-pill ${
                snapshot.converged ? 'converged' : snapshot.partitioned ? 'diverged' : 'partitioned'
              }`}
            >
              <span className="status-dot" />
              {snapshot.converged
                ? copy.statusConverged
                : snapshot.partitioned
                  ? copy.statusPartitioned
                  : copy.statusSyncRequired}
            </div>
          </div>

          <div className="digest-summary">
            {snapshot.convergedHash
              ? `${copy.digestConvergedPrefix} ${snapshot.convergedHash.slice(0, 24)}...`
              : `${copy.digestDivergedPrefix} SGN:${snapshot.replicas.SGN.stateHash.slice(0, 8)} | TYO:${snapshot.replicas.TYO.stateHash.slice(0, 8)} | SFO:${snapshot.replicas.SFO.stateHash.slice(0, 8)}`}
          </div>
        </div>
      </header>

      {/* Architectural Telemetry Strip */}
      <div className="telemetry-strip">
        <div className="telemetry-cell">
          <div className="telemetry-label">{copy.kpiMeshTopology}</div>
          <div className={`telemetry-value ${snapshot.partitioned ? 'vermilion' : 'forest'}`}>
            {snapshot.partitioned ? copy.kpiSevered : copy.kpiFullMesh}
          </div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">{copy.kpiConvergenceParity}</div>
          <div className={`telemetry-value ${snapshot.converged ? 'forest' : 'amber'}`}>
            {snapshot.converged ? copy.kpiLocked : copy.kpiDrift}
          </div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">{copy.kpiUniqueOps}</div>
          <div className="telemetry-value indigo">{snapshot.totalUniqueOps}</div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">{copy.kpiStabilityHorizon}</div>
          <div className="telemetry-value">L-{snapshot.stabilityHorizon}</div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">{copy.kpiRgaTombstones}</div>
          <div className={`telemetry-value ${maxTombstones > 0 ? 'amber' : 'forest'}`}>{maxTombstones}</div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">{copy.kpiRgaHeap}</div>
          <div className="telemetry-value">{(maxBytes / 1024).toFixed(2)} KB</div>
        </div>
      </div>

      {/* 5 Rich Interactive Workbench Tabs */}
      <nav className="tab-bar" role="tablist" aria-label="Workbench Views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ARENA'}
          className={`tab-btn ${activeTab === 'ARENA' ? 'active' : ''}`}
          onClick={() => setActiveTab('ARENA')}
        >
          {copy.tabArena}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'INSPECTOR'}
          className={`tab-btn ${activeTab === 'INSPECTOR' ? 'active' : ''}`}
          onClick={() => setActiveTab('INSPECTOR')}
        >
          {copy.tabInspector}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'PROOF'}
          className={`tab-btn ${activeTab === 'PROOF' ? 'active' : ''}`}
          onClick={() => setActiveTab('PROOF')}
        >
          {copy.tabProof}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'DELTA'}
          className={`tab-btn ${activeTab === 'DELTA' ? 'active' : ''}`}
          onClick={() => setActiveTab('DELTA')}
        >
          {copy.tabDelta}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'MOVETREE'}
          className={`tab-btn ${activeTab === 'MOVETREE' ? 'active' : ''}`}
          onClick={() => setActiveTab('MOVETREE')}
        >
          {copy.tabMoveTree}
        </button>
      </nav>

      {/* Active Tab Content */}
      <main>
        {activeTab === 'ARENA' && (
          <SplitBrainArena
            snapshot={snapshot}
            operations={allOperations}
            metricsHistory={metricsHistory}
            healPulseId={healPulseId}
            copy={copy}
            locale={locale}
            isScenePaused={isScenePaused}
            onToggleScenePause={() => setIsScenePaused((prev) => !prev)}
            cameraResetSeq={cameraResetSeq}
            onResetCamera={() => setCameraResetSeq((n) => n + 1)}
            onSeverLinks={handleSeverLinks}
            onRunStorm={handleRunStorm}
            onHealConverge={handleHealConverge}
            onResetBaseline={handleResetBaseline}
            onReplicaTextChange={handleReplicaTextChange}
            onQuickPrefix={handleQuickPrefix}
            onQuickDeleteLast={handleQuickDeleteLast}
            onSpatialNudge={handleSpatialNudge}
            onSpatialRename={handleSpatialRename}
            onSpatialColor={handleSpatialColor}
            onSpatialAdd={handleSpatialAdd}
          />
        )}

        {activeTab === 'INSPECTOR' && (
          <Suspense fallback={tabFallback}>
            <LazyRgaSpatialInspector
              snapshot={snapshot}
              selectedReplicaId={selectedReplicaId}
              onSelectReplica={setSelectedReplicaId}
              rgaNodes={selectedRgaNodes}
              lastGcSummary={lastGcSummary}
              copy={copy}
              onTombstoneNode={handleTombstoneNode}
              onTriggerGc={handleTriggerGc}
              onDeleteSpatial={handleDeleteSpatial}
            />
          </Suspense>
        )}

        {activeTab === 'PROOF' && secProof && (
          <Suspense fallback={tabFallback}>
            <LazySecProofWorkbench
              proof={secProof}
              onRerunProof={bump}
              jsonExport={jsonExport}
              binaryExport={binaryExport}
              copy={copy}
            />
          </Suspense>
        )}

        {activeTab === 'DELTA' && secProof && (
          <Suspense fallback={tabFallback}>
            <LazyDeltaAntiEntropyWorkbench
              snapshot={snapshot}
              replicas={cluster.replicas}
              operations={allOperations}
              secProof={secProof}
              copy={copy}
            />
          </Suspense>
        )}

        {activeTab === 'MOVETREE' && (
          <Suspense fallback={tabFallback}>
            <LazyMoveTreeWorkbench copy={copy} />
          </Suspense>
        )}
      </main>

      <footer className="footer-bar">
        <span>{copy.footerLeft}</span>
        <span>{copy.footerRight}</span>
      </footer>

      {showShortcuts && (
        <aside
          className="studio-shortcut-pill"
          role="dialog"
          aria-label={locale === 'VI' ? 'Phím tắt Studio' : 'Studio Keyboard Shortcuts'}
        >
          <div className="shortcut-pill-head">
            <span className="shortcut-pill-title">
              {locale === 'VI' ? 'PHÍM TẮT STUDIO' : 'STUDIO SHORTCUTS'}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowShortcuts(false)}
              aria-label="Close shortcuts"
            >
              ESC
            </button>
          </div>
          <div className="shortcut-pill-grid">
            <span className="shortcut-item">
              <kbd>1-5</kbd> {locale === 'VI' ? 'Chuyển tab' : 'Switch tabs'}
            </span>
            <span className="shortcut-item">
              <kbd>Space</kbd> {locale === 'VI' ? 'Chạy / Dừng 3D' : 'Play / Pause 3D'}
            </span>
            <span className="shortcut-item">
              <kbd>R</kbd> {locale === 'VI' ? 'Đặt lại camera' : 'Reset camera'}
            </span>
            <span className="shortcut-item">
              <kbd>L</kbd> {locale === 'VI' ? 'Đổi EN / VI' : 'Toggle EN / VI'}
            </span>
            <span className="shortcut-item">
              <kbd>?</kbd> {locale === 'VI' ? 'Bảng phím tắt' : 'Toggle legend'}
            </span>
          </div>
        </aside>
      )}
    </div>
  );
};
