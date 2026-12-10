import type { JsonValue, UpdateBody } from '@boluo/api';

export const AWARENESS_TTL_MS = 30_000;
const SWEEP_INTERVAL_MS = 5_000;

export type AwarenessBody = Extract<UpdateBody, { type: 'AWARENESS' | 'AWARENESS_GONE' }>;

export interface AwarenessEntry {
  readonly connectionId: string;
  readonly sender: string;
  readonly key: string;
  readonly state: JsonValue;
}

interface Held extends AwarenessEntry {
  readonly expiresAt: number;
}

const EMPTY: readonly AwarenessEntry[] = [];

const holdKey = (connectionId: string, key: string) => `${connectionId}\n${key}`;

export class AwarenessStore {
  private readonly targets = new Map<string, Map<string, Held>>();
  private readonly snapshots = new Map<string, readonly AwarenessEntry[]>();
  private readonly listeners = new Map<string, Set<() => void>>();
  private sweepTimer: ReturnType<typeof setInterval> | null = null;

  receive(body: AwarenessBody): void {
    if (body.type === 'AWARENESS_GONE') {
      for (const [target, held] of this.targets) {
        let changed = false;
        for (const [id, item] of held) {
          if (item.connectionId === body.connectionId) changed = held.delete(id) || changed;
        }
        if (changed) this.changed(target);
      }
      return;
    }
    const { target, connectionId, sender, key, state } = body;
    const id = holdKey(connectionId, key);
    let held = this.targets.get(target);
    if (state == null) {
      if (held?.delete(id)) this.changed(target);
      return;
    }
    if (held == null) {
      held = new Map();
      this.targets.set(target, held);
    }
    held.set(id, { connectionId, sender, key, state, expiresAt: Date.now() + AWARENESS_TTL_MS });
    this.sweepTimer ??= setInterval(() => this.sweep(), SWEEP_INTERVAL_MS);
    this.changed(target);
  }

  private sweep(): void {
    const now = Date.now();
    for (const [target, held] of this.targets) {
      let changed = false;
      for (const [id, item] of held) {
        if (item.expiresAt <= now) changed = held.delete(id) || changed;
      }
      if (changed) this.changed(target);
    }
  }

  clear(): void {
    const targets = [...this.targets.keys()];
    this.targets.clear();
    for (const target of targets) this.changed(target);
  }

  snapshot(target: string): readonly AwarenessEntry[] {
    let snapshot = this.snapshots.get(target);
    if (snapshot == null) {
      const held = this.targets.get(target);
      snapshot =
        held == null || held.size === 0
          ? EMPTY
          : [...held.values()].map(({ connectionId, sender, key, state }) => ({
              connectionId,
              sender,
              key,
              state,
            }));
      this.snapshots.set(target, snapshot);
    }
    return snapshot;
  }

  subscribe(target: string, listener: () => void): () => void {
    let set = this.listeners.get(target);
    if (set == null) {
      set = new Set();
      this.listeners.set(target, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(target);
    };
  }

  private changed(target: string): void {
    if (this.targets.get(target)?.size === 0) this.targets.delete(target);
    if (this.targets.size === 0 && this.sweepTimer != null) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    this.snapshots.delete(target);
    for (const listener of this.listeners.get(target) ?? []) listener();
  }
}

export const awarenessStore = new AwarenessStore();
