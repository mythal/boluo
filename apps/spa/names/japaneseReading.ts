// The table of readings is large, so only import this module lazily, as `useLoadReadings` does.
import { toKatakana } from 'wanakana';
import { createReadNameWithKana, isLongVowel, readKana } from './kanaReading';
import mozcSingleKanji from './mozcSingleKanji.json';

const readingsByKanji = new Map<string, string[]>();
for (const [reading, kanji] of Object.entries(mozcSingleKanji.kanjiByReading)) {
  for (const character of kanji) {
    const readings = readingsByKanji.get(character);
    if (readings) readings.push(reading);
    else readingsByKanji.set(character, [reading]);
  }
}

const isRomaji = (reading: string): boolean => /^[a-z]+$/.test(reading);

const spellInRomaji = (reading: string): string[] => {
  const syllables = reading.match(/っ?[ぁ-ゖ][ゃゅょぁぃぅぇぉ]?ー*/g) ?? [];
  return syllables.reduce<string[]>(
    (typed, syllable, index) => {
      const spellings = readKana(syllable).filter(isRomaji);
      const canBeOmitted = index > 0 && isLongVowel(syllables[index - 1]!, syllable);
      if (canBeOmitted) spellings.push('');
      return typed.flatMap((before) => spellings.map((spelling) => before + spelling));
    },
    [''],
  );
};

const replaceLastKanaWithSmallTsu = (reading: string): string[] => {
  if (!/.[つちくき]$/.test(reading)) return [];
  const stem = reading.slice(0, -1);
  const nextConsonants = /[つち]$/.test(reading) ? ['t', 'k', 's', 'p'] : ['k'];
  return [
    `${stem}っ`,
    toKatakana(`${stem}っ`),
    ...spellInRomaji(stem).flatMap((typed) => nextConsonants.map((consonant) => typed + consonant)),
  ];
};

const readHan = (character: string): string[] => {
  const readings = readingsByKanji.get(character) ?? [];
  return [
    ...new Set([
      ...readings.flatMap((reading) => [reading, toKatakana(reading), ...spellInRomaji(reading)]),
      ...readings.flatMap(replaceLastKanaWithSmallTsu),
    ]),
  ];
};

// Japanese is abbreviated by kana (`kwsk` for 詳しく) or by word, not by kanji.
export const readNameInJapanese = createReadNameWithKana({
  readHan,
  allowsHanInitials: false,
});
