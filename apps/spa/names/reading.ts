// The pinyin dictionary is large, so only import this module lazily, as `useLoadReadings` does.
import { pinyin } from 'pinyin-pro';
import { isLongVowel, readKana } from './kanaReading';
import { createReadName } from './nameUnits';

const readHan = (character: string): string[] =>
  pinyin(character, { multiple: true, toneType: 'none', type: 'array', v: true })
    .filter((reading) => /^[a-z]+$/.test(reading))
    .flatMap((reading) => (reading.includes('v') ? [reading, reading.replace('v', 'u')] : reading));

export const readName = createReadName({ readHan, readKana, isLongVowel });
