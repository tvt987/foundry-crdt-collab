import React, { startTransition, useDeferredValue, useMemo, useState } from 'react';
import {
  ClusterConvergenceSnapshot,
  CrdtOperation,
  CrdtReplica,
  SecVerificationResult
} from '../engines/crdtEngine';
import {
  buildConvergenceAuditCertificate,
  formatWireBytes,
  measureLiveClusterDeltaSavings,
  runBandwidthBenchmark,
  simulateChaoticDelivery
} from '../engines/deltaAntiEntropyEngine';
import { WorkbenchCopy } from '../i18n/translations';

interface DeltaAntiEntropyWorkbenchProps {
  snapshot: ClusterConvergenceSnapshot;
  replicas: Record<string, CrdtReplica>;
  operations: CrdtOperation[];
  secProof: SecVerificationResult;
  copy: WorkbenchCopy;
}

const CHURN_PRESETS = [0.01, 0.05, 0.15, 0.3];
const REPLICA_PRESETS = [3, 5, 8, 12];

export const DeltaAntiEntropyWorkbench: React.FC<DeltaAntiEntropyWorkbenchProps> = ({
  snapshot,
  replicas,
  operations,
  secProof,
  copy
}) => {
  const [churnPercent, setChurnPercent] = useState<number>(5);
  const [replicaCount, setReplicaCount] = useState<number>(3);
  const [selectedPointIdx, setSelectedPointIdx] = useState<number>(7);

  // Chaotic network delivery simulator state
  const [chaosSeed, setChaosSeed] = useState<number>(202604);
  const [duplicationFactor, setDuplicationFactor] = useState<number>(3);
  const [dropPercent, setDropPercent] = useState<number>(25);
  const [reorderPercent, setReorderPercent] = useState<number>(85);
  const [chaosRunCounter, setChaosRunCounter] = useState<number>(0);

  const [copyToast, setCopyToast] = useState<string | null>(null);

  // Wave 19G: Defer heavy Merkle-DAG bandwidth & chaotic delivery recomputations (<16ms INP)
  const deferredChurn = useDeferredValue(churnPercent);
  const deferredReplicaCount = useDeferredValue(replicaCount);
  const deferredChaosSeed = useDeferredValue(chaosSeed);
  const deferredDupFactor = useDeferredValue(duplicationFactor);
  const deferredDropPercent = useDeferredValue(dropPercent);
  const deferredReorderPercent = useDeferredValue(reorderPercent);
  const deferredChaosRun = useDeferredValue(chaosRunCounter);
  const deferredOps = useDeferredValue(operations);

  const liveBandwidth = useMemo(
    () => measureLiveClusterDeltaSavings(replicas),
    [replicas, snapshot.totalUniqueOps, snapshot.converged]
  );

  const benchmark = useMemo(
    () => runBandwidthBenchmark(deferredChurn / 100, deferredReplicaCount, 16),
    [deferredChurn, deferredReplicaCount]
  );

  const chaosProof = useMemo(() => {
    void deferredChaosRun;
    return simulateChaoticDelivery(
      deferredOps,
      deferredChaosSeed,
      deferredDupFactor,
      deferredDropPercent / 100,
      deferredReorderPercent / 100
    );
  }, [deferredOps, deferredChaosSeed, deferredDupFactor, deferredDropPercent, deferredReorderPercent, deferredChaosRun]);

  const certificate = useMemo(
    () => buildConvergenceAuditCertificate(snapshot, secProof, benchmark, chaosProof),
    [snapshot, secProof, benchmark, chaosProof]
  );

  const certificateJson = useMemo(() => JSON.stringify(certificate, null, 2), [certificate]);

  const point50k = benchmark.curve[benchmark.curve.length - 1];
  const focusedPoint = benchmark.curve[Math.min(selectedPointIdx, benchmark.curve.length - 1)];

  const applyChaosPreset = (dup: number, drop: number, reorder: number, seed: number) => {
    startTransition(() => {
      setDuplicationFactor(dup);
      setDropPercent(drop);
      setReorderPercent(reorder);
      setChaosSeed(seed);
      setChaosRunCounter((c) => c + 1);
    });
  };

  const handleRandomizeSeed = () => {
    startTransition(() => {
      setChaosSeed((prev) => ((prev * 1103515245 + 12345) >>> 0) % 999999 + 1000);
      setChaosRunCounter((c) => c + 1);
    });
  };

  const handleCopyCertificate = async () => {
    try {
      await navigator.clipboard.writeText(certificateJson);
      setCopyToast(copy.copiedToast);
      setTimeout(() => setCopyToast(null), 2200);
    } catch {
      setCopyToast(copy.clipboardUnavailable);
      setTimeout(() => setCopyToast(null), 2200);
    }
  };

  const handleDownloadCertificate = () => {
    const blob = new Blob([certificateJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${certificate.certificateId.toLowerCase()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Log-scaled SVG chart geometry (100 -> 50,000 ops, 512 B -> 16 MB)
  const svgW = 920;
  const svgH = 290;
  const padL = 70;
  const padR = 32;
  const padT = 26;
  const padB = 46;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const minLogX = Math.log10(100);
  const maxLogX = Math.log10(50000);
  const minLogY = Math.log10(512);
  const maxLogY = Math.log10(16_000_000);

  const xOf = (ops: number) =>
    padL + ((Math.log10(ops) - minLogX) / (maxLogX - minLogX)) * plotW;
  const yOf = (bytes: number) => {
    const clamped = Math.max(512, Math.min(16_000_000, bytes));
    return padT + plotH - ((Math.log10(clamped) - minLogY) / (maxLogY - minLogY)) * plotH;
  };

  const fullPath = benchmark.curve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.totalOps).toFixed(1)} ${yOf(pt.naiveFullStateBytes).toFixed(1)}`)
    .join(' ');
  const deltaJsonPath = benchmark.curve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.totalOps).toFixed(1)} ${yOf(pt.deltaJsonBytes).toFixed(1)}`)
    .join(' ');
  const deltaCompactPath = benchmark.curve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.totalOps).toFixed(1)} ${yOf(pt.deltaCompactBytes).toFixed(1)}`)
    .join(' ');

  const savingsAreaPath = [
    ...benchmark.curve.map(
      (pt, i) => `${i === 0 ? 'M' : 'L'} ${xOf(pt.totalOps).toFixed(1)} ${yOf(pt.naiveFullStateBytes).toFixed(1)}`
    ),
    ...[...benchmark.curve]
      .reverse()
      .map((pt) => `L ${xOf(pt.totalOps).toFixed(1)} ${yOf(pt.deltaCompactBytes).toFixed(1)}`),
    'Z'
  ].join(' ');

  const yTicks: Array<{ bytes: number; label: string }> = [
    { bytes: 1024, label: '1 KB' },
    { bytes: 10240, label: '10 KB' },
    { bytes: 102400, label: '100 KB' },
    { bytes: 1_048_576, label: '1 MB' },
    { bytes: 10_485_760, label: '10 MB' }
  ];

  const totalDrops = chaosProof.replicas.reduce((acc, r) => acc + r.packetsDropped, 0);
  const totalDupsRejected = chaosProof.replicas.reduce(
    (acc, r) => acc + r.duplicatesIgnoredByIdempotence,
    0
  );
  const totalRepairRounds = chaosProof.replicas.reduce((acc, r) => acc + r.antiEntropyRepairRounds, 0);

  return (
    <div>
      {/* Section 1: Delta-State Anti-Entropy Bandwidth Benchmark */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">{copy.deltaTitle}</h2>
            <p className="sheet-subtext">{copy.deltaSubtitle}</p>
          </div>
          <div className="action-bar">
            {CHURN_PRESETS.map((rate) => {
              const pct = Math.round(rate * 100);
              return (
                <button
                  key={pct}
                  type="button"
                  className={`btn btn-sm ${churnPercent === pct ? 'btn-active' : ''}`}
                  onClick={() => setChurnPercent(pct)}
                >
                  CHURN {pct}%
                </button>
              );
            })}
          </div>
        </div>

        <div className="sheet-body">
          {/* Interactive Controls */}
          <div className="control-grid-2">
            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="churn-slider">{copy.churnLabel}</label>
                <strong className="control-value indigo">{churnPercent}%</strong>
              </div>
              <input
                id="churn-slider"
                type="range"
                min={1}
                max={30}
                step={1}
                value={churnPercent}
                onChange={(e) => setChurnPercent(Number(e.target.value))}
                className="architect-range"
              />
              <div className="range-ticks">
                <span>1%</span>
                <span>10%</span>
                <span>20%</span>
                <span>30%</span>
              </div>
            </div>

            <div className="control-card">
              <div className="control-label-row">
                <span>{copy.replicasLabel}</span>
                <strong className="control-value indigo">
                  {replicaCount} NODES ({replicaCount * (replicaCount - 1)} LINKS)
                </strong>
              </div>
              <div className="action-bar" style={{ marginTop: 8 }}>
                {REPLICA_PRESETS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`btn btn-sm ${replicaCount === n ? 'btn-active' : ''}`}
                    onClick={() => setReplicaCount(n)}
                  >
                    {n} REPLICAS
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 4 KPI Summary Strip */}
          <div className="kpi-band-4">
            <div className="kpi-box">
              <div className="telemetry-label">{copy.liveSavingsLabel}</div>
              <div className="telemetry-value forest">{liveBandwidth.wireReductionPercent.toFixed(1)}%</div>
              <div className="kpi-foot">
                {formatWireBytes(liveBandwidth.deltaCompactMeshBytes)} / {formatWireBytes(liveBandwidth.naiveFullMeshBytes)} ({liveBandwidth.pendingDeltaOps} DELTA OPS)
              </div>
            </div>
            <div className="kpi-box">
              <div className="telemetry-label">{copy.avgReductionLabel}</div>
              <div className="telemetry-value forest">{benchmark.averageCompactReductionPercent.toFixed(2)}%</div>
              <div className="kpi-foot">JSON DELTA AVG: {benchmark.averageJsonReductionPercent.toFixed(2)}%</div>
            </div>
            <div className="kpi-box">
              <div className="telemetry-label">{copy.peakReductionLabel}</div>
              <div className="telemetry-value indigo">{benchmark.peakCompactReductionPercent.toFixed(2)}%</div>
              <div className="kpi-foot">MERKLE-16 + VARINT FRAME</div>
            </div>
            <div className="kpi-box">
              <div className="telemetry-label">{copy.at50kOpsLabel}</div>
              <div className="telemetry-value">
                {formatWireBytes(point50k.naiveFullStateBytes)} {'->'} {formatWireBytes(point50k.deltaCompactBytes)}
              </div>
              <div className="kpi-foot">
                MESH TOTAL: {formatWireBytes(point50k.meshDeltaCompactBytes)} VS {formatWireBytes(point50k.meshFullStateBytes)}
              </div>
            </div>
          </div>

          {/* Interactive SVG Wire-Bytes Comparison Curve */}
          <div className="subpanel-box">
            <div className="subpanel-head">
              <span className="sheet-title">{copy.wireCurveTitle}</span>
              <div className="chart-legend-row">
                <span className="legend-item">
                  <span className="legend-swatch" style={{ background: '#DC2626' }} />
                  {copy.legendNaiveFull}
                </span>
                <span className="legend-item">
                  <span className="legend-swatch" style={{ background: '#3730A3' }} />
                  {copy.legendDeltaJson}
                </span>
                <span className="legend-item">
                  <span className="legend-swatch" style={{ background: '#059669' }} />
                  {copy.legendDeltaCompact}
                </span>
              </div>
            </div>

            <div className="chart-scroll-wrap">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="responsive-chart-svg"
                role="img"
                aria-label="Wire bytes comparison curve comparing Naive Full-State Snapshot Sync versus Delta-State Anti-Entropy"
              >
                {/* Horizontal log gridlines */}
                {yTicks.map((tick) => {
                  const y = yOf(tick.bytes);
                  return (
                    <g key={tick.label}>
                      <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#e7e4dd" strokeWidth="1" />
                      <text
                        x={padL - 10}
                        y={y + 4}
                        textAnchor="end"
                        fontFamily="JetBrains Mono"
                        fontSize="11"
                        fill="#57534e"
                      >
                        {tick.label}
                      </text>
                    </g>
                  );
                })}

                {/* Shaded bandwidth savings envelope */}
                <path d={savingsAreaPath} fill="#059669" fillOpacity="0.09" />

                {/* Axes */}
                <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#78716c" strokeWidth="1.2" />
                <line
                  x1={padL}
                  y1={padT + plotH}
                  x2={padL + plotW}
                  y2={padT + plotH}
                  stroke="#78716c"
                  strokeWidth="1.2"
                />

                {/* Curves */}
                <path d={fullPath} fill="none" stroke="#DC2626" strokeWidth="2.4" />
                <path d={deltaJsonPath} fill="none" stroke="#3730A3" strokeWidth="1.9" strokeDasharray="6 4" />
                <path d={deltaCompactPath} fill="none" stroke="#059669" strokeWidth="2.6" />

                {/* Interactive point markers */}
                {benchmark.curve.map((pt, idx) => {
                  const cx = xOf(pt.totalOps);
                  const yFull = yOf(pt.naiveFullStateBytes);
                  const yDelta = yOf(pt.deltaCompactBytes);
                  const isFocused = idx === selectedPointIdx;
                  const xLabel =
                    pt.totalOps >= 1000 ? `${(pt.totalOps / 1000).toString()}K` : pt.totalOps.toString();

                  return (
                    <g
                      key={pt.totalOps}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedPointIdx(idx)}
                    >
                      {isFocused && (
                        <line
                          x1={cx}
                          y1={padT}
                          x2={cx}
                          y2={padT + plotH}
                          stroke="#3730A3"
                          strokeWidth="1.2"
                          strokeDasharray="3 3"
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={yFull}
                        r={isFocused ? 5.2 : 3.5}
                        fill="#DC2626"
                        stroke="#ffffff"
                        strokeWidth="1.4"
                      />
                      <circle
                        cx={cx}
                        cy={yDelta}
                        r={isFocused ? 5.2 : 3.5}
                        fill="#059669"
                        stroke="#ffffff"
                        strokeWidth="1.4"
                      />
                      <text
                        x={cx}
                        y={padT + plotH + 20}
                        textAnchor="middle"
                        fontFamily="JetBrains Mono"
                        fontSize="11"
                        fontWeight={isFocused ? '700' : '500'}
                        fill={isFocused ? '#3730A3' : '#44403c'}
                      >
                        {xLabel}
                      </text>
                      <text
                        x={cx}
                        y={padT + plotH + 35}
                        textAnchor="middle"
                        fontFamily="JetBrains Mono"
                        fontSize="9.5"
                        fill="#059669"
                        fontWeight="600"
                      >
                        -{pt.compactReductionPercent.toFixed(0)}%
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {focusedPoint && (
              <div className="chart-focus-bar">
                <span>
                  SELECTED SCALE: <strong>{focusedPoint.totalOps.toLocaleString()} OPS</strong> ({focusedPoint.deltaOps.toLocaleString()} DELTA OPS @ {churnPercent}% CHURN)
                </span>
                <span>
                  FULL SNAPSHOT: <strong style={{ color: 'var(--vermilion)' }}>{formatWireBytes(focusedPoint.naiveFullStateBytes)}</strong>
                </span>
                <span>
                  DELTA COMPACT: <strong style={{ color: 'var(--forest)' }}>{formatWireBytes(focusedPoint.deltaCompactBytes)}</strong>
                </span>
                <span>
                  WIRE SAVED: <strong style={{ color: 'var(--indigo)' }}>{focusedPoint.compactReductionPercent.toFixed(2)}%</strong>
                </span>
              </div>
            )}
          </div>

          {/* Scaling Table */}
          <div style={{ marginTop: 16 }}>
            <div className="sheet-title" style={{ marginBottom: 8 }}>
              {copy.curveTableTitle}
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>TOTAL OPS</th>
                    <th>DELTA OPS</th>
                    <th>NAIVE FULL-STATE</th>
                    <th>DELTA JSON</th>
                    <th>DELTA COMPACT</th>
                    <th>WIRE SAVED</th>
                    <th>MESH FULL ({replicaCount}x)</th>
                    <th>MESH DELTA ({replicaCount}x)</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.curve.map((pt, idx) => (
                    <tr
                      key={pt.totalOps}
                      style={idx === selectedPointIdx ? { background: 'var(--indigo-soft)' } : undefined}
                      onClick={() => setSelectedPointIdx(idx)}
                    >
                      <td>
                        <strong>{pt.totalOps.toLocaleString()}</strong>
                      </td>
                      <td>{pt.deltaOps.toLocaleString()}</td>
                      <td style={{ color: 'var(--vermilion)' }}>{formatWireBytes(pt.naiveFullStateBytes)}</td>
                      <td>{formatWireBytes(pt.deltaJsonBytes)}</td>
                      <td style={{ color: 'var(--forest)', fontWeight: 700 }}>
                        {formatWireBytes(pt.deltaCompactBytes)}
                      </td>
                      <td>
                        <span className="tag tag-pass">-{pt.compactReductionPercent.toFixed(2)}%</span>
                      </td>
                      <td>{formatWireBytes(pt.meshFullStateBytes)}</td>
                      <td>{formatWireBytes(pt.meshDeltaCompactBytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Interactive Chaotic Fuzzy Network Delivery Simulator */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">{copy.chaosTitle}</h2>
            <p className="sheet-subtext">{copy.chaosSubtitle}</p>
          </div>
          <div className="action-bar">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => applyChaosPreset(2, 10, 50, 102030)}
            >
              {copy.presetMild}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-amber"
              onClick={() => applyChaosPreset(3, 25, 85, 202604)}
            >
              {copy.presetStandard}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-vermilion"
              onClick={() => applyChaosPreset(4, 50, 100, 777123)}
            >
              {copy.presetExtreme}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-indigo"
              onClick={handleRandomizeSeed}
            >
              {copy.btnRandomizeSeed}
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <div className="control-grid-4">
            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="chaos-dup-slider">{copy.chaosDupLabel}</label>
                <strong className="control-value indigo">{duplicationFactor}x</strong>
              </div>
              <input
                id="chaos-dup-slider"
                type="range"
                min={1}
                max={5}
                step={1}
                value={duplicationFactor}
                onChange={(e) => setDuplicationFactor(Number(e.target.value))}
                className="architect-range"
              />
            </div>

            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="chaos-drop-slider">{copy.chaosDropLabel}</label>
                <strong className="control-value vermilion">{dropPercent}%</strong>
              </div>
              <input
                id="chaos-drop-slider"
                type="range"
                min={0}
                max={50}
                step={5}
                value={dropPercent}
                onChange={(e) => setDropPercent(Number(e.target.value))}
                className="architect-range"
              />
            </div>

            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="chaos-reorder-slider">{copy.chaosReorderLabel}</label>
                <strong className="control-value amber">{reorderPercent}%</strong>
              </div>
              <input
                id="chaos-reorder-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={reorderPercent}
                onChange={(e) => setReorderPercent(Number(e.target.value))}
                className="architect-range"
              />
            </div>

            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="chaos-seed-input">{copy.chaosSeedLabel}</label>
                <strong className="control-value">{chaosSeed}</strong>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <input
                  id="chaos-seed-input"
                  type="number"
                  value={chaosSeed}
                  onChange={(e) => setChaosSeed(Math.max(1, Number(e.target.value) || 1))}
                  className="seed-input"
                />
                <button
                  type="button"
                  className="btn btn-sm btn-forest"
                  onClick={() => setChaosRunCounter((c) => c + 1)}
                >
                  {copy.btnRunChaos}
                </button>
              </div>
            </div>
          </div>

          <div className={`proof-banner ${chaosProof.allReplicasConverged ? '' : 'warn'}`} style={{ marginTop: 14 }}>
            <div>
              <strong>
                {chaosProof.allReplicasConverged ? copy.chaosVerdictPass : copy.chaosVerdictFail}
              </strong>{' '}
              // {chaosProof.totalUniqueOperations} UNIQUE OPS // {totalDrops} DROPPED FRAMES RECOVERED IN{' '}
              {totalRepairRounds} MERKLE ROUNDS // {totalDupsRejected} DUPLICATES REJECTED
            </div>
            <div>
              <strong>SHA-256: {chaosProof.canonicalStateHash.slice(0, 18)}...</strong>
            </div>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>REPLICA</th>
                  <th>PACKETS SENT</th>
                  <th>DROPPED</th>
                  <th>OUT-OF-ORDER</th>
                  <th>DUPS IGNORED</th>
                  <th>MERKLE REPAIRS</th>
                  <th>OPS APPLIED</th>
                  <th>FINAL SHA-256 DIGEST</th>
                  <th>VERDICT</th>
                </tr>
              </thead>
              <tbody>
                {chaosProof.replicas.map((trace) => (
                  <tr key={trace.replicaId}>
                    <td>
                      <strong>{trace.replicaId}</strong> // {trace.displayName}
                    </td>
                    <td>{trace.packetsSent}</td>
                    <td style={{ color: trace.packetsDropped > 0 ? 'var(--vermilion)' : 'var(--ink-secondary)' }}>
                      {trace.packetsDropped}
                    </td>
                    <td style={{ color: 'var(--amber)' }}>{trace.outOfOrderDeliveries}</td>
                    <td style={{ color: 'var(--indigo)' }}>{trace.duplicatesIgnoredByIdempotence}</td>
                    <td>
                      {trace.antiEntropyRepairRounds}R ({trace.divergentMerkleBucketsRepaired} BKT)
                    </td>
                    <td>{trace.opsNewlyApplied}</td>
                    <td style={{ fontSize: 10.5 }}>{trace.finalStateHash}</td>
                    <td>
                      <span className={`tag ${trace.matchesCanonical ? 'tag-pass' : 'tag-fail'}`}>
                        {trace.matchesCanonical ? 'LOCKED' : 'FAIL'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Section 3: 1-Click JSON Convergence Audit Certificate Exporter */}
      <div className="spec-sheet">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">{copy.certTitle}</h2>
            <p className="sheet-subtext">
              ID: <strong>{certificate.certificateId}</strong> // {copy.certSealLabel}{' '}
              <span style={{ color: 'var(--indigo)' }}>{certificate.certificateSealSha256.slice(0, 28)}...</span>
            </p>
          </div>
          <div className="action-bar">
            <button type="button" className="btn btn-sm btn-indigo" onClick={handleCopyCertificate}>
              {copyToast ?? copy.btnCopyCert}
            </button>
            <button type="button" className="btn btn-sm btn-forest" onClick={handleDownloadCertificate}>
              {copy.btnDownloadCert}
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <pre className="code-block" style={{ maxHeight: 260 }}>
            {certificateJson}
          </pre>
        </div>
      </div>
    </div>
  );
};
