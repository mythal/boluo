import type { ApiError, DocumentListItem } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';
import { useCurrentUserId } from './useQueryCurrentUser';

export const documentsKey = (spaceId: string, userId: string | null | undefined) =>
  userId === undefined ? null : (['/documents/by_space', spaceId, userId] as const);

/** Everything the current user may view, including what is archived. */
export const useQueryDocuments = (
  spaceId: string | null | undefined,
  config?: SWRConfiguration<DocumentListItem[], ApiError>,
): SWRResponse<DocumentListItem[], ApiError> => {
  const userId = useCurrentUserId();
  const key = spaceId ? documentsKey(spaceId, userId) : null;
  return useSWR<DocumentListItem[], ApiError, typeof key>(
    key,
    ([path, id]) => get(path, { spaceId: id, includeArchived: true }).then(unwrap),
    config,
  );
};
