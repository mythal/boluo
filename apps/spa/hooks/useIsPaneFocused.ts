import { use } from 'react';
import { PaneContext } from '../state/view.context';

export const useIsPaneFocused = (): boolean => {
  return use(PaneContext).isFocused;
};
