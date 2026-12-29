// The pinyin dictionary is large, so only import this module lazily, as `useLoadReadings` does.
import type { DoublePinyinName } from '@boluo/settings';
import { pinyin } from 'pinyin-pro';
import { createDoublePinyin } from './doublePinyin';
import { createReadNameWithKana } from './kanaReading';
import type { ReadName } from './nameUnits';

const readSyllables = (character: string): string[] =>
  pinyin(character, { multiple: true, toneType: 'none', type: 'array', v: true }).filter(
    (reading) => /^[a-z]+$/.test(reading),
  );

const readHan = (character: string): string[] =>
  readSyllables(character).flatMap((reading) =>
    reading.includes('v') ? [reading, reading.replace('v', 'u')] : reading,
  );

export const readName = createReadNameWithKana({ readHan, allowsHanInitials: true });

export const createReadNameInDoublePinyin = (name: DoublePinyinName): ReadName => {
  const typeSyllable = createDoublePinyin(name);
  return createReadNameWithKana({
    readHan: (character) => [...new Set(readSyllables(character).flatMap(typeSyllable))],
    allowsHanInitials: true,
  });
};
