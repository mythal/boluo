import { contrastRatio, relativeLuminance } from '@boluo/color';
import { type Color } from '../model';

export const MAP_BACKGROUND: Color = '#ffffff';

export const DEFAULT_TEXT: Color = '#1f2937';

/** The WCAG minimum for large text. */
const MIN_TEXT_CONTRAST = 3;

const DARK_BACKGROUND_LUMINANCE = 0.18;

const BLACK = '#000000';
const WHITE = '#ffffff';

export const readableOn = (color: Color): Color =>
  (contrastRatio(color, BLACK) ?? 0) > (contrastRatio(color, WHITE) ?? 0) ? BLACK : WHITE;

export const textHalo = (fg: Color | null, bg: Color | null): Color | null => {
  const text = fg ?? DEFAULT_TEXT;
  const contrast = contrastRatio(text, bg ?? MAP_BACKGROUND);
  return contrast == null || contrast >= MIN_TEXT_CONTRAST ? null : readableOn(text);
};

export const emojiHalo = (bg: Color | null): Color | null => {
  if (bg == null) return null;
  const luminance = relativeLuminance(bg);
  return luminance != null && luminance < DARK_BACKGROUND_LUMINANCE ? WHITE : null;
};
