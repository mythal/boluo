import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { useQueryCharacters } from '@boluo/hooks/useQueryCharacters';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import { indexCharactersById } from '../characters/memberCharacter';
import { useChannelAtoms } from './useChannelAtoms';
import { useChannelId } from './useChannelId';
import { useMember } from './useMember';

/**
 * Queried apart from the channel atoms, so that a change does not render the whole channel.
 * The members are needed before a whisper is written, since it may be pasted and sent at once.
 */
export const useLoadWhisperMembers = (): void => {
  const { isWhisperAtom, whisperMembersAtom } = useChannelAtoms();
  const isWhisper = useAtomValue(isWhisperAtom);
  const setWhisperMembers = useSetAtom(whisperMembersAtom);
  const channelId = useChannelId();
  const spaceId = useMember()?.space.spaceId;
  const members = useQueryChannelMembers(channelId, spaceId).data?.members;
  const { data: characters } = useQueryCharacters({
    spaceId: isWhisper ? spaceId : undefined,
    includeArchived: true,
  });
  useEffect(() => {
    if (members == null) return;
    const characterById = characters == null ? null : indexCharactersById(characters);
    setWhisperMembers({ members, characterById });
  }, [characters, members, setWhisperMembers]);
};
