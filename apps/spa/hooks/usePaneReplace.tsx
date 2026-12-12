import { useReplacePane } from './useOpenPane';
import type { PaneData } from '../state/view.types';

export const usePaneReplace = () => {
  const replacePane = useReplacePane();
  return (pane: PaneData, _predicate?: (pane: PaneData) => boolean) => replacePane(pane);
};
