import { sha256Hex, toUtf8Hex } from './sha256';

export type ReplicaId = 'SGN' | 'TYO' | 'SFO' | string;

export const DEFAULT_REPLICA_IDS = ['SGN', 'TYO', 'SFO'] as const;
export const REPLICA_LABELS: Record<string, string> = {
  SGN: 'Saigon-Edge',
  TYO: 'Tokyo-Studio',
  SFO: 'SanFrancisco-HQ'
};

export const ROOT_KEY = '0@ROOT';
export const ESTIMATED_BYTES_PER_NODE = 128;

export interface HlcTimestamp {
  physicalMs: number;
  logical: number;
  replicaId: string;
}

export const HLC_ZERO: HlcTimestamp = { physicalMs: 0, logical: 0, replicaId: '' };

export function compareOrdinal(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function compareHlc(a: HlcTimestamp, b: HlcTimestamp): number {
  if (a.physicalMs !== b.physicalMs) return a.physicalMs < b.physicalMs ? -1 : 1;
  if (a.logical !== b.logical) return a.logical < b.logical ? -1 : 1;
  return compareOrdinal(a.replicaId, b.replicaId);
}

export function maxHlc(a: HlcTimestamp, b: HlcTimestamp): HlcTimestamp {
  return compareHlc(a, b) >= 0 ? a : b;
}

export function hlcKey(hlc: HlcTimestamp): string {
  return `${hlc.physicalMs}:${hlc.logical}:${hlc.replicaId}`;
}

export function tickHlc(current: HlcTimestamp, physicalNowMs: number, selfReplicaId: string): HlcTimestamp {
  const nextPhys = Math.max(current.physicalMs, physicalNowMs);
  const nextLogical = nextPhys === current.physicalMs ? current.logical + 1 : 0;
  return { physicalMs: nextPhys, logical: nextLogical, replicaId: selfReplicaId };
}

export function receiveHlc(
  current: HlcTimestamp,
  remote: HlcTimestamp,
  physicalNowMs: number,
  selfReplicaId: string
): HlcTimestamp {
  const nextPhys = Math.max(current.physicalMs, remote.physicalMs, physicalNowMs);
  let nextLogical: number;
  if (nextPhys === current.physicalMs && nextPhys === remote.physicalMs) {
    nextLogical = Math.max(current.logical, remote.logical) + 1;
  } else if (nextPhys === current.physicalMs) {
    nextLogical = current.logical + 1;
  } else if (nextPhys === remote.physicalMs) {
    nextLogical = remote.logical + 1;
  } else {
    nextLogical = 0;
  }
  return { physicalMs: nextPhys, logical: nextLogical, replicaId: selfReplicaId };
}

export interface LamportId {
  lamport: number;
  replicaId: string;
}

export function lamportKey(id: LamportId): string {
  return `${id.lamport}@${id.replicaId}`;
}

export function parseLamportId(key: string): LamportId {
  const idx = key.indexOf('@');
  if (idx <= 0 || idx >= key.length - 1) {
    throw new Error(`Invalid LamportId key: ${key}`);
  }
  return {
    lamport: Number(key.slice(0, idx)),
    replicaId: key.slice(idx + 1)
  };
}

export function compareLamportId(a: LamportId, b: LamportId): number {
  if (a.lamport !== b.lamport) return a.lamport < b.lamport ? -1 : 1;
  return compareOrdinal(a.replicaId, b.replicaId);
}

export class VectorClock {
  private readonly entries = new Map<string, number>();

  constructor(initial?: Record<string, number>) {
    if (initial) {
      for (const [k, v] of Object.entries(initial)) {
        if (v > 0) this.entries.set(k, v);
      }
    }
  }

  get(replicaId: string): number {
    return this.entries.get(replicaId) ?? 0;
  }

  increment(replicaId: string): number {
    const next = this.get(replicaId) + 1;
    this.entries.set(replicaId, next);
    return next;
  }

  setAtLeast(replicaId: string, value: number): void {
    if (value > this.get(replicaId)) {
      this.entries.set(replicaId, value);
    }
  }

  mergeInPlace(other: VectorClock): void {
    for (const [k, v] of other.entries.entries()) {
      this.setAtLeast(k, v);
    }
  }

  static join(a: VectorClock, b: VectorClock): VectorClock {
    const merged = a.clone();
    merged.mergeInPlace(b);
    return merged;
  }

  clone(): VectorClock {
    return new VectorClock(this.toRecord());
  }

  toRecord(): Record<string, number> {
    const sortedKeys = Array.from(this.entries.keys()).sort(compareOrdinal);
    const obj: Record<string, number> = {};
    for (const k of sortedKeys) {
      obj[k] = this.entries.get(k)!;
    }
    return obj;
  }

  equalsClock(other: VectorClock): boolean {
    if (this.entries.size !== other.entries.size) return false;
    for (const [k, v] of this.entries.entries()) {
      if (other.get(k) !== v) return false;
    }
    return true;
  }

  happensBefore(other: VectorClock): boolean {
    let strictlyLess = false;
    const keys = new Set([...this.entries.keys(), ...other.entries.keys()]);
    for (const key of keys) {
      const a = this.get(key);
      const b = other.get(key);
      if (a > b) return false;
      if (a < b) strictlyLess = true;
    }
    return strictlyLess;
  }

  isConcurrentWith(other: VectorClock): boolean {
    return !this.equalsClock(other) && !this.happensBefore(other) && !other.happensBefore(this);
  }

  static computeGlobalStabilityVector(
    replicaClocks: VectorClock[],
    replicaIds: readonly string[]
  ): Record<string, number> {
    const out: Record<string, number> = {};
    if (replicaClocks.length === 0 || replicaIds.length === 0) return out;
    for (const id of replicaIds) {
      let minVal = Number.POSITIVE_INFINITY;
      for (const vc of replicaClocks) {
        const v = vc.get(id);
        if (v < minVal) minVal = v;
      }
      out[id] = Number.isFinite(minVal) ? minVal : 0;
    }
    return out;
  }

  static computeGlobalStabilityHorizon(
    replicaClocks: VectorClock[],
    replicaIds: readonly string[]
  ): number {
    const vec = VectorClock.computeGlobalStabilityVector(replicaClocks, replicaIds);
    const values = Object.values(vec);
    return values.length === 0 ? 0 : Math.min(...values);
  }
}

export type CrdtOpKind =
  | 'RgaInsert'
  | 'RgaDelete'
  | 'SpatialUpsert'
  | 'SpatialMove'
  | 'SpatialRename'
  | 'SpatialStyle'
  | 'SpatialRemove';

export interface CrdtOperation {
  opId: string;
  replicaId: string;
  lamport: number;
  hlc: HlcTimestamp;
  vectorClockSnapshot: Record<string, number>;
  parentOpIds: string[];
  kind: CrdtOpKind;
  originLeftId?: string;
  charValue?: string;
  targetNodeId?: string;
  elementId?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  label?: string;
  fill?: string;
}

export interface RgaNode {
  id: LamportId;
  key: string;
  originLeftId: string;
  value: string;
  createdHlc: HlcTimestamp;
  deleted: boolean;
  deletedLamport?: number;
  deletedHlc?: HlcTimestamp;
}

export interface RgaGcReport {
  stabilityHorizon: number;
  tombstonesBefore: number;
  tombstonesPruned: number;
  tombstonesRemaining: number;
  structuralBridgesRetained: number;
  bytesReclaimed: number;
}

export class RgaSequence {
  private readonly nodes = new Map<string, RgaNode>();
  private readonly deletes = new Map<string, { lamport: number; hlc: HlcTimestamp }>();
  private totalPruned = 0;

  get totalNodeCount(): number {
    return this.nodes.size;
  }

  get liveNodeCount(): number {
    let count = 0;
    for (const n of this.nodes.values()) {
      if (!n.deleted) count++;
    }
    return count;
  }

  get tombstoneCount(): number {
    let count = 0;
    for (const n of this.nodes.values()) {
      if (n.deleted) count++;
    }
    return count;
  }

  get totalPrunedEver(): number {
    return this.totalPruned;
  }

  get estimatedMemoryBytes(): number {
    return this.nodes.size * ESTIMATED_BYTES_PER_NODE;
  }

  applyInsert(id: LamportId, originLeftId: string, value: string, hlc: HlcTimestamp): boolean {
    const key = lamportKey(id);
    if (this.nodes.has(key)) return false;

    const node: RgaNode = {
      id,
      key,
      originLeftId: originLeftId || ROOT_KEY,
      value,
      createdHlc: hlc,
      deleted: false
    };

    const existingDel = this.deletes.get(key);
    if (existingDel) {
      node.deleted = true;
      node.deletedLamport = existingDel.lamport;
      node.deletedHlc = existingDel.hlc;
    }

    this.nodes.set(key, node);
    return true;
  }

  applyDelete(targetNodeId: string, deleteLamport: number, deleteHlc: HlcTimestamp): boolean {
    if (!targetNodeId || targetNodeId === ROOT_KEY) return false;
    let updated = false;
    const existing = this.deletes.get(targetNodeId);
    if (existing) {
      if (
        deleteLamport < existing.lamport ||
        (deleteLamport === existing.lamport && compareHlc(deleteHlc, existing.hlc) < 0)
      ) {
        this.deletes.set(targetNodeId, { lamport: deleteLamport, hlc: deleteHlc });
        updated = true;
      }
    } else {
      this.deletes.set(targetNodeId, { lamport: deleteLamport, hlc: deleteHlc });
      updated = true;
    }

    const node = this.nodes.get(targetNodeId);
    if (node) {
      if (!node.deleted) {
        node.deleted = true;
        updated = true;
      }
      const rec = this.deletes.get(targetNodeId)!;
      node.deletedLamport = rec.lamport;
      node.deletedHlc = rec.hlc;
    }
    return updated;
  }

  linearizeAll(): RgaNode[] {
    const childrenMap = new Map<string, RgaNode[]>();
    for (const node of this.nodes.values()) {
      const parentKey =
        this.nodes.has(node.originLeftId) || node.originLeftId === ROOT_KEY
          ? node.originLeftId
          : ROOT_KEY;
      let list = childrenMap.get(parentKey);
      if (!list) {
        list = [];
        childrenMap.set(parentKey, list);
      }
      list.push(node);
    }

    for (const list of childrenMap.values()) {
      list.sort((a, b) => compareLamportId(b.id, a.id));
    }

    const result: RgaNode[] = [];
    const stack: RgaNode[] = [];
    const rootKids = childrenMap.get(ROOT_KEY);
    if (rootKids) {
      for (let i = rootKids.length - 1; i >= 0; i--) {
        stack.push(rootKids[i]);
      }
    }

    const visited = new Set<string>();
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (visited.has(curr.key)) continue;
      visited.add(curr.key);
      result.push(curr);
      const kids = childrenMap.get(curr.key);
      if (kids) {
        for (let i = kids.length - 1; i >= 0; i--) {
          stack.push(kids[i]);
        }
      }
    }
    return result;
  }

  linearizeVisible(): RgaNode[] {
    return this.linearizeAll().filter((n) => !n.deleted);
  }

  getVisibleText(): string {
    return this.linearizeVisible()
      .map((n) => n.value)
      .join('');
  }

  getOriginLeftIdForIndex(visibleIndex: number): string {
    const visible = this.linearizeVisible();
    if (visibleIndex <= 0 || visible.length === 0) return ROOT_KEY;
    const clamped = Math.min(visibleIndex, visible.length);
    return visible[clamped - 1].key;
  }

  getVisibleNodeIdAt(visibleIndex: number): string | null {
    const visible = this.linearizeVisible();
    if (visibleIndex < 0 || visibleIndex >= visible.length) return null;
    return visible[visibleIndex].key;
  }

  collectTombstonesByHorizon(stabilityHorizon: number): RgaGcReport {
    return this.collectTombstonesInternal(
      stabilityHorizon,
      (node) => (node.deletedLamport ?? node.id.lamport) <= stabilityHorizon
    );
  }

  collectTombstonesByVector(stabilityVector: Record<string, number>): RgaGcReport {
    const vals = Object.values(stabilityVector);
    const summaryHorizon = vals.length === 0 ? 0 : Math.min(...vals);
    return this.collectTombstonesInternal(summaryHorizon, (node) => {
      const delLamport = node.deletedLamport ?? node.id.lamport;
      const delReplica = node.deletedHlc?.replicaId ?? node.id.replicaId;
      const wm = stabilityVector[delReplica];
      return wm !== undefined && delLamport <= wm;
    });
  }

  private collectTombstonesInternal(
    reportedHorizon: number,
    isCausallyStable: (node: RgaNode) => boolean
  ): RgaGcReport {
    const before = this.tombstoneCount;
    let pruned = 0;

    while (true) {
      const childrenCount = new Map<string, number>();
      const childrenByParent = new Map<string, RgaNode[]>();

      for (const node of this.nodes.values()) {
        childrenCount.set(node.originLeftId, (childrenCount.get(node.originLeftId) ?? 0) + 1);
        let list = childrenByParent.get(node.originLeftId);
        if (!list) {
          list = [];
          childrenByParent.set(node.originLeftId, list);
        }
        list.push(node);
      }

      const toRemove: RgaNode[] = [];
      for (const node of this.nodes.values()) {
        if (!node.deleted || !isCausallyStable(node)) continue;
        const numChildren = childrenCount.get(node.key) ?? 0;
        const numSiblings = childrenCount.get(node.originLeftId) ?? 0;
        if (numChildren === 0 || numSiblings === 1) {
          toRemove.push(node);
        }
      }

      if (toRemove.length === 0) break;

      toRemove.sort((a, b) => compareLamportId(a.id, b.id));
      const victim = toRemove[0];
      const victimKids = childrenByParent.get(victim.key);
      if (victimKids) {
        for (const child of victimKids) {
          child.originLeftId = victim.originLeftId;
        }
      }

      this.nodes.delete(victim.key);
      this.deletes.delete(victim.key);
      pruned++;
    }

    this.totalPruned += pruned;
    const remaining = this.tombstoneCount;
    let bridges = 0;
    for (const n of this.nodes.values()) {
      if (n.deleted && isCausallyStable(n)) bridges++;
    }

    return {
      stabilityHorizon: reportedHorizon,
      tombstonesBefore: before,
      tombstonesPruned: pruned,
      tombstonesRemaining: remaining,
      structuralBridgesRetained: bridges,
      bytesReclaimed: pruned * ESTIMATED_BYTES_PER_NODE
    };
  }
}

