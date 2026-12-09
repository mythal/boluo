import { contrastRatio, relativeLuminance } from '@boluo/color';
import { type Color } from '../model';

/** The map canvas is white; cells without a background show it. */
export const MAP_BACKGROUND: Color = '#ffffff';

export const DEFAULT_TEXT: Color = '#1f2937';

/** Below this WCAG contrast ratio, text gets an outline. 3:1 is the minimum for large text. */
const MIN_TEXT_CONTRAST = 3;

/** Backgrounds darker than this get a light outline around emoji. */
const DARK_BACKGROUND_LUMINANCE = 0.18;

const BLACK = '#000000';
const WHITE = '#ffffff';

/** Black or white, whichever stands out more against `color`. */
export const readableOn = (color: Color): Color =>
  (contrastRatio(color, BLACK) ?? 0) > (contrastRatio(color, WHITE) ?? 0) ? BLACK : WHITE;

/**
 * The outline color for text that does not stand out from its background, or `null` when the
 * text is readable as is. Purely a rendering choice: nothing is stored.
 */
export const textHalo = (fg: Color | null, bg: Color | null): Color | null => {
  const text = fg ?? DEFAULT_TEXT;
  const contrast = contrastRatio(text, bg ?? MAP_BACKGROUND);
  return contrast == null || contrast >= MIN_TEXT_CONTRAST ? null : readableOn(text);
};

/** The outline color for emoji, which have their own colors and can vanish on dark backgrounds. */
export const emojiHalo = (bg: Color | null): Color | null => {
  if (bg == null) return null;
  const luminance = relativeLuminance(bg);
  return luminance != null && luminance < DARK_BACKGROUND_LUMINANCE ? WHITE : null;
};
