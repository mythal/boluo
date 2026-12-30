import assert from 'node:assert/strict';
import test from 'node:test';
import { readKanaName } from './kanaReading';
import { isFirstMatch, matchNamed } from './match';
import type { ReadingUnit, ReadName } from './nameUnits';
import { readName } from './reading';

test('names that can be read in many ways are searched without repeating any part', () => {
  let readings = 0;
  const unit = (startsWord: boolean): ReadingUnit => ({
    script: 'kana',
    allowsInitialOnly: true,
    startsWord,
    isOptional: true,
    hanReadings: [],
    get spellings() {
      readings++;
      return ['a', 'aa'];
    },
  });
  const units = Array.from({ length: 25 }, (_, index) => unit(index === 0));
  const readName: ReadName = () => units;
  const items = [{ name: 'あ', key: 'x', aliases: [] }];
  assert.deepEqual(matchNamed('a'.repeat(20) + 'b', items, readName), []);
  assert.ok(readings < 5000, String(readings));
  assert.deepEqual(matchNamed('a'.repeat(20), items, readName), items);
});

test('without pinyin, kana can still be typed in romaji', () => {
  const kanji = { name: '桜', key: 'x', aliases: [] };
  const kana = { name: 'さくら', key: 'y', aliases: [] };
  assert.deepEqual(matchNamed('ying', [kanji, kana], readName), [kanji]);
  assert.deepEqual(matchNamed('ying', [kanji, kana], readKanaName), []);
  assert.deepEqual(matchNamed('sak', [kanji, kana], readKanaName), [kana]);
});

test('the first match is the item that is listed first', () => {
  const item = (name: string, key: string, age: number) => ({ name, key, aliases: [], age });
  const items = [
    item('多鲁', 'duolu', 1),
    item('多鲁', 'dolu', 3),
    item('多鲁', 'dora', 3),
    item('Dl', 'x', 2),
    item('達拉', 'dl', 0),
  ];
  const unlisted = item('多鲁', 'duolu', 9);
  const oldestFirst = (a: { age: number }, b: { age: number }) => b.age - a.age;
  for (const query of ['d', 'dl', 'do', 'duo', '多鲁', 'DORA', 'x', 'z', '', 'd'.repeat(30)]) {
    for (const compare of [undefined, oldestFirst]) {
      const [first] = matchNamed(query, items, readName, compare);
      assert.deepEqual(
        items.filter((item) => isFirstMatch(item, query, items, readName, compare)),
        first == null ? [] : [first],
        query,
      );
    }
    assert.equal(isFirstMatch(unlisted, query, items, readName), false, query);
  }
});

const named = (name: string) => ({ name, key: '-', aliases: [] });

test('names found from their start come first, then those with whole syllables', () => {
  const middle = named('李方');
  const initials = named('福安歌');
  const whole = named('方');
  const listed = matchNamed('fang', [middle, initials, whole], readName);
  assert.deepEqual(listed, [whole, initials, middle]);
});

test('two letters are not looked for in the middle of a name', () => {
  assert.deepEqual(matchNamed('fa', [named('李方')], readName), []);
});

test('syllables are typed whole or as an initial, except for the last one', () => {
  const name = named('福安歌');
  for (const query of ['fuange', 'fag', 'fuang']) {
    assert.deepEqual(matchNamed(query, [name], readName), [name], query);
  }
  assert.deepEqual(matchNamed('faan', [named('方安歌')], readName), []);
});
