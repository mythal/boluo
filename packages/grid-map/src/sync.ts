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
      /** The changes the request adds to the saved version and unconfirmed batches. */
      readonly batch: CellDiff;
      readonly map: GridMap;
      /** The newest remote map received during the save, merged once it ends. */
      readonly deferred: Saved | null;
    };

/** A batch from a request that may or may not have been saved. */
interface UnconfirmedBatch {
  readonly batch: CellDiff;
  /** The map the request sent, which the server has if the request was saved. */
  readonly map: GridMap;
}

/**
 * Tracks the saved version and merges unsaved local changes with remote maps. Local changes are,
 * from oldest: batches whose requests may have been saved, the batch a request in flight carries,
 * and the `pending` changes made since. The caller sends the request from `startSave()` and
 * reports the result.
 */
export class GridMapSync {
  private version: string;
  private local: GridMap;
  private shown: GridMap;
  /** Changes made since the request in flight was sent, or all unsaved ones without one. */
  private pending: CellDiff = emptyDiff;
  /** Oldest first. Each request also sends the batches before it. */
  private unconfirmed: readonly UnconfirmedBatch[] = [];
  private phase: Phase = { kind: 'idle' };
  private overwrittenCells = 0;

  constructor(saved: Saved) {
    this.version = saved.version;
    this.local = saved.map;
    this.shown = saved.map;
  }

  /** The map with every local change, which changes identity only when remote edits merge in. */
  get shownMap(): GridMap {
    return this.shown;
  }

  /** Cells where a local change replaced a different remote edit, since the last reset. */
  get overwritten(): number {
    return this.overwrittenCells;
  }

  get hasUnsaved(): boolean {
    return this.pending.size > 0 || this.unconfirmed.length > 0 || this.phase.kind === 'saving';
  }

  get savedVersion(): string {
    return this.version;
  }

  apply(command: Command): void {
    this.pending = addChanges(this.pending, command.changes);
    this.local = applyCommand(this.local, command);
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
    const rebased = rebase(remote.map, this.unsavedSince(remote.map));
    this.unconfirmed = [];
    this.version = remote.version;
    this.pending = rebased.diff;
    this.local = rebased.map;
    this.shown = rebased.map;
    this.overwrittenCells += rebased.overwritten;
  }

  resetOverwritten(): void {
    this.overwrittenCells = 0;
  }

  /** Returns `null` while another save is in flight or nothing needs saving. */
  startSave(): SaveRequest | null {
    if (this.phase.kind === 'saving') return null;
    if (this.pending.size === 0 && this.unconfirmed.length === 0) return null;
    this.phase = { kind: 'saving', batch: this.pending, map: this.local, deferred: null };
    this.pending = emptyDiff;
    return { expectedVersion: this.version, map: this.local };
  }

  saveSucceeded(version: string): void {
    const phase = this.endSave();
    if (phase == null) return;
    this.unconfirmed = [];
    this.version = version;
    if (phase.deferred != null) this.receive(phase.deferred);
  }

  /**
   * Reports a request that may have been saved, such as one whose response was lost. Its batch is
   * dropped if a remote map later matches what it sent.
   */
  saveUnknown(): void {
    const phase = this.endSave();
    if (phase == null) return;
    this.unconfirmed = [...this.unconfirmed, { batch: phase.batch, map: phase.map }];
    if (phase.deferred != null) this.receive(phase.deferred);
  }

  /** Reports a request that was not saved. `latest` is the current map, if known. */
  saveFailed(latest: Saved | null = null): void {
    const phase = this.endSave();
    if (phase == null) return;
    this.pending = composeDiffs(phase.batch, this.pending);
    const { deferred } = phase;
    if (latest != null && (deferred == null || isNewerVersion(latest.version, deferred.version))) {
      this.receive(latest);
    } else if (deferred != null) {
      this.receive(deferred);
    }
  }

  /**
   * The changes the remote map lacks. A remote map that matches what a request sent has every
   * batch up to that one; otherwise none of the unconfirmed batches is known to be saved.
   */
  private unsavedSince(remote: GridMap): CellDiff {
    let unsaved = this.pending;
    for (let index = this.unconfirmed.length - 1; index >= 0; index--) {
      const { batch, map } = this.unconfirmed[index]!;
      if (gridMapEquals(map, remote)) break;
      unsaved = composeDiffs(batch, unsaved);
    }
    return unsaved;
  }

  private endSave() {
    const phase = this.phase;
    this.phase = { kind: 'idle' };
    return phase.kind === 'saving' ? phase : null;
  }
}
