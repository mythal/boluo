import { useOpenPane } from './useOpenPane';

export const useToggleCharacterPane = (spaceId: string, _opts?: unknown) => {
  const openPane = useOpenPane();
  return {
    isCharacterPaneOpen: (_characterId: string) => false,
    toggleCharacterDetails: (characterId: string) =>
      openPane({ type: 'CHARACTER', spaceId, characterId }, 'auto', { toggle: true }),
  };
};
