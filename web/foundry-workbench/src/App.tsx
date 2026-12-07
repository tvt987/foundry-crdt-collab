import React, {
  Suspense,
  lazy,
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ClusterGcSummary,
  CrdtOperation,
  DEFAULT_REPLICA_IDS,
  SplitBrainCluster,
  hlcKey,
} from './engines/crdtEngine';
import { Locale, TRANSLATIONS } from './i18n/translations';
import type { StudioLightingTheme } from './graphics/proceduralPmrem';
import { matchStudioShortcut } from './utils/studioMotion';
import type { CollabActivityPhaseId } from './engines/collabActivityDirector';
import type { DeepLabModule } from './components/WorkbenchDeepLabs';

const LazyChronologyLoomStage3D = lazy(() =>
  import('./components/ChronologyLoomStage3D').then((m) => ({
    default: m.ChronologyLoomStage3D,
  })),
);

const LazyWorkbenchDeepLabs = lazy(() =>
  import('./components/WorkbenchDeepLabs').then((m) => ({
    default: m.WorkbenchDeepLabs,
  })),
);

const LazyProjectDocsDrawer = lazy(() =>
  import('./components/ProjectDocsDrawer').then((m) => ({
    default: m.ProjectDocsDrawer,
  })),
);

const DEEP_LAB_ORDER: readonly DeepLabModule[] = [
  'ARENA',
  'INSPECTOR',
  'PROOF',
  'DELTA',
  'MOVETREE',
];

const COLOR_CYCLE = ['#1d4ed8', '#059669', '#dc2626', '#d97706', '#0f766e'];
const RENAME_BANK: Record<string, string[]> = {
  SGN: ['Saigon Edge Ingress', 'SGN Mesh Router', 'VN Gateway Core'],
  TYO: ['Tokyo Studio Relay', 'APAC Ingress GW', 'TYO Sync Hub'],
  SFO: ['SF HQ Control Plane', 'US-West Core GW', 'SFO Consensus Hub'],
};

const REPLICA_ACCENTS: Record<string, string> = {
  SGN: '#1d4ed8',
  TYO: '#0f766e',
  SFO: '#b45309',
};

function createInitialCluster(): SplitBrainCluster {
  const cluster = new SplitBrainCluster();
  cluster.seedBaselineBlueprint();
  cluster.runConcurrentEditStorm(false);
  return cluster;
}

