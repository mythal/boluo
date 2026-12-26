import { unstable_serialize, type Cache, type ScopedMutator } from 'swr';
import {
  entryQueryKeys,
  matchesEntryComponentQueries,
  matchesEntryQueries,
} from '@boluo/hooks/entryQueryKeys';
import { NAMED_COMPONENT_TYPES } from './scope-entries';

const isKeyValidating = (cache: Cache<unknown>, key: readonly string[]): boolean => {
  const state = cache.get(unstable_serialize(key));
  return (
    state != null &&
    typeof state === 'object' &&
    'isValidating' in state &&
    state.isValidating === true
  );
};

export const areScopeEntriesValidating = (
  cache: Cache<unknown>,
  spaceId: string,
  scopeId: string,
): boolean =>
  isKeyValidating(cache, entryQueryKeys.byScope(spaceId, scopeId)) ||
  NAMED_COMPONENT_TYPES.some((type) =>
    isKeyValidating(cache, entryQueryKeys.byComponent(spaceId, scopeId, type)),
  );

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
