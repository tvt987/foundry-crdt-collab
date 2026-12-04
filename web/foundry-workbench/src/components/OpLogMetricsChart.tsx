import React from 'react';
import { MetricsPoint } from '../engines/crdtEngine';
import { WorkbenchCopy } from '../i18n/translations';

interface OpLogMetricsChartProps {
  history: MetricsPoint[];
  copy: WorkbenchCopy;
}

export const OpLogMetricsChart: React.FC<OpLogMetricsChartProps> = ({ history, copy }) => {
  const width = 920;
  const height = 248;
  const padL = 56;
  const padR = 64;
  const padT = 24;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = history.length > 0 ? history : [];
  const maxOps = Math.max(
    10,
    ...points.map((p) => p.totalOps),
    ...points.map((p) => p.liveNodes + p.tombstones)
  );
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
        <h2 className="sheet-title">{copy.chartTitle}</h2>
        <div className="chart-legend-row">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#3730A3' }} />
            {copy.chartUniqueOps}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#059669' }} />
            {copy.chartLiveNodes}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#DC2626' }} />
            {copy.chartTombstones}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#D97706' }} />
            {copy.chartMemory}
          </span>
        </div>
      </div>

      <div className="sheet-body" style={{ padding: '14px 18px' }}>
        <div className="chart-scroll-wrap">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="responsive-chart-svg"
            role="img"
            aria-label="Op-Log growth, live RGA nodes, tombstones, and memory bytes chart"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const opTick = Math.round(maxOps * frac);
              const byteTick = Math.round(((maxBytes * frac) / 1024) * 10) / 10;
              return (
                <g key={frac}>
                  <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#e7e4dd" strokeWidth="1" />
                  <text
                    x={padL - 10}
                    y={y + 4}
                    textAnchor="end"
                    fontFamily="JetBrains Mono"
                    fontSize="11"
                    fill="#44403c"
                  >
                    {opTick}
                  </text>
                  <text
                    x={padL + plotW + 10}
                    y={y + 4}
                    textAnchor="start"
                    fontFamily="JetBrains Mono"
                    fontSize="11"
                    fill="#92400e"
                  >
                    {byteTick}KB
                  </text>
                </g>
              );
            })}

            <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#78716c" strokeWidth="1.2" />
            <line
              x1={padL}
              y1={padT + plotH}
              x2={padL + plotW}
              y2={padT + plotH}
              stroke="#78716c"
              strokeWidth="1.2"
            />
            <line
              x1={padL + plotW}
              y1={padT}
              x2={padL + plotW}
              y2={padT + plotH}
              stroke="#d97706"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />

            {points.length > 0 && (
              <>
                <path d={memPath} fill="none" stroke="#D97706" strokeWidth="1.8" strokeDasharray="5 3" />
                <path d={opsPath} fill="none" stroke="#3730A3" strokeWidth="2.4" />
                <path d={livePath} fill="none" stroke="#059669" strokeWidth="2.2" />
                <path d={tombPath} fill="none" stroke="#DC2626" strokeWidth="2.2" />
              </>
            )}

            {points.map((p, i) => {
              const x = xAt(i);
              const showLabel = points.length <= 12 || i % 2 === 0 || i === points.length - 1;
              return (
                <g key={p.step}>
                  <circle cx={x} cy={yOps(p.totalOps)} r="3.6" fill="#3730A3" />
                  <circle cx={x} cy={yOps(p.tombstones)} r="3.2" fill="#DC2626" />
                  <circle cx={x} cy={yOps(p.liveNodes)} r="3.2" fill="#059669" />
                  <rect
                    x={x - 3.5}
                    y={padT + plotH + 6}
                    width="7"
                    height="4"
                    fill={p.converged ? '#059669' : '#DC2626'}
                  />
                  {showLabel && (
                    <text
                      x={x}
                      y={height - 10}
                      textAnchor="middle"
                      fontFamily="JetBrains Mono"
                      fontSize="10.5"
                      fill="#44403c"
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
    </div>
  );
};
