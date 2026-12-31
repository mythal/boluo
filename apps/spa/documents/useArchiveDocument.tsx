import type { ApiError, DocumentMetadata } from '@boluo/api';
import type { DocumentContent, DocumentSession } from '@boluo/document-sync';
import { FormattedMessage } from 'react-intl';
import { useSetBanner } from '../hooks/useBanner';
import { useDocumentMutations } from './useDocumentMutations';

export type ArchiveOutcome =
  | { readonly kind: 'done' }
  | { readonly kind: 'already-reported' }
  | { readonly kind: 'failed'; readonly error: ApiError };

/** Archives only once everything is saved, since an archived document accepts no more edits. */
export const useArchiveDocument = (
  document: DocumentMetadata,
  session: DocumentSession<DocumentContent> | undefined,
) => {
  const { setArchived } = useDocumentMutations(document);
  const setBanner = useSetBanner();
  return async (archived: boolean): Promise<ArchiveOutcome> => {
    if (archived && session != null && !(await session.flush())) {
      setBanner({
        level: 'ERROR',
        content: (
          <FormattedMessage defaultMessage="Could not save recent changes. Try archiving again once saved." />
        ),
      });
      return { kind: 'already-reported' };
    }
    const result = await setArchived(archived);
    return result.isOk ? { kind: 'done' } : { kind: 'failed', error: result.err };
  };
};
