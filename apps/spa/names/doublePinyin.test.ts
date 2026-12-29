import assert from 'node:assert/strict';
import test from 'node:test';
import type { DoublePinyinName } from '@boluo/settings';
import { createDoublePinyin } from './doublePinyin';
import { matchNamed, shortestSelectingText } from './match';
import { createReadNameInDoublePinyin } from './reading';

test('syllables are typed as in each scheme', () => {
  const syllables = 'zhuang chuai shei xiong lve lv ju bo duo ying a er ang ou';
  const expected: Record<DoublePinyinName, string> = {
    xiaohe: 'vl ik uw xs lt lv ju bo do yk aa er ah ou',
    ziranma: 'vd iy uz xs lt lv ju bo do yy aa er ah ou',
    microsoft: 'vd iy uz xs lt,lv ly ju bo do y oa,aa or,er oh,ah ob',
  };
  for (const [name, keys] of Object.entries(expected)) {
    const typeSyllable = createDoublePinyin(name as DoublePinyinName);
    const typed = syllables.split(' ').map((syllable) => typeSyllable(syllable).join());
    assert.equal(typed.join(' '), keys, name);
  }
});

test('names are matched by double pinyin instead of full pinyin', () => {
  const readName = createReadNameInDoublePinyin('xiaohe');
  const zhang = { name: '张三', key: 'x', aliases: [] };
  const zeng = { name: '曾四', key: 'y', aliases: [] };
  const match = (query: string) => matchNamed(query, [zhang, zeng], readName);
  for (const query of ['v', 'vh', 'vs', 'vhs', 'vhsj', 'vh sj']) {
    assert.deepEqual(match(query), [zhang], query);
  }
  assert.deepEqual(match('z'), [zeng]);
  assert.deepEqual(match('zhang'), []);
});

test('hints show the keys of the scheme', () => {
  const readName = createReadNameInDoublePinyin('xiaohe');
  const items = ['张三', '钟离'].map((name) => ({ name, key: name, aliases: [] }));
  const selectsSecond = (text: string) => matchNamed(text, items, readName)[0] === items[1];
  assert.equal(shortestSelectingText(items[1]!, 'v', readName, selectsSecond), 'vl');
});

test('a name with a syllable on the semicolon is found without it', () => {
  const readName = createReadNameInDoublePinyin('microsoft');
  const items = [{ name: '丁一', key: 'x', aliases: [] }];
  assert.deepEqual(matchNamed('dyi', items, readName), items);
});

test('the initial of a syllable typed with one key twice ranks below a whole syllable', () => {
  const readName = createReadNameInDoublePinyin('xiaohe');
  const cases = [
    ['gd', '更大', '改'],
    ['ud', '书大', '晒'],
    ['id', '吃大', '拆'],
  ] as const;
  for (const [query, initials, whole] of cases) {
    const items = [initials, whole].map((name) => ({ name, key: '-', aliases: [] }));
    const listed = matchNamed(query, items, readName).map(({ name }) => name);
    assert.deepEqual(listed, [whole, initials], query);
  }
});
