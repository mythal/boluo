import { useStore } from 'jotai';
import { useCallback } from 'react';
import { isSamePaneSlot } from '../state/panes';
import { focusedSlotAtom, paneWorkspaceAtom } from '../state/view.atoms';
import { usePaneSlotContext } from '../state/view.context';

export const usePaneFocus = () => {
  const store = useStore();
  const { slot } = usePaneSlotContext();

  return useCallback(() => {
    if (slot == null) return;
    const currentFocus = store.get(focusedSlotAtom);
    if (!isSamePaneSlot(currentFocus, slot)) {
      store.set(paneWorkspaceAtom, { type: 'FOCUS_SLOT', slot });
    }
  }, [slot, store]);
};
