import { type Command, applyCommand } from './command';
import { type GridMap } from './model';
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
      /** How many pending commands the request includes. */
      readonly covers: number;
      /** The newest remote map received during the save, merged once it ends. */
      readonly deferred: Saved | null;
    };

/**
 * Tracks the saved version and merges unsaved local commands with remote maps.
 * The caller sends the request from `startSave()` and reports the result.
 */
export class GridMapSync {
  private version: string;
  private local: GridMap;
  private shown: GridMap;
  private pending: Command[] = [];
  private phase: Phase = { kind: 'idle' };
  private overwrittenCells = 0;

  constructor(saved: Saved) {
    this.version = saved.version;
    this.local = saved.map;
    this.shown = saved.map;
  }

  /** The map with every local command, which changes identity only when remote edits merge in. */
  get shownMap(): GridMap {
    return this.shown;
  }

  /** Cells where a local command replaced a different remote edit, since the last reset. */
  get overwritten(): number {
    return this.overwrittenCells;
  }

  get hasUnsaved(): boolean {
    return this.pending.length > 0;
  }

  get savedVersion(): string {
    return this.version;
  }

  apply(command: Command): void {
    this.pending.push(command);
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
    const rebased = rebase(remote.map, this.pending);
    this.version = remote.version;
    this.pending = [...rebased.commands];
    this.local = rebased.map;
    this.shown = rebased.map;
    this.overwrittenCells += rebased.overwritten;
  }

  resetOverwritten(): void {
    this.overwrittenCells = 0;
  }

  /** Returns `null` while another save is in flight or nothing needs saving. */
  startSave(): SaveRequest | null {
    if (this.phase.kind === 'saving' || this.pending.length === 0) return null;
    this.phase = { kind: 'saving', covers: this.pending.length, deferred: null };
    return { expectedVersion: this.version, map: this.local };
  }

  saveSucceeded(version: string): void {
    const phase = this.endSave();
    if (phase == null) return;
    this.pending = this.pending.slice(phase.covers);
    this.version = version;
    if (phase.deferred != null) this.receive(phase.deferred);
  }

  saveFailed(latest: Saved | null = null): void {
    const phase = this.endSave();
    if (phase == null) return;
    const { deferred } = phase;
    if (latest != null && (deferred == null || isNewerVersion(latest.version, deferred.version))) {
      this.receive(latest);
    } else if (deferred != null) {
      this.receive(deferred);
    }
  }

  private endSave() {
    const phase = this.phase;
    this.phase = { kind: 'idle' };
    return phase.kind === 'saving' ? phase : null;
  }
}
