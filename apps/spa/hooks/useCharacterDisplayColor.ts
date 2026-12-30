import { classifyLightOrDark } from '@boluo/theme';
import {
  type ColoredCharacter,
  type ColoredUser,
  resolveCharacterDisplayColor,
} from '../characters/color';
import { useNameColorMapper } from '../state/colorVision';
import { useResolvedTheme } from './useResolvedTheme';

export function useCharacterDisplayColor() {
  const tone = classifyLightOrDark(useResolvedTheme());
  const mapNameColor = useNameColorMapper();
  return (character: ColoredCharacter, fallbackUser?: ColoredUser | null) =>
    mapNameColor(resolveCharacterDisplayColor(character, tone, fallbackUser));
}
