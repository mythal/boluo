import { BoundedCache } from '../boundedCache';
import { graphemes } from '../text';
import { DEFAULT_TEXT, textHalo } from './halo';
import { FONT_FAMILY, type Pixel, type Size } from './layout';

interface TextFit {
  readonly lines: readonly string[];
  readonly fontSize: number;
}

interface TextLayout extends TextFit {
  /** How far the block moves up to clear a badge. */
  readonly rise: number;
}

/** In multiples of the font size. */
type MeasureWidth = (text: string) => number;

export const LINE_HEIGHT = 1.05;
// Splitting a word costs legibility too, so the larger text has to make up for it.
const MIN_GAIN_TO_BREAK = 1.35;
const BADGE_RISE = 0.1;

const IDEOGRAPHIC =
  /[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\p{Script_Extensions=Hangul}\p{Extended_Pictographic}]/u;
const NEVER_STARTS_LINE = /^[\p{Close_Punctuation}\p{Final_Punctuation}\p{Other_Punctuation}ー々]/u;
const NEVER_ENDS_LINE = /^[\p{Open_Punctuation}\p{Initial_Punctuation}]/u;

const canBreakBetween = (before: string, after: string): boolean =>
  (IDEOGRAPHIC.test(before) || IDEOGRAPHIC.test(after)) &&
  !NEVER_ENDS_LINE.test(before) &&
  !NEVER_STARTS_LINE.test(after);

function narrowestTwoLines(text: string, widthOf: MeasureWidth) {
  const parts = graphemes(text);
  let narrowest: { lines: readonly string[]; width: number } | null = null;
  for (let i = 1; i < parts.length; i++) {
    if (!canBreakBetween(parts[i - 1]!, parts[i]!)) continue;
    const lines = [parts.slice(0, i).join(''), parts.slice(i).join('')];
    const width = Math.max(...lines.map((line) => widthOf(line)));
    if (narrowest == null || width < narrowest.width) narrowest = { lines, width };
  }
  return narrowest;
}

/** Breaks the text only where typography allows and only if that makes it clearly larger. */
export function fitText(text: string, area: Size, widthOf: MeasureWidth): TextFit {
  const oneLine = Math.min(area.height, area.width / widthOf(text));
  const split = narrowestTwoLines(text, widthOf);
  if (split != null) {
    const twoLines = Math.min(area.height / (1 + LINE_HEIGHT), area.width / split.width);
    if (twoLines >= oneLine * MIN_GAIN_TO_BREAK) return { lines: split.lines, fontSize: twoLines };
  }
  return { lines: [text], fontSize: oneLine };
}

// Canvas rounds metrics at small font sizes.
const MEASURING_PX = 100;
let measuringContext: CanvasRenderingContext2D | null = null;
const widthCache = new BoundedCache<number>(4096);

export const textWidthEm = (text: string, weight = 400): number =>
  widthCache.getOrCompute(`${weight}\0${text}`, () => {
    measuringContext ??= document.createElement('canvas').getContext('2d');
    if (measuringContext == null) throw new Error('Canvas is not available');
    measuringContext.font = `${weight} ${MEASURING_PX}px ${FONT_FAMILY}`;
    return measuringContext.measureText(text).width / MEASURING_PX;
  });

// Every visible cell is laid out each frame, at sizes that only differ by the zoom.
const fitCache = new BoundedCache<TextFit>(4096);

export function cellTextLayout(text: string, area: Size, hasBadge: boolean): TextLayout {
  const aspect = area.width / area.height;
  const { lines, fontSize } = fitCache.getOrCompute(`${aspect.toFixed(3)}\0${text}`, () =>
    fitText(text, { width: aspect, height: 1 }, textWidthEm),
  );
  return {
    lines,
    fontSize: fontSize * area.height,
    rise: hasBadge && lines.length > 1 ? area.height * BADGE_RISE : 0,
  };
}

const MIN_FONT_SIZE = 6;

export interface TextStyle {
  readonly fg: string | null;
  readonly bg: string | null;
  readonly hasBadge: boolean;
}

/** Expects centered alignment and baseline. */
export function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  center: Pixel,
  area: Size,
  { fg, bg, hasBadge }: TextStyle,
) {
  const layout = cellTextLayout(text, area, hasBadge);
  const { lines, rise } = layout;
  const fontSize = Math.max(MIN_FONT_SIZE, layout.fontSize);
  ctx.font = `${fontSize}px ${FONT_FAMILY}`;
  const eachLine = (draw: (line: string, y: number) => void) =>
    lines.forEach((line, i) => {
      const fromMiddle = (i - (lines.length - 1) / 2) * LINE_HEIGHT;
      draw(line, center.y - rise + (fromMiddle + 0.05) * fontSize);
    });
  const halo = textHalo(fg, bg);
  if (halo != null) {
    ctx.strokeStyle = halo;
    ctx.lineWidth = Math.max(2, fontSize * 0.16);
    ctx.lineJoin = 'round';
    eachLine((line, y) => ctx.strokeText(line, center.x, y));
    ctx.lineWidth = 1;
  }
  ctx.fillStyle = fg ?? DEFAULT_TEXT;
  eachLine((line, y) => ctx.fillText(line, center.x, y));
}