export interface LwwRegister<T> {
  value: T;
  timestamp: HlcTimestamp;
}

export function mergeRegister<T>(current: LwwRegister<T>, incoming: LwwRegister<T>): LwwRegister<T> {
  return compareHlc(incoming.timestamp, current.timestamp) > 0 ? incoming : current;
}

export interface SpatialElementSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  fill: string;
  addedAt: HlcTimestamp;
  lastModifiedAt: HlcTimestamp;
}

interface SpatialEntry {
  id: string;
  x: LwwRegister<number>;
  y: LwwRegister<number>;
  width: LwwRegister<number>;
  height: LwwRegister<number>;
  label: LwwRegister<string>;
  fill: LwwRegister<string>;
}

export class LwwSpatialSet {
  private readonly addSet = new Map<string, HlcTimestamp>();
  private readonly removeSet = new Map<string, HlcTimestamp>();
  private readonly fields = new Map<string, SpatialEntry>();

  private getOrCreate(id: string): SpatialEntry {
    let entry = this.fields.get(id);
    if (!entry) {
      entry = {
        id,
        x: { value: 0, timestamp: HLC_ZERO },
        y: { value: 0, timestamp: HLC_ZERO },
        width: { value: 140, timestamp: HLC_ZERO },
        height: { value: 64, timestamp: HLC_ZERO },
        label: { value: '', timestamp: HLC_ZERO },
        fill: { value: '#3730A3', timestamp: HLC_ZERO }
      };
      this.fields.set(id, entry);
    }
    return entry;
  }

