import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import { useChannelAtoms } from './useChannelAtoms';
import { useSpaceCharacterMap } from './useChannelCharacter';
import { useChannelId } from './useChannelId';
import { useMember } from './useMember';

/** Queried apart from the channel atoms, so that a whisper does not render the whole channel. */
export const useLoadWhisperMembers = (): void => {
  const { isWhisperAtom, whisperMembersAtom } = useChannelAtoms();
  const isWhisper = useAtomValue(isWhisperAtom);
  const setWhisperMembers = useSetAtom(whisperMembersAtom);
  const channelId = useChannelId();
  const spaceId = useMember()?.space.spaceId;
  const members = useQueryChannelMembers(isWhisper ? channelId : null, spaceId).data?.members;
  const characterById = useSpaceCharacterMap(spaceId, isWhisper);
  useEffect(() => {
    if (members != null) setWhisperMembers({ members, characterById });
  }, [characterById, members, setWhisperMembers]);
};
