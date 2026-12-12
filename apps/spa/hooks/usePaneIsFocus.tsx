import { usePaneSlotContext } from '../state/view.context';

export const usePaneIsFocus = (): boolean => {
  return usePaneSlotContext().focused;
};
