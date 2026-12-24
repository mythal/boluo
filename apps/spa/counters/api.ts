import type { CounterCommitResult, EntryMaybeCounter, PreparedCounterBatch } from './types';
import { get, post } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import type { ApplyEntryBatch, Message } from '@boluo/api';
import { mergeCounterEntries } from './operations';

export const loadCounters = async (spaceId: string, scopeId: string) => {
  const [entries, counters] = await Promise.all([
    get('/entries/by_scope', { spaceId, scopeId }).then(unwrap),
    get('/entries/by_component', { spaceId, scopeId, componentType: 'core/counter' }).then(unwrap),
  ]);
  return mergeCounterEntries(entries, counters);
};

export const commitCounterBatch = async (batch: ApplyEntryBatch): Promise<CounterCommitResult> => {
  try {
    const result = await post('/entries/batch', null, batch);
    if (result.isOk) return 'Applied';
    return result.err.code === 'CONFLICT' ? 'Conflict' : 'WriteFailed';
  } catch {
    return 'WriteFailed';
  }
};

/** Applies the changes of a sent message, retrying once with fresh entries after a conflict. */
export const commitCounterMessage = async (
  { spaceId, scopeId, resolve }: PreparedCounterBatch,
  { id: messageId, seed }: Pick<Message, 'id' | 'seed'>,
  {
    commit,
    reload,
  }: {
    commit: (batch: ApplyEntryBatch) => Promise<CounterCommitResult>;
    reload: (spaceId: string, scopeId: string) => Promise<EntryMaybeCounter[]>;
  },
): Promise<CounterCommitResult> => {
  const attempt = async (entries?: readonly EntryMaybeCounter[]): Promise<CounterCommitResult> => {
    const operations = resolve(seed, entries);
    return operations == null
      ? 'WriteFailed'
      : await commit({ spaceId, scopeId, messageId, operations });
  };
  const result = await attempt();
  if (result !== 'Conflict') return result;
  try {
    return await attempt(await reload(spaceId, scopeId));
  } catch {
    return 'WriteFailed';
  }
};
