import { createRecentIdsAtomFamily } from '../state/recent-ids';

export const recentCharacterIdsAtomFamily = createRecentIdsAtomFamily('boluo:recent-characters');

export const selectRecentCharacters = <T extends { id: string; ownerId: string | null }>(
  characters: readonly T[],
  userId: string,
  recentIds: readonly string[],
  limit: number,
  requiredIds: ReadonlyArray<string | null> = [],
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
  const required = requiredIds.flatMap((id) => (id == null ? [] : (charactersById.get(id) ?? [])));
  const kept = new Set([...new Set([...required, ...result])].slice(0, limit));
  return [...new Set([...result, ...required])].filter((character) => kept.has(character));
};
