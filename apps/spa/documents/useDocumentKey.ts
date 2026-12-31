import { useCurrentUserId } from '@boluo/hooks/useQueryCurrentUser';
import type { DocumentRef } from './transport';
import { documentKeyOf } from './UserDocumentSessions';

export const useDocumentKey = ({ spaceId, documentId }: DocumentRef): string | null => {
  const user = useCurrentUserId();
  return user === undefined ? null : documentKeyOf({ user, spaceId, documentId });
};
