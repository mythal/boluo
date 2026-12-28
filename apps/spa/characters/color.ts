import type { Character, User } from '@boluo/api';
import { computeColors, parseGameColor } from '@boluo/color';

export const resolveUserDisplayColor = (
  user: Pick<User, 'id' | 'defaultColor'>,
  lightOrDark: 'light' | 'dark',
): string => computeColors(user.id, parseGameColor(user.defaultColor))[lightOrDark];

export const resolveCharacterDisplayColor = (
  character: Pick<Character, 'id' | 'color'>,
  lightOrDark: 'light' | 'dark',
  fallbackUser?: Pick<User, 'id' | 'defaultColor'> | null,
): string | undefined => {
  if (character.color !== '') {
    return computeColors(character.id, parseGameColor(character.color))[lightOrDark];
  }
  if (fallbackUser != null) {
    return resolveUserDisplayColor(fallbackUser, lightOrDark);
  }
  return undefined;
};
