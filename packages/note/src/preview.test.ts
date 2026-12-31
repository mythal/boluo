import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractNotePreview, type PreviewBlock, type PreviewInline } from './preview';

const ASSET_1 = '01930000-0000-7000-8000-000000000001';
const ASSET_2 = '01930000-0000-7000-8000-000000000002';

const plainText = (content: readonly PreviewInline[]): string =>
  content.map((segment) => segment.text).join('');

const blockText = (block: PreviewBlock): string => {
  if (block.type === 'Image') return `[Image:${block.image.assetId}]`;
  if (block.type === 'CodeBlock') return block.code;
  return plainText(block.content);
};

const stripInline = (content: readonly PreviewInline[]) =>
  content.map((segment) =>
    segment.type === 'Link'
      ? { type: segment.type, text: segment.text, href: segment.href }
      : { type: segment.type, text: segment.text },
  );

test('parses rich blocks and inline formatting without truncating short notes', () => {
  const source = [
    '# 线索清单',
    '1. 恒兴当铺：三张**无日期船票**，见[记录](https://example.com/a)。',
    '  - 背面有`道林纸`印记',
    '> 小心*船夫*',
    '```',
    '永济号 10/17',
    '```',
  ].join('\n');

  const preview = extractNotePreview(source);
  assert.equal(preview.firstImage, null);
  assert.equal(preview.truncated, false);
  assert.equal(preview.blocks.length, 5);
  assert.equal(preview.blocks[0]?.type, 'Heading');
  assert.equal(preview.blocks[0].level, 1);
  assert.deepEqual(stripInline(preview.blocks[0].content), [{ type: 'Text', text: '线索清单' }]);
  assert.equal(preview.blocks[1]?.type, 'ListItem');
  assert.equal(preview.blocks[1].ordered, true);
  assert.equal(preview.blocks[1].depth, 0);
  assert.equal(preview.blocks[1].marker, '1.');
  assert.deepEqual(stripInline(preview.blocks[1].content), [
    { type: 'Text', text: '恒兴当铺：三张' },
    { type: 'Strong', text: '无日期船票' },
    { type: 'Text', text: '，见' },
    { type: 'Link', text: '记录', href: 'https://example.com/a' },
    { type: 'Text', text: '。' },
  ]);
  assert.equal(preview.blocks[2]?.type, 'ListItem');
  assert.equal(preview.blocks[2].ordered, false);
  assert.equal(preview.blocks[2].depth, 1);
  assert.equal(preview.blocks[2].marker, '-');
  assert.deepEqual(stripInline(preview.blocks[2].content), [
    { type: 'Text', text: '背面有' },
    { type: 'Code', text: '道林纸' },
    { type: 'Text', text: '印记' },
  ]);
  assert.equal(preview.blocks[3]?.type, 'Quote');
  assert.deepEqual(stripInline(preview.blocks[3].content), [
    { type: 'Text', text: '小心' },
    { type: 'Emphasis', text: '船夫' },
  ]);
  assert.equal(preview.blocks[4]?.type, 'CodeBlock');
  assert.equal(preview.blocks[4].code, '永济号 10/17');
});

test('lifts the first image and keeps later images in body flow', () => {
  const source = [
    `![旧渡口照片|400](asset:${ASSET_1})`,
    '第一段线索说明。',
    `![第二张图](asset:${ASSET_2})`,
    '第二段补充。',
  ].join('\n\n');

  const preview = extractNotePreview(source);
  assert.deepEqual(preview.firstImage, {
    assetId: ASSET_1,
    description: '旧渡口照片',
    width: 400,
  });
  assert.equal(preview.truncated, false);
  assert.deepEqual(preview.blocks.map(blockText), [
    '第一段线索说明。',
    `[Image:${ASSET_2}]`,
    '第二段补充。',
  ]);
});

test('stops on a complete paragraph boundary instead of cutting mid-paragraph', () => {
  const p1 = '甲'.repeat(180);
  const p2 = '乙'.repeat(180);
  const p3 = '丙'.repeat(250);
  const preview = extractNotePreview(`${p1}\n\n${p2}\n\n${p3}`, 500);

  assert.equal(preview.truncated, true);
  assert.deepEqual(preview.blocks.map(blockText), [p1, p2]);
  assert.ok(preview.teaser != null);
  assert.equal(preview.teaser.type, 'Paragraph');
  assert.equal(blockText(preview.teaser), '丙'.repeat(140));
});

