import React, { useState } from 'react';
import {
  ClusterConvergenceSnapshot,
  ClusterGcSummary,
  DEFAULT_REPLICA_IDS,
  RgaNode,
  hlcKey
} from '../engines/crdtEngine';

interface RgaSpatialInspectorProps {
  snapshot: ClusterConvergenceSnapshot;
  selectedReplicaId: string;
  onSelectReplica: (replicaId: string) => void;
  rgaNodes: RgaNode[];
  lastGcSummary: ClusterGcSummary | null;
  onTombstoneNode: (replicaId: string, nodeKey: string) => void;
  onTriggerGc: () => void;
  onDeleteSpatial: (replicaId: string, elementId: string) => void;
}

export const RgaSpatialInspector: React.FC<RgaSpatialInspectorProps> = ({
  snapshot,
  selectedReplicaId,
  onSelectReplica,
  rgaNodes,
  lastGcSummary,
  onTombstoneNode,
  onTriggerGc,
  onDeleteSpatial
}) => {
  const [filterMode, setFilterMode] = useState<'ALL' | 'LIVE' | 'TOMBSTONE'>('ALL');
  const rep = snapshot.replicas[selectedReplicaId] ?? snapshot.replicas.SGN;

  const filteredNodes = rgaNodes.filter((n) => {
    if (filterMode === 'LIVE') return !n.deleted;
    if (filterMode === 'TOMBSTONE') return n.deleted;
    return true;
  });

  return (
    <div>
      {/* Control & GC Header */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <div className="action-bar">
            <span className="sheet-title" style={{ marginRight: 8 }}>
              REPLICA INSPECTOR:
            </span>
            {DEFAULT_REPLICA_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className={`btn btn-sm ${selectedReplicaId === id ? 'btn-active' : ''}`}
                onClick={() => onSelectReplica(id)}
              >
                {id} // {snapshot.replicas[id].displayName}
              </button>
            ))}
          </div>

          <div className="action-bar">
            <button type="button" className="btn btn-indigo" onClick={onTriggerGc}>
              TRIGGER CAUSAL TOMBSTONE GC
            </button>
          </div>
        </div>

        <div className="sheet-body">
          {lastGcSummary && (
            <div className={`proof-banner ${lastGcSummary.hashPreserved ? '' : 'warn'}`}>
              <div>
                <strong>TOMBSTONE GC EXECUTED</strong> // HORIZON: {lastGcSummary.stabilityHorizon} // PRUNED:{' '}
                {lastGcSummary.reportsByReplica[selectedReplicaId]?.tombstonesPruned ?? 0} NODES (
                {lastGcSummary.reportsByReplica[selectedReplicaId]?.bytesReclaimed ?? 0} BYTES RECLAIMED) //
                BRIDGES RETAINED: {lastGcSummary.reportsByReplica[selectedReplicaId]?.structuralBridgesRetained ?? 0}
              </div>
              <div>
                <strong>
                  SHA-256 INVARIANT: {lastGcSummary.hashPreserved ? 'PRESERVED 100%' : 'MISMATCH'}
                </strong>
              </div>
            </div>
          )}

          {/* Interactive RGA Character-Cell Strip */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 12
            }}
          >
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-secondary)' }}>
              <strong>RGA CHARACTER-CELL CAUSAL TREE</strong> — CLICK ANY LIVE CELL TO EMIT REAL RgaDelete TOMBSTONE
            </div>
            <div className="action-bar">
              {(['ALL', 'LIVE', 'TOMBSTONE'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`btn btn-sm ${filterMode === mode ? 'btn-active' : ''}`}
                  onClick={() => setFilterMode(mode)}
                >
                  {mode} ({mode === 'ALL' ? rgaNodes.length : mode === 'LIVE' ? rep.rgaLiveNodes : rep.rgaTombstones})
                </button>
              ))}
            </div>
          </div>

          <div className="rga-strip">
            {filteredNodes.map((node) => (
              <button
                key={node.key}
                type="button"
                className={`rga-cell ${node.deleted ? 'tombstone' : ''}`}
                disabled={node.deleted}
                onClick={() => onTombstoneNode(selectedReplicaId, node.key)}
                title={
                  node.deleted
                    ? `Tombstoned at Lamport ${node.deletedLamport ?? node.id.lamport}`
                    : `Click to tombstone ${node.key}`
                }
              >
                <div className="rga-char">{node.value === ' ' ? 'SPC' : node.value}</div>
                <div className="rga-id">{node.key}</div>
                <div className="rga-origin">L:{node.originLeftId}</div>
              </button>
            ))}
            {filteredNodes.length === 0 && (
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>
                NO RGA CELLS MATCHING FILTER [{filterMode}].
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Causal Ordering Table & LWW Spatial Object Table */}
      <div className="grid-2">
        <div className="spec-sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">RGA CAUSAL ORDERING TABLE ({filteredNodes.length} CELLS)</h2>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
              MEM: {rep.rgaEstimatedBytes} BYTES
            </span>
          </div>
          <div className="sheet-body" style={{ padding: 0, maxHeight: 340, overflowY: 'auto' }}>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>IDX</th>
                    <th>CHAR</th>
                    <th>LAMPORT ID</th>
                    <th>ORIGIN LEFT</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredNodes.map((node, idx) => (
                    <tr key={node.key}>
                      <td>{idx}</td>
                      <td>
                        <strong>{node.value === ' ' ? '[SPACE]' : node.value}</strong>
                      </td>
                      <td>{node.key}</td>
                      <td>{node.originLeftId}</td>
                      <td>
                        <span className={`tag ${node.deleted ? 'tag-fail' : 'tag-pass'}`}>
                          {node.deleted ? `TOMB @${node.deletedLamport ?? '-'}` : 'LIVE'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="spec-sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">LWW-ELEMENT-SET SPATIAL REGISTERS ({rep.spatialElements.length} LIVE)</h2>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
              TOMBSTONED: {rep.spatialTombstones}
            </span>
          </div>
          <div className="sheet-body" style={{ padding: 0, maxHeight: 340, overflowY: 'auto' }}>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ELEMENT ID</th>
                    <th>LABEL</th>
                    <th>GEOMETRY</th>
                    <th>LAST HLC</th>
                    <th>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {rep.spatialElements.map((el) => (
                    <tr key={el.id}>
                      <td>
                        <span
                          style={{
                            display: 'inline-block',
                            width: 8,
                            height: 8,
                            background: el.fill,
                            marginRight: 6
                          }}
                        />
                        <strong>{el.id}</strong>
                      </td>
                      <td>{el.label}</td>
                      <td>
                        ({Math.round(el.x)}, {Math.round(el.y)}) {Math.round(el.width)}x{Math.round(el.height)}
                      </td>
                      <td style={{ fontSize: 10 }}>{hlcKey(el.lastModifiedAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-vermilion"
                          onClick={() => onDeleteSpatial(selectedReplicaId, el.id)}
                        >
                          REMOVE
                        </button>
                      </td>
                    </tr>
                  ))}
                  {rep.spatialElements.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ color: 'var(--ink-muted)' }}>
                        NO LIVE SPATIAL ELEMENTS IN REPLICA {selectedReplicaId}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
