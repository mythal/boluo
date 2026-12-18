import { type Command, type LayerOp, applyCommand, isInverseLayerOp } from './command';
import { type CellDiff, addChanges, composeDiffs, emptyDiff, removeLayerChanges } from './diff';
import { type MapLogEntry, logEntryEquals, logEquals, mergeLogs } from './log';
import { type GridMap, gridMapEquals } from './model';
import { rebase, rebaseLayerOps } from './rebase';

/** Versions are UUIDv7, which sort by creation time. */
export const isNewerVersion = (version: string, than: string): boolean => version > than;

export interface Saved {
  readonly version: string;
  readonly map: GridMap;
}

export interface SaveRequest {
  readonly expectedVersion: string;
  readonly map: GridMap;
}

interface PatchBatch {
  readonly kind: 'patch';
  readonly diff: CellDiff;
  readonly layerOps: readonly LayerOp[];
  readonly logs: readonly MapLogEntry[];
}

type Batch = PatchBatch | { readonly kind: 'replace' };

const emptyBatch: PatchBatch = { kind: 'patch', diff: emptyDiff, layerOps: [], logs: [] };
const replaceBatch: Batch = { kind: 'replace' };

const isBatchEmpty = (batch: Batch): boolean =>
  batch.kind === 'patch' &&
  batch.diff.size === 0 &&
  batch.layerOps.length === 0 &&
  batch.logs.length === 0;

const appendLayerOp = (
  diff: CellDiff,
  layerOps: readonly LayerOp[],
  op: LayerOp,
): { readonly diff: CellDiff; readonly layerOps: readonly LayerOp[] } => {
  const last = layerOps.at(-1);
  if (last != null && isInverseLayerOp(last, op)) {
    return {
      diff: last.type === 'add' ? removeLayerChanges(diff, last.layer.id) : diff,
      layerOps: layerOps.slice(0, -1),
    };
  }
  return { diff, layerOps: [...layerOps, op] };
};

const composeBatches = (first: Batch, then: Batch, cancelLayerOps = true): Batch => {
  if (first.kind === 'replace' || then.kind === 'replace') return replaceBatch;
  let diff = composeDiffs(first.diff, then.diff);
  let layerOps = first.layerOps;
  if (cancelLayerOps) {
    for (const op of then.layerOps) {
      ({ diff, layerOps } = appendLayerOp(diff, layerOps, op));
    }
  } else {
    layerOps = [...first.layerOps, ...then.layerOps];
  }
  return {
    kind: 'patch',
    diff,
    layerOps,
    logs: mergeLogs(first.logs, then.logs),
  };
};

interface SentBatch {
  readonly batch: Batch;
  readonly map: GridMap;
}

type Phase =
  | { readonly kind: 'idle' }
  | (SentBatch & { readonly kind: 'saving'; readonly deferred: Saved | null });

const unsavedLogEntries = (
  remoteLog: readonly MapLogEntry[],
  pending: readonly MapLogEntry[],
): readonly MapLogEntry[] => {
  if (pending.length === 0) return [];
  const byId = new Map(remoteLog.map((entry) => [entry.id, entry]));
  return pending.filter((entry) => {
    const existing = byId.get(entry.id);
    return existing == null || !logEntryEquals(existing, entry);
  });
};

const withLog = (map: GridMap, log: readonly MapLogEntry[]): GridMap =>
  logEquals(map.log, log) ? map : { ...map, log };

export class GridMapSync {
  private version: string;
  private local: GridMap;
  private shown: GridMap;
  private pending: Batch = emptyBatch;
  /** Oldest first. Each request also carries the batches before it. */
  private unconfirmed: readonly SentBatch[] = [];
  private phase: Phase = { kind: 'idle' };
  private overwrittenCells = 0;

  constructor(saved: Saved) {
    this.version = saved.version;
    this.local = saved.map;
    this.shown = saved.map;
  }

  /** Changes only when a remote map merges in; the editor already shows local changes. */
  get shownMap(): GridMap {
    return this.shown;
  }

  get overwritten(): number {
    return this.overwrittenCells;
  }

  get localMap(): GridMap {
    return this.local;
  }

  get hasUnsaved(): boolean {
    return (
      !isBatchEmpty(this.pending) || this.unconfirmed.length > 0 || this.phase.kind === 'saving'
    );
  }