  private mergeTs(map: Map<string, HlcTimestamp>, key: string, incoming: HlcTimestamp): void {
    const existing = map.get(key);
    if (!existing || compareHlc(incoming, existing) > 0) {
      map.set(key, incoming);
    }
  }

  upsertElement(
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    fill: string,
    hlc: HlcTimestamp
  ): void {
    this.mergeTs(this.addSet, id, hlc);
    const e = this.getOrCreate(id);
    e.x = mergeRegister(e.x, { value: x, timestamp: hlc });
    e.y = mergeRegister(e.y, { value: y, timestamp: hlc });
    e.width = mergeRegister(e.width, { value: width, timestamp: hlc });
    e.height = mergeRegister(e.height, { value: height, timestamp: hlc });
    e.label = mergeRegister(e.label, { value: label, timestamp: hlc });
    e.fill = mergeRegister(e.fill, { value: fill, timestamp: hlc });
  }

  moveElement(id: string, x: number, y: number, hlc: HlcTimestamp): void {
    const e = this.getOrCreate(id);
    e.x = mergeRegister(e.x, { value: x, timestamp: hlc });
    e.y = mergeRegister(e.y, { value: y, timestamp: hlc });
  }

  renameElement(id: string, label: string, hlc: HlcTimestamp): void {
    const e = this.getOrCreate(id);
    e.label = mergeRegister(e.label, { value: label, timestamp: hlc });
  }

  styleElement(
    id: string,
    fill: string,
    width: number | undefined,
    height: number | undefined,
    hlc: HlcTimestamp
  ): void {
    const e = this.getOrCreate(id);
    e.fill = mergeRegister(e.fill, { value: fill, timestamp: hlc });
    if (width !== undefined) e.width = mergeRegister(e.width, { value: width, timestamp: hlc });
    if (height !== undefined) e.height = mergeRegister(e.height, { value: height, timestamp: hlc });
  }

  removeElement(id: string, hlc: HlcTimestamp): void {
    this.mergeTs(this.removeSet, id, hlc);
  }

  isLive(id: string): boolean {
    const addTs = this.addSet.get(id);
    if (!addTs) return false;
    const remTs = this.removeSet.get(id);
    if (remTs && compareHlc(remTs, addTs) > 0) return false;
    return this.fields.has(id);
  }

  getLiveElements(): SpatialElementSnapshot[] {
    const keys = Array.from(this.addSet.keys()).sort(compareOrdinal);
    const out: SpatialElementSnapshot[] = [];
    for (const id of keys) {
      if (!this.isLive(id)) continue;
      const e = this.fields.get(id)!;
      const addTs = this.addSet.get(id)!;
      let modTs = maxHlc(addTs, e.x.timestamp);
      modTs = maxHlc(modTs, e.y.timestamp);
      modTs = maxHlc(modTs, e.width.timestamp);
      modTs = maxHlc(modTs, e.height.timestamp);
      modTs = maxHlc(modTs, e.label.timestamp);
      modTs = maxHlc(modTs, e.fill.timestamp);
      out.push({
        id,
        x: e.x.value,
        y: e.y.value,
        width: e.width.value,
        height: e.height.value,
        label: e.label.value,
        fill: e.fill.value,
        addedAt: addTs,
        lastModifiedAt: modTs
      });
    }
    return out;
  }

  get tombstonedElementCount(): number {
    let c = 0;
    for (const id of this.removeSet.keys()) {
      if (!this.isLive(id)) c++;
    }
    return c;
  }
}

