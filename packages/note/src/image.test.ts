import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatImageLine, parseImageLine } from './image';

const assetId = '01930000-0000-7000-8000-000000000001';

test('reads an image line', () => {
  assert.equal(parseImageLine(`![图](AsSeT:${assetId})`)?.assetId, assetId);
  assert.deepEqual(parseImageLine(`![旧渡口的照片](asset:${assetId})`), {
    assetId,
    description: '旧渡口的照片',
    width: null,
  });
  assert.deepEqual(parseImageLine(`![说明|400](asset:${assetId})`), {
    assetId,
    description: '说明',
    width: 400,
  });
});

test('the image must stand alone and refer to an asset', () => {
  for (const line of [
    `前面 ![a](asset:${assetId})`,
    `![a](asset:${assetId}) 后面`,
    '![a](asset:123)',
    '![a](https://example.com/a.png)',
    `[a](asset:${assetId})`,
  ]) {
    assert.equal(parseImageLine(line), null);
  }
});

test('any description survives being written and read', () => {
  const descriptions = [
    '',
    '|',
    '甲|400',
    '[门](后)',
    ']',
    '\\',
    '\\]',
    '\\\\|12',
    'C:\\图\\',
    '0|0',
    '😀 a\u2028b',
  ];
  for (const description of descriptions) {
    for (const width of [null, 1, 400]) {
      const image = { assetId, description, width };
      assert.deepEqual(parseImageLine(formatImageLine(image)), image);
    }
  }
});

test('a description stays on one line', () => {
  const line = formatImageLine({ assetId, description: '一\r\n 二\n三', width: null });
  assert.equal(parseImageLine(line)?.description, '一 二 三');
});

test('keeps a backslash that escapes nothing', () => {
  assert.equal(parseImageLine(`![a\\b](asset:${assetId})`)?.description, 'a\\b');
});
