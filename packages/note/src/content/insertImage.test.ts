import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { insertImage } from './insertImage';
import { toNotePosition } from './position';

const image = (description: string) => ({
  assetId: '01930000-0000-7000-8000-000000000001',
  description,
  width: null,
});

const noteOf = (text: string): Y.Text => {
  const ytext = new Y.Doc().getText('content');
  ytext.insert(0, text);
  return ytext;
};

const show = (ytext: Y.Text) => ytext.toJSON().replace(/!\[(.*?)\]\(.*?\)/g, '<$1>');

test('puts images on lines of their own, in the order they arrive', () => {
  for (const [text, offset, expected] of [
    ['', 0, '<甲>\n<乙>\n'],
    ['一\n\n二', 2, '一\n<甲>\n<乙>\n\n二'],
    ['\n一', 0, '<甲>\n<乙>\n\n一'],
    ['一\n二', 1, '一\n<甲>\n<乙>\n二'],
    ['一', 1, '一\n<甲>\n<乙>'],
  ] as const) {
    const ytext = noteOf(text);
    const position = toNotePosition(ytext, offset);
    insertImage(ytext, position, image('甲'));
    insertImage(ytext, position, image('乙'));
    assert.equal(show(ytext), expected);
  }
});

test('follows its place while others edit', () => {
  const ytext = noteOf('一\n二\n三');
  const position = toNotePosition(ytext, 3);
  ytext.insert(0, '新的\n');
  ytext.insert(ytext.length, '后面');
  insertImage(ytext, position, image('甲'));
  assert.equal(show(ytext), '新的\n一\n二\n<甲>\n三后面');
});

test('still goes in after its line is gone', () => {
  const ytext = noteOf('一\n二\n三');
  const position = toNotePosition(ytext, 3);
  ytext.delete(1, 2);
  insertImage(ytext, position, image('甲'));
  assert.equal(show(ytext), '一\n<甲>\n三');
});
