import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { sidebarContentStateAtom } from '../state/ui.atoms';
import { routeAtom } from '../state/view.atoms';

export const useSwitchSpace = () => {
  const setRoute = useSetAtom(routeAtom);
  const setSidebarContentState = useSetAtom(sidebarContentStateAtom);

  return useCallback(
    (spaceId: string) => {
      setRoute({ type: 'SPACE', spaceId });
      setSidebarContentState('CHANNELS');
    },
    [setRoute, setSidebarContentState],
  );
};
