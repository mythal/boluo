import type { Character, User } from '@boluo/api';
import { type ByTheme, computeColors, parseGameColor } from '@boluo/color';

export type ColoredUser = Pick<User, 'id' | 'defaultColor'>;
export type ColoredCharacter = Pick<Character, 'id' | 'color'>;

export const resolveUserColors = (user: ColoredUser): ByTheme<string> =>
  computeColors(user.id, parseGameColor(user.defaultColor));

export const resolveCharacterColors = (
  { id, color }: ColoredCharacter,
  fallbackUser?: ColoredUser | null,
): ByTheme<string> | undefined => {
  if (color !== '') return computeColors(id, parseGameColor(color));
  return fallbackUser == null ? undefined : resolveUserColors(fallbackUser);
};

export const resolveUserDisplayColor = (user: ColoredUser, lightOrDark: 'light' | 'dark'): string =>
  resolveUserColors(user)[lightOrDark];

export const resolveCharacterDisplayColor = (
  character: ColoredCharacter,
  lightOrDark: 'light' | 'dark',
  fallbackUser?: ColoredUser | null,
): string | undefined => resolveCharacterColors(character, fallbackUser)?.[lightOrDark];