export interface ReplicaSnapshot {
  replicaId: string;
  displayName: string;
  lamportClock: number;
  hlc: HlcTimestamp;
  vectorClock: Record<string, number>;
  visibleText: string;
  rgaTotalNodes: number;
  rgaLiveNodes: number;
  rgaTombstones: number;
  rgaEstimatedBytes: number;
  spatialElements: SpatialElementSnapshot[];
  spatialTombstones: number;
  appliedOpCount: number;
  stateHash: string;
}

function formatCanonicalNumber(value: number): string {
  const rounded = Math.round(value * 10000) / 10000;
  const normalized = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  return normalized.toString();
}

export class CrdtReplica {
  readonly replicaId: string;
  readonly displayName: string;
  lamportClock = 0;
  hlc: HlcTimestamp;
  readonly vectorClock = new VectorClock();
  readonly rga = new RgaSequence();
  readonly spatial = new LwwSpatialSet();
  readonly appliedOpIds = new Set<string>();
  readonly opLog: CrdtOperation[] = [];
  readonly causalFrontier = new Set<string>();
  private clockCounter: number;

  constructor(replicaId: string, displayName: string, initialPhysicalMs = 1_770_000_000_000) {
    this.replicaId = replicaId;
    this.displayName = displayName;
    this.hlc = { physicalMs: initialPhysicalMs, logical: 0, replicaId };
    this.clockCounter = initialPhysicalMs;
  }

  private nextLocalMeta(physicalNowMs?: number): {
    lamport: number;
    hlc: HlcTimestamp;
    parents: string[];
    vcSnap: Record<string, number>;
  } {
    this.lamportClock++;
    const now = physicalNowMs ?? (this.clockCounter += 15);
    this.hlc = tickHlc(this.hlc, now, this.replicaId);
    this.vectorClock.setAtLeast(this.replicaId, this.lamportClock);
    const parents = Array.from(this.causalFrontier).sort(compareOrdinal);
    const vcSnap = this.vectorClock.toRecord();
    return { lamport: this.lamportClock, hlc: this.hlc, parents, vcSnap };
  }

  localInsertChar(visibleIndex: number, ch: string, physicalNowMs?: number): CrdtOperation {
    const originLeft = this.rga.getOriginLeftIdForIndex(visibleIndex);
    return this.localInsertAfter(originLeft, ch, physicalNowMs);
  }

  localInsertAfter(originLeftId: string, ch: string, physicalNowMs?: number): CrdtOperation {
    const meta = this.nextLocalMeta(physicalNowMs);
    const op: CrdtOperation = {
      opId: `${meta.lamport}@${this.replicaId}`,
      replicaId: this.replicaId,
      lamport: meta.lamport,
      hlc: meta.hlc,
      vectorClockSnapshot: meta.vcSnap,
      parentOpIds: meta.parents,
      kind: 'RgaInsert',
      originLeftId,
      charValue: ch
    };
    this.applyOperation(op, physicalNowMs);
    return op;
  }

  localInsertText(startVisibleIndex: number, text: string, physicalNowMs?: number): CrdtOperation[] {
    const emitted: CrdtOperation[] = [];
    let cursorOrigin = this.rga.getOriginLeftIdForIndex(startVisibleIndex);
    for (let i = 0; i < text.length; i++) {
      const tickMs = physicalNowMs !== undefined ? physicalNowMs + i : undefined;
      const op = this.localInsertAfter(cursorOrigin, text[i], tickMs);
      cursorOrigin = op.opId;
      emitted.push(op);
    }
    return emitted;
  }

  localDeleteAt(visibleIndex: number, physicalNowMs?: number): CrdtOperation | null {
    const targetId = this.rga.getVisibleNodeIdAt(visibleIndex);
    if (!targetId) return null;
    return this.localDeleteNode(targetId, physicalNowMs);
  }

  localDeleteNode(targetNodeId: string, physicalNowMs?: number): CrdtOperation {
    const meta = this.nextLocalMeta(physicalNowMs);
    const op: CrdtOperation = {
      opId: `${meta.lamport}@${this.replicaId}`,
      replicaId: this.replicaId,
      lamport: meta.lamport,
      hlc: meta.hlc,
      vectorClockSnapshot: meta.vcSnap,
      parentOpIds: meta.parents,
      kind: 'RgaDelete',
      targetNodeId
    };
    this.applyOperation(op, physicalNowMs);
    return op;
  }

  /**
   * Computes minimal single-span prefix/suffix diff from current visible text to nextText
   * and emits real fine-grained RgaDelete & RgaInsert operations.
   */
  applyTextEdit(nextText: string, physicalNowMs?: number): CrdtOperation[] {
    const prevText = this.rga.getVisibleText();
    if (prevText === nextText) return [];

    let prefix = 0;
    const minLen = Math.min(prevText.length, nextText.length);
    while (prefix < minLen && prevText[prefix] === nextText[prefix]) {
      prefix++;
    }

    let prevEnd = prevText.length;
    let nextEnd = nextText.length;
    while (prevEnd > prefix && nextEnd > prefix && prevText[prevEnd - 1] === nextText[nextEnd - 1]) {
      prevEnd--;
      nextEnd--;
    }

    const emitted: CrdtOperation[] = [];
    const deleteCount = prevEnd - prefix;
    for (let i = 0; i < deleteCount; i++) {
      const op = this.localDeleteAt(prefix, physicalNowMs !== undefined ? physicalNowMs + i : undefined);
      if (op) emitted.push(op);
    }

    const insertStr = nextText.slice(prefix, nextEnd);
    if (insertStr.length > 0) {
      const insOps = this.localInsertText(
        prefix,
        insertStr,
        physicalNowMs !== undefined ? physicalNowMs + deleteCount : undefined
      );
      emitted.push(...insOps);
    }
    return emitted;
  }

  localUpsertSpatial(
    elementId: string,
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    fill: string,
    physicalNowMs?: number
  ): CrdtOperation {
    const meta = this.nextLocalMeta(physicalNowMs);
    const op: CrdtOperation = {
      opId: `${meta.lamport}@${this.replicaId}`,
      replicaId: this.replicaId,
      lamport: meta.lamport,
      hlc: meta.hlc,
      vectorClockSnapshot: meta.vcSnap,
      parentOpIds: meta.parents,
      kind: 'SpatialUpsert',
      elementId,
      x,
      y,
      width,
      height,
      label,
      fill
    };
    this.applyOperation(op, physicalNowMs);
    return op;
  }

