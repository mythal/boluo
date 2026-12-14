import { type Command, applyCommand } from './command';
import { type CellDiff, addChanges, composeDiffs, emptyDiff } from './diff';
import { type GridMap, gridMapEquals } from './model';
import { rebase } from './rebase';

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

type Phase =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'saving';
      readonly batch: CellDiff;
      readonly replaced: boolean;
      readonly map: GridMap;
      readonly deferred: Saved | null;
    };

interface UnconfirmedBatch {
  readonly batch: CellDiff;
  readonly replaced: boolean;
  readonly map: GridMap;
}

export class GridMapSync {
  private version: string;
  private local: GridMap;
  private shown: GridMap;
  private pending: CellDiff = emptyDiff;
  private replaced = false;
  /** Oldest first. Each request also carries the batches before it. */
  private unconfirmed: readonly UnconfirmedBatch[] = [];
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
      this.replaced ||
      this.pending.size > 0 ||
      this.unconfirmed.length > 0 ||
      this.phase.kind === 'saving'
    );
  }

  get savedVersion(): string {
    return this.version;
  }

  apply(command: Command): void {
    this.pending = addChanges(this.pending, command.changes);
    this.local = applyCommand(this.local, command);
  }

  replace(map: GridMap): void {
    this.local = map;
    this.shown = map;
    this.pending = emptyDiff;
    this.unconfirmed = [];
    this.replaced = true;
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
    const { diff, replaced } = this.unsavedSince(remote.map);
    this.unconfirmed = [];
    this.version = remote.version;
    if (replaced) {
      this.replaced = !gridMapEquals(this.local, remote.map);
      this.pending = emptyDiff;
      if (!this.replaced) {
        this.local = remote.map;
        this.shown = remote.map;
      }
      return;
    }
    const rebased = rebase(remote.map, diff);
    this.replaced = false;
    this.pending = rebased.diff;
    this.local = rebased.map;
    this.shown = rebased.map;
    this.overwrittenCells += rebased.overwritten;
  }

  resetOverwritten(): void {
    this.overwrittenCells = 0;
  }

  startSave(): SaveRequest | null {
    if (this.phase.kind === 'saving') return null;
    if (!this.replaced && this.pending.size === 0 && this.unconfirmed.length === 0) return null;
    this.phase = {
      kind: 'saving',
      batch: this.pending,
      replaced: this.replaced,
      map: this.local,
      deferred: null,
    };
    this.pending = emptyDiff;
    this.replaced = false;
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
    this.unconfirmed = [
      ...this.unconfirmed,
      { batch: phase.batch, replaced: phase.replaced, map: phase.map },
    ];
    if (phase.deferred != null) this.receive(phase.deferred);
  }

  saveFailed(latest: Saved | null = null): void {
    const phase = this.endSave();
    if (phase == null) return;
    if (!this.replaced) {
      this.replaced = phase.replaced;
      this.pending = composeDiffs(phase.batch, this.pending);
    }
    const { deferred } = phase;
    if (latest != null && (deferred == null || isNewerVersion(latest.version, deferred.version))) {
      this.receive(latest);
    } else if (deferred != null) {
      this.receive(deferred);
    }
  }

  /** A remote map equal to what a request sent has that batch and every one before it. */
  private unsavedSince(remote: GridMap): { readonly diff: CellDiff; readonly replaced: boolean } {
    let diff = this.pending;
    let replaced = this.replaced;
    for (let index = this.unconfirmed.length - 1; index >= 0; index--) {
      const { batch, replaced: batchReplaced, map } = this.unconfirmed[index]!;
      if (gridMapEquals(map, remote)) break;
      if (batchReplaced) replaced = true;
      diff = composeDiffs(batch, diff);
    }
    return { diff, replaced };
  }

  private endSave() {
    const phase = this.phase;
    this.phase = { kind: 'idle' };
    return phase.kind === 'saving' ? phase : null;
  }
}
