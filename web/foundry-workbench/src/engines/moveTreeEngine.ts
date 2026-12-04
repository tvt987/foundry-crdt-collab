import { sha256Hex, toUtf8Hex } from './sha256';
import {
  DEFAULT_REPLICA_IDS,
  REPLICA_LABELS,
  compareLamportId,
  compareOrdinal
} from './crdtEngine';

export const MOVE_TREE_ROOT_ID = 'ROOT';
export const REASON_CYCLE_PREVENTED = 'CYCLE_PREVENTED';
export const REASON_SELF_PARENT = 'SELF_PARENT';
export const REASON_IMMUTABLE_ROOT = 'IMMUTABLE_ROOT';

export interface MoveTreeOperation {
  opId: string;
  lamport: number;
  replicaId: string;
  parentId: string;
  label: string;
  childId: string;
}

export interface MoveTreeNode {
  nodeId: string;
  parentId: string;
  label: string;
}

export interface MoveTreeLogEntry {
  operation: MoveTreeOperation;
  oldParentId: string | null;
  oldLabel: string | null;
  applied: boolean;
  skipReason: string | null;
}

export interface MoveApplyOutcome {
  newlyApplied: boolean;
  undoCount: number;
  redoCount: number;
  appliedWithoutCycle: boolean;
  skipReason: string | null;
}

export interface MoveTreeReplicaSnapshot {
  replicaId: string;
  displayName: string;
  lamportClock: number;
  isAcyclic: boolean;
  nodeCount: number;
  appliedMoves: number;
  skippedCycleMoves: number;
  totalUndoOps: number;
  totalRedoOps: number;
  treeHash: string;
  nodes: MoveTreeNode[];
  log: MoveTreeLogEntry[];
}

export interface MoveTreePermutationEntry {
  orderLabel: string;
  operationsApplied: number;
  skippedCycleMoves: number;
  isAcyclic: boolean;
  treeHash: string;
  matchesCanonical: boolean;
}

export interface MoveTreeVerificationResult {
  allPermutationsConverged: boolean;
  allPermutationsAcyclic: boolean;
  idempotenceVerified: boolean;
  reverseOrderVerified: boolean;
  canonicalTreeHash: string;
  totalOperationsVerified: number;
  permutations: MoveTreePermutationEntry[];
}

export interface MoveTreeClusterSnapshot {
  partitioned: boolean;
  converged: boolean;
  allReplicasAcyclic: boolean;
  convergedTreeHash: string | null;
  totalUniqueMoves: number;
  replicas: Record<string, MoveTreeReplicaSnapshot>;
}

export interface TreeLayoutNode {
  nodeId: string;
  parentId: string | null;
  label: string;
  depth: number;
  x: number;
  y: number;
}

export interface TreeLayoutEdge {
  fromId: string;
  toId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TreeSvgLayout {
  width: number;
  height: number;
  nodes: TreeLayoutNode[];
  edges: TreeLayoutEdge[];
}

function compareMoveTimestamp(a: MoveTreeOperation, b: MoveTreeOperation): number {
  return compareLamportId(
    { lamport: a.lamport, replicaId: a.replicaId },
    { lamport: b.lamport, replicaId: b.replicaId }
  );
}

/**
 * Kleppmann Cycle-Free Move-Tree CRDT (IEEE TPDS 2022) — Exact TypeScript Deterministic Twin
 * matching FoundryCrdt.Core.Crdt.MoveTreeReplica byte-for-byte on SHA-256 tree digests.
 */
export class MoveTreeReplica {
  readonly replicaId: string;
  readonly displayName: string;
  lamportClock = 0;
  totalUndoOps = 0;
  totalRedoOps = 0;

  private readonly nodes = new Map<string, { parentId: string; label: string }>();
  private readonly logEntries: MoveTreeLogEntry[] = [];
  private readonly seenOpIds = new Set<string>();

  constructor(replicaId: string, displayName: string) {
    this.replicaId = replicaId;
    this.displayName = displayName;
  }

  get log(): readonly MoveTreeLogEntry[] {
    return this.logEntries;
  }

  get seenIds(): ReadonlySet<string> {
    return this.seenOpIds;
  }

  localMove(
    childId: string,
    newParentId: string,
    label?: string,
    explicitLamport?: number
  ): MoveTreeOperation {
    const nextLamport = explicitLamport ?? this.lamportClock + 1;
    this.lamportClock = Math.max(this.lamportClock, nextLamport);
    const resolvedLabel = label ?? this.nodes.get(childId)?.label ?? childId;
    const op: MoveTreeOperation = {
      opId: `${nextLamport}@${this.replicaId}`,
      lamport: nextLamport,
      replicaId: this.replicaId,
      parentId: newParentId,
      label: resolvedLabel,
      childId
    };
    this.applyMove(op);
    return op;
  }

