import React, { startTransition, useDeferredValue, useMemo } from 'react';
import {
  ClusterConvergenceSnapshot,
  ClusterGcSummary,
  CrdtOperation,
  CrdtReplica,
  DEFAULT_REPLICA_IDS,
  MetricsPoint,
  RgaNode,
  verifyStrongEventualConsistency,
} from '../engines/crdtEngine';
import { WorkbenchCopy } from '../i18n/translations';
import { OpLogMetricsChart } from './OpLogMetricsChart';
import { RgaSpatialInspector } from './RgaSpatialInspector';
import { SecProofWorkbench } from './SecProofWorkbench';
import { DeltaAntiEntropyWorkbench } from './DeltaAntiEntropyWorkbench';
import { MoveTreeWorkbench } from './MoveTreeWorkbench';
import { downloadConvergenceProofA4Pdf } from '../utils/convergenceReportPdf';

export type DeepLabModule = 'ARENA' | 'INSPECTOR' | 'PROOF' | 'DELTA' | 'MOVETREE';

interface WorkbenchDeepLabsProps {
  activeLab: DeepLabModule;
  onSelectLab: (lab: DeepLabModule) => void;
  snapshot: ClusterConvergenceSnapshot;
  replicas: Record<string, CrdtReplica>;
  operations: CrdtOperation[];
  metricsHistory: MetricsPoint[];
  selectedReplicaId: string;
  onSelectReplica: (replicaId: string) => void;
  rgaNodes: RgaNode[];
  lastGcSummary: ClusterGcSummary | null;
  jsonExport: string;
  binaryExport: { byteLength: number; base64: string; hexPreview: string };
  copy: WorkbenchCopy;
  onRerunProof: () => void;
  onReplicaTextChange: (replicaId: string, nextText: string) => void;
  onQuickPrefix: (replicaId: string) => void;
  onQuickDeleteLast: (replicaId: string) => void;
  onSpatialNudge: (replicaId: string, elementId: string) => void;
  onSpatialRename: (replicaId: string, elementId: string) => void;
  onSpatialColor: (replicaId: string, elementId: string) => void;
  onSpatialAdd: (replicaId: string) => void;
  onTombstoneNode: (replicaId: string, nodeKey: string) => void;
  onTriggerGc: () => void;
  onDeleteSpatial: (replicaId: string, elementId: string) => void;
}

const REPLICA_ACCENTS: Record<string, string> = {
  SGN: '#1d4ed8',
  TYO: '#0f766e',
  SFO: '#b45309',
};

