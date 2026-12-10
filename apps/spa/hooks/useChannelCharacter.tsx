import type { Character, MemberWithUser } from '@boluo/api';
import { useQueryCharacter } from '@boluo/hooks/useQueryCharacter';
import { useQueryCharacters } from '@boluo/hooks/useQueryCharacters';
import { useMemo } from 'react';
import {
  indexCharactersById,
  resolveMemberCharacter,
  type ResolvedMemberCharacter,
} from '../characters/memberCharacter';

export const useSpaceCharacterMap = (
  spaceId: string | undefined,
  enabled = true,
): ReadonlyMap<string, Character> => {
  const { data: characters } = useQueryCharacters({
    spaceId: enabled ? spaceId : undefined,
    includeArchived: true,
  });
  return useMemo(() => indexCharactersById(characters), [characters]);
};

export const useChannelCharacter = (
  member: MemberWithUser | null,
  enabled = true,
): ResolvedMemberCharacter => {
  const { data: character } = useQueryCharacter(
    enabled ? member?.space.spaceId : undefined,
    enabled ? (member?.channel.characterId ?? undefined) : undefined,
  );
  const characterById = useMemo(
    () => (character == null ? undefined : new Map([[character.id, character]])),
    [character],
  );
  return resolveMemberCharacter(member?.channel, characterById);
};

export const useChannelCharacterName = (member: MemberWithUser | null): string =>
  useChannelCharacter(member).name;
