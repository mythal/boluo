import { type Command } from './command';
import { type GridMap } from './model';
import { GridMapSync, type SaveRequest, type Saved, isNewerVersion } from './sync';

export type SaveOutcome =
  | { readonly kind: 'saved'; readonly version: string }
  /** `latest` is the current map on the server, or `null` if it could not be fetched. */
  | { readonly kind: 'conflict'; readonly latest: Saved | null }
  /** The request may have been saved, such as when the response was lost. Retried later. */
  | { readonly kind: 'unknown' }
  /** The request was not saved, and sending it again will not help. */
  | { readonly kind: 'rejected' }
  | { readonly kind: 'too-large' };

export type SaveMap = (request: SaveRequest) => Promise<SaveOutcome>;

export type AutosaveStatus = 'saved' | 'saving' | 'retrying' | 'stopped' | 'too-large';

export interface AutosaveSnapshot {
  readonly map: GridMap;
  readonly status: AutosaveStatus;
  readonly overwritten: number;
}

export interface AutosaveTiming {
  /** How long edits must pause before they are saved. */
  readonly saveDelay: number;
  readonly retryDelay: number;
}

const DEFAULT_TIMING: AutosaveTiming = { saveDelay: 1000, retryDelay: 5000 };

type Next = 'continue' | 'retry' | 'stopped' | 'too-large';

/** Why unsaved commands wait for something other than the save delay. */
type Blocked = 'retrying' | 'stopped' | 'too-large' | null;

/** Saves local commands once they pause, merges remote maps, and retries failures that may pass. */
export class GridMapAutosave {
  private readonly sync: GridMapSync;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private blocked: Blocked = null;
  private attached = false;
  private readonly listeners = new Set<() => void>();
  private snapshot: AutosaveSnapshot;

  constructor(
    saved: Saved,
    private readonly saveMap: SaveMap,
    private readonly timing: AutosaveTiming = DEFAULT_TIMING,
  ) {
    this.sync = new GridMapSync(saved);
    this.snapshot = this.takeSnapshot();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): AutosaveSnapshot => this.snapshot;

  apply(command: Command): void {
    this.sync.apply(command);
    this.blocked = null;
    this.schedule(this.timing.saveDelay);
    this.emit();
  }

  receive(saved: Saved): void {
    this.sync.receive(saved);
    this.emit();
  }

  dismissOverwritten(): void {
    this.sync.resetOverwritten();
    this.emit();
  }

  /**
   * Retries failures only while attached. Detaching saves what is left, and saving then goes on
   * only while each attempt makes progress.
   */
  attach(): () => void {
    this.attached = true;
    return () => {
      this.attached = false;
      void this.save();
    };
  }

  private schedule(delay: number): void {
    if (this.timer != null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.save();
    }, delay);
  }

  private async save(): Promise<void> {
    if (this.timer != null) clearTimeout(this.timer);
    this.timer = null;
    const request = this.sync.startSave();
    if (request == null) return;
    const next = await this.attempt(request);
    this.blocked = this.sync.hasUnsaved ? this.proceed(next) : null;
    this.emit();
  }

  private proceed(next: Next): Blocked {
    if (next === 'continue') {
      this.schedule(0);
      return null;
    }
    if (next === 'retry' && this.attached) {
      this.schedule(this.timing.retryDelay);
      return 'retrying';
    }
    return next === 'retry' ? 'stopped' : next;
  }

  private async attempt(request: SaveRequest): Promise<Next> {
    const outcome = await this.saveMap(request).catch((): SaveOutcome => ({ kind: 'unknown' }));
    switch (outcome.kind) {
      case 'saved':
        this.sync.saveSucceeded(outcome.version);
        return 'continue';
      case 'conflict':
        this.sync.saveFailed(outcome.latest);
        return isNewerVersion(this.sync.savedVersion, request.expectedVersion)
          ? 'continue'
          : 'retry';
      case 'unknown':
        this.sync.saveUnknown();
        return 'retry';
      case 'rejected':
        this.sync.saveFailed();
        return 'stopped';
      case 'too-large':
        this.sync.saveFailed();
        return 'too-large';
    }
  }

  private takeSnapshot(): AutosaveSnapshot {
    return {
      map: this.sync.shownMap,
      status: this.sync.hasUnsaved ? (this.blocked ?? 'saving') : 'saved',
      overwritten: this.sync.overwritten,
    };
  }

  private emit(): void {
    const next = this.takeSnapshot();
    const current = this.snapshot;
    if (
      next.map === current.map &&
      next.status === current.status &&
      next.overwritten === current.overwritten
    ) {
      return;
    }
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}
