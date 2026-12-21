import { contrastRatio, relativeLuminance } from '@boluo/color';
import { type Color } from '../model';

export const MAP_BACKGROUND: Color = '#ffffff';

export const DEFAULT_TEXT: Color = '#1f2937';

const FACING_ON_DARK: Color = '#f8fafc';

const WCAG_LARGE_TEXT_CONTRAST = 3;

const DARK_BACKGROUND_LUMINANCE = 0.18;

const BLACK = '#000000';
const WHITE = '#ffffff';
const LABEL_DARK_TEXT = '#111827';

export const readableOn = (color: Color): Color =>
  (contrastRatio(color, BLACK) ?? 0) > (contrastRatio(color, WHITE) ?? 0) ? BLACK : WHITE;

export const labelTextOn = (background: Color): Color =>
  (contrastRatio(background, WHITE) ?? 0) >= (contrastRatio(background, LABEL_DARK_TEXT) ?? 0)
    ? WHITE
    : LABEL_DARK_TEXT;

export const textHalo = (fg: Color | null, bg: Color | null): Color | null => {
  const text = fg ?? DEFAULT_TEXT;
  const contrast = contrastRatio(text, bg ?? MAP_BACKGROUND);
  return contrast == null || contrast >= WCAG_LARGE_TEXT_CONTRAST ? null : readableOn(text);
};

export const emojiHalo = (bg: Color | null): Color | null => {
  if (bg == null) return null;
  const luminance = relativeLuminance(bg);
  return luminance != null && luminance < DARK_BACKGROUND_LUMINANCE ? WHITE : null;
};

export const facingColor = (fg: Color | null, bg: Color | null): Color =>
  fg ?? (readableOn(bg ?? MAP_BACKGROUND) === WHITE ? FACING_ON_DARK : DEFAULT_TEXT);