  localMoveSpatial(elementId: string, x: number, y: number, physicalNowMs?: number): CrdtOperation {
    const meta = this.nextLocalMeta(physicalNowMs);
    const op: CrdtOperation = {
      opId: `${meta.lamport}@${this.replicaId}`,
      replicaId: this.replicaId,
      lamport: meta.lamport,
      hlc: meta.hlc,
      vectorClockSnapshot: meta.vcSnap,
      parentOpIds: meta.parents,
      kind: 'SpatialMove',
      elementId,
      x,
      y
    };
    this.applyOperation(op, physicalNowMs);
    return op;
  }

  localRenameSpatial(elementId: string, label: string, physicalNowMs?: number): CrdtOperation {
    const meta = this.nextLocalMeta(physicalNowMs);
    const op: CrdtOperation = {
      opId: `${meta.lamport}@${this.replicaId}`,
      replicaId: this.replicaId,
      lamport: meta.lamport,
      hlc: meta.hlc,
      vectorClockSnapshot: meta.vcSnap,
      parentOpIds: meta.parents,
      kind: 'SpatialRename',
      elementId,
      label
    };
    this.applyOperation(op, physicalNowMs);
    return op;
  }

  localStyleSpatial(
    elementId: string,
    fill: string,
    width?: number,
    height?: number,
    physicalNowMs?: number
  ): CrdtOperation {
    const meta = this.nextLocalMeta(physicalNowMs);
    const op: CrdtOperation = {
      opId: `${meta.lamport}@${this.replicaId}`,
      replicaId: this.replicaId,
      lamport: meta.lamport,
      hlc: meta.hlc,
      vectorClockSnapshot: meta.vcSnap,
      parentOpIds: meta.parents,
      kind: 'SpatialStyle',
      elementId,
      fill,
      width,
      height
    };
    this.applyOperation(op, physicalNowMs);
    return op;
  }

  localRemoveSpatial(elementId: string, physicalNowMs?: number): CrdtOperation {
    const meta = this.nextLocalMeta(physicalNowMs);
    const op: CrdtOperation = {
      opId: `${meta.lamport}@${this.replicaId}`,
      replicaId: this.replicaId,
      lamport: meta.lamport,
      hlc: meta.hlc,
      vectorClockSnapshot: meta.vcSnap,
      parentOpIds: meta.parents,
      kind: 'SpatialRemove',
      elementId
    };
    this.applyOperation(op, physicalNowMs);
    return op;
  }

  applyOperation(op: CrdtOperation, physicalNowMs?: number): boolean {
    if (this.appliedOpIds.has(op.opId)) return false;
    this.appliedOpIds.add(op.opId);

    this.lamportClock = Math.max(this.lamportClock, op.lamport);
    if (op.replicaId !== this.replicaId) {
      const now = physicalNowMs ?? (this.clockCounter += 10);
      this.hlc = receiveHlc(this.hlc, op.hlc, now, this.replicaId);
    }

    this.vectorClock.setAtLeast(op.replicaId, op.lamport);
    for (const [k, v] of Object.entries(op.vectorClockSnapshot)) {
      this.vectorClock.setAtLeast(k, v);
    }

    switch (op.kind) {
      case 'RgaInsert':
        this.rga.applyInsert(
          parseLamportId(op.opId),
          op.originLeftId ?? ROOT_KEY,
          op.charValue ?? '',
          op.hlc
        );
        break;
      case 'RgaDelete':
        if (op.targetNodeId) {
          this.rga.applyDelete(op.targetNodeId, op.lamport, op.hlc);
        }
        break;
      case 'SpatialUpsert':
        if (op.elementId) {
          this.spatial.upsertElement(
            op.elementId,
            op.x ?? 0,
            op.y ?? 0,
            op.width ?? 140,
            op.height ?? 64,
            op.label ?? '',
            op.fill ?? '#3730A3',
            op.hlc
          );
        }
        break;
      case 'SpatialMove':
        if (op.elementId && op.x !== undefined && op.y !== undefined) {
          this.spatial.moveElement(op.elementId, op.x, op.y, op.hlc);
        }
        break;
      case 'SpatialRename':
        if (op.elementId && op.label !== undefined) {
          this.spatial.renameElement(op.elementId, op.label, op.hlc);
        }
        break;
      case 'SpatialStyle':
        if (op.elementId && op.fill !== undefined) {
          this.spatial.styleElement(op.elementId, op.fill, op.width, op.height, op.hlc);
        }
        break;
      case 'SpatialRemove':
        if (op.elementId) {
          this.spatial.removeElement(op.elementId, op.hlc);
        }
        break;
    }

    for (const p of op.parentOpIds) {
      this.causalFrontier.delete(p);
    }
    this.causalFrontier.add(op.opId);
    this.opLog.push(op);
    return true;
  }

  applyBatch(ops: Iterable<CrdtOperation>): number {
    let applied = 0;
    for (const op of ops) {
      if (this.applyOperation(op)) applied++;
    }
    return applied;
  }

  getDeltaMissingFrom(remoteKnownIds: ReadonlySet<string>): CrdtOperation[] {
    return this.opLog.filter((op) => !remoteKnownIds.has(op.opId));
  }

  buildCanonicalStatePayload(): string {
    const visible = this.rga.linearizeVisible();
    const visibleText = visible.map((n) => n.value).join('');
    const rgaPart = visible.map((n) => `${n.key}:${toUtf8Hex(n.value)}`).join(',');
    const liveSpatial = this.spatial.getLiveElements();
    const spatialPart = liveSpatial
      .map((e) =>
        [
          e.id,
          formatCanonicalNumber(e.x),
          formatCanonicalNumber(e.y),
          formatCanonicalNumber(e.width),
          formatCanonicalNumber(e.height),
          toUtf8Hex(e.label),
          toUtf8Hex(e.fill),
          hlcKey(e.addedAt)
        ].join('|')
      )
      .join(';');

    return [
      'FOUNDRY_CRDT_V1',
      `TEXT_LEN:${visibleText.length}`,
      `TEXT:${visibleText}`,
      `RGA_LIVE:${rgaPart}`,
      `SPATIAL_LIVE:${spatialPart}`
    ].join('\n');
  }

  computeCanonicalStateDigest(): string {
    return sha256Hex(this.buildCanonicalStatePayload());
  }

  getSnapshot(): ReplicaSnapshot {
    return {
      replicaId: this.replicaId,
      displayName: this.displayName,
      lamportClock: this.lamportClock,
      hlc: this.hlc,
      vectorClock: this.vectorClock.toRecord(),
      visibleText: this.rga.getVisibleText(),
      rgaTotalNodes: this.rga.totalNodeCount,
      rgaLiveNodes: this.rga.liveNodeCount,
      rgaTombstones: this.rga.tombstoneCount,
      rgaEstimatedBytes: this.rga.estimatedMemoryBytes,
      spatialElements: this.spatial.getLiveElements(),
      spatialTombstones: this.spatial.tombstonedElementCount,
      appliedOpCount: this.appliedOpIds.size,
      stateHash: this.computeCanonicalStateDigest()
    };
  }
}

