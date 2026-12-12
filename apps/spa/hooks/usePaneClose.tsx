import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { paneWorkspaceAtom } from '../state/view.atoms';
import { usePaneSlotContext } from '../state/view.context';

export const usePaneClose = () => {
  const { slot, instanceId } = usePaneSlotContext();
  const dispatch = useSetAtom(paneWorkspaceAtom);

  return useCallback(() => {
    if (slot == null) return;
    dispatch({
      type: 'CLOSE_SLOT',
      slot,
      ...(instanceId != null ? { expectedInstanceId: instanceId } : {}),
    });
  }, [dispatch, instanceId, slot]);
};