  get savedVersion(): string {
    return this.version;
  }

  apply(command: Command): void {
    this.local = applyCommand(this.local, command);
    if (this.pending.kind === 'replace') return;
    const nextDiff = addChanges(this.pending.diff, command.changes);
    const { diff, layerOps } =
      command.layerOp == null
        ? { diff: nextDiff, layerOps: this.pending.layerOps }
        : appendLayerOp(nextDiff, this.pending.layerOps, command.layerOp);
    this.pending = { ...this.pending, diff, layerOps };
  }

  recordLog(entry: MapLogEntry): void {
    this.local = { ...this.local, log: mergeLogs(this.local.log, [entry]) };
    if (this.pending.kind === 'replace') return;
    this.pending = { ...this.pending, logs: mergeLogs(this.pending.logs, [entry]) };
  }

  replace(map: GridMap): void {
    this.local = map;
    this.shown = map;
    this.pending = replaceBatch;
    this.unconfirmed = [];
  }

  receive(remote: Saved): void {
    if (!isNewerVersion(remote.version, this.version)) return;
    if (this.phase.kind === 'saving') {
      const { deferred } = this.phase;
      if (deferred == null || isNewerVersion(remote.version, deferred.version)) {
        this.phase = { ...this.phase, deferred: remote };
      }
      return;
    }
    const unsaved = this.unsavedSince(remote.map);
    this.unconfirmed = [];
    this.version = remote.version;
    if (unsaved.kind === 'replace') {
      const localWithLogs = withLog(this.local, mergeLogs(remote.map.log, this.local.log));
      const saved = gridMapEquals(localWithLogs, remote.map);
      this.pending = saved ? emptyBatch : replaceBatch;
      this.local = saved ? remote.map : localWithLogs;
      this.shown = this.local;
      return;
    }
    const rebasedLayers = rebaseLayerOps(remote.map, unsaved.layerOps);
    const rebased = rebase(rebasedLayers.map, unsaved.diff);
    const remainingLogs = unsavedLogEntries(remote.map.log, unsaved.logs);
    const finalMap = withLog(rebased.map, mergeLogs(rebased.map.log, remainingLogs));
    this.pending = {
      kind: 'patch',
      diff: rebased.diff,
      layerOps: rebasedLayers.ops,
      logs: remainingLogs,
    };
    this.local = finalMap;
    this.shown = finalMap;
    this.overwrittenCells += rebased.overwritten;
  }

  resetOverwritten(): void {
    this.overwrittenCells = 0;
  }

  startSave(): SaveRequest | null {
    if (this.phase.kind === 'saving' || !this.hasUnsaved) return null;
    this.phase = { kind: 'saving', batch: this.pending, map: this.local, deferred: null };
    this.pending = emptyBatch;
    return { expectedVersion: this.version, map: this.local };
  }

  saveSucceeded(version: string): void {
    const phase = this.endSave();
    if (phase == null) return;
    this.unconfirmed = [];
    this.version = version;
    if (phase.deferred != null) this.receive(phase.deferred);
  }

  saveUnknown(): void {
    const phase = this.endSave();
    if (phase == null) return;
    this.unconfirmed = [...this.unconfirmed, { batch: phase.batch, map: phase.map }];
    if (phase.deferred != null) this.receive(phase.deferred);
  }

  saveFailed(latest: Saved | null = null): void {
    const phase = this.endSave();
    if (phase == null) return;
    this.pending = composeBatches(phase.batch, this.pending);
    const { deferred } = phase;
    if (latest != null && (deferred == null || isNewerVersion(latest.version, deferred.version))) {
      this.receive(latest);
    } else if (deferred != null) {
      this.receive(deferred);
    }
  }

  /** A remote map equal to what a request sent has that batch and every one before it. */
  private unsavedSince(remote: GridMap): Batch {
    let unsaved = this.pending;
    for (let index = this.unconfirmed.length - 1; index >= 0; index--) {
      const { batch, map } = this.unconfirmed[index]!;
      if (gridMapEquals(map, remote)) break;
      unsaved = composeBatches(batch, unsaved, false);
    }
    return unsaved;
  }

  private endSave() {
    const phase = this.phase;
    this.phase = { kind: 'idle' };
    return phase.kind === 'saving' ? phase : null;
  }
}
