import React, { useState } from 'react';
import { SecVerificationResult } from '../engines/crdtEngine';

interface SecProofWorkbenchProps {
  proof: SecVerificationResult;
  onRerunProof: () => void;
  jsonExport: string;
  binaryExport: { byteLength: number; base64: string; hexPreview: string };
}

export const SecProofWorkbench: React.FC<SecProofWorkbenchProps> = ({
  proof,
  onRerunProof,
  jsonExport,
  binaryExport
}) => {
  const [exportFormat, setExportFormat] = useState<'JSON' | 'BINARY'>('JSON');
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  const handleCopy = async () => {
    const content = exportFormat === 'JSON' ? jsonExport : binaryExport.base64;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedLabel('COPIED TO CLIPBOARD');
      setTimeout(() => setCopiedLabel(null), 2000);
    } catch {
      setCopiedLabel('CLIPBOARD UNAVAILABLE');
      setTimeout(() => setCopiedLabel(null), 2000);
    }
  };

  const handleDownload = () => {
    const content = exportFormat === 'JSON' ? jsonExport : binaryExport.base64;
    const filename =
      exportFormat === 'JSON' ? 'foundry-crdt-delta-snapshot.json' : 'foundry-crdt-delta-frame.fcrdt.b64';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const allPassed =
    proof.allPermutationsConverged && proof.idempotenceVerified && proof.reverseOrderVerified;

  return (
    <div>
      {/* 6-Permutation Strong Eventual Consistency Proof Engine */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <h2 className="sheet-title">
            STRONG EVENTUAL CONSISTENCY (SEC) // 6-PERMUTATION COMMUTATIVITY & IDEMPOTENCE VERIFIER
          </h2>
          <div className="action-bar">
            <button type="button" className="btn btn-forest" onClick={onRerunProof}>
              RUN 6-PERMUTATION PROOF NOW
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <div className={`proof-banner ${allPassed ? '' : 'warn'}`}>
            <div>
              <strong>
                MATHEMATICAL CONVERGENCE STATUS: {allPassed ? 'PROVEN 8 / 8 PASS' : 'DIVERGENCE DETECTED'}
              </strong>{' '}
              // VERIFIED {proof.totalOperationsVerified} UNIQUE CRDT OPS ACROSS ALL 3! = 6 REPLICA ORDERS +
              REVERSE STREAM + DOUBLE REPLAY (A ⊔ A = A)
            </div>
            <div>
              <strong>CANONICAL DIGEST: {proof.canonicalStateHash.slice(0, 16)}...</strong>
            </div>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>EXECUTION ORDER / AXIOM</th>
                  <th>OPS APPLIED</th>
                  <th>SHA-256 CANONICAL STATE DIGEST</th>
                  <th>SPATIAL</th>
                  <th>CONVERGED TEXT</th>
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
                    <td style={{ fontSize: 10.5 }}>{entry.stateHash}</td>
                    <td>{entry.liveSpatialCount}</td>
                    <td style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.visibleText}
                    </td>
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

      {/* Binary / JSON Delta-CRDT Sync Snapshot Exporter */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <h2 className="sheet-title">DELTA-CRDT SYNC SNAPSHOT EXPORTER</h2>
          <div className="action-bar">
            <button
              type="button"
              className={`btn btn-sm ${exportFormat === 'JSON' ? 'btn-active' : ''}`}
              onClick={() => setExportFormat('JSON')}
            >
              JSON DELTA LOG ({jsonExport.length} CHARS)
            </button>
            <button
              type="button"
              className={`btn btn-sm ${exportFormat === 'BINARY' ? 'btn-active' : ''}`}
              onClick={() => setExportFormat('BINARY')}
            >
              BINARY FRAME ({binaryExport.byteLength} BYTES)
            </button>
            <button type="button" className="btn btn-sm btn-indigo" onClick={handleCopy}>
              {copiedLabel ?? 'COPY PAYLOAD'}
            </button>
            <button type="button" className="btn btn-sm btn-forest" onClick={handleDownload}>
              DOWNLOAD SNAPSHOT
            </button>
          </div>
        </div>

        <div className="sheet-body">
          {exportFormat === 'BINARY' && (
            <div
              style={{
                marginBottom: 12,
                padding: '10px 12px',
                border: '1px solid var(--hairline)',
                background: 'var(--sheet-subtle)',
                fontFamily: 'var(--font-mono)',
                fontSize: 11
              }}
            >
              <strong>WIRE HEADER (MAGIC &apos;FCRDT&apos; + V1 + UINT16 OP-COUNT):</strong>{' '}
              <span style={{ color: 'var(--indigo)' }}>{binaryExport.hexPreview} ...</span>
            </div>
          )}
          <pre className="code-block">
            {exportFormat === 'JSON' ? jsonExport : binaryExport.base64}
          </pre>
        </div>
      </div>
    </div>
  );
};
