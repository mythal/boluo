import { computeColors, parseGameColor } from '@boluo/color';
import { useMemo } from 'react';
import { useResolvedTheme } from './useResolvedTheme';
import { useQueryUser } from '@boluo/hooks/useQueryUser';
import { classifyLightOrDark } from '@boluo/theme';

/** Theme-adapted color for a message: the message color if set, otherwise the user's default color. */
export const resolveMessageColor = (
  userId: string,
  defaultColor: string,
  messageColor: string | null | undefined,
  colorSeed: string | null | undefined,
  lightOrDark: 'light' | 'dark',
): string => {
  const parsedColor = parseGameColor(messageColor || defaultColor);
  const effectiveSeed = messageColor ? (colorSeed ?? userId) : userId;
  return computeColors(effectiveSeed, parsedColor)[lightOrDark];
};

export const useMessageColor = (
  userId: string,
  inGame: boolean,
  messageColor: string | null | undefined,
  colorSeed?: string | null,
): string => {
  const darkOrLight = classifyLightOrDark(useResolvedTheme());
  const { data: user } = useQueryUser(userId);
  return useMemo(() => {
    if (user == null) {
      return darkOrLight === 'light' ? '#000' : '#FFF';
    }
    return resolveMessageColor(userId, user.defaultColor, messageColor, colorSeed, darkOrLight);
  }, [colorSeed, messageColor, darkOrLight, user, userId]);
};
