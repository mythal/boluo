import { toHiragana, toKatakana, toRomaji } from 'wanakana';
import { createReadName, type Dictionary, type ReadName } from './nameUnits';

const LOANWORD_CONSONANTS: Partial<Record<string, string>> = {
  ゔ: 'v',
  ふ: 'f',
  て: 't',
  で: 'd',
  と: 't',
  ど: 'd',
  う: 'w',
  つ: 'ts',
  く: 'kw',
  ぐ: 'gw',
  い: 'y',
  す: 's',
  ず: 'z',
};

/** wanakana only spells syllables like フィ as `fyi`, not as the usual `fi`. */
const readLoanwordKana = (hiragana: string): string[] => {
  const [, base = '', small = '', long = ''] =
    /^(.)([ぁぃぅぇぉゃゅょ])(ー*)$/.exec(hiragana) ?? [];
  const consonant = LOANWORD_CONSONANTS[base];
  if (consonant == null) return [];
  const vowel = toRomaji(small);
  return [consonant + vowel + vowel.slice(-1).repeat(long.length)];
};

const HEPBURN_VARIANTS: ReadonlyArray<[RegExp, string]> = [
  [/^shi/, 'si'],
  [/^sh(?=[aueo])/, 'sy'],
  [/^chi/, 'ti'],
  [/^ch(?=[aueo])/, 'ty'],
  [/^tsu(?![aeio])/, 'tu'],
  [/^fu(?![aeio])/, 'hu'],
  [/^ji/, 'zi'],
  [/^j(?=[aueo])/, 'zy'],
  [/^j(?=[aueo])/, 'jy'],
  [/^n$/, 'nn'],
];

export const readKana = (kana: string): string[] => {
  const hiragana = toHiragana(kana, { convertLongVowelMark: false });
  const single = hiragana.replace(/^っ/, '');
  const hepburn = toRomaji(toKatakana(single));
  const romaji = [
    ...readLoanwordKana(single),
    hepburn,
    ...HEPBURN_VARIANTS.flatMap(([pattern, variant]) =>
      pattern.test(hepburn) ? [hepburn.replace(pattern, variant)] : [],
    ),
    ...(single.startsWith('ぢ') ? [hepburn.replace(/^j(?!i)/, 'dy').replace(/^j/, 'd')] : []),
    ...(single.startsWith('づ') ? [hepburn.replace(/^z/, 'd')] : []),
  ].filter((reading) => reading !== '');
  const doubled = single === hiragana ? [] : romaji.map((reading) => reading[0]! + reading);
  return [
    ...new Set([
      kana,
      hiragana,
      toKatakana(kana),
      ...romaji,
      ...doubled,
      toRomaji(toKatakana(kana)),
    ]),
  ].filter((reading) => reading !== '');
};

export const isLongVowel = (before: string, syllable: string): boolean =>
  /^(aa|ii|uu|ee|oo|ou)$/.test(toRomaji(before).slice(-1) + toRomaji(syllable));

export const createReadNameWithKana = (
  han: Pick<Dictionary, 'readHan' | 'allowsHanInitials'>,
): ReadName => createReadName({ ...han, readKana, isLongVowel });

export const readKanaName = createReadNameWithKana({ readHan: () => [], allowsHanInitials: false });
