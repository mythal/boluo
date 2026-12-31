import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Inline, parseInline } from './inline';

const marksOf = (source: string, { from, to, content }: Inline) => [
  source.slice(from, content.from),
  source.slice(content.from, content.to),
  source.slice(content.to, to),
];

test('bold that ends in Chinese punctuation', () => {
  const source = '**注意。**然后';
  const [strong, ...others] = parseInline(source);
  assert.equal(strong?.type, 'Strong');
  assert.deepEqual(marksOf(source, strong), ['**', '注意。', '**']);
  assert.deepEqual(others, []);
});

test('finds the marks of links', () => {
  const source = '见[渡口](https://example.com/a)和 https://example.com/b';
  const links = parseInline(source);
  assert.deepEqual(
    links.map((link) => [link.type === 'Link' && link.href, ...marksOf(source, link)]),
    [
      ['https://example.com/a', '[', '渡口', '](https://example.com/a)'],
      ['https://example.com/b', '', 'https://example.com/b', ''],
    ],
  );
});

test('a link cannot run a script', () => {
  assert.deepEqual(parseInline('[a](javascript:alert`1`)'), []);
  assert.deepEqual(parseInline('[a](JavaScript:x)'), []);
});

test('moves offsets into the note', () => {
  const [code] = parseInline('😀 `a`', 100);
  assert.deepEqual(code, { type: 'Code', from: 103, to: 106, content: { from: 104, to: 105 } });
});

test('dice, commands and variables are text', () => {
  for (const source of ['{1d6}', '【力量】', '.r 1d20', '.me 走了', '$[力量]', '.st hp 3']) {
    assert.deepEqual(parseInline(source), []);
  }
});

test('reads each kind of markup', () => {
  const contents = (source: string) =>
    parseInline(source).map(({ type, content }) => [type, source.slice(content.from, content.to)]);
  assert.deepEqual(contents('他说**“走吧！”**，*就*走了'), [
    ['Strong', '“走吧！”'],
    ['Emphasis', '就'],
  ]);
  assert.deepEqual(contents('😀***又粗又斜***和 `**代码**`'), [
    ['StrongEmphasis', '又粗又斜'],
    ['Code', '**代码**'],
  ]);
  assert.deepEqual(contents('这是`重点`。'), [['Code', '重点']]);
  assert.deepEqual(contents('这是~~错字~~和||真相||。'), [
    ['Strike', '错字'],
    ['Spoiler', '真相'],
  ]);
  assert.deepEqual(contents('```一行代码``` 后面'), [['Code', '一行代码']]);
  const [fenced] = parseInline('看 ```一行代码``` 后面');
  assert.ok(fenced != null);
  assert.deepEqual(marksOf('看 ```一行代码``` 后面', fenced), ['```', '一行代码', '```']);
  const [starStrong] = parseInline('*****');
  assert.ok(starStrong != null);
  assert.deepEqual(marksOf('*****', starStrong), ['**', '*', '**']);
  for (const source of ['**没有结束', '* 不是', '``````', '[空]()']) {
    assert.deepEqual(contents(source), [], source);
  }
});
