import { useLogout } from '@boluo/hooks/useLogout';
import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { paneWorkspaceAtom, routeAtom } from '../state/view.atoms';

export const useLogoutToRoot = (): (() => void) => {
  const setRoute = useSetAtom(routeAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);

  const leave = useCallback(() => {
    setRoute({ type: 'ROOT' });
    // Changing the route drops the panes, but the user may already be at the root.
    dispatch({ type: 'CLOSE_MATCHING', predicate: () => true });
  }, [dispatch, setRoute]);

  return useLogout(leave);
};
