import React, { Suspense, lazy } from 'react';
import {
  ClusterConvergenceSnapshot,
  CrdtOperation,
  DEFAULT_REPLICA_IDS,
  MetricsPoint
} from '../engines/crdtEngine';
import { Locale, WorkbenchCopy } from '../i18n/translations';
import { OpLogMetricsChart } from './OpLogMetricsChart';

const LazyCausalDag3D = lazy(() =>
  import('./CausalDag3D').then((m) => ({ default: m.CausalDag3D }))
);

interface SplitBrainArenaProps {
  snapshot: ClusterConvergenceSnapshot;
  operations: CrdtOperation[];
  metricsHistory: MetricsPoint[];
  healPulseId: number;
  copy: WorkbenchCopy;
  locale: Locale;
  isScenePaused: boolean;
  onToggleScenePause: () => void;
  cameraResetSeq: number;
  onResetCamera: () => void;
  onSeverLinks: () => void;
  onRunStorm: () => void;
  onHealConverge: () => void;
  onResetBaseline: () => void;
  onReplicaTextChange: (replicaId: string, nextText: string) => void;
  onQuickPrefix: (replicaId: string) => void;
  onQuickDeleteLast: (replicaId: string) => void;
  onSpatialNudge: (replicaId: string, elementId: string) => void;
  onSpatialRename: (replicaId: string, elementId: string) => void;
  onSpatialColor: (replicaId: string, elementId: string) => void;
  onSpatialAdd: (replicaId: string) => void;
}

const REPLICA_ACCENTS: Record<string, string> = {
  SGN: '#3730A3',
  TYO: '#0F766E',
  SFO: '#B45309'
};

