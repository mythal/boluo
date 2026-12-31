import { useCurrentUserId } from '@boluo/hooks/useQueryCurrentUser';
import type { ApiError, DocumentVersion } from '@boluo/api';
import { get } from '@boluo/api-browser';
import type { DocumentSnapshot } from '@boluo/document-sync';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRResponse } from 'swr';
import { PERMANENT_QUERY_CONFIG } from '../components/pane/queryConfig';
import { type DocumentRef, readSnapshot } from './transport';

export const documentVersionsKey = (
  { spaceId, documentId }: DocumentRef,
  userId: string | null | undefined,
) => (userId == null ? null : (['/documents/versions', spaceId, documentId, userId] as const));

/** The newest one comes first. */
export const useDocumentVersions = (ref: DocumentRef): SWRResponse<DocumentVersion[], ApiError> =>
  useSWR(documentVersionsKey(ref, useCurrentUserId()), ([path, spaceId, documentId]) =>
    get(path, { spaceId, documentId }).then(unwrap),
  );

/** Caches only what `read` makes of the snapshot, which must depend on nothing else. */
export const useDocumentVersion = <T>(
  { spaceId, documentId }: DocumentRef,
  seq: number,
  read: (snapshot: DocumentSnapshot) => T,
): SWRResponse<T, ApiError> => {
  const userId = useCurrentUserId();
  return useSWR(
    userId == null ? null : (['/documents/version', spaceId, documentId, seq, userId] as const),
    async ([path]) =>
      read(readSnapshot(await get(path, { spaceId, documentId, seq }).then(unwrap))),
    PERMANENT_QUERY_CONFIG,
  );
};