  applyMove(op: MoveTreeOperation): MoveApplyOutcome {
    if (this.seenOpIds.has(op.opId)) {
      return {
        newlyApplied: false,
        undoCount: 0,
        redoCount: 0,
        appliedWithoutCycle: false,
        skipReason: 'DUPLICATE_IGNORED'
      };
    }
    this.seenOpIds.add(op.opId);
    this.lamportClock = Math.max(this.lamportClock, op.lamport);

    // Step 1: Undo entries strictly newer than incoming op timestamp
    const redoStack: MoveTreeOperation[] = [];
    let undoCount = 0;
    while (
      this.logEntries.length > 0 &&
      compareMoveTimestamp(this.logEntries[this.logEntries.length - 1].operation, op) > 0
    ) {
      const tail = this.logEntries.pop()!;
      this.undoEntry(tail);
      redoStack.push(tail.operation);
      undoCount++;
    }

    // Step 2: Execute incoming op at its canonical Lamport position
    const insertedEntry = this.doMove(op);
    this.logEntries.push(insertedEntry);

    // Step 3: Redo rewound ops in ascending timestamp order
    let redoCount = 0;
    while (redoStack.length > 0) {
      const replayOp = redoStack.pop()!;
      this.logEntries.push(this.doMove(replayOp));
      redoCount++;
    }

    this.totalUndoOps += undoCount;
    this.totalRedoOps += redoCount;

    return {
      newlyApplied: true,
      undoCount,
      redoCount,
      appliedWithoutCycle: insertedEntry.applied,
      skipReason: insertedEntry.skipReason
    };
  }

  applyBatch(ops: Iterable<MoveTreeOperation>): number {
    let applied = 0;
    for (const op of ops) {
      if (this.applyMove(op).newlyApplied) applied++;
    }
    return applied;
  }

  isAncestor(candidateAncestorId: string, nodeId: string): boolean {
    const visited = new Set<string>();
    let cursor = nodeId;
    while (cursor !== MOVE_TREE_ROOT_ID) {
      if (cursor === candidateAncestorId) return true;
      if (visited.has(cursor)) return true;
      visited.add(cursor);
      const entry = this.nodes.get(cursor);
      if (!entry) break;
      cursor = entry.parentId;
    }
    return false;
  }

  verifyAcyclicInvariant(): boolean {
    for (const nodeId of this.nodes.keys()) {
      const visited = new Set<string>([nodeId]);
      let cursor = this.nodes.get(nodeId)!.parentId;
      let steps = 0;
      while (cursor !== MOVE_TREE_ROOT_ID) {
        if (visited.has(cursor)) return false;
        visited.add(cursor);
        const next = this.nodes.get(cursor);
        if (!next) break;
        cursor = next.parentId;
        steps++;
        if (steps > this.nodes.size + 2) return false;
      }
    }
    return true;
  }

  getSortedNodes(): MoveTreeNode[] {
    return Array.from(this.nodes.entries())
      .sort(([a], [b]) => compareOrdinal(a, b))
      .map(([nodeId, val]) => ({ nodeId, parentId: val.parentId, label: val.label }));
  }

  buildCanonicalTreePayload(): string {
    const sorted = this.getSortedNodes();
    const parts = sorted.map((n) => `${n.nodeId}|${n.parentId}|${toUtf8Hex(n.label)}`).join(';');
    return `FOUNDRY_MOVETREE_V3\nNODES:${parts}`;
  }

  computeCanonicalTreeDigest(): string {
    return sha256Hex(this.buildCanonicalTreePayload());
  }

  getSnapshot(): MoveTreeReplicaSnapshot {
    let appliedMoves = 0;
    let skippedCycleMoves = 0;
    for (const e of this.logEntries) {
      if (e.applied) appliedMoves++;
      else if (e.skipReason === REASON_CYCLE_PREVENTED) skippedCycleMoves++;
    }

    return {
      replicaId: this.replicaId,
      displayName: this.displayName,
      lamportClock: this.lamportClock,
      isAcyclic: this.verifyAcyclicInvariant(),
      nodeCount: this.nodes.size,
      appliedMoves,
      skippedCycleMoves,
      totalUndoOps: this.totalUndoOps,
      totalRedoOps: this.totalRedoOps,
      treeHash: this.computeCanonicalTreeDigest(),
      nodes: this.getSortedNodes(),
      log: [...this.logEntries]
    };
  }

