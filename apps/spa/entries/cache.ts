import { unstable_serialize, type Cache, type ScopedMutator } from 'swr';
import {
  entryQueryKeys,
  matchesEntryComponentQueries,
  matchesEntryQueries,
} from '@boluo/hooks/entryQueryKeys';

const isKeyValidating = (cache: Cache<unknown>, key: readonly string[]): boolean => {
  const state = cache.get(unstable_serialize(key));
  return (
    state != null &&
    typeof state === 'object' &&
    'isValidating' in state &&
    state.isValidating === true
  );
};

export const areCounterQueriesValidating = (
  cache: Cache<unknown>,
  spaceId: string,
  scopeId: string,
): boolean =>
  isKeyValidating(cache, entryQueryKeys.byScope(spaceId, scopeId)) ||
  isKeyValidating(cache, entryQueryKeys.byComponent(spaceId, scopeId, 'core/counter'));

export const refreshEntries = async (
  mutate: ScopedMutator,
  spaceId: string,
  scopeId: string,
  entryId?: string,
): Promise<void> => {
  await Promise.all([
    mutate(entryQueryKeys.byScope(spaceId, scopeId)),
    mutate(matchesEntryComponentQueries(spaceId, scopeId)),
    mutate(matchesEntryQueries(spaceId, scopeId, entryId)),
  ]);
};
