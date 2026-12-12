import { useOpenPane } from './useOpenPane';
import type { PaneData } from '../state/view.types';

export const usePaneSplit = () => {
  const openPane = useOpenPane();
  return (pane: PaneData) => openPane(pane, 'sub');
};