test('allows a small overshoot to keep a short final paragraph whole', () => {
  const p1 = '甲'.repeat(400);
  const p2 = '乙'.repeat(140);
  const preview = extractNotePreview(`${p1}\n\n${p2}`, 500);

  assert.equal(preview.truncated, false);
  assert.equal(preview.teaser, null);
  assert.deepEqual(preview.blocks.map(blockText), [p1, p2]);
});

test('drops an orphan heading and uses it as the teaser when stopping before its body', () => {
  const p1 = '甲'.repeat(360);
  const source = [p1, '## 后续调查', `![后续照片](asset:${ASSET_1})`, '乙'.repeat(300)].join(
    '\n\n',
  );

  const preview = extractNotePreview(source, 500);
  assert.equal(preview.truncated, true);
  assert.equal(preview.firstImage, null);
  assert.deepEqual(preview.blocks.map(blockText), [p1]);
  assert.equal(preview.teaser?.type, 'Heading');
  assert.equal(blockText(preview.teaser), '后续调查');
});

test('does not pull an image that appears past the preview cutoff', () => {
  const p1 = '甲'.repeat(520);
  const source = `${p1}\n\n![远处的图](asset:${ASSET_1})`;

  const preview = extractNotePreview(source, 500);
  assert.equal(preview.truncated, true);
  assert.equal(preview.firstImage, null);
  assert.deepEqual(preview.blocks.map(blockText), [p1]);
});

test('trims a single oversized paragraph cleanly on a sentence boundary without breaking markup', () => {
  const sentence1 = `${'调查记录内容'.repeat(60)}。`;
  const sentence2 = `后续包含**重点线索**以及${'很多细节描述'.repeat(40)}。`;
  const preview = extractNotePreview(`# 摘要\n${sentence1}${sentence2}`, 500);

  assert.equal(preview.truncated, true);
  assert.equal(preview.teaser, null);
  assert.equal(preview.blocks.length, 2);
  assert.equal(blockText(preview.blocks[0]!), '摘要');
  const body = blockText(preview.blocks[1]!);
  assert.equal(body, sentence1);
});

test('does not slice inside a link when trimming an oversized paragraph', () => {
  const intro = '记录'.repeat(180);
  const tail = '以及更多后续说明内容。'.repeat(20);
  const withComma = `${intro}，参考[完整档案页面](https://example.com/archive/full)${tail}`;
  const previewComma = extractNotePreview(withComma, 365);

  assert.equal(previewComma.truncated, true);
  const [blockComma] = previewComma.blocks;
  assert.equal(blockComma?.type, 'Paragraph');
  assert.ok(blockComma.content.every((seg) => seg.type !== 'Link'));
  assert.equal(blockText(blockComma), `${intro}，`);

  const withoutComma = `${intro}参考[完整档案页面](https://example.com/archive/full)${tail}`;
  const previewNoComma = extractNotePreview(withoutComma, 365);
  assert.equal(previewNoComma.truncated, true);
  const [blockNoComma] = previewNoComma.blocks;
  assert.equal(blockNoComma?.type, 'Paragraph');
  assert.ok(blockNoComma.content.every((seg) => seg.type !== 'Link'));
  assert.equal(blockText(blockNoComma), `${intro}参考`);
});

test('does not split surrogate pairs when forced to hard-trim', () => {
  const source = '😀'.repeat(300);
  const preview = extractNotePreview(source, 501);

  assert.equal(preview.truncated, true);
  const [block] = preview.blocks;
  assert.equal(block?.type, 'Paragraph');
  const text = blockText(block);
  assert.equal(text.length, 500);
  assert.equal(text, '😀'.repeat(250));
});

test('trims an oversized leading code block by complete lines', () => {
  const lines = Array.from({ length: 20 }, (_, i) => `line-${i + 1}: ${'x'.repeat(30)}`);
  const preview = extractNotePreview(`\`\`\`\n${lines.join('\n')}\n\`\`\``, 200);

  assert.equal(preview.truncated, true);
  const [block] = preview.blocks;
  assert.equal(block?.type, 'CodeBlock');
  const keptLines = block.code.split('\n');
  assert.ok(keptLines.length >= 1 && keptLines.length < 20);
  assert.equal(keptLines[0], lines[0]);
});
