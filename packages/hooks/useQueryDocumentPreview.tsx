import { useCurrentUserId } from './useQueryCurrentUser';
import type { ApiError, DocumentPreview } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';

export const useQueryDocumentPreview = (
  spaceId: string,
  documentId: string,
  enabled = true,
  config?: SWRConfiguration<DocumentPreview, ApiError>,
): SWRResponse<DocumentPreview, ApiError> => {
  const userId = useCurrentUserId();
  return useSWR(
    !enabled || userId === undefined
      ? null
      : (['/documents/preview', spaceId, documentId, userId] as const),
    ([path, space, document]) => get(path, { spaceId: space, documentId: document }).then(unwrap),
    config,
  );
};
