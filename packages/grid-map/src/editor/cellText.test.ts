import assert from 'node:assert/strict';
import test from 'node:test';
import { graphemes } from '../text';
import { fitText } from './cellText';

const AREA = { width: 0.8, height: 0.66 };
const widthOf = (text: string) =>
  graphemes(text).reduce((sum, part) => sum + (/^[\x20-\x7e]$/.test(part) ? 0.55 : 1), 0);
const layout = (text: string) => fitText(text, AREA, widthOf);
const lines = (text: string) => layout(text).lines.join('/');

test('text breaks when that makes it clearly larger', () => {
  assert.equal(lines('四个字符'), '四个/字符');
  assert.equal(lines('第2仓库'), '第2/仓库');
  assert.equal(lines('仓库2号'), '仓库/2号');
  assert.equal(lines('🐺🐺🐺🐺'), '🐺🐺/🐺🐺');
});

test('text stays whole when breaking gains little', () => {
  for (const text of ['狼', '地精', '哥布林', '3号门', '12仓库', '快跑！！'])
    assert.equal(lines(text), text);
});

test('words, numbers and punctuation stay together', () => {
  assert.equal(lines('WWWW'), 'WWWW');
  assert.equal(fitText('1234', { width: 0.2, height: 1 }, widthOf).lines.length, 1);
  const narrow = (text: string) =>
    fitText(text, { width: 0.4, height: 1 }, widthOf).lines.join('/');
  assert.equal(narrow('门12'), '门/12');
  assert.equal(narrow('快跑！'), '快/跑！');
  assert.equal(narrow('大王（伪'), '大王/（伪');
  assert.equal(narrow('大（王伪'), '大（王伪');
});

test('lines are measured like the whole text', () => {
  const calls: unknown[][] = [];
  fitText('四个字符', AREA, (...args) => {
    calls.push(args);
    return 1;
  });
  assert.ok(calls.length > 1);
  for (const args of calls) assert.equal(args.length, 1);
});

test('every layout fits its area', () => {
  for (const text of ['狼', '地精', '哥布林', '四个字符', 'Thug', 'WWWW', '第2仓库']) {
    const { lines, fontSize } = layout(text);
    const height = fontSize * (1 + (lines.length - 1) * 1.05);
    assert.ok(height <= AREA.height + 1e-9, text);
    for (const line of lines) assert.ok(widthOf(line) * fontSize <= AREA.width + 1e-9, text);
  }
});
