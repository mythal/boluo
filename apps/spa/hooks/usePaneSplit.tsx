import { useSetAtom } from 'jotai';
import { useCallback, use } from 'react';
import { panesAtom } from '../state/view.atoms';
import { findNextPaneKey } from '../state/panes';
import { PaneContext } from '../state/view.context';
import { usePaneLimit } from './useMaxPane';

export const usePaneSplit = () => {
  const { key } = use(PaneContext);

  const paneLimit = usePaneLimit();
  const setPanes = useSetAtom(panesAtom);
  return useCallback(
    () =>
      setPanes((panes) => {
        if (key == null || paneLimit < 2) return panes;
        const index = panes.findIndex((pane) => pane.key === key);
        if (index === -1) return panes;
        const pane = panes[index]!;
        const newPaneKey = findNextPaneKey(panes);
        const nextPanes = [...panes];
        nextPanes.splice(index + 1, 0, { ...pane, child: undefined, key: newPaneKey });
        return nextPanes;
      }),
    [key, paneLimit, setPanes],
  );
};
