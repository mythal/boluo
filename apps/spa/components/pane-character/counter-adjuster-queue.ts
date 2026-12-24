import type { EntryComponentMatch } from '@boluo/api';
import { readCounterPayload } from '@boluo/components/counter';
import {
  applyCounterIntentOp,
  type CounterIntentOp,
  foldCounterIntentOp,
} from '../../counters/intent';
import { buildCounterPayload, type PendingCounterAdjustment } from './state-mutations';

export interface QueuedCounterBatch {
  channelId: string | null;
  sealed: boolean;
  ops: Map<string, CounterIntentOp>;
}

export interface InFlightCounterBatch {
  ops: ReadonlyMap<string, CounterIntentOp>;
  baseVersions: ReadonlyMap<string, string>;
}

const computeDerivedEntryValue = (
  entry: EntryComponentMatch,
  baseValue: number,
  inFlight: InFlightCounterBatch | null,
  batches: readonly QueuedCounterBatch[],
): { value: number; changed: boolean } => {
  let value = baseValue;
  let changed = false;

  if (inFlight != null && entry.component != null) {
    const op = inFlight.ops.get(entry.id);
    const baseVersion = inFlight.baseVersions.get(entry.id);
    if (op != null && entry.component.version === baseVersion) {
      value = applyCounterIntentOp(value, op);
      changed = true;
    }
  }

  for (const batch of batches) {
    const op = batch.ops.get(entry.id);
    if (op != null) {
      value = applyCounterIntentOp(value, op);
      changed = true;
    }
  }

  return { value, changed };
};

export const deriveOptimisticEntries = (
  serverEntries: readonly EntryComponentMatch[] | undefined,
  inFlight: InFlightCounterBatch | null,
  queued: readonly QueuedCounterBatch[],
): EntryComponentMatch[] | undefined => {
  if (serverEntries == null) return undefined;
  if (inFlight == null && queued.length === 0) {
    return serverEntries as EntryComponentMatch[];
  }

  return serverEntries.map((entry) => {
    const counter = readCounterPayload(entry.component);
    if (counter == null || entry.component == null) return entry;
    const { value, changed } = computeDerivedEntryValue(entry, counter.value, inFlight, queued);
    if (!changed || value === counter.value) return entry;
    return {
      ...entry,
      component: {
        ...entry.component,
        ...buildCounterPayload({
          value,
          min: counter.min,
          max: counter.max,
        }),
      },
    };
  });
};

export const sealAllQueuedBatches = (
  queued: readonly QueuedCounterBatch[],
): QueuedCounterBatch[] => {
  if (queued.every((batch) => batch.sealed)) {
    return [...queued];
  }
  return queued.map((batch) => (batch.sealed ? batch : { ...batch, sealed: true }));
};

export const enqueueCounterIntent = ({
  queued,
  serverEntries,
  inFlight,
  entryId,
  incoming,
  channelId,
}: {
  queued: readonly QueuedCounterBatch[];
  serverEntries: readonly EntryComponentMatch[] | undefined;
  inFlight: InFlightCounterBatch | null;
  entryId: string;
  incoming: CounterIntentOp;
  channelId: string | null;
}): QueuedCounterBatch[] => {
  const nextQueued: QueuedCounterBatch[] = queued.map((batch) => ({
    ...batch,
    ops: new Map(batch.ops),
  }));

  let targetBatch = nextQueued[nextQueued.length - 1];
  if (targetBatch != null && targetBatch.channelId !== channelId) {
    targetBatch.sealed = true;
  }
  if (targetBatch == null || targetBatch.sealed) {
    targetBatch = { channelId, sealed: false, ops: new Map() };
    nextQueued.push(targetBatch);
  }
  const earlierBatches = nextQueued.slice(0, -1);

  const entry = serverEntries?.find((item) => item.id === entryId);
  const counter = readCounterPayload(entry?.component);
  const baseBeforeTargetBatch =
    entry != null && counter != null
      ? computeDerivedEntryValue(entry, counter.value, inFlight, earlierBatches).value
      : null;

  const folded = foldCounterIntentOp(targetBatch.ops.get(entryId), incoming);
  if (folded.mode === 'adjust' && folded.delta === 0) {
    targetBatch.ops.delete(entryId);
  } else if (
    folded.mode === 'set' &&
    baseBeforeTargetBatch != null &&
    folded.value === baseBeforeTargetBatch
  ) {
    targetBatch.ops.delete(entryId);
  } else {
    targetBatch.ops.set(entryId, folded);
  }

  if (targetBatch.ops.size === 0) {
    nextQueued.pop();
  }

  return nextQueued;
};

export const materializeBatchAgainstServer = (
  batch: QueuedCounterBatch,
  serverEntries: readonly EntryComponentMatch[],
): { items: PendingCounterAdjustment[]; baseVersions: Map<string, string> } => {
  const byId = new Map(serverEntries.map((entry) => [entry.id, entry]));
  const items: PendingCounterAdjustment[] = [];
  const baseVersions = new Map<string, string>();

  for (const [entryId, op] of batch.ops) {
    const entry = byId.get(entryId);
    const counter = readCounterPayload(entry?.component);
    if (entry == null || entry.component == null || counter == null) continue;
    const beforeValue = counter.value;
    const afterValue = applyCounterIntentOp(beforeValue, op);
    baseVersions.set(entryId, entry.component.version);
    if (afterValue !== beforeValue) {
      items.push({
        entryId: entry.id,
        key: entry.key,
        scopeId: entry.scopeId,
        expectedVersion: entry.component.version,
        beforeValue,
        afterValue,
        min: counter.min,
        max: counter.max,
      });
    }
  }

  return { items, baseVersions };
};
