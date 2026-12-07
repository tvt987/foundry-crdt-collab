import React, { startTransition, useDeferredValue, useMemo, useRef, useState } from 'react';
import { DEFAULT_REPLICA_IDS } from '../engines/crdtEngine';
import {
  MOVE_TREE_ROOT_ID,
  MoveTreeCluster,
  REASON_CYCLE_PREVENTED,
  computeTreeSvgLayout,
  verifyMoveTreePermutations
} from '../engines/moveTreeEngine';
import { WorkbenchCopy } from '../i18n/translations';

interface MoveTreeWorkbenchProps {
  copy: WorkbenchCopy;
}

const NODE_CHOICES = ['NODE-A', 'NODE-B', 'NODE-C', 'NODE-A1', 'NODE-B1'];
const PARENT_CHOICES = [MOVE_TREE_ROOT_ID, 'NODE-A', 'NODE-B', 'NODE-C', 'NODE-A1', 'NODE-B1'];

const REPLICA_ACCENTS: Record<string, string> = {
  SGN: '#3730A3',
  TYO: '#0F766E',
  SFO: '#B45309'
};

function createInitialMoveTreeCluster(): MoveTreeCluster {
  const cluster = new MoveTreeCluster();
  cluster.seedArchitectureHierarchy();
  // Open already demonstrating the iconic Kleppmann A->B vs B->A concurrent race resolved cleanly
  cluster.fireConcurrentCycleRace(true);
  return cluster;
}

