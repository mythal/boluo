import { useStore } from 'jotai';
import { useCallback } from 'react';
import { routeAtom } from '../state/view.atoms';

export const useCheckCurrentSpace = (spaceId: string): (() => boolean) => {
  const store = useStore();
  return useCallback(() => {
    const route = store.get(routeAtom);
    return route.type === 'SPACE' && route.spaceId === spaceId;
  }, [spaceId, store]);
};
