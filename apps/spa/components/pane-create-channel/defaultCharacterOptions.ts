import type { Character } from '@boluo/api';

export interface DefaultCharacterOption {
  id: string;
  label: string;
}

export const buildDefaultCharacterOptions = (
  characters: readonly Pick<Character, 'id' | 'name' | 'key'>[],
): DefaultCharacterOption[] => {
  const nameCounts = new Map<string, number>();
  for (const character of characters) {
    nameCounts.set(character.name, (nameCounts.get(character.name) ?? 0) + 1);
  }
  return characters.map((character) => ({
    id: character.id,
    label:
      (nameCounts.get(character.name) ?? 0) > 1
        ? `${character.name} (@${character.key})`
        : character.name,
  }));
};

export const resolveAvailableCharacterId = (
  selectedCharacterId: string,
  availableCharacters: readonly Pick<Character, 'id'>[] | undefined,
): string => {
  if (selectedCharacterId === '') return '';
  if (availableCharacters == null) return selectedCharacterId;
  return availableCharacters.some((character) => character.id === selectedCharacterId)
    ? selectedCharacterId
    : '';
};
