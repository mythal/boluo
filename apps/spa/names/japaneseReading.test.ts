import assert from 'node:assert/strict';
import test from 'node:test';
import { readNameInJapanese } from './japaneseReading';
import { matchNamed } from './match';

const matches = (query: string, name: string): boolean =>
  matchNamed(query, [{ name, key: '-', aliases: [] }], readNameInJapanese).length > 0;

const cases: Array<[behavior: string, name: string, typed: string[], notTyped: string[]]> = [
  ['kun and on readings', '桜', ['sakura', 'さくら', 'サクラ', 'ou', 's'], ['ying']],
  ['readings used in names', '服部 健太', ['hattori', 'hattorikenta', 'kenta'], ['fukuda']],
  ['both ways of romanization', '新庄', ['shinjou', 'sinzyou', 'sinjou'], []],
  ['long vowels', '東京', ['toukyou', 'tokyo', 'とうきょう'], []],
  ['long vowels in kana', 'ラーメン', ['ramen', 'raamen'], []],
  ['a reading of two equal kana', '母方', ['ははかた'], ['はかた']],
  ['a kanji that repeats the next consonant', '結果', ['kekka', 'けっか'], []],
  ['the same before other consonants', '一歩', ['ippo', 'いっぽ', 'ichiho'], []],
  ['a reading that already has the consonant', '学校', ['gakkou', 'gakko', 'がっこう'], []],
  ['voiced readings', '夜桜', ['yozakura'], []],
  ['a given name without a space', '服部健太', ['kenta', 'けんた', '健太'], ['ke', 'k']],
  ['no initials of kanji', '服部健太', ['hattorik'], ['hkt', 'hattorikt', 'hattoketa']],
  ['a repeated kanji', '人々', ['hitobito', 'ひとびと'], []],
  ['kana around kanji', '聞き耳', ['kikimimi'], ['kkm']],
];

for (const [behavior, name, typed, notTyped] of cases) {
  test(`${behavior}: ${name}`, () => {
    for (const query of typed) assert.ok(matches(query, name), query);
    for (const query of notTyped) assert.ok(!matches(query, name), query);
  });
}
