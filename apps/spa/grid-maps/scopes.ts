import type { ApiError, SpaceScope, SpaceScopes } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type ScopedMutator, type SWRResponse } from 'swr';

export const spaceScopesKey = (spaceId: string) => ['/spaces/scopes', spaceId] as const;

export const useSpaceScopes = (spaceId: string): SWRResponse<SpaceScopes, ApiError> =>
  useSWR(spaceScopesKey(spaceId), ([path, id]) => get(path, { id }).then(unwrap));

export const findSharedScope = ({ purposes }: SpaceScopes): SpaceScope | null =>
  purposes.find(({ purpose }) => purpose === 'shared') ?? null;

/** Someone else may create the shared Scope; clients only learn of it from its Entries. */
export const refreshUntilSharedScopeKnown = (mutate: ScopedMutator, spaceId: string) =>
  mutate(spaceScopesKey(spaceId), (scopes: SpaceScopes | undefined) => scopes, {
    revalidate: (scopes: SpaceScopes | undefined) =>
      scopes != null && findSharedScope(scopes) == null,
  });