export interface GossipSyncArc {
  fromReplica: string;
  toReplica: string;
  opsTransferred: number;
  round: number;
}

export interface ClusterConvergenceSnapshot {
  partitioned: boolean;
  activeLinks: Record<string, boolean>;
  converged: boolean;
  convergedHash: string | null;
  replicas: Record<string, ReplicaSnapshot>;
  syncArcs: GossipSyncArc[];
  totalUniqueOps: number;
  stabilityHorizon: number;
  stabilityVector: Record<string, number>;
}

export interface ClusterGcSummary {
  stabilityHorizon: number;
  hashBeforeGc: string;
  hashAfterGc: string;
  hashPreserved: boolean;
  reportsByReplica: Record<string, RgaGcReport>;
}

export interface MetricsPoint {
  step: number;
  label: string;
  totalOps: number;
  liveNodes: number;
  tombstones: number;
  memoryBytes: number;
  converged: boolean;
}

export class SplitBrainCluster {
  readonly replicas: Record<string, CrdtReplica>;
  readonly links: Record<string, boolean> = {
    'SGN-TYO': true,
    'TYO-SFO': true,
    'SGN-SFO': true
  };
  readonly syncArcs: GossipSyncArc[] = [];
  readonly metricsHistory: MetricsPoint[] = [];
  private syncRound = 0;
  private stepCounter = 0;

  constructor(seedPhysicalMs = 1_770_000_000_000) {
    this.replicas = {
      SGN: new CrdtReplica('SGN', 'Saigon-Edge', seedPhysicalMs),
      TYO: new CrdtReplica('TYO', 'Tokyo-Studio', seedPhysicalMs + 4),
      SFO: new CrdtReplica('SFO', 'SanFrancisco-HQ', seedPhysicalMs + 8)
    };
  }

  get saigon(): CrdtReplica {
    return this.replicas.SGN;
  }

  get tokyo(): CrdtReplica {
    return this.replicas.TYO;
  }

  get sanFrancisco(): CrdtReplica {
    return this.replicas.SFO;
  }

  get isPartitioned(): boolean {
    return Object.values(this.links).some((v) => !v);
  }

  seedBaselineBlueprint(): void {
    const ops: CrdtOperation[] = [
      ...this.saigon.localInsertText(0, 'ARCH-SPEC // LOCAL-FIRST MESH', 1_770_000_000_100),
      this.saigon.localUpsertSpatial('NODE-GATEWAY', 32, 34, 152, 62, 'API Gateway', '#3730A3', 1_770_000_000_200),
      this.saigon.localUpsertSpatial('NODE-LEDGER', 228, 34, 152, 62, 'CRDT Relay', '#059669', 1_770_000_000_220),
      this.saigon.localUpsertSpatial('NODE-CACHE', 130, 128, 152, 62, 'Edge Replica', '#D97706', 1_770_000_000_240)
    ];
    this.propagateIfConnected('SGN', ops);
    this.recordMetrics('SEED');
  }

  severAllLinks(): void {
    this.links['SGN-TYO'] = false;
    this.links['TYO-SFO'] = false;
    this.links['SGN-SFO'] = false;
    this.recordMetrics('SEVER');
  }

  setLink(a: string, b: string, active: boolean): void {
    const key = SplitBrainCluster.canonicalLinkKey(a, b);
    if (key in this.links) {
      this.links[key] = active;
    }
  }

  areDirectlyConnected(a: string, b: string): boolean {
    if (a === b) return true;
    return Boolean(this.links[SplitBrainCluster.canonicalLinkKey(a, b)]);
  }

  propagateIfConnected(sourceReplicaId: string, ops: CrdtOperation[]): number {
    let delivered = 0;
    const visited = new Set<string>([sourceReplicaId]);
    const queue = [sourceReplicaId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const neighbor of DEFAULT_REPLICA_IDS) {
        if (!visited.has(neighbor) && this.areDirectlyConnected(curr, neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
          delivered += this.replicas[neighbor].applyBatch(ops);
        }
      }
    }
    return delivered;
  }

  applyReplicaTextEdit(replicaId: string, nextText: string): CrdtOperation[] {
    const replica = this.replicas[replicaId];
    if (!replica) return [];
    const ops = replica.applyTextEdit(nextText);
    if (ops.length > 0) {
      this.propagateIfConnected(replicaId, ops);
      this.recordMetrics(`EDIT:${replicaId}`);
    }
    return ops;
  }

  applyReplicaSpatialMove(replicaId: string, elementId: string, x: number, y: number): CrdtOperation {
    const replica = this.replicas[replicaId];
    const op = replica.localMoveSpatial(elementId, x, y);
    this.propagateIfConnected(replicaId, [op]);
    this.recordMetrics(`MOVE:${replicaId}`);
    return op;
  }

  applyReplicaSpatialRename(replicaId: string, elementId: string, label: string): CrdtOperation {
    const replica = this.replicas[replicaId];
    const op = replica.localRenameSpatial(elementId, label);
    this.propagateIfConnected(replicaId, [op]);
    this.recordMetrics(`RENAME:${replicaId}`);
    return op;
  }

  applyReplicaSpatialStyle(replicaId: string, elementId: string, fill: string): CrdtOperation {
    const replica = this.replicas[replicaId];
    const op = replica.localStyleSpatial(elementId, fill);
    this.propagateIfConnected(replicaId, [op]);
    this.recordMetrics(`STYLE:${replicaId}`);
    return op;
  }

  applyReplicaSpatialUpsert(
    replicaId: string,
    elementId: string,
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    fill: string
  ): CrdtOperation {
    const replica = this.replicas[replicaId];
    const op = replica.localUpsertSpatial(elementId, x, y, width, height, label, fill);
    this.propagateIfConnected(replicaId, [op]);
    this.recordMetrics(`ADD:${replicaId}`);
    return op;
  }

  applyReplicaSpatialRemove(replicaId: string, elementId: string): CrdtOperation {
    const replica = this.replicas[replicaId];
    const op = replica.localRemoveSpatial(elementId);
    this.propagateIfConnected(replicaId, [op]);
    this.recordMetrics(`DEL:${replicaId}`);
    return op;
  }