export const WorkbenchDeepLabs: React.FC<WorkbenchDeepLabsProps> = ({
  activeLab,
  onSelectLab,
  snapshot,
  replicas,
  operations,
  metricsHistory,
  selectedReplicaId,
  onSelectReplica,
  rgaNodes,
  lastGcSummary,
  jsonExport,
  binaryExport,
  copy,
  onRerunProof,
  onReplicaTextChange,
  onQuickPrefix,
  onQuickDeleteLast,
  onSpatialNudge,
  onSpatialRename,
  onSpatialColor,
  onSpatialAdd,
  onTombstoneNode,
  onTriggerGc,
  onDeleteSpatial,
}) => {
  const deferredOperations = useDeferredValue(operations);
  const secProof = useMemo(
    () => verifyStrongEventualConsistency(deferredOperations),
    [deferredOperations],
  );

  const labs: ReadonlyArray<{ id: DeepLabModule; label: string }> = [
    { id: 'ARENA', label: copy.tabArena },
    { id: 'INSPECTOR', label: copy.tabInspector },
    { id: 'PROOF', label: copy.tabProof },
    { id: 'DELTA', label: copy.tabDelta },
    { id: 'MOVETREE', label: copy.tabMoveTree },
  ];

  return (
    <section id="deep-workbench-section" className="deep-labs-container" aria-label={copy.deepLabsTitle}>
      <div className="deep-labs-bar">
        <div className="deep-labs-heading-wrap">
          <h2 className="deep-labs-heading">{copy.deepLabsTitle}</h2>
          <span className="deep-labs-meta">
            {copy.stabilityVectorLabel} SGN:{snapshot.stabilityVector.SGN ?? 0} | TYO:
            {snapshot.stabilityVector.TYO ?? 0} | SFO:{snapshot.stabilityVector.SFO ?? 0}
          </span>
        </div>
        <div className="deep-labs-actions">
          <button
            type="button"
            className="btn btn-sm btn-indigo"
            onClick={() => downloadConvergenceProofA4Pdf(snapshot, secProof)}
          >
            {copy.btnExportBrief}
          </button>
        </div>
      </div>

      <nav className="deep-lab-tabs" role="tablist" aria-label="Deep CRDT Verification Modules">
        {labs.map((lab) => (
          <button
            key={lab.id}
            type="button"
            role="tab"
            aria-selected={activeLab === lab.id}
            className={`deep-lab-tab ${activeLab === lab.id ? 'active' : ''}`}
            onClick={() => startTransition(() => onSelectLab(lab.id))}
          >
            {lab.label}
          </button>
        ))}
      </nav>

      <div className="deep-lab-body">
        {activeLab === 'ARENA' && (
          <div>
            <div className="replica-grid">
              {DEFAULT_REPLICA_IDS.map((rId) => {
                const rep = snapshot.replicas[rId];
                const primaryEl = rep.spatialElements[0];
                const vbWidth = Math.max(
                  420,
                  ...rep.spatialElements.map((e) => Math.ceil(e.x + e.width + 20)),
                );
                const vbHeight = Math.max(
                  264,
                  ...rep.spatialElements.map((e) => Math.ceil(e.y + e.height + 20)),
                );

                return (
                  <section
                    key={rId}
                    className={`replica-card ${snapshot.partitioned ? 'isolated' : snapshot.converged ? 'locked' : ''}`}
                  >
                    <div className="replica-head">
                      <div className="replica-name">
                        <span style={{ color: REPLICA_ACCENTS[rId] }}>{rId}</span> // {rep.displayName}
                      </div>
                      <span className={`replica-badge ${snapshot.partitioned ? 'isolated' : 'online'}`}>
                        {snapshot.partitioned ? copy.badgePartitioned : copy.badgeOnline}
                      </span>
                    </div>

                    <div className="replica-body">
                      <div className={`hash-chip ${snapshot.converged ? 'converged' : 'diverged'}`}>
                        <div className="hash-chip-kicker">
                          SHA-256 {snapshot.converged ? copy.digestLocked : copy.digestDiverged}
                        </div>
                        <strong>{rep.stateHash}</strong>
                      </div>

                      <div className="vc-line">
                        <span>L:{rep.lamportClock}</span>
                        <span>
                          VC:[{rep.vectorClock.SGN ?? 0},{rep.vectorClock.TYO ?? 0},{rep.vectorClock.SFO ?? 0}]
                        </span>
                        <span>OPS:{rep.appliedOpCount}</span>
                      </div>

                      <div>
                        <div className="rga-buffer-head">
                          <span>
                            {copy.rgaBufferLabel} ({rep.rgaLiveNodes}/{rep.rgaTombstones})
                          </span>
                          <div className="action-bar" style={{ gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onQuickPrefix(rId)}
                            >
                              {copy.btnPrefix}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onQuickDeleteLast(rId)}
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
                          style={{ width: '100%', height: 176, display: 'block' }}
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
                                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                fontSize="10"
                                fontWeight="700"
                                fill={el.fill}
                              >
                                {el.id}
                              </text>
                              <text
                                x={el.x + 14}
                                y={el.y + 36}
                                fontFamily="system-ui, -apple-system, sans-serif"
                                fontSize="12"
                                fontWeight="600"
                                fill="#1c1917"
                              >
                                {el.label.slice(0, 18)}
                              </text>
                              <text
                                x={el.x + 14}
                                y={el.y + Math.min(el.height - 6, 51)}
                                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                fontSize="9.5"
                                fill="#57534e"
                              >
                                ({Math.round(el.x)}, {Math.round(el.y)})
                              </text>
                            </g>
                          ))}
                        </svg>
                        <div className="mini-canvas-toolbar">
                          {primaryEl && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => onSpatialNudge(rId, primaryEl.id)}
                              >
                                {copy.btnDrag}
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
                          <button
                            type="button"
                            className="btn btn-sm btn-indigo"
                            onClick={() => onSpatialAdd(rId)}
                          >
                            {copy.btnAddBlock}
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>

            <OpLogMetricsChart history={metricsHistory} copy={copy} />
          </div>
        )}

        {activeLab === 'INSPECTOR' && (
          <RgaSpatialInspector
            snapshot={snapshot}
            selectedReplicaId={selectedReplicaId}
            onSelectReplica={onSelectReplica}
            rgaNodes={rgaNodes}
            lastGcSummary={lastGcSummary}
            copy={copy}
            onTombstoneNode={onTombstoneNode}
            onTriggerGc={onTriggerGc}
            onDeleteSpatial={onDeleteSpatial}
          />
        )}

        {activeLab === 'PROOF' && (
          <SecProofWorkbench
            proof={secProof}
            onRerunProof={onRerunProof}
            jsonExport={jsonExport}
            binaryExport={binaryExport}
            copy={copy}
          />
        )}

        {activeLab === 'DELTA' && (
          <DeltaAntiEntropyWorkbench
            snapshot={snapshot}
            replicas={replicas}
            operations={operations}
            secProof={secProof}
            copy={copy}
          />
        )}

        {activeLab === 'MOVETREE' && <MoveTreeWorkbench copy={copy} />}
      </div>
    </section>
  );
};
