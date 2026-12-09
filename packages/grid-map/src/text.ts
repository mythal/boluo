/** A cell holds short text. Counted in graphemes, since an emoji can span several code points. */
export const MAX_CELL_GRAPHEMES = 4;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export const graphemes = (text: string): string[] =>
  Array.from(segmenter.segment(text), ({ segment }) => segment);

/** Trim and cut the text to the cell limit. */
export const normalizeCellText = (text: string): string =>
  graphemes(text.trim()).slice(0, MAX_CELL_GRAPHEMES).join('');

const EMOJI_GRAPHEME =
  /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\u{FE0F}|\p{Regional_Indicator}{2}|[#*0-9]\u{FE0F}?\u{20E3}|\p{Extended_Pictographic}.*\u{200D})/u;

/** Whether a single grapheme should be drawn as an emoji rather than as text. */
const isEmojiGrapheme = (grapheme: string): boolean => EMOJI_GRAPHEME.test(grapheme);

/** The text is exactly one emoji. */
export const isSingleEmoji = (text: string): boolean => {
  const parts = graphemes(text);
  return parts.length === 1 && isEmojiGrapheme(parts[0]!);
};

const ZWJ = '\u{200D}';
const VARIATION_SELECTOR_16 = /\u{FE0F}/gu;

/**
 * Twemoji asset name for an emoji, e.g. `1f6aa` for 🚪 or `1f9d1-200d-1f692` for the firefighter ZWJ sequence.
 * Like Twemoji itself, FE0F is dropped unless the sequence contains a ZWJ.
 */
export const twemojiName = (emoji: string): string => {
  const source = emoji.includes(ZWJ) ? emoji : emoji.replace(VARIATION_SELECTOR_16, '');
  return Array.from(source, (char) => char.codePointAt(0)!.toString(16)).join('-');
};

export interface AutoIncrement {
  /** The text to place now. */
  readonly text: string;
  /** The brush input after placing it, with the counter advanced. */
  readonly next: string;
}

const AUTO_INCREMENT = /^(.*?)(\d*)\+\+$/su;

/**
 * Text brush auto-increment: input ending with `++` places a number that grows
 * by one each time, e.g. `Goblin++` places Goblin1, Goblin2, …, and `A5++` places A5, A6, ….
 * Returns `null` for input without `++`.
 */
export const autoIncrement = (input: string): AutoIncrement | null => {
  const match = AUTO_INCREMENT.exec(input);
  if (match == null) return null;
  const prefix = match[1] ?? '';
  const digits = match[2] ?? '';
  const value = digits === '' ? 1 : Number(digits);
  const width = digits.length;
  const format = (n: number) => String(n).padStart(width, '0');
  return { text: `${prefix}${format(value)}`, next: `${prefix}${format(value + 1)}++` };
};