export const SplitBrainArena: React.FC<SplitBrainArenaProps> = ({
  snapshot,
  operations,
  metricsHistory,
  healPulseId,
  copy,
  locale,
  isScenePaused,
  onToggleScenePause,
  cameraResetSeq,
  onResetCamera,
  onSeverLinks,
  onRunStorm,
  onHealConverge,
  onResetBaseline,
  onReplicaTextChange,
  onQuickPrefix,
  onQuickDeleteLast,
  onSpatialNudge,
  onSpatialRename,
  onSpatialColor,
  onSpatialAdd
}) => {
  return (
    <div>
      {/* 3D Causal Vector-Clock DAG Spec Sheet */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <h2 className="sheet-title">{copy.arena3dTitle}</h2>
          <div className="action-bar">
            <button type="button" className="btn btn-vermilion" onClick={onSeverLinks}>
              {copy.btnSeverLinks}
            </button>
            <button type="button" className="btn btn-amber" onClick={onRunStorm}>
              {copy.btnRunStorm}
            </button>
            <button type="button" className="btn btn-forest" onClick={onHealConverge}>
              {copy.btnHealConverge}
            </button>
            <button type="button" className="btn" onClick={onResetBaseline}>
              {copy.btnResetBaseline}
            </button>
          </div>
        </div>

        <Suspense
          fallback={
            <div className="blueprint-skeleton scene-skeleton" role="status" aria-live="polite">
              <div className="skeleton-badge">{copy.loading3dScene}</div>
            </div>
          }
        >
          <LazyCausalDag3D
            snapshot={snapshot}
            operations={operations}
            healPulseId={healPulseId}
            copy={copy}
            locale={locale}
            isPaused={isScenePaused}
            onTogglePause={onToggleScenePause}
            cameraResetSeq={cameraResetSeq}
            onResetCamera={onResetCamera}
          />
        </Suspense>

        <div className="mesh-status-footer">
          <div>
            {copy.meshLinksLabel}{' '}
            {Object.entries(snapshot.activeLinks).map(([link, up]) => (
              <span
                key={link}
                style={{
                  marginLeft: 10,
                  color: up ? 'var(--forest)' : 'var(--vermilion)',
                  fontWeight: 700,
                  display: 'inline-block'
                }}
              >
                [{link}: {up ? copy.linkUp : copy.linkSevered}]
              </span>
            ))}
          </div>
          <div>
            {copy.stabilityVectorLabel}{' '}
            <strong style={{ color: 'var(--indigo)' }}>
              SGN:{snapshot.stabilityVector.SGN ?? 0} | TYO:{snapshot.stabilityVector.TYO ?? 0} | SFO:
              {snapshot.stabilityVector.SFO ?? 0}
            </strong>
          </div>
        </div>
      </div>

      {/* 3-Replica Live Split-Brain Collaborative Text & Spatial Node Playground */}
      <div className="replica-grid">
        {DEFAULT_REPLICA_IDS.map((rId) => {
          const rep = snapshot.replicas[rId];
          const primaryEl = rep.spatialElements[0];

          // Dynamically expand viewBox so spatial nodes like NODE-POP-* or added blocks NEVER clip
          const vbWidth = Math.max(
            420,
            ...rep.spatialElements.map((e) => Math.ceil(e.x + e.width + 20))
          );
          const vbHeight = Math.max(
            278,
            ...rep.spatialElements.map((e) => Math.ceil(e.y + e.height + 20))
          );

          return (
            <section
              key={rId}
              className={`replica-card ${snapshot.partitioned ? 'isolated' : snapshot.converged ? 'locked' : ''}`}
            >
              <div className="replica-head">
                <div>
                  <div className="replica-name">
                    <span style={{ color: REPLICA_ACCENTS[rId] }}>{rId}</span> // {rep.displayName}
                  </div>
                </div>
                <span className={`replica-badge ${snapshot.partitioned ? 'isolated' : 'online'}`}>
                  {snapshot.partitioned ? copy.badgePartitioned : copy.badgeOnline}
                </span>
              </div>

              <div className="replica-body">
                <div className={`hash-chip ${snapshot.converged ? 'converged' : 'diverged'}`}>
                  <div style={{ fontSize: 9.5, letterSpacing: '0.08em', opacity: 0.9, marginBottom: 2 }}>
                    SHA-256 CANONICAL DIGEST {snapshot.converged ? copy.digestLocked : copy.digestDiverged}
                  </div>
                  <strong>{rep.stateHash}</strong>
                </div>

                <div className="vc-line">
                  <span>LAMPORT: {rep.lamportClock}</span>
                  <span>
                    VC: [{rep.vectorClock.SGN ?? 0}, {rep.vectorClock.TYO ?? 0}, {rep.vectorClock.SFO ?? 0}]
                  </span>
                  <span>OPS: {rep.appliedOpCount}</span>
                </div>

                {/* Live Collaborative RGA Sequence Input */}
                <div>
                  <div className="rga-buffer-head">
                    <span>
                      {copy.rgaBufferLabel} ({rep.rgaLiveNodes} LIVE / {rep.rgaTombstones} TOMB)
                    </span>
                    <div className="action-bar" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onQuickPrefix(rId)}
                        title="Insert concurrent prefix at index 0"
                      >
                        {copy.btnPrefix}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onQuickDeleteLast(rId)}
                        title="Tombstone last visible character"
                      >
                        {copy.btnDel}
                      </button>
                    </div>
                  </div>
                  <textarea
                    className="rga-input"
                    aria-label={`${rId} RGA collaborative text buffer`}
                    value={rep.visibleText}
                    onChange={(e) => onReplicaTextChange(rId, e.target.value)}
                  />
                </div>

                {/* Live Spatial LWW-Element-Set Blueprint Canvas */}
                <div className="mini-canvas-box">
                  <div className="mini-canvas-label">
                    <span>
                      {copy.spatialBlueprintLabel} ({rep.spatialElements.length})
                    </span>
                    <span>{copy.fieldLevelMerge}</span>
                  </div>
                  <svg
                    viewBox={`0 0 ${vbWidth} ${vbHeight}`}
                    preserveAspectRatio="xMidYMid meet"
                    style={{ width: '100%', height: 186, display: 'block' }}
                  >
                    <defs>
                      <pattern id={`grid-${rId}`} width="24" height="24" patternUnits="userSpaceOnUse">
                        <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#e5e0d7" strokeWidth="0.8" />
                      </pattern>
                    </defs>
                    <rect width={vbWidth} height={vbHeight} fill={`url(#grid-${rId})`} />
                    {rep.spatialElements.map((el) => (
                      <g key={el.id}>
                        <rect
                          x={el.x}
                          y={el.y}
                          width={el.width}
                          height={el.height}
                          fill="#ffffff"
                          stroke={el.fill}
                          strokeWidth="2"
                        />
                        <rect x={el.x} y={el.y} width="6" height={el.height} fill={el.fill} />
                        <text
                          x={el.x + 14}
                          y={el.y + 20}
                          fontFamily="JetBrains Mono"
                          fontSize="10"
                          fontWeight="700"
                          fill={el.fill}
                        >
                          {el.id}
                        </text>
                        <text
                          x={el.x + 14}
                          y={el.y + 36}
                          fontFamily="Space Grotesk, Inter, sans-serif"
                          fontSize="12"
                          fontWeight="600"
                          fill="#1c1917"
                        >
                          {el.label.slice(0, 18)}
                        </text>
                        <text
                          x={el.x + 14}
                          y={el.y + Math.min(el.height - 6, 51)}
                          fontFamily="JetBrains Mono"
                          fontSize="9.5"
                          fill="#57534e"
                        >
                          ({Math.round(el.x)}, {Math.round(el.y)})
                        </text>
                      </g>
                    ))}
                  </svg>
                  <div
                    style={{
                      padding: '8px',
                      borderTop: '1px solid var(--hairline)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 5,
                      background: '#ffffff'
                    }}
                  >
                    {primaryEl && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onSpatialNudge(rId, primaryEl.id)}
                        >
                          {copy.btnDrag} {primaryEl.id}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onSpatialRename(rId, primaryEl.id)}
                        >
                          {copy.btnRename}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onSpatialColor(rId, primaryEl.id)}
                        >
                          {copy.btnRecolor}
                        </button>
                      </>
                    )}
                    <button type="button" className="btn btn-sm btn-indigo" onClick={() => onSpatialAdd(rId)}>
                      {copy.btnAddBlock}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Secondary Analytical Visualization */}
      <OpLogMetricsChart history={metricsHistory} copy={copy} />
    </div>
  );
};
