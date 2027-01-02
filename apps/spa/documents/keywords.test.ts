import assert from 'node:assert/strict';
import test from 'node:test';
import type { DocumentMetadata } from '@boluo/api';
import { parse } from '@boluo/interpreter';
import { normalizeKeyword } from '../documents/metadata';
import {
  buildKeywordIndex,
  findKeywords,
  isSameSources,
  keywordSources,
  plainTextSpans,
} from './keywords';

const note = (
  title: string,
  keywords: string[],
  archivedAt: string | null = null,
  kind: DocumentMetadata['kind'] = 'NOTE',
): Pick<DocumentMetadata, 'id' | 'title' | 'keywords' | 'archivedAt' | 'kind'> => ({
  id: title,
  title,
  kind,
  keywords: keywords.map(normalizeKeyword),
  archivedAt,
});

const findIn = (source: string, notes: ReturnType<typeof note>[]) =>
  findKeywords(
    buildKeywordIndex(keywordSources(notes)),
    source,
    plainTextSpans(parse(source).entities),
  );

const marked = (source: string, ...keywords: string[]): string[] =>
  findIn(source, [note('Note', keywords)]).map(({ start, len }) =>
    source.slice(start, start + len),
  );

test('the longest of the keywords which start at the same place wins', () => {
  assert.deepEqual(marked('他是银月城主。', '银月城', '银月城主', '银月'), ['银月城主']);
  assert.deepEqual(marked('银月城很远', '银月城', '银月城主'), ['银月城']);
});

test('an earlier keyword wins over a longer one which overlaps it', () => {
  assert.deepEqual(marked('黑银月城主', '黑银月', '银月城主'), ['黑银月']);
});

test('a keyword of Latin letters or digits only matches whole words', () => {
  assert.deepEqual(marked('The party has art.', 'art'), ['art']);
  assert.deepEqual(marked('party', 'art'), []);
  assert.deepEqual(marked('arts', 'art'), []);
  assert.deepEqual(marked('art2 and 2art', 'art'), []);
  assert.deepEqual(marked('caféart', 'art'), []);
  assert.deepEqual(marked("Art's (art)", 'art'), ['Art']);
  assert.deepEqual(marked('B12 12', '12'), ['12']);
});

test('only the side of the keyword with a Latin letter or digit needs a word boundary', () => {
  assert.deepEqual(marked('去AI社吧', 'AI社'), ['AI社']);
  assert.deepEqual(marked('OpenAI社', 'AI社'), []);
  assert.deepEqual(marked('AI社X', 'AI社'), ['AI社']);
  assert.deepEqual(marked('我找Bob聊天', 'bob'), ['Bob']);
  assert.deepEqual(marked('大魔王が来た', '魔王'), ['魔王']);
});

test('a longer keyword which ends inside of a word gives way to a shorter one', () => {
  assert.deepEqual(marked('silver keyboard', 'silver', 'silver key'), ['silver']);
});

test('ignores the case and the normalization form', () => {
  assert.deepEqual(marked('MAGIC', 'magic'), ['MAGIC']);
  assert.deepEqual(marked('the CAFE\u0301!', 'caf\u00e9'), ['CAFE\u0301']);
  assert.deepEqual(marked('the caf\u00e9!', 'cafe\u0301'), ['caf\u00e9']);
  assert.deepEqual(marked('\u304b\u3099く', 'がく'), ['\u304b\u3099く']);
  assert.deepEqual(marked('\u1112\u1161\u11ab글', '한글'), ['\u1112\u1161\u11ab글']);
  assert.deepEqual(marked('ΟΔΟΣ', 'οδος'), ['ΟΔΟΣ']);
  assert.deepEqual(marked('οδος', 'ΟΔΟΣ'), ['οδος']);
});

test('positions stay right after text whose length changes when folded', () => {
  const source = 'İİ cafe\u0301 İstanbul 银月城 end';
  assert.deepEqual(marked(source, 'İstanbul', '银月城', 'end'), ['İstanbul', '银月城', 'end']);
});

test('never splits a character from its marks', () => {
  assert.deepEqual(marked('x\u030c', 'x'), []);
  assert.deepEqual(marked('e\u0301', 'e'), []);
  assert.deepEqual(marked('🐉来了', '🐉'), ['🐉']);
});

test('marks only the first mention of each keyword in a message', () => {
  const hits = findIn('银月城，**银月城**，*黑塔*，黑塔', [note('Note', ['银月城', '黑塔'])]);
  assert.deepEqual(
    hits.map(({ start }) => start),
    [0, 13],
  );
});

test('a repeated mention does not fall back to a shorter keyword within it', () => {
  const hits = findIn('银月城主和银月城主', [note('Note', ['银月城', '银月城主'])]);
  assert.deepEqual(
    hits.map(({ start, len }) => [start, len]),
    [[0, 4]],
  );
});

test('finds keywords in emphasized text', () => {
  assert.deepEqual(marked('**银月城** *黑塔* ***古井***', '银月城', '黑塔', '古井'), [
    '银月城',
    '黑塔',
    '古井',
  ]);
});

test('does not match across different styles', () => {
  assert.deepEqual(marked('银月**城**', '银月城'), []);
});

test('skips links, code and rolls', () => {
  assert.deepEqual(
    marked(
      '`tower` [tower](https://example.com) https://example.com/tower {1d20}',
      'tower',
      '1d20',
      'example',
    ),
    [],
  );
  assert.deepEqual(marked('```\ntower\n```', 'tower'), []);
});

test('gives every document which shares the keyword, preserving kind and sorted by title', () => {
  const hits = findIn('银月城', [
    note('B', ['银月城'], null, 'GRID_MAP'),
    note('A', ['银月城']),
    note('C', ['黑塔']),
  ]);
  assert.deepEqual(
    hits.map(({ documents }) => documents),
    [
      [
        { id: 'A', title: 'A', kind: 'NOTE' },
        { id: 'B', title: 'B', kind: 'GRID_MAP' },
      ],
    ],
  );
});

test('archived notes are left out', () => {
  assert.deepEqual(findIn('银月城', [note('A', ['银月城'], '2026-01-01T00:00:00Z')]), []);
});

test('only what the index is built from makes a difference', () => {
  const isSame = (a: ReturnType<typeof note>[], b: ReturnType<typeof note>[]) =>
    isSameSources(keywordSources(a), keywordSources(b));
  const tower = note('Tower', ['黑塔', '塔']);
  const city = note('City', ['银月城']);
  const archived = note('Old', ['旧'], '2026-01-01T00:00:00Z');
  assert.equal(
    isSame([tower, city], [{ ...city }, { ...tower }, archived, note('Empty', [])]),
    true,
  );
  assert.equal(isSame([tower], [{ ...tower, title: 'Black Tower' }]), false);
  assert.equal(isSame([tower], [{ ...tower, kind: 'GRID_MAP' }]), false);
  assert.equal(isSame([tower], [{ ...tower, keywords: ['黑塔'] }]), false);
  assert.equal(isSame([tower], [{ ...tower, keywords: ['黑塔', '高塔'] }]), false);
  assert.equal(isSame([tower, city], [tower]), false);
});
