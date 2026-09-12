import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { sidebarContentStateAtom } from '../state/ui.atoms';
import { switchSpaceAtom } from '../state/view.atoms';

export const useSwitchSpace = () => {
  const switchSpace = useSetAtom(switchSpaceAtom);
  const setSidebarContentState = useSetAtom(sidebarContentStateAtom);
  return useCallback(
    (spaceId: string) => {
      switchSpace(spaceId);
      setSidebarContentState('CHANNELS');
    },
    [setSidebarContentState, switchSpace],
  );
};
