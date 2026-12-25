import type { ApiError, SpaceScope, SpaceScopes } from '@boluo/api';
import { get, post } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import { isCachedCharacterScope } from '../characters/cache';
import useSWR, {
  type Cache,
  type ScopedMutator,
  type SWRConfiguration,
  type SWRResponse,
  unstable_serialize,
} from 'swr';

export const spaceScopesKey = (spaceId: string) => ['/spaces/scopes', spaceId] as const;

export const useSpaceScopes = (
  spaceId: string | undefined,
  config?: SWRConfiguration<SpaceScopes, ApiError>,
): SWRResponse<SpaceScopes, ApiError> => {
  const key = spaceId === undefined ? null : spaceScopesKey(spaceId);
  return useSWR<SpaceScopes, ApiError, typeof key>(
    key,
    ([path, id]) => get(path, { id }).then(unwrap),
    config,
  );
};

export const ensureSharedScope = (spaceId: string) =>
  post('/spaces/ensure_scope', null, { spaceId, purpose: 'shared' });

export const findSharedScope = ({ purposes }: SpaceScopes): SpaceScope | null =>
  purposes.find(({ purpose }) => purpose === 'shared') ?? null;

const readCachedScopes = (cache: Cache<unknown>, spaceId: string): SpaceScopes | undefined =>
  cache.get(unstable_serialize(spaceScopesKey(spaceId)))?.data as SpaceScopes | undefined;

export const readCachedSharedScope = (
  cache: Cache<unknown>,
  spaceId: string,
): SpaceScope | null => {
  const scopes = readCachedScopes(cache, spaceId);
  return scopes == null ? null : findSharedScope(scopes);
};

/**
 * Looks for a new shared scope after an entry changed in a scope that is not known yet.
 * Reads the cache first: any mutation makes SWR discard a fetch in flight.
 */
export const refreshUntilSharedScopeKnown = async (
  cache: Cache<unknown>,
  mutate: ScopedMutator,
  spaceId: string,
  changedScopeId: string,
): Promise<void> => {
  const scopes = readCachedScopes(cache, spaceId);
  if (scopes == null || findSharedScope(scopes) != null) return;
  if (changedScopeId === scopes.main.id) return;
  if (isCachedCharacterScope(cache, spaceId, changedScopeId)) return;
  await mutate(spaceScopesKey(spaceId));
};
