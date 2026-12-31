import { useLogout } from '@boluo/hooks/useLogout';
import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { documentSessionHost, endDocumentSessions } from '../documents/session-host';
import { paneWorkspaceAtom, routeAtom } from '../state/view.atoms';

export const useLogoutToRoot = (): (() => void) => {
  const intl = useIntl();
  const setRoute = useSetAtom(routeAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);

  const leave = useCallback(() => {
    endDocumentSessions();
    setRoute({ type: 'ROOT' });
    // Changing the route drops the panes, but the user may already be at the root.
    dispatch({ type: 'CLOSE_MATCHING', predicate: () => true });
  }, [dispatch, setRoute]);

  const logout = useLogout(leave);

  return useCallback(() => {
    void (async () => {
      const isSaved = (await documentSessionHost()?.saveAll()) ?? true;
      const question = intl.formatMessage({
        defaultMessage: 'You have unsaved note changes. Log out and discard them?',
      });
      if (!isSaved && !confirm(question)) return;
      logout();
    })();
  }, [intl, logout]);
};
