import React, { useMemo, useRef, useState } from 'react';
import {
  ClusterGcSummary,
  SplitBrainCluster,
  verifyStrongEventualConsistency
} from './engines/crdtEngine';
import { SplitBrainArena } from './components/SplitBrainArena';
import { RgaSpatialInspector } from './components/RgaSpatialInspector';
import { SecProofWorkbench } from './components/SecProofWorkbench';

type WorkbenchTab = 'ARENA' | 'INSPECTOR' | 'PROOF';

const COLOR_CYCLE = ['#3730A3', '#059669', '#DC2626', '#D97706', '#0F766E'];
const RENAME_BANK: Record<string, string[]> = {
  SGN: ['Saigon Edge Ingress', 'SGN Mesh Router', 'VN Gateway Core'],
  TYO: ['Tokyo Studio Relay', 'APAC Ingress GW', 'TYO Sync Hub'],
  SFO: ['SF HQ Control Plane', 'US-West Core GW', 'SFO Consensus Hub']
};

function createInitialCluster(): SplitBrainCluster {
  const cluster = new SplitBrainCluster();
  cluster.seedBaselineBlueprint();
  cluster.runConcurrentEditStorm(true); // Opens in live split-brain state ready to edit or heal
  return cluster;
}

export const App: React.FC = () => {
  const clusterRef = useRef<SplitBrainCluster | null>(null);
  if (!clusterRef.current) {
    clusterRef.current = createInitialCluster();
  }

  const [revision, setRevision] = useState(0);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('ARENA');
  const [selectedReplicaId, setSelectedReplicaId] = useState<string>('SGN');
  const [healPulseId, setHealPulseId] = useState(0);
  const [lastGcSummary, setLastGcSummary] = useState<ClusterGcSummary | null>(null);
  const renameIdxRef = useRef<Record<string, number>>({ SGN: 0, TYO: 0, SFO: 0 });
  const colorIdxRef = useRef<Record<string, number>>({ SGN: 0, TYO: 1, SFO: 2 });
  const addedBlockCounterRef = useRef(1);

  const bump = () => setRevision((r) => r + 1);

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
    return cluster.replicas[selectedReplicaId]?.rga.linearizeAll() ?? [];
  }, [cluster, selectedReplicaId, revision]);

  const secProof = useMemo(() => {
    void revision;
    return verifyStrongEventualConsistency(allOperations);
  }, [allOperations, revision]);

  const jsonExport = useMemo(() => {
    void revision;
    return cluster.exportDeltaSnapshotJson();
  }, [cluster, revision]);

  const binaryExport = useMemo(() => {
    void revision;
    return cluster.exportCompactBinaryBase64();
  }, [cluster, revision]);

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

  return (
    <div className="workbench-shell">
      {/* Top Architectural Title Block */}
      <header className="title-block">
        <div>
          <div className="title-kicker">
            FOUNDRY CRDT // LOCAL-FIRST MULTIPLAYER ENGINE (RGA + LWW-ELEMENT-SET + HLC / VECTOR CLOCK)
          </div>
          <h1 className="title-heading">Offline Split-Brain Convergence Workbench</h1>
          <p className="title-sub">
            Deterministic state-based & operation-based CRDT engine with zero central OT lock-in. Partition
            Saigon-Edge, Tokyo-Studio, and SanFrancisco-HQ, apply conflicting text and spatial mutations, and prove
            exact SHA-256 canonical convergence across all permutations.
          </p>
        </div>

        <div className="title-meta">
          <div
            className={`status-pill ${
              snapshot.converged ? 'converged' : snapshot.partitioned ? 'diverged' : 'partitioned'
            }`}
          >
            <span className="status-dot" />
            {snapshot.converged
              ? 'HASH(SGN) == HASH(TYO) == HASH(SFO)'
              : snapshot.partitioned
                ? 'SPLIT-BRAIN PARTITION ACTIVE'
                : 'SYNC REQUIRED'}
          </div>
          <div className="digest-summary">
            {snapshot.convergedHash
              ? `CONVERGED SHA-256: ${snapshot.convergedHash.slice(0, 24)}...`
              : `DIVERGED HASHES: SGN:${snapshot.replicas.SGN.stateHash.slice(0, 8)} | TYO:${snapshot.replicas.TYO.stateHash.slice(0, 8)} | SFO:${snapshot.replicas.SFO.stateHash.slice(0, 8)}`}
          </div>
        </div>
      </header>

      {/* Architectural Telemetry Strip */}
      <div className="telemetry-strip">
        <div className="telemetry-cell">
          <div className="telemetry-label">MESH TOPOLOGY</div>
          <div className={`telemetry-value ${snapshot.partitioned ? 'vermilion' : 'forest'}`}>
            {snapshot.partitioned ? 'SEVERED (3x)' : 'FULL MESH'}
          </div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">CONVERGENCE PARITY</div>
          <div className={`telemetry-value ${snapshot.converged ? 'forest' : 'amber'}`}>
            {snapshot.converged ? '100% LOCKED' : '3-WAY DRIFT'}
          </div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">UNIQUE CAUSAL OPS</div>
          <div className="telemetry-value indigo">{snapshot.totalUniqueOps}</div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">STABILITY HORIZON</div>
          <div className="telemetry-value">L-{snapshot.stabilityHorizon}</div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">RGA TOMBSTONES</div>
          <div className={`telemetry-value ${maxTombstones > 0 ? 'amber' : 'forest'}`}>{maxTombstones}</div>
        </div>
        <div className="telemetry-cell">
          <div className="telemetry-label">RGA HEAP FOOTPRINT</div>
          <div className="telemetry-value">{(maxBytes / 1024).toFixed(2)} KB</div>
        </div>
      </div>

      {/* 3 Rich Interactive Workbench Tabs */}
      <nav className="tab-bar" aria-label="Workbench Views">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'ARENA' ? 'active' : ''}`}
          onClick={() => setActiveTab('ARENA')}
        >
          01 // 3D CAUSAL VECTOR-CLOCK DAG & SPLIT-BRAIN ARENA
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'INSPECTOR' ? 'active' : ''}`}
          onClick={() => setActiveTab('INSPECTOR')}
        >
          02 // RGA SEQUENCE & LWW SPATIAL OBJECT INSPECTOR
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'PROOF' ? 'active' : ''}`}
          onClick={() => setActiveTab('PROOF')}
        >
          03 // STRONG EVENTUAL CONSISTENCY PROOF & SYNC EXPORT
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
          <RgaSpatialInspector
            snapshot={snapshot}
            selectedReplicaId={selectedReplicaId}
            onSelectReplica={setSelectedReplicaId}
            rgaNodes={selectedRgaNodes}
            lastGcSummary={lastGcSummary}
            onTombstoneNode={handleTombstoneNode}
            onTriggerGc={handleTriggerGc}
            onDeleteSpatial={handleDeleteSpatial}
          />
        )}

        {activeTab === 'PROOF' && (
          <SecProofWorkbench
            proof={secProof}
            onRerunProof={bump}
            jsonExport={jsonExport}
            binaryExport={binaryExport}
          />
        )}
      </main>

      <footer className="footer-bar">
        <span>FOUNDRY CRDT COLLAB // .NET 10 RELAY + TYPESCRIPT DETERMINISTIC ENGINE TWIN</span>
        <span>ENGINE PARITY: RGA TREE + LWW-ELEMENT-SET + HLC/VC + FIPS 180-4 SHA-256</span>
      </footer>
    </div>
  );
};
