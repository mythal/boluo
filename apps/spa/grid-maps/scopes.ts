import type { ApiError, SpaceScope, SpaceScopes } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type Cache, type ScopedMutator, type SWRResponse, unstable_serialize } from 'swr';

export const spaceScopesKey = (spaceId: string) => ['/spaces/scopes', spaceId] as const;

export const useSpaceScopes = (spaceId: string): SWRResponse<SpaceScopes, ApiError> =>
  useSWR(spaceScopesKey(spaceId), ([path, id]) => get(path, { id }).then(unwrap));

export const findSharedScope = ({ purposes }: SpaceScopes): SpaceScope | null =>
  purposes.find(({ purpose }) => purpose === 'shared') ?? null;

/**
 * Someone else may create the shared Scope; clients only learn of it from its Entries. Reads the
 * cache first: a mutation, even one that keeps the value, makes SWR discard a fetch in flight.
 */
export const refreshUntilSharedScopeKnown = async (
  cache: Cache<unknown>,
  mutate: ScopedMutator,
  spaceId: string,
): Promise<void> => {
  const key = spaceScopesKey(spaceId);
  const state = cache.get(unstable_serialize(key));
  const scopes = state?.data as SpaceScopes | undefined;
  if (scopes == null || findSharedScope(scopes) != null) return;
  await mutate(key);
};
