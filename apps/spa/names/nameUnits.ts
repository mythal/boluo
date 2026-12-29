import { normalizeName } from './normalize';

export interface Named {
  name: string;
  key: string;
  aliases: readonly string[];
}

export interface ReadingUnit {
  startsWord: boolean;
  spellings: readonly string[];
  pinyin: readonly string[];
  isOptional: boolean;
}

export type ReadName = (name: string) => readonly ReadingUnit[];

interface Dictionary {
  readHan: (character: string) => readonly string[];
  readKana: (syllable: string) => readonly string[];
  isLongVowel: (before: string, syllable: string) => boolean;
}

const UNITS =
  /(?<han>[\p{Script=Han}])|(?<kana>[っッ]?[ぁ-ゖァ-ヺ][ゃゅょぁぃぅぇぉャュョァィゥェォ]?ー*)|(?<word>[^\P{L}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|\p{N}+)/gu;

const LONE_SMALL_TSU = /^[っッ]+$/;

export const createReadName = ({ readHan, readKana, isLongVowel }: Dictionary): ReadName => {
  const cache = new Map<string, readonly ReadingUnit[]>();
  return (name) => {
    const cached = cache.get(name);
    if (cached) return cached;
    const units: ReadingUnit[] = [];
    let previous: { script: string; text: string; end: number } | null = null;
    for (const match of normalizeName(name).matchAll(UNITS)) {
      const [text] = match;
      const script = match.groups?.han ? 'han' : match.groups?.kana ? 'kana' : 'word';
      const joined: string | null =
        previous?.script === script && previous.end === match.index ? previous.text : null;
      const repeated = joined != null && /[々〻]/.test(text) ? units.at(-1) : undefined;
      units.push({
        startsWord: joined == null,
        spellings: script === 'kana' ? readKana(text) : [text],
        pinyin: repeated?.pinyin ?? (script === 'han' ? readHan(text) : []),
        isOptional:
          script === 'kana' &&
          (LONE_SMALL_TSU.test(text) || (joined != null && isLongVowel(joined, text))),
      });
      previous = { script, text, end: match.index + text.length };
    }
    cache.set(name, units);
    return units;
  };
};

export const readWrittenName = createReadName({
  readHan: () => [],
  readKana: (syllable) => [syllable],
  isLongVowel: () => false,
});

const HAN_OR_KANA = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export const needsReadings = ({ name, key, aliases }: Named): boolean =>
  [name, key, ...aliases].some((text) => HAN_OR_KANA.test(text));
