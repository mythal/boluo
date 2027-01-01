import type { ApiError, DocumentPreview } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';
import { useCurrentUserId } from './useQueryCurrentUser';

/**
 * Fetches once per `contentModified`. `useQueryDocumentPreview` instead downloads the document
 * again after each edit by anyone, which is too much for a list.
 */
export const useQueryDocumentThumbnail = (
  spaceId: string,
  documentId: string,
  contentModified: string,
  enabled = true,
  config?: SWRConfiguration<DocumentPreview, ApiError>,
): SWRResponse<DocumentPreview, ApiError> => {
  const userId = useCurrentUserId();
  const key =
    !enabled || userId === undefined
      ? null
      : (['document-thumbnail', spaceId, documentId, userId, contentModified] as const);
  return useSWR<DocumentPreview, ApiError, typeof key>(
    key,
    () => get('/documents/preview', { spaceId, documentId }).then(unwrap),
    config,
  );
};
