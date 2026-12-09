import { useAtomValue, useSetAtom } from 'jotai';
import { useCallback } from 'react';
import { hasOpenPane, toggleCharacterDetailsPane } from '../state/panes';
import { panesAtom } from '../state/view.atoms';
import type { CharacterPane, ChildPaneRatio } from '../state/view.types';
import { useIsChildPane } from './useIsChildPane';
import { usePaneLimit } from './useMaxPane';
import { usePaneKey } from './usePaneKey';

export const useToggleCharacterPane = (spaceId: string, childRatio: ChildPaneRatio = '1/2') => {
  const panes = useAtomValue(panesAtom);
  const setPanes = useSetAtom(panesAtom);
  const paneLimit = usePaneLimit();
  const paneKey = usePaneKey();
  const isChildPane = useIsChildPane();

  const isCharacterPaneOpen = useCallback(
    (characterId: string): boolean =>
      hasOpenPane(panes.slice(0, paneLimit), { type: 'CHARACTER', spaceId, characterId }),
    [paneLimit, panes, spaceId],
  );

  const toggleCharacterDetails = useCallback(
    (characterId: string) => {
      const pane: CharacterPane = { type: 'CHARACTER', spaceId, characterId };
      setPanes((currentPanes) =>
        toggleCharacterDetailsPane(currentPanes, pane, {
          paneLimit,
          paneKey,
          isChildPane,
          ratio: childRatio,
        }),
      );
    },
    [childRatio, isChildPane, paneKey, paneLimit, setPanes, spaceId],
  );

  return { isCharacterPaneOpen, toggleCharacterDetails };
};
