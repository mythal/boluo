import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { diffTexts } from './diff';
import { toNotePosition, toOffset } from './position';
import { replaceText } from './replaceText';

const apply = (text: string, changes: ReturnType<typeof diffTexts>): string => {
  let result = '';
  let copiedTo = 0;
  for (const { from, to, insert } of changes) {
    assert.ok(from >= copiedTo && to >= from);
    result += text.slice(copiedTo, from) + insert;
    copiedTo = to;
  }
  return result + text.slice(copiedTo);
};

test('changes only what differs', () => {
  assert.deepEqual(diffTexts('一\n二\n三\n四\n', '一\n二改\n三\n四\n'), [
    { from: 3, to: 3, insert: '改' },
  ]);
  assert.deepEqual(diffTexts('甲\n乙\n丙\n丁', '新\n甲\n丙\n丁尾'), [
    { from: 0, to: 0, insert: '新\n' },
    { from: 2, to: 4, insert: '' },
    { from: 7, to: 7, insert: '尾' },
  ]);
  assert.deepEqual(diffTexts('同', '同'), []);
});

test('does not split surrogate pairs', () => {
  // The first halves of these are the same, and so are the second halves of the others.
  for (const [before, after] of [
    ['a😀b', 'a😁b'],
    ['a\u{1f600}b', 'a\u{1fa00}b'],
    ['😀', '😀😀'],
  ] as const) {
    const changes = diffTexts(before, after);
    assert.equal(apply(before, changes), after);
    for (const { from, to, insert } of changes) {
      for (const piece of [before.slice(0, from), before.slice(from, to), insert]) {
        assert.doesNotMatch(piece, /\p{Surrogate}/u);
      }
    }
  }
});

test('any two texts', () => {
  let seed = 1;
  const below = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
  const randomText = () =>
    Array.from(
      { length: below(12) },
      () => ['一\n', '二\n', '\n', '三', '😀', '😁\n'][below(6)],
    ).join('');
  for (let round = 0; round < 2000; round += 1) {
    const [before, after] = [randomText(), randomText()];
    assert.equal(apply(before, diffTexts(before, after)), after);
  }
});

test('large texts with nothing in common', () => {
  const lines = (prefix: string) =>
    Array.from({ length: 20_000 }, (_, index) => `${prefix}${index % 5000}\n`).join('');
  const startedAt = performance.now();
  assert.equal(apply(lines('a'), diffTexts(lines('a'), lines('b'))), lines('b'));
  assert.ok(performance.now() - startedAt < 1000);
});

test('positions elsewhere stay, and it is one transaction', () => {
  const ytext = new Y.Doc().getText();
  ytext.insert(0, '第一行\n第二行\n第三行');
  const position = toNotePosition(ytext, 9);
  let transactions = 0;
  ytext.doc!.on('afterTransaction', () => (transactions += 1));
  replaceText(ytext, '新的第一行\n第三行\n尾');
  assert.equal(ytext.toJSON(), '新的第一行\n第三行\n尾');
  assert.equal(toOffset(ytext, position), 7);
  assert.equal(transactions, 1);
});
