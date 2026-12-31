import { useCurrentUserId } from '@boluo/hooks/useQueryCurrentUser';
import type {
  ApiError,
  CreateDocument,
  DocumentEdit,
  DocumentListItem,
  DocumentMetadata,
} from '@boluo/api';
import { post, put } from '@boluo/api-browser';
import { documentsKey } from '@boluo/hooks/useQueryDocuments';
import type { Result } from '@boluo/utils/result';
import { useCallback, useMemo } from 'react';
import { useSWRConfig } from 'swr';
import { mergeDocument } from './metadata';
import { documentVersionsKey } from './useDocumentVersions';

export const useDocumentMutations = ({
  spaceId,
  id: documentId,
}: Pick<DocumentMetadata, 'spaceId' | 'id'>) => {
  const { mutate } = useSWRConfig();
  const userId = useCurrentUserId();
  return useMemo(() => {
    const key = documentsKey(spaceId, userId);
    const receive = async (request: Promise<Result<DocumentMetadata, ApiError>>) => {
      const result = await request;
      if (result.isOk) {
        const updated = result.some;
        await mutate<DocumentListItem[]>(
          key,
          (documents) => documents && mergeDocument(documents, updated),
          { revalidate: false },
        );
        // Writing to the cache drops a refetch under way, which may know about more than this change.
        void mutate(key);
      } else if (result.err.code === 'CONFLICT') {
        await mutate(key);
      }
      return result;
    };
    return {
      nameVersion: async (name: string) => {
        const result = await post('/documents/name_version', null, { spaceId, documentId, name });
        // Even if someone else was faster, to show the name they gave.
        void mutate(documentVersionsKey({ spaceId, documentId }, userId));
        return result;
      },
      edit: (edit: DocumentEdit) =>
        receive(put('/documents/edit', null, { spaceId, documentId, edit })),
      setArchived: (archived: boolean) =>
        receive(
          post(archived ? '/documents/archive' : '/documents/restore', null, {
            spaceId,
            documentId,
          }),
        ),
    };
  }, [documentId, mutate, spaceId, userId]);
};

export type DocumentMutations = ReturnType<typeof useDocumentMutations>;

export const useCreateDocument = (spaceId: string) => {
  const { mutate } = useSWRConfig();
  const userId = useCurrentUserId();
  return useCallback(
    async (
      document: Omit<CreateDocument, 'spaceId'>,
      summary: DocumentListItem['summary'],
    ): Promise<Result<DocumentMetadata, ApiError>> => {
      const result = await post('/documents/create', null, { spaceId, ...document });
      if (result.isErr) return result;
      const created = result.some;
      const key = documentsKey(spaceId, userId);
      await mutate<DocumentListItem[]>(
        key,
        (documents = []) => [
          { ...created, contentModified: created.created, summary },
          ...documents.filter(({ id }) => id !== created.id),
        ],
        { revalidate: false },
      );
      void mutate(key);
      return result;
    },
    [mutate, spaceId, userId],
  );
};
