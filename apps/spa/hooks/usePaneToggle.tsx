import { useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { toggleChildPane, toggleTopLevelPane } from '../state/panes';
import { panesAtom } from '../state/view.atoms';
import type { ChildPaneRatio, NewPanePosition, PaneData } from '../state/view.types';
import { useIsChildPane } from './useIsChildPane';
import { usePaneLimit } from './useMaxPane';
import { usePaneKey } from './usePaneKey';

interface Props {
  child?: false | ChildPaneRatio;
}

export const usePaneToggle = (props?: Props) => {
  const { child = false } = props || {};
  const setPanes = useSetAtom(panesAtom);
  const paneLimit = usePaneLimit();
  const paneKey = usePaneKey();
  const isChildPane = useIsChildPane();
  return useCallback(
    (pane: PaneData, position: NewPanePosition = 'HEAD') =>
      setPanes((panes) =>
        child
          ? toggleChildPane(panes, pane, { paneLimit, paneKey, isChildPane, ratio: child })
          : toggleTopLevelPane(panes, pane, { paneLimit, position }),
      ),
    [child, isChildPane, paneKey, paneLimit, setPanes],
  );
};
