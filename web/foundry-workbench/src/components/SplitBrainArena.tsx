import React from 'react';
import {
  ClusterConvergenceSnapshot,
  CrdtOperation,
  DEFAULT_REPLICA_IDS,
  MetricsPoint
} from '../engines/crdtEngine';
import { CausalDag3D } from './CausalDag3D';
import { OpLogMetricsChart } from './OpLogMetricsChart';

interface SplitBrainArenaProps {
  snapshot: ClusterConvergenceSnapshot;
  operations: CrdtOperation[];
  metricsHistory: MetricsPoint[];
  healPulseId: number;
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
          <h2 className="sheet-title">3D CAUSAL VECTOR-CLOCK DAG & 3-REPLICA SYNC MESH</h2>
          <div className="action-bar">
            <button type="button" className="btn btn-vermilion" onClick={onSeverLinks}>
              SEVER NETWORK LINKS
            </button>
            <button type="button" className="btn btn-amber" onClick={onRunStorm}>
              RUN CONCURRENT EDIT STORM
            </button>
            <button type="button" className="btn btn-forest" onClick={onHealConverge}>
              HEAL PARTITION & CONVERGE
            </button>
            <button type="button" className="btn" onClick={onResetBaseline}>
              RESET BASELINE
            </button>
          </div>
        </div>

        <CausalDag3D snapshot={snapshot} operations={operations} healPulseId={healPulseId} />

        <div
          style={{
            padding: '10px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            background: 'var(--sheet-subtle)',
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            color: 'var(--ink-secondary)'
          }}
        >
          <div>
            MESH LINKS:{' '}
            {Object.entries(snapshot.activeLinks).map(([link, up]) => (
              <span
                key={link}
                style={{
                  marginLeft: 10,
                  color: up ? 'var(--forest)' : 'var(--vermilion)',
                  fontWeight: 700
                }}
              >
                [{link}: {up ? 'UP' : 'SEVERED'}]
              </span>
            ))}
          </div>
          <div>
            STABILITY VECTOR:{' '}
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
                  {snapshot.partitioned ? 'PARTITIONED' : 'MESH ONLINE'}
                </span>
              </div>

              <div className="replica-body">
                <div className={`hash-chip ${snapshot.converged ? 'converged' : 'diverged'}`}>
                  <div style={{ fontSize: 9.5, letterSpacing: '0.08em', opacity: 0.85, marginBottom: 2 }}>
                    SHA-256 CANONICAL DIGEST {snapshot.converged ? '[LOCKED IDENTICAL]' : '[DIVERGED]'}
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
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 5,
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10.5,
                      color: 'var(--ink-muted)'
                    }}
                  >
                    <span>RGA SEQUENCE BUFFER ({rep.rgaLiveNodes} LIVE / {rep.rgaTombstones} TOMB)</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onQuickPrefix(rId)}
                        title="Insert concurrent prefix at index 0"
                      >
                        +PREFIX
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onQuickDeleteLast(rId)}
                        title="Tombstone last visible character"
                      >
                        -DEL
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
                    <span>LWW-ELEMENT-SET BLUEPRINT ({rep.spatialElements.length} OBJECTS)</span>
                    <span>FIELD-LEVEL MERGE</span>
                  </div>
                  <svg viewBox="0 0 420 265" style={{ width: '100%', height: 175, display: 'block' }}>
                    <defs>
                      <pattern id={`grid-${rId}`} width="24" height="24" patternUnits="userSpaceOnUse">
                        <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#e5e0d7" strokeWidth="0.8" />
                      </pattern>
                    </defs>
                    <rect width="420" height="265" fill={`url(#grid-${rId})`} />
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
                          y={el.y + 22}
                          fontFamily="JetBrains Mono"
                          fontSize="10"
                          fontWeight="700"
                          fill={el.fill}
                        >
                          {el.id}
                        </text>
                        <text
                          x={el.x + 14}
                          y={el.y + 39}
                          fontFamily="Space Grotesk"
                          fontSize="12"
                          fontWeight="600"
                          fill="#1c1917"
                        >
                          {el.label.slice(0, 18)}
                        </text>
                        <text
                          x={el.x + 14}
                          y={el.y + 54}
                          fontFamily="JetBrains Mono"
                          fontSize="9"
                          fill="#78716c"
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
                          DRAG {primaryEl.id}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onSpatialRename(rId, primaryEl.id)}
                        >
                          RENAME
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onSpatialColor(rId, primaryEl.id)}
                        >
                          RECOLOR
                        </button>
                      </>
                    )}
                    <button type="button" className="btn btn-sm btn-indigo" onClick={() => onSpatialAdd(rId)}>
                      +BLOCK
                    </button>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Secondary Analytical Visualization */}
      <OpLogMetricsChart history={metricsHistory} />
    </div>
  );
};
