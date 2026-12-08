import type { ChannelMember, Character } from '@boluo/api';

export type ResolvedMemberCharacter =
  | { type: 'None'; name: '' }
  | { type: 'TemporaryName'; name: string }
  | { type: 'Character'; name: string; characterId: string; character?: Character };

export const indexCharactersById = (
  characters: readonly Character[] | undefined,
): ReadonlyMap<string, Character> => {
  const map = new Map<string, Character>();
  if (characters == null) return map;
  for (const character of characters) {
    map.set(character.id, character);
  }
  return map;
};

export const resolveMemberCharacter = (
  channelMember: Pick<ChannelMember, 'characterId' | 'characterName'> | null | undefined,
  characterById: ReadonlyMap<string, Character> | undefined,
): ResolvedMemberCharacter => {
  if (channelMember == null) {
    return { type: 'None', name: '' };
  }
  const { characterId, characterName } = channelMember;
  if (characterId != null) {
    const character = characterById?.get(characterId);
    return {
      type: 'Character',
      characterId,
      character,
      name: character?.name ?? characterName,
    };
  }
  if (characterName === '') {
    return { type: 'None', name: '' };
  }
  return { type: 'TemporaryName', name: characterName };
};
