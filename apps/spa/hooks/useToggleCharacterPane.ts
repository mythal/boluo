import { useAtomValue } from 'jotai';
import { useCallback } from 'react';
import { hasPaneWithTarget } from '../state/pane-workspace';
import { paneInstancesAtom } from '../state/view.atoms';
import { usePaneActions } from './usePaneActions';

export const useToggleCharacterPane = (spaceId: string) => {
  const panes = useAtomValue(paneInstancesAtom);
  const { togglePane } = usePaneActions();

  const isCharacterPaneOpen = useCallback(
    (characterId: string): boolean =>
      hasPaneWithTarget(panes, { type: 'CHARACTER', spaceId, characterId }),
    [panes, spaceId],
  );

  const toggleCharacterDetails = useCallback(
    (characterId: string) => {
      const pane = { type: 'CHARACTER' as const, spaceId, characterId };
      if (isCharacterPaneOpen(characterId)) {
        togglePane(pane);
      } else {
        togglePane(pane, { type: 'SHOW_BELOW', ratio: '1/2' });
      }
    },
    [isCharacterPaneOpen, spaceId, togglePane],
  );

  return { isCharacterPaneOpen, toggleCharacterDetails };
};
