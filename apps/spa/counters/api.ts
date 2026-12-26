import type { ScopeEntry } from '../entries/scope-entries';
import type { CounterCommitResult, PreparedCounterBatch } from './types';
import { post } from '@boluo/api-browser';
import type { ApplyEntryBatch, Message } from '@boluo/api';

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
    reload: (spaceId: string, scopeId: string) => Promise<ScopeEntry[]>;
  },
): Promise<CounterCommitResult> => {
  const attempt = async (entries?: readonly ScopeEntry[]): Promise<CounterCommitResult> => {
    const operations = await resolve(seed, entries);
    if (operations == null) return 'WriteFailed';
    if (operations.length === 0) return 'Applied';
    return commit({ spaceId, scopeId, messageId, operations });
  };
  const result = await attempt();
  if (result !== 'Conflict') return result;
  try {
    return await attempt(await reload(spaceId, scopeId));
  } catch {
    return 'WriteFailed';
  }
};
