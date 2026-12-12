import { useOpenPane } from './useOpenPane';
import type { PaneData } from '../state/pane-specs';

export const usePaneSplit = () => {
  const openPane = useOpenPane();
  return (pane: PaneData) => openPane(pane, 'sub');
};
