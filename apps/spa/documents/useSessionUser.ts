import { useCurrentUserId } from '@boluo/hooks/useQueryCurrentUser';
import { useLayoutEffect } from 'react';
import { setSessionUser } from './session-host';

export const useDocumentSessionUser = (): void => {
  const user = useCurrentUserId();
  // Panes open their sessions in effects that run before those of the app around them.
  useLayoutEffect(() => setSessionUser(user), [user]);
};
