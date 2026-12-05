import { ClusterConvergenceSnapshot, SecVerificationResult } from '../engines/crdtEngine';

function escapePdfString(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a valid, dependency-free A4 (595 x 842 pt) PDF 1.4 Convergence Proof Brief
 * using standard PDF built-in Helvetica / Courier Type1 fonts (0 external CDN, 0 DOM HTML injection).
 */
export function buildConvergenceProofA4PdfBytes(
  snapshot: ClusterConvergenceSnapshot,
  secProof: SecVerificationResult,
): Uint8Array {
  const lines: Array<{ text: string; bold?: boolean; mono?: boolean; size?: number; gap?: number }> = [
    { text: 'FOUNDRY CRDT V11 // A4 CONVERGENCE PROOF BRIEF', bold: true, size: 15, gap: 22 },
    {
      text: 'Local-First YATA/RGA + LWW-Element-Set + HLC/VC + Merkle Delta + Kleppmann Move-Tree',
      size: 10,
      gap: 18,
    },
    { text: '------------------------------------------------------------------------------', mono: true, size: 9, gap: 14 },
    { text: `MESH TOPOLOGY    : ${snapshot.partitioned ? 'SPLIT-BRAIN PARTITIONED' : 'FULL MESH CONNECTED'}`, mono: true, size: 9.5, gap: 14 },
    { text: `CONVERGENCE LOCK : ${snapshot.converged ? '100% IDENTICAL SHA-256' : '3-WAY DIVERGENCE ACTIVE'}`, mono: true, size: 9.5, gap: 14 },
    { text: `UNIQUE OPS       : ${snapshot.totalUniqueOps}`, mono: true, size: 9.5, gap: 14 },
    { text: `STABILITY HORIZON: L-${snapshot.stabilityHorizon} (SGN:${snapshot.stabilityVector.SGN ?? 0} TYO:${snapshot.stabilityVector.TYO ?? 0} SFO:${snapshot.stabilityVector.SFO ?? 0})`, mono: true, size: 9.5, gap: 18 },
    { text: 'REPLICA STATE DIGESTS (FIPS 180-4 SHA-256)', bold: true, size: 11, gap: 16 },
    { text: `SGN (${snapshot.replicas.SGN.displayName}): ${snapshot.replicas.SGN.stateHash}`, mono: true, size: 8.5, gap: 13 },
    { text: `TYO (${snapshot.replicas.TYO.displayName}): ${snapshot.replicas.TYO.stateHash}`, mono: true, size: 8.5, gap: 13 },
    { text: `SFO (${snapshot.replicas.SFO.displayName}): ${snapshot.replicas.SFO.stateHash}`, mono: true, size: 8.5, gap: 18 },
    { text: 'STRONG EVENTUAL CONSISTENCY (SEC) 8-WAY VERIFICATION', bold: true, size: 11, gap: 16 },
    { text: `ALL 6 PERMUTATIONS CONVERGED : ${secProof.allPermutationsConverged ? 'PASS' : 'FAIL'}`, mono: true, size: 9, gap: 13 },
    { text: `REVERSE STREAM CONVERGED     : ${secProof.reverseOrderVerified ? 'PASS' : 'FAIL'}`, mono: true, size: 9, gap: 13 },
    { text: `IDEMPOTENT DOUBLE REPLAY     : ${secProof.idempotenceVerified ? 'PASS' : 'FAIL'}`, mono: true, size: 9, gap: 13 },
    { text: `CANONICAL SHA-256            : ${secProof.canonicalStateHash}`, mono: true, size: 8.5, gap: 18 },
    { text: 'PERMUTATION MATRIX SUMMARY', bold: true, size: 11, gap: 15 },
    ...secProof.permutations.map((p) => ({
      text: `${p.orderLabel.padEnd(24, ' ')} | OPS:${String(p.operationsApplied).padStart(3, ' ')} | ${p.stateHash.slice(0, 24)} | ${p.matchesCanonical ? 'PASS' : 'FAIL'}`,
      mono: true,
      size: 8.2,
      gap: 12,
    })),
    { text: '------------------------------------------------------------------------------', mono: true, size: 9, gap: 16 },
    {
      text: `VISIBLE TEXT (SGN): ${snapshot.replicas.SGN.visibleText.slice(0, 72)}`,
      mono: true,
      size: 8.5,
      gap: 14,
    },
    {
      text: 'RUNTIME PARITY: .NET 10 (FoundryCrdt.Core) <-> TypeScript Twin (tests/golden_vectors.json)',
      mono: true,
      size: 8.5,
      gap: 14,
    },
  ];

  const streamCmds: string[] = ['BT'];
  let y = 795;
  for (const line of lines) {
    const fontKey = line.mono ? '/F3' : line.bold ? '/F2' : '/F1';
    const fontSize = line.size ?? 10;
    streamCmds.push(`${fontKey} ${fontSize} Tf`);
    streamCmds.push(`1 0 0 1 42 ${y} Tm`);
    streamCmds.push(`(${escapePdfString(line.text)}) Tj`);
    y -= line.gap ?? 14;
    if (y < 52) break;
  }
  streamCmds.push('ET');
  const contentStream = streamCmds.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    `7 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

export function downloadConvergenceProofA4Pdf(
  snapshot: ClusterConvergenceSnapshot,
  secProof: SecVerificationResult,
): void {
  const bytes = buildConvergenceProofA4PdfBytes(snapshot, secProof);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const blob = new Blob([buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'foundry-crdt-convergence-proof-a4.pdf';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
