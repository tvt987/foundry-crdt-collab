import React from 'react';
import { MetricsPoint } from '../engines/crdtEngine';

interface OpLogMetricsChartProps {
  history: MetricsPoint[];
}

export const OpLogMetricsChart: React.FC<OpLogMetricsChartProps> = ({ history }) => {
  const width = 920;
  const height = 220;
  const padL = 52;
  const padR = 54;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = history.length > 0 ? history : [];
  const maxOps = Math.max(10, ...points.map((p) => p.totalOps), ...points.map((p) => p.liveNodes + p.tombstones));
  const maxBytes = Math.max(1024, ...points.map((p) => p.memoryBytes));

  const xAt = (idx: number) =>
    points.length <= 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;
  const yOps = (val: number) => padT + plotH - (val / maxOps) * plotH;
  const yBytes = (val: number) => padT + plotH - (val / maxBytes) * plotH;

  const makePath = (getter: (p: MetricsPoint) => number, yScale: (v: number) => number) =>
    points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yScale(getter(p)).toFixed(1)}`)
      .join(' ');

  const opsPath = makePath((p) => p.totalOps, yOps);
  const livePath = makePath((p) => p.liveNodes, yOps);
  const tombPath = makePath((p) => p.tombstones, yOps);
  const memPath = makePath((p) => p.memoryBytes, yBytes);

  return (
    <div className="spec-sheet">
      <div className="sheet-header">
        <h2 className="sheet-title">ANALYTICAL TELEMETRY // OP-LOG GROWTH & TOMBSTONE MEMORY PROFILE</h2>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontFamily: 'var(--font-mono)', fontSize: 11 }}>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#3730A3' }} />
            UNIQUE OPS
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#059669' }} />
            LIVE RGA NODES
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#DC2626' }} />
            TOMBSTONES
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#D97706' }} />
            MEMORY (BYTES)
          </span>
        </div>
      </div>

      <div className="sheet-body" style={{ padding: '14px 18px' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {/* Horizontal gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padT + plotH * (1 - frac);
            const opTick = Math.round(maxOps * frac);
            const byteTick = Math.round((maxBytes * frac) / 1024 * 10) / 10;
            return (
              <g key={frac}>
                <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#e7e4dd" strokeWidth="1" />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontFamily="JetBrains Mono"
                  fontSize="10"
                  fill="#78716c"
                >
                  {opTick}
                </text>
                <text
                  x={padL + plotW + 8}
                  y={y + 3}
                  textAnchor="start"
                  fontFamily="JetBrains Mono"
                  fontSize="10"
                  fill="#b45309"
                >
                  {byteTick}KB
                </text>
              </g>
            );
          })}

          {/* Axes */}
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth="1" />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth="1" />
          <line
            x1={padL + plotW}
            y1={padT}
            x2={padL + plotW}
            y2={padT + plotH}
            stroke="#d97706"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Series paths */}
          {points.length > 0 && (
            <>
              <path d={memPath} fill="none" stroke="#D97706" strokeWidth="1.6" strokeDasharray="5 3" />
              <path d={opsPath} fill="none" stroke="#3730A3" strokeWidth="2.2" />
              <path d={livePath} fill="none" stroke="#059669" strokeWidth="2" />
              <path d={tombPath} fill="none" stroke="#DC2626" strokeWidth="2" />
            </>
          )}

          {/* Data markers & x-axis step labels */}
          {points.map((p, i) => {
            const x = xAt(i);
            const showLabel = points.length <= 12 || i % 2 === 0 || i === points.length - 1;
            return (
              <g key={p.step}>
                <circle cx={x} cy={yOps(p.totalOps)} r="3.2" fill="#3730A3" />
                <circle cx={x} cy={yOps(p.tombstones)} r="3" fill="#DC2626" />
                <circle cx={x} cy={yOps(p.liveNodes)} r="2.8" fill="#059669" />
                <rect
                  x={x - 3}
                  y={padT + plotH + 3}
                  width="6"
                  height="4"
                  fill={p.converged ? '#059669' : '#DC2626'}
                />
                {showLabel && (
                  <text
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    fontFamily="JetBrains Mono"
                    fontSize="9.5"
                    fill="#57534e"
                  >
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
