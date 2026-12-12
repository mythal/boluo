import { useOpenPane } from './useOpenPane';
import type { PaneData } from '../state/view.types';

export const usePaneAdd = (_pane?: PaneData) => {
  const openPane = useOpenPane();
  return (pane: PaneData, ..._rest: unknown[]) => openPane(pane, 'auto');
};
