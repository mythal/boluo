import type { Character } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { matchesCharactersBySpace } from '@boluo/hooks/useQueryCharacters';
import { unwrap } from '@boluo/utils/result';
import type { ScopedMutator } from 'swr';

export const makeCharacterKey = (name: string): string => {
  const key = name
    .trim()
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  return key || 'character';
};

export const createQuickCharacter = async (
  spaceId: string,
  name: string,
  mutate: ScopedMutator,
  options?: { description?: string },
): Promise<Character> => {
  const character = await post('/characters/create', null, {
    spaceId,
    name,
    key: makeCharacterKey(name),
    description: options?.description ?? '',
    color: '',
    accessPolicy: 'PUBLIC',
    accessChannelId: null,
  }).then(unwrap);
  await mutate(matchesCharactersBySpace(spaceId));
  return character;
};
