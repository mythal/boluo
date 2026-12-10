import type { Character, User } from '@boluo/api';
import { computeColors, parseGameColor } from '@boluo/color';

export const resolveCharacterDisplayColor = (
  character: Pick<Character, 'id' | 'color'>,
  lightOrDark: 'light' | 'dark',
  fallbackUser?: Pick<User, 'id' | 'defaultColor'> | null,
): string | undefined => {
  if (character.color !== '') {
    return computeColors(character.id, parseGameColor(character.color))[lightOrDark];
  }
  if (fallbackUser != null) {
    return computeColors(fallbackUser.id, parseGameColor(fallbackUser.defaultColor))[lightOrDark];
  }
  return undefined;
};
