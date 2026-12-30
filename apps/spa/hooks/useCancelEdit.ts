import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { useChannelAtoms } from './useChannelAtoms';
import { useShelveOrphanedEdit } from './useShelveOrphanedEdit';

export const useCancelEdit = (): (() => void) => {
  const { composeAtom } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const shelveOrphanedEdit = useShelveOrphanedEdit();
  return useCallback(() => {
    if (!shelveOrphanedEdit()) dispatch({ type: 'reset', payload: {} });
  }, [dispatch, shelveOrphanedEdit]);
};