  runConcurrentEditStorm(keepPartitioned = true): ClusterConvergenceSnapshot {
    if (this.saigon.opLog.length === 0) {
      this.seedBaselineBlueprint();
    }
    this.severAllLinks();
    const baseMs = 1_770_000_010_000 + this.stepCounter * 5_000;

    // Concurrent same-index insertions + overlapping spatial mutations across all 3 isolated replicas
    this.saigon.localInsertText(0, '[SGN] ', baseMs);
    this.saigon.localMoveSpatial('NODE-GATEWAY', 62, 54, baseMs + 100);
    this.saigon.localUpsertSpatial(
      `NODE-POP-${this.stepCounter}`,
      26,
      198,
      148,
      54,
      'Saigon Edge PoP',
      '#DC2626',
      baseMs + 150
    );

    this.tokyo.localInsertText(0, '[TYO] ', baseMs + 5);
    this.tokyo.localRenameSpatial('NODE-GATEWAY', 'APAC Ingress GW', baseMs + 120);
    if (this.tokyo.rga.liveNodeCount > 4) {
      this.tokyo.localDeleteAt(this.tokyo.rga.liveNodeCount - 1, baseMs + 180);
      this.tokyo.localDeleteAt(this.tokyo.rga.liveNodeCount - 1, baseMs + 190);
    }

    this.sanFrancisco.localInsertText(0, '[SFO] ', baseMs + 10);
    this.sanFrancisco.localStyleSpatial('NODE-GATEWAY', '#DC2626', 176, 68, baseMs + 140);
    this.sanFrancisco.localMoveSpatial('NODE-CACHE', 202, 142, baseMs + 200);

    this.recordMetrics('STORM');
    return keepPartitioned ? this.getSnapshot() : this.healAndConverge();
  }

  healAndConverge(): ClusterConvergenceSnapshot {
    this.links['SGN-TYO'] = true;
    this.links['TYO-SFO'] = true;
    this.links['SGN-SFO'] = true;
    this.syncRound++;

    const pairs: Array<[string, string]> = [
      ['SGN', 'TYO'],
      ['TYO', 'SGN'],
      ['TYO', 'SFO'],
      ['SFO', 'TYO'],
      ['SGN', 'SFO'],
      ['SFO', 'SGN']
    ];

    for (const [fromId, toId] of pairs) {
      const from = this.replicas[fromId];
      const to = this.replicas[toId];
      const delta = from.getDeltaMissingFrom(to.appliedOpIds);
      if (delta.length > 0) {
        const applied = to.applyBatch(delta);
        this.syncArcs.push({
          fromReplica: fromId,
          toReplica: toId,
          opsTransferred: applied,
          round: this.syncRound
        });
      }
    }

    this.recordMetrics('HEAL');
    return this.getSnapshot();
  }

  collectTombstonesAcrossCluster(explicitHorizon?: number): ClusterGcSummary {
    const stabilityVec = this.computeStabilityVector();
    const horizon = explicitHorizon ?? this.computeStabilityHorizon();
    const hashBefore = this.saigon.computeCanonicalStateDigest();
    const reportsByReplica: Record<string, RgaGcReport> = {};

    for (const id of DEFAULT_REPLICA_IDS) {
      reportsByReplica[id] =
        explicitHorizon !== undefined
          ? this.replicas[id].rga.collectTombstonesByHorizon(explicitHorizon)
          : this.replicas[id].rga.collectTombstonesByVector(stabilityVec);
    }

    const hashAfter = this.saigon.computeCanonicalStateDigest();
    const allMatch = DEFAULT_REPLICA_IDS.every(
      (id) => this.replicas[id].computeCanonicalStateDigest() === hashBefore
    );
    this.recordMetrics('GC');

    return {
      stabilityHorizon: horizon,
      hashBeforeGc: hashBefore,
      hashAfterGc: hashAfter,
      hashPreserved: hashBefore === hashAfter && allMatch,
      reportsByReplica
    };
  }

  computeStabilityVector(): Record<string, number> {
    const clocks = DEFAULT_REPLICA_IDS.map((id) => this.replicas[id].vectorClock);
    return VectorClock.computeGlobalStabilityVector(clocks, DEFAULT_REPLICA_IDS);
  }

  computeStabilityHorizon(): number {
    const clocks = DEFAULT_REPLICA_IDS.map((id) => this.replicas[id].vectorClock);
    return VectorClock.computeGlobalStabilityHorizon(clocks, DEFAULT_REPLICA_IDS);
  }

