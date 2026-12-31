import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Block, findCoverImage, parseBlocks } from './blocks';

const ASSET = '01930000-0000-7000-8000-000000000001';

const describe = (source: string) =>
  parseBlocks(source).map((block) => {
    if (block.type === 'Image') return [block.type, block.image.description];
    const content = source.slice(block.content.from, block.content.to);
    if (block.type === 'Heading') return [`Heading${block.level}`, content];
    if (block.type !== 'ListItem') return [block.type, content];
    return [block.ordered ? 'Ordered' : 'Bullet', block.depth, content];
  });

test('reads one block per line and skips blank lines', () => {
  assert.deepEqual(
    describe(`# 旧渡口\n\n### 人物\n> 小心**船夫**\n正文\n![照片|400](asset:${ASSET})\n>没有空格`),
    [
      ['Heading1', '旧渡口'],
      ['Heading3', '人物'],
      ['Quote', '小心**船夫**'],
      ['Paragraph', '正文'],
      ['Image', '照片'],
      ['Quote', '没有空格'],
    ],
  );
});

test('blocks cover their lines', () => {
  const source = '# 一\n\n  - 😀二\n```\n三\n```\n四';
  const covered = parseBlocks(source).map(({ from, to }) => source.slice(from, to));
  assert.deepEqual(covered, ['# 一', '  - 😀二', '```\n三\n```', '四']);
});

test('needs a space after the mark of a heading or a list item', () => {
  for (const line of ['#标签', '#### 四级', '-1', '1.5 倍', '**粗**', '-', '#']) {
    assert.deepEqual(describe(line), [['Paragraph', line]]);
  }
  assert.deepEqual(describe('- '), [['Bullet', 0, '']]);
});

test('nests list items by indentation', () => {
  assert.deepEqual(
    describe('- a\n  1. b\n\n     - c\n  2) d\n- e\n    - f\n  - g\n文字\n  - h').map((item) =>
      item.join(' '),
    ),
    [
      'Bullet 0 a',
      'Ordered 1 b',
      'Bullet 2 c',
      'Ordered 1 d',
      'Bullet 0 e',
      'Bullet 1 f',
      'Bullet 1 g',
      'Paragraph 文字',
      'Bullet 0 h',
    ],
  );
});

test('finds the marker of a nested item', () => {
  const source = '- a\n  12. b';
  const item = parseBlocks(source)[1] as Extract<Block, { type: 'ListItem' }>;
  assert.equal(source.slice(item.marker.from, item.marker.to), '12.');
});

test('reads nothing inside of code', () => {
  assert.deepEqual(describe('```地图\n# 墙\n\n- 门\n```\n后面'), [
    ['CodeBlock', '# 墙\n\n- 门'],
    ['Paragraph', '后面'],
  ]);
  assert.deepEqual(describe('```\n```'), [['CodeBlock', '']]);
});

test('a fence that is never closed is text, as in chat', () => {
  assert.deepEqual(describe('```\n一\n```\n```\n# 二'), [
    ['CodeBlock', '一'],
    ['Paragraph', '```'],
    ['Heading1', '二'],
  ]);
});

// The same cases as for `cover_asset` in `crates/server/src/documents/note.rs`.
test('the cover is the first image outside of code', () => {
  const second = '01930000-0000-7000-8000-000000000002';
  const cases: [string, string | null][] = [
    [`![Portrait|240](AsSeT:${ASSET})\nIntro\n![](asset:${second})`, ASSET],
    [`\`\`\`\n![](asset:${ASSET})\n\`\`\`\n![](asset:${second})`, second],
    [`\`\`\`\n![](asset:${ASSET})`, ASSET],
    [`${'字'.repeat(1000)}\n![](asset:${ASSET})`, ASSET],
    [`Inline ![](asset:${ASSET})\n- ![](asset:${ASSET})`, null],
    ['', null],
  ];
  for (const [source, expected] of cases) {
    assert.equal(findCoverImage(source)?.assetId ?? null, expected, source);
  }
});
