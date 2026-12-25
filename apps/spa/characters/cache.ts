import type { Character } from '@boluo/api';
import { charactersBySpaceKey } from '@boluo/hooks/useQueryCharacters';
import { type Cache, unstable_serialize } from 'swr';

const LIST_KINDS = [true, false].flatMap((includeArchived) =>
  [true, false].map((portrayableOnly) => ({ includeArchived, portrayableOnly })),
);

export const isCachedCharacterScope = (
  cache: Cache<unknown>,
  spaceId: string,
  scopeId: string,
): boolean =>
  LIST_KINDS.some(({ includeArchived, portrayableOnly }) => {
    const key = charactersBySpaceKey(spaceId, includeArchived, portrayableOnly);
    const characters = cache.get(unstable_serialize(key))?.data as Character[] | undefined;
    return characters?.some((character) => character.scopeId === scopeId) === true;
  });
