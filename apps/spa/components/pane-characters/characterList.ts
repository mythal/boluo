import type { Character } from '@boluo/api';
import { normalizeCharacterIdentifier } from '../../characters/directory';

export const SIDEBAR_CHARACTER_CAP = 5;

export interface SidebarCharactersSelection {
  visibleActive: Character[];
  totalActiveCount: number;
  archivedCount: number;
}

export interface DirectoryCharacterGroups {
  mine: Character[];
  others: Character[];
  archived: Character[];
}

export const sortCharactersOwnedFirst = (
  characters: readonly Character[],
  currentUserId: string | null | undefined,
): Character[] => {
  if (currentUserId == null) return [...characters];
  const owned: Character[] = [];
  const others: Character[] = [];
  for (const character of characters) {
    if (character.ownerId === currentUserId) {
      owned.push(character);
    } else {
      others.push(character);
    }
  }
  return [...owned, ...others];
};

export const selectSidebarCharacters = (
  portrayableCharacters: readonly Character[],
  currentUserId: string | null | undefined,
  cap: number = SIDEBAR_CHARACTER_CAP,
): SidebarCharactersSelection => {
  const active: Character[] = [];
  let archivedCount = 0;
  for (const character of portrayableCharacters) {
    if (character.archivedAt == null) {
      active.push(character);
    } else {
      archivedCount += 1;
    }
  }
  const sortedActive = sortCharactersOwnedFirst(active, currentUserId);
  const visibleActive = sortedActive.slice(0, cap);
  return {
    visibleActive,
    totalActiveCount: sortedActive.length,
    archivedCount,
  };
};

export const matchesCharacterSearch = (
  character: Pick<Character, 'name' | 'key' | 'aliases'>,
  rawQuery: string,
): boolean => {
  const query = normalizeCharacterIdentifier(rawQuery);
  if (query === '') return true;
  const identifierQuery = query.startsWith('@') ? query.slice(1) : query;
  if (normalizeCharacterIdentifier(character.name).includes(query)) return true;
  if (identifierQuery === '') return true;
  if (normalizeCharacterIdentifier(character.key).includes(identifierQuery)) return true;
  return character.aliases.some((alias) =>
    normalizeCharacterIdentifier(alias).includes(identifierQuery),
  );
};

export interface GroupDirectoryCharactersParams {
  spaceCharacters: readonly Character[];
  portrayableCharacters: readonly Character[];
  currentUserId: string | null | undefined;
  query: string;
}

const pickFresherCharacter = (current: Character, incoming: Character): Character => {
  const currentModified = Date.parse(current.modified);
  const incomingModified = Date.parse(incoming.modified);
  if (!Number.isNaN(currentModified) && !Number.isNaN(incomingModified)) {
    return incomingModified > currentModified ? incoming : current;
  }
  return incoming.modified > current.modified ? incoming : current;
};

export const groupDirectoryCharacters = ({
  spaceCharacters,
  portrayableCharacters,
  currentUserId,
  query,
}: GroupDirectoryCharactersParams): DirectoryCharacterGroups => {
  const portrayableIds = new Set<string>();
  const byId = new Map<string, Character>();

  for (const character of portrayableCharacters) {
    portrayableIds.add(character.id);
    const existing = byId.get(character.id);
    byId.set(
      character.id,
      existing == null ? character : pickFresherCharacter(existing, character),
    );
  }
  for (const character of spaceCharacters) {
    const existing = byId.get(character.id);
    byId.set(
      character.id,
      existing == null ? character : pickFresherCharacter(existing, character),
    );
  }

  const mineActive: Character[] = [];
  const othersActive: Character[] = [];
  const archivedAll: Character[] = [];

  for (const character of byId.values()) {
    if (character.archivedAt != null) {
      archivedAll.push(character);
    } else if (portrayableIds.has(character.id)) {
      mineActive.push(character);
    } else {
      othersActive.push(character);
    }
  }

  return {
    mine: sortCharactersOwnedFirst(mineActive, currentUserId).filter((character) =>
      matchesCharacterSearch(character, query),
    ),
    others: othersActive.filter((character) => matchesCharacterSearch(character, query)),
    archived: sortCharactersOwnedFirst(archivedAll, currentUserId).filter((character) =>
      matchesCharacterSearch(character, query),
    ),
  };
};
