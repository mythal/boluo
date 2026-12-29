import type { ApiError, Character } from '@boluo/api';
import { channelMembersKey } from '@boluo/hooks/useQueryChannelMembers';
import { parseModifiers } from '@boluo/interpreter';
import { useStore } from 'jotai';
import { useSWRConfig } from 'swr';
import { resolvePostDefaultComposeAction } from '../characters/channelDefaultCharacter';
import { useChannelAtoms } from './useChannelAtoms';
import { useEditChannelCharacterName } from './useEditChannelCharacterName';

interface SetDefaultCharacter {
  setDefaultAndSpeakAs: (character: Character) => Promise<void>;
  isSettingDefault: boolean;
  error: ApiError | undefined;
  reset: () => void;
}

export const useSetDefaultCharacter = (channelId: string): SetDefaultCharacter => {
  const store = useStore();
  const { mutate } = useSWRConfig();
  const { composeAtom, inGameAtom } = useChannelAtoms();
  const { trigger, isMutating, error, reset } = useEditChannelCharacterName(channelId);

  const setDefaultAndSpeakAs = async (character: Character) => {
    await trigger({ characterName: character.name, characterId: character.id });
    await mutate(channelMembersKey(channelId));
    const { source, edit } = store.get(composeAtom);
    const action = resolvePostDefaultComposeAction({
      hasAsTarget: parseModifiers(source).asTarget != null,
      isEditing: edit != null,
      inGame: store.get(inGameAtom),
    });
    if (action === 'USE_DEFAULT_CHARACTER') {
      store.set(composeAtom, {
        type: 'setAsTargetText',
        payload: { text: '@', setInGame: true },
      });
    } else if (action === 'SET_IN_GAME') {
      store.set(composeAtom, { type: 'setInGame', payload: { inGame: true } });
    }
  };
  return { setDefaultAndSpeakAs, isSettingDefault: isMutating, error, reset };
};
