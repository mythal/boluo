import type { ApiError, EntryComponentMatch } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';
import { entryQueryKeys } from './entryQueryKeys';

export const useQueryEntriesByComponent = (
  spaceId: string | null | undefined,
  scopeId: string | null | undefined,
  componentType: string,
  config?: SWRConfiguration<EntryComponentMatch[], ApiError>,
): SWRResponse<EntryComponentMatch[], ApiError> => {
  const key =
    spaceId && scopeId ? entryQueryKeys.byComponent(spaceId, scopeId, componentType) : null;
  return useSWR<EntryComponentMatch[], ApiError, typeof key>(
    key,
    ([, currentSpaceId, currentScopeId, currentComponentType]) =>
      get('/entries/by_component', {
        spaceId: currentSpaceId,
        scopeId: currentScopeId,
        componentType: currentComponentType,
      }).then(unwrap),
    config,
  );
};
