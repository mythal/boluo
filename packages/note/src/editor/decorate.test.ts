import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Text } from '@codemirror/state';
import { parseBlocks } from '../blocks';
import { decorate, type DecorateOptions } from './decorate';

const ASSET = '01930000-0000-7000-8000-000000000001';

const options: DecorateOptions = { touched: [], showsAllMarks: false, readOnly: false };

/** What is left of the source when hidden marks are gone. */
const visibleText = (source: string, given: Partial<DecorateOptions> = {}): string => {
  const doc = Text.of(source.split('\n'));
  const whole = { from: 0, to: doc.length };
  let text = '';
  let shownTo = 0;
  decorate(doc, parseBlocks(source), whole, { ...options, ...given }).between(
    0,
    doc.length,
    (from, to, { spec }) => {
      const isHidden = Object.keys(spec as object).length === 0;
      if (!isHidden) return;
      text += source.slice(shownTo, from);
      shownTo = to;
    },
  );
  return text + source.slice(shownTo);
};

const SOURCE = `## 标题\n**重点**和 \`代码\`\n> 见[渡口](https://a.com)\n![照片](asset:${ASSET})\n\`\`\`\n**原样**\n\`\`\``;

test('hides marks', () => {
  assert.equal(visibleText(SOURCE), '标题\n重点和 代码\n见渡口\n\n\n**原样**\n');
});

test('shows the marks of touched lines', () => {
  const caret = SOURCE.indexOf('重点');
  assert.equal(
    visibleText(SOURCE, { touched: [{ from: caret, to: caret }] }),
    '标题\n**重点**和 `代码`\n见渡口\n\n\n**原样**\n',
  );
  const inCode = SOURCE.indexOf('原样');
  assert.match(visibleText(SOURCE, { touched: [{ from: inCode, to: inCode }] }), /```\n.*\n```$/);
});

test('can show all marks, except for the source of images', () => {
  assert.equal(
    visibleText(SOURCE, { showsAllMarks: true }),
    SOURCE.replace(`![照片](asset:${ASSET})`, ''),
  );
});

test('only styles the lines of code in view', () => {
  const source = `\`\`\`\n${'行\n'.repeat(1000)}\`\`\``;
  const doc = Text.of(source.split('\n'));
  const decorations = decorate(doc, parseBlocks(source), { from: 100, to: 120 }, options);
  assert.ok(decorations.size < 20);
});
