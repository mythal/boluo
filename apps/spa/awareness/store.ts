import type { JsonValue, UpdateBody } from '@boluo/api';
import { type Atom, type Setter, atom } from 'jotai';
import { atomFamily } from 'jotai-family';

export const AWARENESS_TTL_MS = 30_000;
const SWEEP_INTERVAL_MS = 5_000;

export type AwarenessBody = Extract<UpdateBody, { type: 'AWARENESS' | 'AWARENESS_GONE' }>;

export interface AwarenessEntry {
  readonly connectionId: string;
  readonly sender: string;
  readonly key: string;
  readonly state: JsonValue;
  /** Timestamp when this state value was first received (preserved across identical heartbeats). */
  readonly updatedAt: number;
}

interface Held extends AwarenessEntry {
  readonly serialized: string;
  expiresAt: number;
}

interface AwarenessRuntime {
  readonly targets: Map<string, Map<string, Held>>;
  sweepTimer: ReturnType<typeof setInterval> | null;
}

const EMPTY: readonly AwarenessEntry[] = [];

const holdKey = (connectionId: string, key: string) => `${connectionId}\n${key}`;

const targetEntriesPrimitiveFamily = atomFamily((_target: string) =>
  atom<readonly AwarenessEntry[]>(EMPTY),
);

export const awarenessTargetAtomFamily: (target: string) => Atom<readonly AwarenessEntry[]> =
  targetEntriesPrimitiveFamily;

const runtimeAtom = atom<AwarenessRuntime>(() => ({
  targets: new Map(),
  sweepTimer: null,
}));

const stopSweepIfEmpty = (runtime: AwarenessRuntime): void => {
  if (runtime.targets.size === 0 && runtime.sweepTimer != null) {
    clearInterval(runtime.sweepTimer);
    runtime.sweepTimer = null;
  }
};

const commitTargets = (
  runtime: AwarenessRuntime,
  changedTargets: ReadonlySet<string>,
  set: Setter,
): void => {
  for (const target of changedTargets) {
    const held = runtime.targets.get(target);
    if (held == null || held.size === 0) {
      runtime.targets.delete(target);
      set(targetEntriesPrimitiveFamily(target), EMPTY);
    } else {
      const snapshot: AwarenessEntry[] = [];
      for (const { connectionId, sender, key, state, updatedAt } of held.values()) {
        snapshot.push({ connectionId, sender, key, state, updatedAt });
      }
      set(targetEntriesPrimitiveFamily(target), snapshot);
    }
  }
  stopSweepIfEmpty(runtime);
};

/** Removes held entries matching `predicate` across all targets; returns the targets that changed. */
const removeWhere = (
  runtime: AwarenessRuntime,
  predicate: (item: Held) => boolean,
): Set<string> => {
  const changedTargets = new Set<string>();
  for (const [target, held] of runtime.targets) {
    for (const [id, item] of held) {
      if (predicate(item) && held.delete(id)) changedTargets.add(target);
    }
  }
  return changedTargets;
};

const sweepAwarenessAtom = atom(null, (get, set) => {
  const runtime = get(runtimeAtom);
  const now = Date.now();
  commitTargets(
    runtime,
    removeWhere(runtime, (item) => item.expiresAt <= now),
    set,
  );
});

export const receiveAwarenessAtom = atom(null, (get, set, body: AwarenessBody) => {
  const runtime = get(runtimeAtom);
  if (body.type === 'AWARENESS_GONE') {
    const { connectionId } = body;
    commitTargets(
      runtime,
      removeWhere(runtime, (item) => item.connectionId === connectionId),
      set,
    );
    return;
  }

  const { target, connectionId, sender, key, state } = body;
  const id = holdKey(connectionId, key);
  let held = runtime.targets.get(target);
  if (state == null) {
    if (held?.delete(id)) {
      commitTargets(runtime, new Set([target]), set);
    }
    return;
  }

  const now = Date.now();
  const expiresAt = now + AWARENESS_TTL_MS;
  const serialized = JSON.stringify(state);
  const prev = held?.get(id);

  runtime.sweepTimer ??= setInterval(() => {
    set(sweepAwarenessAtom);
  }, SWEEP_INTERVAL_MS);

  // Heartbeat with identical payload only extends TTL without churning atom snapshots.
  if (prev != null && prev.sender === sender && prev.serialized === serialized) {
    prev.expiresAt = expiresAt;
    return;
  }

  if (held == null) {
    held = new Map();
    runtime.targets.set(target, held);
  }
  held.set(id, {
    connectionId,
    sender,
    key,
    state,
    serialized,
    updatedAt: now,
    expiresAt,
  });
  commitTargets(runtime, new Set([target]), set);
});

export const clearAwarenessAtom = atom(null, (get, set) => {
  const runtime = get(runtimeAtom);
  const changedTargets = new Set(runtime.targets.keys());
  runtime.targets.clear();
  commitTargets(runtime, changedTargets, set);
});
