import { useOpenPane } from './useOpenPane';
import type { PaneData } from '../state/view.types';

export const usePaneToggle = (_target?: unknown) => {
  const openPane = useOpenPane();
  return (pane?: unknown) => {
    if (pane && typeof pane === 'object' && 'type' in pane) {
      openPane(pane as PaneData, 'auto', { toggle: true });
    }
  };
};
