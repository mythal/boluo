import { atom } from 'jotai';
import { atomFamily } from 'jotai-family';
import { atomWithStorage } from 'jotai/utils';
import { createSafeSessionStorage } from '../../state/safe-session-storage';

const RECENT_CHARACTER_STORAGE_PREFIX = 'boluo:recent-characters';
const MAX_STORED_RECENT_CHARACTERS = 50;

const storageKey = (spaceId: string, userId: string): string =>
  `${RECENT_CHARACTER_STORAGE_PREFIX}:${userId}:${spaceId}`;

export const normalizeRecentCharacterIds = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((id): id is string => typeof id === 'string' && id !== '')),
  ].slice(0, MAX_STORED_RECENT_CHARACTERS);
};

export const recordRecentCharacterId = (
  recentIds: readonly string[],
  characterId: string,
): string[] => {
  return [characterId, ...recentIds.filter((id) => id !== characterId)].slice(
    0,
    MAX_STORED_RECENT_CHARACTERS,
  );
};

const recentCharacterStorage = createSafeSessionStorage(normalizeRecentCharacterIds);

interface RecentCharacterAtomKey {
  spaceId: string;
  userId: string;
}

const recentCharacterAtomKeyEqual = (
  left: RecentCharacterAtomKey,
  right: RecentCharacterAtomKey,
): boolean => left.spaceId === right.spaceId && left.userId === right.userId;

export const recentCharacterIdsAtomFamily = atomFamily(
  ({ spaceId, userId }: RecentCharacterAtomKey) => {
    const storedAtom = atomWithStorage<string[]>(
      storageKey(spaceId, userId),
      [],
      recentCharacterStorage,
      { getOnInit: true },
    );
    return atom(
      (get) => get(storedAtom),
      (get, set, characterId: string) => {
        set(storedAtom, recordRecentCharacterId(get(storedAtom), characterId));
      },
    );
  },
  recentCharacterAtomKeyEqual,
);

export const selectRecentCharacters = <T extends { id: string; ownerId: string | null }>(
  characters: readonly T[],
  userId: string,
  recentIds: readonly string[],
  limit: number,
  requiredCharacterId?: string | null,
): T[] => {
  const charactersById = new Map(characters.map((character) => [character.id, character]));
  const selected: T[] = [];
  const selectedIds = new Set<string>();

  for (const id of recentIds) {
    const character = charactersById.get(id);
    if (character == null || selectedIds.has(id)) continue;
    selected.push(character);
    selectedIds.add(id);
  }

  for (const character of characters) {
    if (character.ownerId !== userId || selectedIds.has(character.id)) continue;
    selected.push(character);
    selectedIds.add(character.id);
  }

  const result = selected.length === 0 ? characters.slice(0, limit) : selected.slice(0, limit);
  if (requiredCharacterId == null || result.some(({ id }) => id === requiredCharacterId)) {
    return result;
  }
  const requiredCharacter = charactersById.get(requiredCharacterId);
  if (requiredCharacter == null || limit <= 0) return result;
  return [...result.slice(0, limit - 1), requiredCharacter];
};
