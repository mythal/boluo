import assert from 'node:assert/strict';
import test from 'node:test';
import { findStateNames, normalizeVariableLookupKey, parse, parseRollFormula } from './index';

const formula = parseRollFormula('d20+a+b');
assert.ok(formula);
const presets = {
  [normalizeVariableLookupKey('攻击')]: {
    name: '攻击',
    data: { kind: 'formula' as const, params: [{ name: 'a' }, { name: 'b' }], formula },
  },
};

/** `|` is the caret. Lists each possible name with its place. */
const names = (marked: string): string => {
  const caret = marked.indexOf('|');
  const source = marked.replace('|', '');
  return findStateNames(source, caret, { presets })
    .map(({ start, place }) => `${source.slice(start, caret)}:${place}`)
    .join(' ');
};

test('names are found where a command or braces read a state', () => {
  for (const [source, expected] of [
    ['.st li|', 'li:Update'],
    ['.st力|', '力:Update'],
    ['.st hp-3, li|', 'li:Update'],
    ['.st hp 5 li|', 'li:Update'],
    ['.st hp=li|', 'li:Value'],
    ['.st hp-li|', 'li:Value'],
    ['.st hp-生命 |', ':Update'],
    ['.st del 生命 |', ':Existing'],
    ['.st hp=(1d6+li|', 'li:Value'],
    ['.st 力量60/li|', 'li:Value'],
    ['.st del li|', 'li:Existing'],
    ['.st del hp li|', 'li:Existing'],
    ['.r li|', 'li:Value'],
    ['.r d20+li|', 'li:Value'],
    ['.r (d20+li|', 'li:Value'],
    ['.r (d20+li|)', 'li:Value'],
    ['.r li+mj|', 'mj:Value'],
    ['.r coc li|', 'li:Value'],
    ['.ra li|', 'li:Value'],
    ['.ra侦|', '侦:Value'],
    ['.rh d20+li|', 'li:Value'],
    ['.攻击 li|', 'li:Value'],
    ['.攻击 5 li|', 'li:Value'],
    ['.r 攻击 5 li|', 'li:Value'],
    ['你好 {li|', 'li:Value'],
    ['{li|}', 'li:Value'],
    ['【li|', 'li:Value'],
    ['｛li|｝', 'li:Value'],
    ['{hp} {hp+li|} {hp}', 'li:Value'],
    ['.r d20 {li|', 'li:Value'],
    ['`a` {li|', 'li:Value'],
    ['.r (li|', 'li:Value'],
    ['.r 2*(li|', 'li:Value'],
    ['{攻击 5 li|', 'li:Value'],
    ['.as @x; .st li|', 'li:Update'],
  ] as const) {
    assert.equal(names(source), expected, source);
  }
});

test('a name after a value may also be one name with it', () => {
  assert.equal(names('.st 力量60mj|'), '力量60mj:Update mj:Update');
});

test('nothing is found in text, in the middle of a word or in other syntax', () => {
  for (const source of [
    'li|',
    '.li|',
    '.me li|',
    '.sthp|',
    '.rli|',
    '.r d20 li|',
    '.r d20+5 li|',
    '.ra 50 li|',
    '.攻击 1 2 li|',
    '.r 3li|',
    '.r d20|',
    '.r 攻击|',
    '.st li|liang',
    '.st 生命 |',
    '.st 生命  |',
    '`{li|}`',
    '`{li|',
    '```\nif {li|',
    '.r hello li|',
    '.r 50 li|',
    '.r 力量 li|',
    '{hello li|',
    '{hp}|',
    '{hp\nli|',
  ]) {
    assert.equal(names(source), '', source);
  }
});

test('a place that expects a state is known before it is typed', () => {
  const expects = (source: string) =>
    findStateNames(source, source.length, { presets }).some(({ expectsState }) => expectsState);
  for (const source of [
    '.st ',
    '.st hp 5\n.st ',
    '.st show ',
    '.st del ',
    '.ra ',
    '{',
    '你好【',
    '.me ｛',
    '.r d20 {',
  ]) {
    assert.equal(expects(source), true, source);
  }
  for (const source of [
    '',
    '.st',
    '.st hp 5 ',

    '.st del hp ',
    '.r ',
    '.ra',
    '.ra 50 ',
    '.攻击 ',
    '{ ',
    '{hp+',
  ]) {
    assert.equal(expects(source), false, source);
  }
});

test('braces can be read with a space before they close', () => {
  const variables = { [normalizeVariableLookupKey('力量')]: 60 };
  for (const source of ['{力量 }', '【力量 】', '{d20 + 力量 }', '{攻击 1 2 }']) {
    const { entities } = parse(source, { defaultDiceFace: 20, variables, presets });
    assert.equal(entities.at(-1)?.type, 'Expr', source);
  }
});