  private doMove(op: MoveTreeOperation): MoveTreeLogEntry {
    const existing = this.nodes.get(op.childId);
    const oldParentId = existing?.parentId ?? null;
    const oldLabel = existing?.label ?? null;

    if (op.childId === MOVE_TREE_ROOT_ID) {
      return {
        operation: op,
        oldParentId: null,
        oldLabel: null,
        applied: false,
        skipReason: REASON_IMMUTABLE_ROOT
      };
    }

    if (op.childId === op.parentId) {
      return {
        operation: op,
        oldParentId,
        oldLabel,
        applied: false,
        skipReason: REASON_SELF_PARENT
      };
    }

    if (this.isAncestor(op.childId, op.parentId)) {
      return {
        operation: op,
        oldParentId,
        oldLabel,
        applied: false,
        skipReason: REASON_CYCLE_PREVENTED
      };
    }

    this.nodes.set(op.childId, { parentId: op.parentId, label: op.label });
    return {
      operation: op,
      oldParentId,
      oldLabel,
      applied: true,
      skipReason: null
    };
  }

  private undoEntry(entry: MoveTreeLogEntry): void {
    if (!entry.applied) return;
    if (entry.oldParentId === null) {
      this.nodes.delete(entry.operation.childId);
    } else {
      this.nodes.set(entry.operation.childId, {
        parentId: entry.oldParentId,
        label: entry.oldLabel ?? entry.operation.childId
      });
    }
  }
}

const SIX_PERMUTATIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ['SGN', 'TYO', 'SFO'],
  ['SGN', 'SFO', 'TYO'],
  ['TYO', 'SGN', 'SFO'],
  ['TYO', 'SFO', 'SGN'],
  ['SFO', 'SGN', 'TYO'],
  ['SFO', 'TYO', 'SGN']
];

export class MoveTreeCluster {
  readonly replicas: Record<string, MoveTreeReplica>;
  partitioned = false;

  constructor() {
    this.replicas = {
      SGN: new MoveTreeReplica('SGN', REPLICA_LABELS.SGN),
      TYO: new MoveTreeReplica('TYO', REPLICA_LABELS.TYO),
      SFO: new MoveTreeReplica('SFO', REPLICA_LABELS.SFO)
    };
  }

  get saigon(): MoveTreeReplica {
    return this.replicas.SGN;
  }

  get tokyo(): MoveTreeReplica {
    return this.replicas.TYO;
  }

  get sanFrancisco(): MoveTreeReplica {
    return this.replicas.SFO;
  }

  seedArchitectureHierarchy(): void {
    this.partitioned = false;
    const seedOps: MoveTreeOperation[] = [
      this.saigon.localMove('NODE-A', MOVE_TREE_ROOT_ID, 'Module A // Ingress', 1),
      this.saigon.localMove('NODE-B', MOVE_TREE_ROOT_ID, 'Module B // Consensus', 2),
      this.saigon.localMove('NODE-C', MOVE_TREE_ROOT_ID, 'Module C // Storage', 3),
      this.saigon.localMove('NODE-A1', 'NODE-A', 'Edge Router', 4),
      this.saigon.localMove('NODE-B1', 'NODE-B', 'Raft Quorum', 5)
    ];
    this.tokyo.applyBatch(seedOps);
    this.sanFrancisco.applyBatch(seedOps);
  }

  severLinks(): void {
    this.partitioned = true;
  }

  applyReplicaMove(replicaId: string, childId: string, newParentId: string): MoveTreeOperation | null {
    const rep = this.replicas[replicaId];
    if (!rep) return null;
    const op = rep.localMove(childId, newParentId);
    if (!this.partitioned) {
      for (const id of DEFAULT_REPLICA_IDS) {
        if (id !== replicaId) this.replicas[id].applyMove(op);
      }
    }
    return op;
  }

  fireConcurrentCycleRace(healImmediately = false): MoveTreeClusterSnapshot {
    if (this.saigon.log.length === 0) {
      this.seedArchitectureHierarchy();
    }
    this.severLinks();
    const raceLamport = Math.max(
      10,
      Math.max(this.saigon.lamportClock, this.tokyo.lamportClock, this.sanFrancisco.lamportClock) + 1
    );

    this.saigon.localMove('NODE-A', 'NODE-B', 'Module A // Ingress', raceLamport);
    this.tokyo.localMove('NODE-B', 'NODE-A', 'Module B // Consensus', raceLamport);
    this.sanFrancisco.localMove('NODE-C', 'NODE-A1', 'Module C // Storage', raceLamport);

    return healImmediately ? this.healAndConverge() : this.getSnapshot();
  }