  collectAllUniqueOperations(): CrdtOperation[] {
    const map = new Map<string, CrdtOperation>();
    for (const id of DEFAULT_REPLICA_IDS) {
      for (const op of this.replicas[id].opLog) {
        if (!map.has(op.opId)) map.set(op.opId, op);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.lamport !== b.lamport ? a.lamport - b.lamport : compareOrdinal(a.replicaId, b.replicaId)
    );
  }

  getSnapshot(): ClusterConvergenceSnapshot {
    const replicas: Record<string, ReplicaSnapshot> = {};
    const hashes = new Set<string>();
    const uniqueOps = new Set<string>();

    for (const id of DEFAULT_REPLICA_IDS) {
      const snap = this.replicas[id].getSnapshot();
      replicas[id] = snap;
      hashes.add(snap.stateHash);
      for (const opId of this.replicas[id].appliedOpIds) {
        uniqueOps.add(opId);
      }
    }

    const converged = hashes.size === 1;
    const convergedHash = converged ? Array.from(hashes)[0] : null;

    return {
      partitioned: this.isPartitioned,
      activeLinks: { ...this.links },
      converged,
      convergedHash,
      replicas,
      syncArcs: [...this.syncArcs],
      totalUniqueOps: uniqueOps.size,
      stabilityHorizon: this.computeStabilityHorizon(),
      stabilityVector: this.computeStabilityVector()
    };
  }

  exportDeltaSnapshotJson(): string {
    const snap = this.getSnapshot();
    return JSON.stringify(
      {
        schema: 'foundry.crdt.delta-snapshot.v1',
        exportedAt: new Date().toISOString(),
        converged: snap.converged,
        canonicalStateHash: snap.convergedHash,
        stabilityVector: snap.stabilityVector,
        operations: this.collectAllUniqueOperations()
      },
      null,
      2
    );
  }

  exportCompactBinaryBase64(): { byteLength: number; base64: string; hexPreview: string } {
    const json = this.exportDeltaSnapshotJson();
    const raw = new TextEncoder().encode(json);
    // Prefix with 8-byte binary header: magic 'FCRDT' + version 1 + uint16 op count
    const opsCount = this.collectAllUniqueOperations().length;
    const frame = new Uint8Array(8 + raw.length);
    frame[0] = 0x46; // F
    frame[1] = 0x43; // C
    frame[2] = 0x52; // R
    frame[3] = 0x44; // D
    frame[4] = 0x54; // T
    frame[5] = 0x01; // v1
    frame[6] = (opsCount >>> 8) & 0xff;
    frame[7] = opsCount & 0xff;
    frame.set(raw, 8);

    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let base64 = '';
    for (let i = 0; i < frame.length; i += 3) {
      const b0 = frame[i];
      const b1 = i + 1 < frame.length ? frame[i + 1] : 0;
      const b2 = i + 2 < frame.length ? frame[i + 2] : 0;
      const triplet = (b0 << 16) | (b1 << 8) | b2;
      base64 += alphabet[(triplet >>> 18) & 0x3f];
      base64 += alphabet[(triplet >>> 12) & 0x3f];
      base64 += i + 1 < frame.length ? alphabet[(triplet >>> 6) & 0x3f] : '=';
      base64 += i + 2 < frame.length ? alphabet[triplet & 0x3f] : '=';
    }
    const hexPreview = Array.from(frame.slice(0, 24))
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');
    return { byteLength: frame.length, base64, hexPreview };
  }

  private recordMetrics(label: string): void {
    this.stepCounter++;
    const snap = this.getSnapshot();
    const totalLive = Math.max(
      snap.replicas.SGN.rgaLiveNodes,
      snap.replicas.TYO.rgaLiveNodes,
      snap.replicas.SFO.rgaLiveNodes
    );
    const totalTomb = Math.max(
      snap.replicas.SGN.rgaTombstones,
      snap.replicas.TYO.rgaTombstones,
      snap.replicas.SFO.rgaTombstones
    );
    const maxBytes = Math.max(
      snap.replicas.SGN.rgaEstimatedBytes,
      snap.replicas.TYO.rgaEstimatedBytes,
      snap.replicas.SFO.rgaEstimatedBytes
    );
    this.metricsHistory.push({
      step: this.stepCounter,
      label,
      totalOps: snap.totalUniqueOps,
      liveNodes: totalLive,
      tombstones: totalTomb,
      memoryBytes: maxBytes,
      converged: snap.converged
    });
    if (this.metricsHistory.length > 24) {
      this.metricsHistory.shift();
    }
  }

  private static canonicalLinkKey(a: string, b: string): string {
    if ((a === 'SGN' && b === 'TYO') || (a === 'TYO' && b === 'SGN')) return 'SGN-TYO';
    if ((a === 'TYO' && b === 'SFO') || (a === 'SFO' && b === 'TYO')) return 'TYO-SFO';
    if ((a === 'SGN' && b === 'SFO') || (a === 'SFO' && b === 'SGN')) return 'SGN-SFO';
    return compareOrdinal(a, b) <= 0 ? `${a}-${b}` : `${b}-${a}`;
  }
}

export interface PermutationProofEntry {
  orderLabel: string;
  operationsApplied: number;
  stateHash: string;
  visibleText: string;
  liveSpatialCount: number;
  matchesCanonical: boolean;
}

export interface SecVerificationResult {
  allPermutationsConverged: boolean;
  idempotenceVerified: boolean;
  reverseOrderVerified: boolean;
  canonicalStateHash: string;
  canonicalVisibleText: string;
  totalOperationsVerified: number;
  permutations: PermutationProofEntry[];
}

const SIX_PERMUTATIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ['SGN', 'TYO', 'SFO'],
  ['SGN', 'SFO', 'TYO'],
  ['TYO', 'SGN', 'SFO'],
  ['TYO', 'SFO', 'SGN'],
  ['SFO', 'SGN', 'TYO'],
  ['SFO', 'TYO', 'SGN']
];

export function verifyStrongEventualConsistency(operations: CrdtOperation[]): SecVerificationResult {
  const grouped: Record<string, CrdtOperation[]> = { SGN: [], TYO: [], SFO: [] };
  const extras: CrdtOperation[] = [];

  for (const op of operations) {
    if (op.replicaId in grouped) {
      grouped[op.replicaId].push(op);
    } else {
      extras.push(op);
    }
  }

  const entries: PermutationProofEntry[] = [];
  let canonicalHash = '';
  let canonicalText = '';

  for (const perm of SIX_PERMUTATIONS) {
    const fresh = new CrdtReplica('VERIFIER', 'SEC-Verifier');
    let applied = 0;
    for (const rId of perm) {
      applied += fresh.applyBatch(grouped[rId]);
    }
    if (extras.length > 0) applied += fresh.applyBatch(extras);

    const hash = fresh.computeCanonicalStateDigest();
    const text = fresh.rga.getVisibleText();
    if (!canonicalHash) {
      canonicalHash = hash;
      canonicalText = text;
    }

    entries.push({
      orderLabel: perm.join(' -> '),
      operationsApplied: applied,
      stateHash: hash,
      visibleText: text,
      liveSpatialCount: fresh.spatial.getLiveElements().length,
      matchesCanonical: hash === canonicalHash
    });
  }

  // Reverse individual operation stream
  const revReplica = new CrdtReplica('VERIFIER-REV', 'Reverse-Order');
  const revApplied = revReplica.applyBatch([...operations].reverse());
  const revHash = revReplica.computeCanonicalStateDigest();
  const reverseOrderVerified = revHash === canonicalHash;
  entries.push({
    orderLabel: 'REVERSE-OP-STREAM',
    operationsApplied: revApplied,
    stateHash: revHash,
    visibleText: revReplica.rga.getVisibleText(),
    liveSpatialCount: revReplica.spatial.getLiveElements().length,
    matchesCanonical: reverseOrderVerified
  });

  // Idempotent double replay
  const idempReplica = new CrdtReplica('VERIFIER-IDEMP', 'Idempotent-Replay');
  const firstPass = idempReplica.applyBatch(operations);
  const secondPass = idempReplica.applyBatch(operations);
  const idempHash = idempReplica.computeCanonicalStateDigest();
  const idempotenceVerified = secondPass === 0 && idempHash === canonicalHash;
  entries.push({
    orderLabel: 'DOUBLE-REPLAY (A ⊔ A)',
    operationsApplied: firstPass + secondPass,
    stateHash: idempHash,
    visibleText: idempReplica.rga.getVisibleText(),
    liveSpatialCount: idempReplica.spatial.getLiveElements().length,
    matchesCanonical: idempotenceVerified
  });

  const allPermutationsConverged = entries.slice(0, 6).every((e) => e.matchesCanonical);

  return {
    allPermutationsConverged,
    idempotenceVerified,
    reverseOrderVerified,
    canonicalStateHash: canonicalHash,
    canonicalVisibleText: canonicalText,
    totalOperationsVerified: operations.length,
    permutations: entries
  };
}
