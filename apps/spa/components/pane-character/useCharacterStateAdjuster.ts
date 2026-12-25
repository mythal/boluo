import type { Character, EntryComponentMatch } from '@boluo/api';
import { get, post } from '@boluo/api-browser';
import { entryQueryKeys, matchesEntryQueries } from '@boluo/hooks/entryQueryKeys';
import { explainError } from '@boluo/locale/errors';
import type { CounterStateValueMeta } from '@boluo/ui/states/CounterStateRow';
import { unwrap } from '@boluo/utils/result';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import type { CounterIntentOp } from '../../counters/intent';
import { refreshEntries } from '../../entries/cache';
import {
  deriveOptimisticEntries,
  enqueueCounterIntent,
  type InFlightCounterBatch,
  materializeBatchAgainstServer,
  type QueuedCounterBatch,
  sealAllQueuedBatches,
} from './counter-adjuster-queue';
import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import { withStateChangeLog } from './state-change-log';
import { buildCounterBatchOperations, COUNTER_LOG_DEBOUNCE_MS } from './state-mutations';

interface QueueState {
  inFlight: InFlightCounterBatch | null;
  queued: QueuedCounterBatch[];
}

const EMPTY_QUEUE: QueueState = { inFlight: null, queued: [] };
const SAVED_INDICATOR_MS = 1200;

interface Options {
  spaceId: string;
  character: Character;
  entries: EntryComponentMatch[] | undefined;
  logChannelId: string | null;
}