export const App: React.FC = () => {
  const clusterRef = useRef<SplitBrainCluster | null>(null);
  if (!clusterRef.current) {
    clusterRef.current = createInitialCluster();
  }

  const [revision, setRevision] = useState(0);
  const [locale, setLocale] = useState<Locale>('EN');
  const [lightingTheme, setLightingTheme] = useState<StudioLightingTheme>('daylight');
  const [cutawayEnabled, setCutawayEnabled] = useState(false);
  const [collabPhase, setCollabPhase] = useState<CollabActivityPhaseId>('CO_EDITING');
  const [activeLab, setActiveLab] = useState<DeepLabModule>('ARENA');
  const [selectedReplicaId, setSelectedReplicaId] = useState<string>('SGN');
  const [selectedOp, setSelectedOp] = useState<CrdtOperation | null>(null);
  const [healPulseId, setHealPulseId] = useState(0);
  const [severPulseId, setSeverPulseId] = useState(0);
  const [lastGcSummary, setLastGcSummary] = useState<ClusterGcSummary | null>(null);
  const [isScenePaused, setIsScenePaused] = useState(false);
  const [cameraResetSeq, setCameraResetSeq] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [docsMounted, setDocsMounted] = useState(false);
  // Rule 5: Defer workbench-deep chunk strictly +200ms so T=0 fetches <= 4 chunks
  const [mountDeepLabs, setMountDeepLabs] = useState(false);

  const docsOpenRef = useRef(false);
  docsOpenRef.current = docsOpen;

  const renameIdxRef = useRef<Record<string, number>>({ SGN: 0, TYO: 0, SFO: 0 });
  const colorIdxRef = useRef<Record<string, number>>({ SGN: 0, TYO: 1, SFO: 2 });
  const addedBlockCounterRef = useRef(1);

  useEffect(() => {
    const timer = window.setTimeout(() => setMountDeepLabs(true), 200);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (docsOpenRef.current) return;
      const action = matchStudioShortcut(ev, DEEP_LAB_ORDER.length);
      if (!action) return;
      switch (action.type) {
        case 'tab':
          setActiveLab(DEEP_LAB_ORDER[action.index]);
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

  const bump = () => setRevision((r) => r + 1);
  const bumpDeferred = () => startTransition(() => setRevision((r) => r + 1));
  const copy = TRANSLATIONS[locale];
  const cluster = clusterRef.current;

  // Wave 19G: Defer heavy analytical/export computations so UI interactions stay <16ms INP
  const deferredRevision = useDeferredValue(revision);
  const deferredActiveLab = useDeferredValue(activeLab);
  const deferredReplicaId = useDeferredValue(selectedReplicaId);

  const snapshot = useMemo(() => {
    void revision;
    return cluster.getSnapshot();
  }, [cluster, revision]);

  const allOperations = useMemo(() => {
    void deferredRevision;
    return cluster.collectAllUniqueOperations();
  }, [cluster, deferredRevision]);

  const metricsHistory = useMemo(() => {
    void deferredRevision;
    return [...cluster.metricsHistory];
  }, [cluster, deferredRevision]);

  const selectedRgaNodes = useMemo(() => {
    void deferredRevision;
    return cluster.replicas[deferredReplicaId]?.rga.linearizeAll() ?? [];
  }, [cluster, deferredReplicaId, deferredRevision]);

  const jsonExport = useMemo(() => {
    void deferredRevision;
    if (!mountDeepLabs || deferredActiveLab !== 'PROOF') return '';
    return cluster.exportDeltaSnapshotJson();
  }, [cluster, mountDeepLabs, deferredActiveLab, deferredRevision]);

  const binaryExport = useMemo(() => {
    void deferredRevision;
    if (!mountDeepLabs || deferredActiveLab !== 'PROOF') {
      return { byteLength: 0, base64: '', hexPreview: '' };
    }
    return cluster.exportCompactBinaryBase64();
  }, [cluster, mountDeepLabs, deferredActiveLab, deferredRevision]);

  const handleSeverLinks = () => {
    cluster.severAllLinks();
    startTransition(() => {
      setCollabPhase('OFFLINE_SPLIT');
      setSeverPulseId((n) => n + 1);
      bump();
    });
  };

  const handleRunStorm = () => {
    cluster.runConcurrentEditStorm(true);
    startTransition(() => {
      setCollabPhase('OFFLINE_SPLIT');
      setSeverPulseId((n) => n + 1);
      bump();
    });
  };

  const handleHealConverge = () => {
    cluster.healAndConverge();
    startTransition(() => {
      setCollabPhase('CRDT_MERGE');
      setHealPulseId((n) => n + 1);
      bump();
    });
  };

  const handleCollabPhaseChange = (
    nextPhase: CollabActivityPhaseId,
    source: 'manual' | 'auto',
  ) => {
    startTransition(() => {
      setCollabPhase(nextPhase);
      if (nextPhase === 'CO_EDITING') {
        if (cluster.isPartitioned) {
          cluster.healAndConverge();
          bump();
        }
        return;
      }
      if (nextPhase === 'OFFLINE_SPLIT') {
        if (source === 'manual') {
          cluster.runConcurrentEditStorm(true);
        } else {
          cluster.severAllLinks();
        }
        setSeverPulseId((n) => n + 1);
        bump();
        return;
      }
      if (nextPhase === 'CRDT_MERGE') {
        if (cluster.isPartitioned) {
          cluster.healAndConverge();
        } else if (source === 'manual') {
          cluster.runConcurrentEditStorm(false);
        }
        setHealPulseId((n) => n + 1);
        bump();
        return;
      }
      if (nextPhase === 'BIT_IDENTICAL') {
        cluster.healAndConverge();
        setHealPulseId((n) => n + 1);
        bump();
      }
    });
  };

  const handleTogglePartition = () => {
    if (cluster.isPartitioned) {
      handleHealConverge();
    } else {
      handleSeverLinks();
    }
  };

  const handleResetBaseline = () => {
    const fresh = new SplitBrainCluster();
    fresh.seedBaselineBlueprint();
    clusterRef.current = fresh;
    startTransition(() => {
      setSelectedOp(null);
      setLastGcSummary(null);
      setCollabPhase('CO_EDITING');
      setHealPulseId((n) => n + 1);
      bump();
    });
  };

  const handleReplicaTextChange = (replicaId: string, nextText: string) => {
    cluster.applyReplicaTextEdit(replicaId, nextText);
    bump();
  };

  const handleQuickPrefix = (replicaId: string) => {
    const rep = cluster.replicas[replicaId];
    if (!rep) return;
    const ops = rep.localInsertText(0, `${replicaId}:`);
    cluster.propagateIfConnected(replicaId, ops);
    bumpDeferred();
  };

  const handleQuickDeleteLast = (replicaId: string) => {
    const rep = cluster.replicas[replicaId];
    if (!rep || rep.rga.liveNodeCount === 0) return;
    const op = rep.localDeleteAt(rep.rga.liveNodeCount - 1);
    if (op) {
      cluster.propagateIfConnected(replicaId, [op]);
      bumpDeferred();
    }
  };

  const handleSpatialNudge = (replicaId: string, elementId: string) => {
    const rep = cluster.replicas[replicaId];
    const current = rep?.spatial.getLiveElements().find((e) => e.id === elementId);
    if (!current) return;
    const nx = ((current.x + 28) % 240) + 18;
    const ny = ((current.y + 22) % 165) + 18;
    cluster.applyReplicaSpatialMove(replicaId, elementId, nx, ny);
    bumpDeferred();
  };

  const handleSpatialRename = (replicaId: string, elementId: string) => {
    const bank = RENAME_BANK[replicaId] ?? ['Blueprint Module'];
    const idx = (renameIdxRef.current[replicaId] ?? 0) % bank.length;
    renameIdxRef.current[replicaId] = idx + 1;
    cluster.applyReplicaSpatialRename(replicaId, elementId, bank[idx]);
    bumpDeferred();
  };

  const handleSpatialColor = (replicaId: string, elementId: string) => {
    const idx = (colorIdxRef.current[replicaId] ?? 0) % COLOR_CYCLE.length;
    colorIdxRef.current[replicaId] = idx + 1;
    cluster.applyReplicaSpatialStyle(replicaId, elementId, COLOR_CYCLE[idx]);
    bumpDeferred();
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
      fill,
    );
    bumpDeferred();
  };

  const handleTombstoneNode = (replicaId: string, nodeKey: string) => {
    const rep = cluster.replicas[replicaId];
    if (!rep) return;
    const op = rep.localDeleteNode(nodeKey);
    cluster.propagateIfConnected(replicaId, [op]);
    bumpDeferred();
  };

  const handleTriggerGc = () => {
    const summary = cluster.collectTombstonesAcrossCluster();
    startTransition(() => {
      setLastGcSummary(summary);
      bump();
    });
  };

  const handleDeleteSpatial = (replicaId: string, elementId: string) => {
    cluster.applyReplicaSpatialRemove(replicaId, elementId);
    bumpDeferred();
  };

  const openDeepLab = (lab: DeepLabModule) => {
    startTransition(() => {
      setMountDeepLabs(true);
      setActiveLab(lab);
    });
  };

  const maxTombstones = Math.max(
    snapshot.replicas.SGN.rgaTombstones,
    snapshot.replicas.TYO.rgaTombstones,
    snapshot.replicas.SFO.rgaTombstones,
  );
  const activeRep = snapshot.replicas[selectedReplicaId] ?? snapshot.replicas.SGN;
  const primaryEl = activeRep.spatialElements[0];

  return (
    <div className={`studio-app ${lightingTheme === 'obsidian' ? 'theme-obsidian' : 'theme-daylight'}`}>
      {/* Compact <= 52px Single-Row Architectural Studio Header */}
      <header className="studio-topbar">
        <div className="topbar-brand">
          <span className="brand-mark" aria-hidden="true" />
          <h1 className="topbar-title">{copy.title}</h1>
          <span className="topbar-sub">{copy.subtitle}</span>
        </div>

        <div className="topbar-kpis" aria-label="Cluster Telemetry Summary">
          <span className="topbar-kpi">
            {copy.kpiUniqueOps}: <strong>{snapshot.totalUniqueOps}</strong>
          </span>
          <span className="topbar-kpi">
            {copy.kpiRgaTombstones}: <strong>{maxTombstones}</strong>
          </span>
          <span className="topbar-kpi">
            {copy.kpiStabilityHorizon}: <strong>L-{snapshot.stabilityHorizon}</strong>
          </span>
          <span
            className={`topbar-status-pill ${
              snapshot.converged ? 'converged' : snapshot.partitioned ? 'diverged' : 'syncing'
            }`}
          >
            <span className="status-dot" />
            {snapshot.converged
              ? `${copy.statusConverged} ${snapshot.convergedHash?.slice(0, 8) ?? ''}`
              : snapshot.partitioned
                ? copy.statusPartitioned
                : copy.statusSyncRequired}
          </span>
        </div>

        <div className="topbar-controls">
          <button
            type="button"
            data-testid="project-docs-launcher"
            className={`topbar-btn topbar-btn-docs ${docsOpen ? 'active' : ''}`}
            aria-haspopup="dialog"
            aria-expanded={docsOpen}
            onPointerEnter={() => {
              void import('./components/ProjectDocsDrawer');
            }}
            onFocus={() => {
              void import('./components/ProjectDocsDrawer');
            }}
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }),
                );
              }
              setShowShortcuts(false);
              setDocsMounted(true);
              setDocsOpen(true);
            }}
          >
            <svg
              className="topbar-docs-icon"
              width="12"
              height="12"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M3 2.5h6.5L13 6v7.5H3V2.5Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="miter"
              />
              <path
                d="M9.5 2.5V6H13M5.5 8.5h5M5.5 11h3.5"
                stroke="currentColor"
                strokeWidth="1.4"
              />
            </svg>
            <span>{copy.btnProjectDocs}</span>
          </button>

          <button
            type="button"
            className="topbar-btn"
            onClick={() => setLightingTheme((t) => (t === 'daylight' ? 'obsidian' : 'daylight'))}
          >
            {lightingTheme === 'daylight' ? copy.btnModeObsidian : copy.btnModeDaylight}
          </button>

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
            className={`topbar-btn topbar-btn-icon ${showShortcuts ? 'active' : ''}`}
            aria-expanded={showShortcuts}
            aria-label={locale === 'VI' ? 'Phím tắt Studio' : 'Studio Keyboard Shortcuts'}
            onClick={() => setShowShortcuts((prev) => !prev)}
          >
            ?
          </button>
        </div>
      </header>

      {/* Persistent Hero Split Stage (Canvas >= 68% x 610px, NEVER Unmounted!) */}
      <main className="studio-main">
        <section className="hero-stage-grid" aria-label="3D CRDT Chronology Loom and Live Controls">
          <div className="hero-viewport-column">
            <Suspense
              fallback={
                <div className="stage-skeleton" role="status" aria-live="polite">
                  <span>{copy.loading3dScene}</span>
                </div>
              }
            >
              <LazyChronologyLoomStage3D
                snapshot={snapshot}
                operations={allOperations}
                healPulseId={healPulseId}
                severPulseId={severPulseId}
                lightingTheme={lightingTheme}
                cutawayEnabled={cutawayEnabled}
                selectedOp={selectedOp}
                onSelectOp={setSelectedOp}
                onSelectReplica={setSelectedReplicaId}
                onTogglePartition={handleTogglePartition}
                onToggleCutaway={() => setCutawayEnabled((v) => !v)}
                collabPhase={collabPhase}
                onCollabPhaseChange={handleCollabPhaseChange}
                copy={copy}
                locale={locale}
                isPaused={isScenePaused}
                onTogglePause={() => setIsScenePaused((p) => !p)}
                cameraResetSeq={cameraResetSeq}
                onResetCamera={() => setCameraResetSeq((n) => n + 1)}
                docsOpen={docsOpen}
              />
            </Suspense>
          </div>

          {/* Persistent Right Studio Command Rail (Zero Ellipsis, Zero Unmount) */}
          <aside className="hero-command-rail" aria-label="Partition Controls and Replica Stations">
            <div className="rail-card">
              <div className="rail-card-head">
                <h2 className="rail-title">{copy.railCommandTitle}</h2>
                <span className={`rail-badge ${snapshot.partitioned ? 'vermilion' : 'emerald'}`}>
                  {snapshot.partitioned ? copy.kpiSevered : copy.kpiFullMesh}
                </span>
              </div>
              <div className="rail-action-grid">
                <button type="button" className="btn btn-vermilion" onClick={handleSeverLinks}>
                  {copy.btnSeverLinks}
                </button>
                <button type="button" className="btn btn-amber" onClick={handleRunStorm}>
                  {copy.btnRunStorm}
                </button>
                <button type="button" className="btn btn-forest" onClick={handleHealConverge}>
                  {copy.btnHealConverge}
                </button>
                <button type="button" className="btn btn-indigo" onClick={handleTriggerGc}>
                  {copy.btnTriggerGc}
                </button>
              </div>
              <div className="rail-secondary-row">
                <button type="button" className="btn btn-sm" onClick={handleResetBaseline}>
                  {copy.btnResetBaseline}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => openDeepLab('DELTA')}
                >
                  MERKLE DELTA
                </button>
              </div>
            </div>

            <div className="rail-card">
              <div className="rail-card-head">
                <h2 className="rail-title">{copy.railReplicaTitle}</h2>
                <div className="rail-replica-tabs" role="tablist" aria-label="Select Replica Station">
                  {DEFAULT_REPLICA_IDS.map((rId) => (
                    <button
                      key={rId}
                      type="button"
                      role="tab"
                      aria-selected={selectedReplicaId === rId}
                      className={`rail-rep-tab ${selectedReplicaId === rId ? 'active' : ''}`}
                      style={
                        selectedReplicaId === rId
                          ? { borderColor: REPLICA_ACCENTS[rId], color: REPLICA_ACCENTS[rId] }
                          : undefined
                      }
                      onClick={() => setSelectedReplicaId(rId)}
                    >
                      {rId}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rail-replica-meta">
                <span>
                  <strong style={{ color: REPLICA_ACCENTS[activeRep.replicaId] }}>
                    {activeRep.replicaId}
                  </strong>{' '}
                  {activeRep.displayName}
                </span>
                <span>
                  VC [{activeRep.vectorClock.SGN ?? 0},{activeRep.vectorClock.TYO ?? 0},
                  {activeRep.vectorClock.SFO ?? 0}]
                </span>
              </div>

              <div className={`rail-hash-line ${snapshot.converged ? 'converged' : 'diverged'}`}>
                <span>SHA-256:</span>
                <code>{activeRep.stateHash.slice(0, 28)}</code>
              </div>

              <textarea
                className="rail-rga-textarea"
                aria-label={`${activeRep.replicaId} live RGA text editor`}
                value={activeRep.visibleText}
                onChange={(e) => handleReplicaTextChange(activeRep.replicaId, e.target.value)}
              />

              <div className="rail-secondary-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleQuickPrefix(activeRep.replicaId)}
                >
                  {copy.btnPrefix}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleQuickDeleteLast(activeRep.replicaId)}
                >
                  {copy.btnDel}
                </button>
                {primaryEl && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleSpatialNudge(activeRep.replicaId, primaryEl.id)}
                  >
                    {copy.btnDrag}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-indigo"
                  onClick={() => handleSpatialAdd(activeRep.replicaId)}
                >
                  {copy.btnAddBlock}
                </button>
              </div>
            </div>

            <div className="rail-card rail-inspector-card">
              <div className="rail-card-head">
                <h2 className="rail-title">{copy.railInspectorTitle}</h2>
                {selectedOp && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSelectedOp(null)}
                  >
                    {copy.hudClearSelection}
                  </button>
                )}
              </div>

              {selectedOp ? (
                <div className="rail-op-details">
                  <div>
                    <strong>{selectedOp.opId}</strong> // {selectedOp.kind}
                  </div>
                  <div>HLC: {hlcKey(selectedOp.hlc)}</div>
                  <div>
                    VC: SGN:{selectedOp.vectorClockSnapshot.SGN ?? 0} TYO:
                    {selectedOp.vectorClockSnapshot.TYO ?? 0} SFO:
                    {selectedOp.vectorClockSnapshot.SFO ?? 0}
                  </div>
                  <div>
                    PARENTS: {selectedOp.parentOpIds.length > 0 ? selectedOp.parentOpIds.slice(0, 3).join(', ') : 'ROOT'}
                  </div>
                </div>
              ) : (
                <div className="rail-op-details">
                  <div>{copy.hudClickHint}</div>
                  <div>
                    {copy.meshLinksLabel}{' '}
                    {Object.entries(snapshot.activeLinks)
                      .map(([k, up]) => `${k}:${up ? copy.linkUp : copy.linkSevered}`)
                      .join(' · ')}
                  </div>
                  {lastGcSummary && (
                    <div className="gc-mini-note">
                      {copy.gcExecutedBanner} · {copy.gcShaInvariant}{' '}
                      <strong>{lastGcSummary.hashPreserved ? copy.gcPreserved : copy.gcMismatch}</strong>
                    </div>
                  )}
                </div>
              )}

              <div className="rail-lab-shortcuts">
                <button
                  type="button"
                  className={`btn btn-sm ${activeLab === 'INSPECTOR' ? 'btn-active' : ''}`}
                  onClick={() => openDeepLab('INSPECTOR')}
                >
                  {locale === 'VI' ? 'SOI RGA' : 'RGA INSPECTOR'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${activeLab === 'PROOF' ? 'btn-active' : ''}`}
                  onClick={() => openDeepLab('PROOF')}
                >
                  {locale === 'VI' ? 'CHỨNG MINH SEC' : 'SEC PROOF'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${activeLab === 'MOVETREE' ? 'btn-active' : ''}`}
                  onClick={() => openDeepLab('MOVETREE')}
                >
                  {locale === 'VI' ? 'CÂY MOVE-TREE' : 'MOVE-TREE'}
                </button>
              </div>
            </div>
          </aside>
        </section>

        {/* Below-the-Fold Deferred Deep Engineering Workbench (ONE chunk, +200ms) */}
        {mountDeepLabs ? (
          <Suspense
            fallback={
              <section id="deep-workbench-section" className="deep-labs-container" aria-label={copy.deepLabsTitle}>
                <div className="deep-labs-bar">
                  <div className="deep-labs-heading-wrap">
                    <h2 className="deep-labs-heading">{copy.deepLabsTitle}</h2>
                    <span className="deep-labs-meta">
                      {copy.stabilityVectorLabel} SGN:{snapshot.stabilityVector.SGN ?? 0} | TYO:
                      {snapshot.stabilityVector.TYO ?? 0} | SFO:{snapshot.stabilityVector.SFO ?? 0}
                    </span>
                  </div>
                </div>
                <nav className="deep-lab-tabs" role="tablist" aria-label="Deep CRDT Verification Modules">
                  <button type="button" role="tab" aria-selected={activeLab === 'ARENA'} className="deep-lab-tab active" onClick={() => setActiveLab('ARENA')}>{copy.tabArena}</button>
                  <button type="button" role="tab" aria-selected={activeLab === 'INSPECTOR'} className="deep-lab-tab" onClick={() => setActiveLab('INSPECTOR')}>{copy.tabInspector}</button>
                  <button type="button" role="tab" aria-selected={activeLab === 'PROOF'} className="deep-lab-tab" onClick={() => setActiveLab('PROOF')}>{copy.tabProof}</button>
                  <button type="button" role="tab" aria-selected={activeLab === 'DELTA'} className="deep-lab-tab" onClick={() => setActiveLab('DELTA')}>{copy.tabDelta}</button>
                  <button type="button" role="tab" aria-selected={activeLab === 'MOVETREE'} className="deep-lab-tab" onClick={() => setActiveLab('MOVETREE')}>{copy.tabMoveTree}</button>
                </nav>
              </section>
            }
          >
            <LazyWorkbenchDeepLabs
              activeLab={activeLab}
              onSelectLab={setActiveLab}
              snapshot={snapshot}
              replicas={cluster.replicas}
              operations={allOperations}
              metricsHistory={metricsHistory}
              selectedReplicaId={selectedReplicaId}
              onSelectReplica={setSelectedReplicaId}
              rgaNodes={selectedRgaNodes}
              lastGcSummary={lastGcSummary}
              jsonExport={jsonExport}
              binaryExport={binaryExport}
              copy={copy}
              onRerunProof={bump}
              onReplicaTextChange={handleReplicaTextChange}
              onQuickPrefix={handleQuickPrefix}
              onQuickDeleteLast={handleQuickDeleteLast}
              onSpatialNudge={handleSpatialNudge}
              onSpatialRename={handleSpatialRename}
              onSpatialColor={handleSpatialColor}
              onSpatialAdd={handleSpatialAdd}
              onTombstoneNode={handleTombstoneNode}
              onTriggerGc={handleTriggerGc}
              onDeleteSpatial={handleDeleteSpatial}
            />
          </Suspense>
        ) : (
          <section id="deep-workbench-section" className="deep-labs-container" aria-label={copy.deepLabsTitle}>
            <div className="deep-labs-bar">
              <div className="deep-labs-heading-wrap">
                <h2 className="deep-labs-heading">{copy.deepLabsTitle}</h2>
                <span className="deep-labs-meta">
                  {copy.stabilityVectorLabel} SGN:{snapshot.stabilityVector.SGN ?? 0} | TYO:
                  {snapshot.stabilityVector.TYO ?? 0} | SFO:{snapshot.stabilityVector.SFO ?? 0}
                </span>
              </div>
            </div>
            <nav className="deep-lab-tabs" role="tablist" aria-label="Deep CRDT Verification Modules">
              <button type="button" role="tab" aria-selected={activeLab === 'ARENA'} className="deep-lab-tab active" onClick={() => { setActiveLab('ARENA'); setMountDeepLabs(true); }}>{copy.tabArena}</button>
              <button type="button" role="tab" aria-selected={activeLab === 'INSPECTOR'} className="deep-lab-tab" onClick={() => { setActiveLab('INSPECTOR'); setMountDeepLabs(true); }}>{copy.tabInspector}</button>
              <button type="button" role="tab" aria-selected={activeLab === 'PROOF'} className="deep-lab-tab" onClick={() => { setActiveLab('PROOF'); setMountDeepLabs(true); }}>{copy.tabProof}</button>
              <button type="button" role="tab" aria-selected={activeLab === 'DELTA'} className="deep-lab-tab" onClick={() => { setActiveLab('DELTA'); setMountDeepLabs(true); }}>{copy.tabDelta}</button>
              <button type="button" role="tab" aria-selected={activeLab === 'MOVETREE'} className="deep-lab-tab" onClick={() => { setActiveLab('MOVETREE'); setMountDeepLabs(true); }}>{copy.tabMoveTree}</button>
            </nav>
          </section>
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
              <kbd>1-5</kbd> {locale === 'VI' ? 'Chuyển phòng lab' : 'Switch deep lab'}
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
              <kbd>Ctrl+Scroll</kbd> {locale === 'VI' ? 'Thu phóng 3D' : 'Zoom 3D stage'}
            </span>
          </div>
        </aside>
      )}
      {docsMounted && (
        <Suspense fallback={null}>
          <LazyProjectDocsDrawer
            isOpen={docsOpen}
            onClose={() => setDocsOpen(false)}
            locale={locale}
            lightingTheme={lightingTheme}
          />
        </Suspense>
      )}
    </div>
  );
};