export const MoveTreeWorkbench: React.FC<MoveTreeWorkbenchProps> = ({ copy }) => {
  const clusterRef = useRef<MoveTreeCluster | null>(null);
  if (!clusterRef.current) {
    clusterRef.current = createInitialMoveTreeCluster();
  }

  const [rev, setRev] = useState(0);
  const [logReplicaId, setLogReplicaId] = useState<string>('TYO');
  const [targetReplica, setTargetReplica] = useState<string>('SGN');
  const [childNode, setChildNode] = useState<string>('NODE-A');
  const [parentNode, setParentNode] = useState<string>('NODE-B');
  const [lastRaceBanner, setLastRaceBanner] = useState<string>(
    'RACE EXECUTED: SGN(A->B) vs TYO(B->A) vs SFO(C->A1) // TYO UNDO/REDO SKIPPED CYCLE'
  );

  const bump = () => startTransition(() => setRev((r) => r + 1));
  const cluster = clusterRef.current;
  const deferredRev = useDeferredValue(rev);

  const snapshot = useMemo(() => {
    void rev;
    return cluster.getSnapshot();
  }, [cluster, rev]);

  const allMoves = useMemo(() => {
    void deferredRev;
    return cluster.collectAllUniqueMoves();
  }, [cluster, deferredRev]);

  const proof = useMemo(() => {
    void deferredRev;
    return verifyMoveTreePermutations(allMoves);
  }, [allMoves, deferredRev]);

  const handleFireCycleRace = () => {
    const fresh = new MoveTreeCluster();
    fresh.seedArchitectureHierarchy();
    fresh.fireConcurrentCycleRace(false);
    clusterRef.current = fresh;
    setLogReplicaId('TYO');
    setLastRaceBanner(
      'PARTITIONED RACE FIRED: SGN MOVED A->B WHILE TYO MOVED B->A — CLICK HEAL TO PROVE CYCLE-FREE CONVERGENCE'
    );
    bump();
  };

  const handleFireRingRace = () => {
    const fresh = new MoveTreeCluster();
    fresh.seedArchitectureHierarchy();
    fresh.fireThreeWayRingRace(false);
    clusterRef.current = fresh;
    setLogReplicaId('TYO');
    setLastRaceBanner(
      '3-WAY RING RACE FIRED: SGN(A->B) + TYO(B->C) + SFO(C->A) — CLICK HEAL TO RESOLVE TRANSITIVE CYCLE'
    );
    bump();
  };

  const handleHealTree = () => {
    cluster.healAndConverge();
    setLastRaceBanner(
      'HEALED VIA KLEPPMANN UNDO/REDO LOG REPLAY: ALL 3 REPLICAS LOCKED TO IDENTICAL ACYCLIC SHA-256'
    );
    bump();
  };

  const handleResetTree = () => {
    const fresh = new MoveTreeCluster();
    fresh.seedArchitectureHierarchy();
    clusterRef.current = fresh;
    setLastRaceBanner('BASELINE HIERARCHY RESTORED (ROOT -> A/B/C)');
    bump();
  };

  const handleManualMove = () => {
    cluster.applyReplicaMove(targetReplica, childNode, parentNode);
    setLogReplicaId(targetReplica);
    setLastRaceBanner(`INJECTED MOVE ON ${targetReplica}: ${childNode} -> ${parentNode}`);
    bump();
  };

  const selectedLogRep = snapshot.replicas[logReplicaId] ?? snapshot.replicas.TYO;

  return (
    <div>
      {/* Control Sheet */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">{copy.moveTreeTitle}</h2>
            <p className="sheet-subtext">{copy.moveTreeSubtitle}</p>
          </div>
          <div className="action-bar">
            <button type="button" className="btn btn-vermilion" onClick={handleFireCycleRace}>
              {copy.btnFireCycleRace}
            </button>
            <button type="button" className="btn btn-amber" onClick={handleFireRingRace}>
              {copy.btnFireRingRace}
            </button>
            <button type="button" className="btn btn-forest" onClick={handleHealTree}>
              {copy.btnHealTree}
            </button>
            <button type="button" className="btn" onClick={handleResetTree}>
              {copy.btnResetTree}
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <div className={`proof-banner ${snapshot.converged && snapshot.allReplicasAcyclic ? '' : 'warn'}`}>
            <div>
              <strong>
                {snapshot.converged ? copy.moveTreeStatusLocked : copy.moveTreeStatusDiverged}
              </strong>
              <div style={{ marginTop: 3, fontSize: 11 }}>{lastRaceBanner}</div>
            </div>
            <div>
              <strong>
                {snapshot.convergedTreeHash
                  ? `TREE SHA-256: ${snapshot.convergedTreeHash.slice(0, 18)}...`
                  : `UNIQUE MOVES: ${snapshot.totalUniqueMoves}`}
              </strong>
            </div>
          </div>

          {/* Manual Reparent Operation Injector */}
          <div className="manual-move-bar">
            <span className="sheet-title">{copy.manualMoveTitle}</span>
            <select
              aria-label="Target replica"
              className="architect-select"
              value={targetReplica}
              onChange={(e) => setTargetReplica(e.target.value)}
            >
              {DEFAULT_REPLICA_IDS.map((id) => (
                <option key={id} value={id}>
                  REPLICA: {id}
                </option>
              ))}
            </select>
            <select
              aria-label="Child node to move"
              className="architect-select"
              value={childNode}
              onChange={(e) => setChildNode(e.target.value)}
            >
              {NODE_CHOICES.map((n) => (
                <option key={n} value={n}>
                  MOVE: {n}
                </option>
              ))}
            </select>
            <select
              aria-label="New parent node"
              className="architect-select"
              value={parentNode}
              onChange={(e) => setParentNode(e.target.value)}
            >
              {PARENT_CHOICES.map((p) => (
                <option key={p} value={p}>
                  UNDER: {p}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm btn-indigo" onClick={handleManualMove}>
              {copy.btnApplyMove}
            </button>
          </div>

          {/* 3-Replica Live SVG Acyclic Hierarchy Visualizer */}
          <div className="replica-grid">
            {DEFAULT_REPLICA_IDS.map((rId) => {
              const rep = snapshot.replicas[rId];
              const layout = computeTreeSvgLayout(rep.nodes);

              return (
                <section
                  key={rId}
                  className={`replica-card ${snapshot.partitioned ? 'isolated' : snapshot.converged ? 'locked' : ''}`}
                >
                  <div className="replica-head">
                    <div className="replica-name">
                      <span style={{ color: REPLICA_ACCENTS[rId] }}>{rId}</span> // {rep.displayName}
                    </div>
                    <span className={`tag ${rep.isAcyclic ? 'tag-pass' : 'tag-fail'}`}>
                      {copy.acyclicVerifiedBadge}
                    </span>
                  </div>

                  <div className="replica-body">
                    <div className={`hash-chip ${snapshot.converged ? 'converged' : 'diverged'}`}>
                      <div style={{ fontSize: 9.5, letterSpacing: '0.08em', opacity: 0.9, marginBottom: 2 }}>
                        SHA-256 TREE DIGEST {snapshot.converged ? copy.digestLocked : copy.digestDiverged}
                      </div>
                      <strong>{rep.treeHash}</strong>
                    </div>

                    <div className="vc-line">
                      <span>APPLIED: {rep.appliedMoves}</span>
                      <span style={{ color: rep.skippedCycleMoves > 0 ? 'var(--vermilion)' : 'var(--ink-secondary)' }}>
                        CYCLES SKIPPED: {rep.skippedCycleMoves}
                      </span>
                      <span>
                        UNDO/REDO: {rep.totalUndoOps}/{rep.totalRedoOps}
                      </span>
                    </div>

                    <div className="mini-canvas-box">
                      <svg
                        viewBox={`0 0 ${layout.width} ${layout.height}`}
                        preserveAspectRatio="xMidYMid meet"
                        style={{ width: '100%', height: 225, display: 'block' }}
                        role="img"
                        aria-label={`${rId} Move-Tree hierarchy visualization`}
                      >
                        <defs>
                          <pattern id={`mt-grid-${rId}`} width="24" height="24" patternUnits="userSpaceOnUse">
                            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#e5e0d7" strokeWidth="0.8" />
                          </pattern>
                        </defs>
                        <rect width={layout.width} height={layout.height} fill={`url(#mt-grid-${rId})`} />

                        {/* Orthogonal architectural hierarchy edges */}
                        {layout.edges.map((edge) => {
                          const midY = Math.round((edge.y1 + edge.y2) / 2);
                          return (
                            <path
                              key={`${edge.fromId}-${edge.toId}`}
                              d={`M ${edge.x1} ${edge.y1} L ${edge.x1} ${midY} L ${edge.x2} ${midY} L ${edge.x2} ${edge.y2}`}
                              fill="none"
                              stroke={snapshot.converged ? '#059669' : REPLICA_ACCENTS[rId]}
                              strokeWidth="2"
                            />
                          );
                        })}

                        {/* Tree nodes */}
                        {layout.nodes.map((node) => {
                          const isRoot = node.nodeId === MOVE_TREE_ROOT_ID;
                          const boxW = isRoot ? 82 : 114;
                          const boxH = 34;
                          const stroke = isRoot
                            ? '#1c1917'
                            : node.nodeId.startsWith('NODE-A')
                              ? '#3730A3'
                              : node.nodeId.startsWith('NODE-B')
                                ? '#0F766E'
                                : '#D97706';
                          return (
                            <g key={node.nodeId}>
                              <rect
                                x={node.x - boxW / 2}
                                y={node.y - boxH / 2}
                                width={boxW}
                                height={boxH}
                                fill={isRoot ? '#1c1917' : '#ffffff'}
                                stroke={stroke}
                                strokeWidth="2"
                              />
                              <text
                                x={node.x}
                                y={node.y + (isRoot ? 4 : -2)}
                                textAnchor="middle"
                                fontFamily="JetBrains Mono"
                                fontSize="10.5"
                                fontWeight="700"
                                fill={isRoot ? '#ffffff' : stroke}
                              >
                                {node.nodeId}
                              </text>
                              {!isRoot && (
                                <text
                                  x={node.x}
                                  y={node.y + 11}
                                  textAnchor="middle"
                                  fontFamily="Space Grotesk, Inter, sans-serif"
                                  fontSize="9"
                                  fill="#44403c"
                                >
                                  {node.label.slice(0, 16)}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>

      {/* Causal Undo / Redo Log-Replay Trace Table */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <h2 className="sheet-title">
            {copy.undoLogTitle} ({selectedLogRep.replicaId} // UNDO:{selectedLogRep.totalUndoOps} REDO:
            {selectedLogRep.totalRedoOps})
          </h2>
          <div className="action-bar">
            {DEFAULT_REPLICA_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className={`btn btn-sm ${logReplicaId === id ? 'btn-active' : ''}`}
                onClick={() => setLogReplicaId(id)}
              >
                {id} LOG ({snapshot.replicas[id].log.length})
              </button>
            ))}
          </div>
        </div>

        <div className="sheet-body" style={{ padding: 0 }}>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>LAMPORT OP ID</th>
                  <th>REPLICA</th>
                  <th>MOVE OPERATION</th>
                  <th>OLD PARENT (UNDO PTR)</th>
                  <th>RESOLUTION STATUS</th>
                </tr>
              </thead>
              <tbody>
                {selectedLogRep.log.map((entry) => {
                  const isCycleSkip = entry.skipReason === REASON_CYCLE_PREVENTED;
                  return (
                    <tr
                      key={entry.operation.opId}
                      style={isCycleSkip ? { background: 'var(--vermilion-soft)' } : undefined}
                    >
                      <td>
                        <strong>{entry.operation.opId}</strong>
                      </td>
                      <td>{entry.operation.replicaId}</td>
                      <td>
                        <strong>{entry.operation.childId}</strong> {'->'} {entry.operation.parentId}
                      </td>
                      <td>{entry.oldParentId ?? '[NEW NODE]'}</td>
                      <td>
                        {entry.applied ? (
                          <span className="tag tag-pass">APPLIED</span>
                        ) : (
                          <span className="tag tag-fail">NO-OP // {entry.skipReason}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 8-Way Permutation Proof Matrix */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <h2 className="sheet-title">{copy.moveTreeProofTitle}</h2>
          <span
            className={`tag ${
              proof.allPermutationsConverged && proof.allPermutationsAcyclic ? 'tag-pass' : 'tag-fail'
            }`}
          >
            {proof.allPermutationsConverged && proof.allPermutationsAcyclic
              ? '8 / 8 ACYCLIC & IDENTICAL'
              : 'CHECK FAILED'}
          </span>
        </div>

        <div className="sheet-body" style={{ padding: 0 }}>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>DELIVERY ORDER / AXIOM</th>
                  <th>OPS APPLIED</th>
                  <th>CYCLES SKIPPED</th>
                  <th>ACYCLIC</th>
                  <th>SHA-256 TREE DIGEST</th>
                  <th>VERDICT</th>
                </tr>
              </thead>
              <tbody>
                {proof.permutations.map((entry) => (
                  <tr key={entry.orderLabel}>
                    <td>
                      <strong>{entry.orderLabel}</strong>
                    </td>
                    <td>{entry.operationsApplied}</td>
                    <td>{entry.skippedCycleMoves}</td>
                    <td>
                      <span className={`tag ${entry.isAcyclic ? 'tag-pass' : 'tag-fail'}`}>
                        {entry.isAcyclic ? 'YES' : 'CYCLE'}
                      </span>
                    </td>
                    <td style={{ fontSize: 10.5 }}>{entry.treeHash}</td>
                    <td>
                      <span className={`tag ${entry.matchesCanonical ? 'tag-pass' : 'tag-fail'}`}>
                        {entry.matchesCanonical ? 'MATCH' : 'FAIL'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