  fireThreeWayRingRace(healImmediately = false): MoveTreeClusterSnapshot {
    if (this.saigon.log.length === 0) {
      this.seedArchitectureHierarchy();
    }
    this.severLinks();
    const raceLamport = Math.max(
      10,
      Math.max(this.saigon.lamportClock, this.tokyo.lamportClock, this.sanFrancisco.lamportClock) + 1
    );

    this.saigon.localMove('NODE-A', 'NODE-B', 'Module A // Ingress', raceLamport);
    this.tokyo.localMove('NODE-B', 'NODE-C', 'Module B // Consensus', raceLamport);
    this.sanFrancisco.localMove('NODE-C', 'NODE-A', 'Module C // Storage', raceLamport);

    return healImmediately ? this.healAndConverge() : this.getSnapshot();
  }

  healAndConverge(): MoveTreeClusterSnapshot {
    this.partitioned = false;
    const allOps = this.collectAllUniqueMoves();
    for (const id of DEFAULT_REPLICA_IDS) {
      this.replicas[id].applyBatch(allOps);
    }
    return this.getSnapshot();
  }

  collectAllUniqueMoves(): MoveTreeOperation[] {
    const map = new Map<string, MoveTreeOperation>();
    for (const id of DEFAULT_REPLICA_IDS) {
      for (const entry of this.replicas[id].log) {
        if (!map.has(entry.operation.opId)) {
          map.set(entry.operation.opId, entry.operation);
        }
      }
    }
    return Array.from(map.values()).sort(compareMoveTimestamp);
  }

  getSnapshot(): MoveTreeClusterSnapshot {
    const snaps: Record<string, MoveTreeReplicaSnapshot> = {};
    const hashes = new Set<string>();
    let allAcyclic = true;

    for (const id of DEFAULT_REPLICA_IDS) {
      const s = this.replicas[id].getSnapshot();
      snaps[id] = s;
      hashes.add(s.treeHash);
      if (!s.isAcyclic) allAcyclic = false;
    }

    const converged = hashes.size === 1;
    return {
      partitioned: this.partitioned,
      converged,
      allReplicasAcyclic: allAcyclic,
      convergedTreeHash: converged ? Array.from(hashes)[0] : null,
      totalUniqueMoves: this.collectAllUniqueMoves().length,
      replicas: snaps
    };
  }
}

export function verifyMoveTreePermutations(
  operations: readonly MoveTreeOperation[]
): MoveTreeVerificationResult {
  const grouped: Record<string, MoveTreeOperation[]> = { SGN: [], TYO: [], SFO: [] };
  const extras: MoveTreeOperation[] = [];

  for (const op of operations) {
    if (op.replicaId in grouped) grouped[op.replicaId].push(op);
    else extras.push(op);
  }

  const entries: MoveTreePermutationEntry[] = [];
  let canonicalHash = '';

  for (const perm of SIX_PERMUTATIONS) {
    const fresh = new MoveTreeReplica('VERIFIER', 'MoveTree-Verifier');
    let applied = 0;
    for (const rId of perm) {
      applied += fresh.applyBatch(grouped[rId]);
    }
    if (extras.length > 0) applied += fresh.applyBatch(extras);

    const snap = fresh.getSnapshot();
    if (!canonicalHash) canonicalHash = snap.treeHash;

    entries.push({
      orderLabel: perm.join(' -> '),
      operationsApplied: applied,
      skippedCycleMoves: snap.skippedCycleMoves,
      isAcyclic: snap.isAcyclic,
      treeHash: snap.treeHash,
      matchesCanonical: snap.treeHash === canonicalHash
    });
  }

  const rev = new MoveTreeReplica('VERIFIER-REV', 'Reverse');
  const revApplied = rev.applyBatch([...operations].reverse());
  const revSnap = rev.getSnapshot();
  const reverseOrderVerified = revSnap.treeHash === canonicalHash;
  entries.push({
    orderLabel: 'REVERSE-OP-STREAM',
    operationsApplied: revApplied,
    skippedCycleMoves: revSnap.skippedCycleMoves,
    isAcyclic: revSnap.isAcyclic,
    treeHash: revSnap.treeHash,
    matchesCanonical: reverseOrderVerified
  });

  const idemp = new MoveTreeReplica('VERIFIER-IDEMP', 'Idempotent');
  const pass1 = idemp.applyBatch(operations);
  const pass2 = idemp.applyBatch(operations);
  const idempSnap = idemp.getSnapshot();
  const idempotenceVerified = pass2 === 0 && idempSnap.treeHash === canonicalHash;
  entries.push({
    orderLabel: 'DOUBLE-REPLAY (A ⊔ A)',
    operationsApplied: pass1 + pass2,
    skippedCycleMoves: idempSnap.skippedCycleMoves,
    isAcyclic: idempSnap.isAcyclic,
    treeHash: idempSnap.treeHash,
    matchesCanonical: idempotenceVerified
  });

  return {
    allPermutationsConverged: entries.slice(0, 6).every((e) => e.matchesCanonical),
    allPermutationsAcyclic: entries.every((e) => e.isAcyclic),
    idempotenceVerified,
    reverseOrderVerified,
    canonicalTreeHash: canonicalHash,
    totalOperationsVerified: operations.length,
    permutations: entries
  };
}