export const useCharacterStateAdjuster = ({
  spaceId,
  character,
  entries,
  logChannelId,
}: Options) => {
  const intl = useIntl();
  const { mutate } = useSWRConfig();
  const [queueSnapshot, setQueueSnapshot] = useState<QueueState>(EMPTY_QUEUE);
  const [pendingBatchExpiresAt, setPendingBatchExpiresAt] = useState<number | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queueRef = useRef<QueueState>(EMPTY_QUEUE);
  const timerRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);
  const needsServerSyncRef = useRef(false);
  const latestServerEntriesRef = useRef<EntryComponentMatch[] | undefined>(entries);
  const logChannelIdRef = useRef(logChannelId);
  const characterRef = useRef(character);

  useEffect(() => {
    latestServerEntriesRef.current = entries;
  }, [entries]);
  useEffect(() => {
    characterRef.current = character;
  }, [character]);

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearSavedTimer = useCallback(() => {
    if (savedTimerRef.current != null) {
      window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = null;
    }
  }, []);

  const showSavedIndicator = useCallback(() => {
    clearSavedTimer();
    setJustSaved(true);
    savedTimerRef.current = window.setTimeout(() => {
      savedTimerRef.current = null;
      setJustSaved(false);
    }, SAVED_INDICATOR_MS);
  }, [clearSavedTimer]);

  const commitQueue = useCallback((next: QueueState) => {
    queueRef.current = next;
    setQueueSnapshot(next);
  }, []);

  const failQueue = useCallback(
    (cause: unknown) => {
      clearTimer();
      clearSavedTimer();
      setJustSaved(false);
      commitQueue(EMPTY_QUEUE);
      setPendingBatchExpiresAt(null);
      setError(explainError(intl, cause));
    },
    [clearSavedTimer, clearTimer, commitQueue, intl],
  );

  const fetchCounters = useCallback(
    async (scopeId: string): Promise<EntryComponentMatch[]> => {
      const freshEntries = await get('/entries/by_component', {
        spaceId,
        scopeId,
        componentType: COUNTER_COMPONENT_TYPE,
      }).then(unwrap);
      latestServerEntriesRef.current = freshEntries;
      needsServerSyncRef.current = false;
      return freshEntries;
    },
    [spaceId],
  );

  const drainSealedBatches = useCallback(async (): Promise<boolean> => {
    if (inFlightPromiseRef.current != null) {
      return inFlightPromiseRef.current;
    }
    const run = (async (): Promise<boolean> => {
      let ok = true;
      while (queueRef.current.queued[0]?.sealed === true) {
        const batch = queueRef.current.queued[0];
        const currentCharacter = characterRef.current;
        const { scopeId } = currentCharacter;
        const queryKey = entryQueryKeys.byComponent(spaceId, scopeId, COUNTER_COMPONENT_TYPE);

        // Pre-flight sync only if a prior post-write refresh failed or server data is absent.
        let serverEntries = latestServerEntriesRef.current;
        if (needsServerSyncRef.current || serverEntries == null) {
          try {
            serverEntries = await fetchCounters(scopeId);
            await mutate(queryKey, serverEntries, { revalidate: false });
          } catch (cause) {
            ok = false;
            failQueue(cause);
            break;
          }
        }

        const { items, baseVersions } = materializeBatchAgainstServer(batch, serverEntries);
        const remaining = queueRef.current.queued.slice(1);
        if (items.length === 0) {
          commitQueue({ inFlight: null, queued: remaining });
          continue;
        }
        commitQueue({ inFlight: { ops: batch.ops, baseVersions }, queued: remaining });

        try {
          await withStateChangeLog(
            batch.channelId == null
              ? null
              : {
                  spaceId,
                  channelId: batch.channelId,
                  character: currentCharacter,
                  items,
                },
            (messageId) =>
              post('/entries/batch', null, {
                spaceId,
                scopeId,
                messageId,
                operations: buildCounterBatchOperations(items),
              }).then(unwrap),
          );
        } catch (cause) {
          ok = false;
          failQueue(cause);
          needsServerSyncRef.current = true;
          await refreshEntries(mutate, spaceId, scopeId);
          // Batches sealed during the refresh have no other writer.
          continue;
        }

        // The write already succeeded, so a failed refresh must not clear queued clicks.
        setError(null);
        try {
          const freshEntries = await fetchCounters(scopeId);
          queueRef.current = { inFlight: null, queued: queueRef.current.queued };
          // Publish fresh data before dropping the overlay, or the old value flashes.
          await mutate(queryKey, freshEntries, { revalidate: false });
          setQueueSnapshot(queueRef.current);
          void mutate(matchesEntryQueries(spaceId, scopeId));
        } catch {
          needsServerSyncRef.current = true;
          commitQueue({ inFlight: null, queued: queueRef.current.queued });
          void refreshEntries(mutate, spaceId, scopeId);
        }
        if (queueRef.current.queued.length === 0) {
          showSavedIndicator();
        }
      }
      return ok;
    })().finally(() => {
      // Not a `finally` block inside: a run that never awaits would clear the ref before it is set.
      inFlightPromiseRef.current = null;
    });
    inFlightPromiseRef.current = run;
    return run;
  }, [commitQueue, failQueue, fetchCounters, mutate, showSavedIndicator, spaceId]);

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimer();
    commitQueue({
      ...queueRef.current,
      queued: sealAllQueuedBatches(queueRef.current.queued),
    });
    setPendingBatchExpiresAt(null);
    // A drain already in progress picks up the batches sealed above.
    return drainSealedBatches();
  }, [clearTimer, commitQueue, drainSealedBatches]);

  useEffect(() => {
    if (logChannelIdRef.current !== logChannelId) {
      logChannelIdRef.current = logChannelId;
      if (queueRef.current.queued.length > 0) {
        void flush();
      }
    }
  }, [flush, logChannelId]);

  const drainSealedBatchesRef = useRef(drainSealedBatches);
  useEffect(() => {
    drainSealedBatchesRef.current = drainSealedBatches;
  }, [drainSealedBatches]);

  useEffect(() => {
    const queue = queueRef;
    return () => {
      clearTimer();
      clearSavedTimer();
      if (queue.current.queued.length > 0) {
        queue.current = {
          ...queue.current,
          queued: sealAllQueuedBatches(queue.current.queued),
        };
        void drainSealedBatchesRef.current();
      }
    };
  }, [clearSavedTimer, clearTimer]);

  const adjustValue = useCallback(
    (entryId: string, nextValue: number, meta?: CounterStateValueMeta) => {
      setError(null);
      clearSavedTimer();
      setJustSaved(false);
      const incoming: CounterIntentOp = meta?.isDelta
        ? { mode: 'adjust', delta: meta.delta }
        : { mode: 'set', value: nextValue };

      const nextQueued = enqueueCounterIntent({
        queued: queueRef.current.queued,
        serverEntries: latestServerEntriesRef.current,
        inFlight: queueRef.current.inFlight,
        entryId,
        incoming,
        channelId: logChannelIdRef.current,
      });

      commitQueue({ ...queueRef.current, queued: nextQueued });

      const hasUnsealed = nextQueued[nextQueued.length - 1]?.sealed === false;
      clearTimer();
      if (hasUnsealed) {
        setPendingBatchExpiresAt(Date.now() + COUNTER_LOG_DEBOUNCE_MS);
        timerRef.current = window.setTimeout(() => {
          void flush();
        }, COUNTER_LOG_DEBOUNCE_MS);
      } else {
        setPendingBatchExpiresAt(null);
      }

      void drainSealedBatches();
    },
    [clearSavedTimer, clearTimer, commitQueue, drainSealedBatches, flush],
  );

  const displayEntries = useMemo(
    () => deriveOptimisticEntries(entries, queueSnapshot.inFlight, queueSnapshot.queued),
    [entries, queueSnapshot],
  );

  const pendingEntryIds = useMemo(() => {
    const ids = new Set<string>();
    if (queueSnapshot.inFlight != null) {
      for (const id of queueSnapshot.inFlight.ops.keys()) {
        ids.add(id);
      }
    }
    for (const batch of queueSnapshot.queued) {
      for (const id of batch.ops.keys()) {
        ids.add(id);
      }
    }
    return ids;
  }, [queueSnapshot]);

  return {
    displayEntries,
    adjustValue,
    flush,
    pendingEntryIds,
    pendingBatchExpiresAt,
    justSaved,
    error,
  };
};