/**
 * Computes clean non-overlapping SVG coordinates for visualizing an acyclic Move-Tree rooted at ROOT.
 */
export function computeTreeSvgLayout(nodes: readonly MoveTreeNode[]): TreeSvgLayout {
  const childrenMap = new Map<string, MoveTreeNode[]>();
  const nodeMap = new Map<string, MoveTreeNode>();
  for (const n of nodes) {
    nodeMap.set(n.nodeId, n);
  }

  for (const n of nodes) {
    const parentKey =
      n.parentId === MOVE_TREE_ROOT_ID || nodeMap.has(n.parentId) ? n.parentId : MOVE_TREE_ROOT_ID;
    let list = childrenMap.get(parentKey);
    if (!list) {
      list = [];
      childrenMap.set(parentKey, list);
    }
    list.push(n);
  }

  for (const list of childrenMap.values()) {
    list.sort((a, b) => compareOrdinal(a.nodeId, b.nodeId));
  }

  const levels = new Map<number, Array<{ id: string; parentId: string | null; label: string }>>();
  const queue: Array<{ id: string; parentId: string | null; label: string; depth: number }> = [
    { id: MOVE_TREE_ROOT_ID, parentId: null, label: 'ROOT', depth: 0 }
  ];
  const visited = new Set<string>([MOVE_TREE_ROOT_ID]);
  let maxDepth = 0;

  while (queue.length > 0) {
    const curr = queue.shift()!;
    maxDepth = Math.max(maxDepth, curr.depth);
    let lvl = levels.get(curr.depth);
    if (!lvl) {
      lvl = [];
      levels.set(curr.depth, lvl);
    }
    lvl.push({ id: curr.id, parentId: curr.parentId, label: curr.label });

    const kids = childrenMap.get(curr.id) ?? [];
    for (const k of kids) {
      if (!visited.has(k.nodeId)) {
        visited.add(k.nodeId);
        queue.push({ id: k.nodeId, parentId: curr.id, label: k.label, depth: curr.depth + 1 });
      }
    }
  }

  const maxPerRow = Math.max(1, ...Array.from(levels.values()).map((r) => r.length));
  const width = Math.max(380, maxPerRow * 136 + 36);
  const rowGap = 62;
  const height = Math.max(240, (maxDepth + 1) * rowGap + 38);

  const layoutNodes: TreeLayoutNode[] = [];
  const posMap = new Map<string, { x: number; y: number }>();

  for (let d = 0; d <= maxDepth; d++) {
    const row = levels.get(d) ?? [];
    const y = 32 + d * rowGap;
    const step = width / (row.length + 1);
    row.forEach((item, idx) => {
      const x = Math.round(step * (idx + 1));
      posMap.set(item.id, { x, y });
      layoutNodes.push({
        nodeId: item.id,
        parentId: item.parentId,
        label: item.label,
        depth: d,
        x,
        y
      });
    });
  }

  const edges: TreeLayoutEdge[] = [];
  for (const n of layoutNodes) {
    if (!n.parentId) continue;
    const from = posMap.get(n.parentId);
    const to = posMap.get(n.nodeId);
    if (from && to) {
      edges.push({
        fromId: n.parentId,
        toId: n.nodeId,
        x1: from.x,
        y1: from.y + 18,
        x2: to.x,
        y2: to.y - 18
      });
    }
  }

  return { width, height, nodes: layoutNodes, edges };
}
