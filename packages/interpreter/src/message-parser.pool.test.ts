import assert from 'node:assert/strict';
import test from 'node:test';
import type { CountRule, ExprNode, PureExprNode } from '@boluo/api';
import { needsVariableEnvironment, parse } from './parser';
import { normalizeVariableLookupKey } from './variables';

const env = {
  defaultDiceFace: 20,
  variables: {
    [normalizeVariableLookupKey('力量')]: 3,
    [normalizeVariableLookupKey('敏捷')]: 2,
    [normalizeVariableLookupKey('侦查')]: 60,
  },
};
const nodes = (source: string): ExprNode[] =>
  parse(source, env).entities.flatMap((entity) => (entity.type === 'Expr' ? [entity.node] : []));
const num = (value: number): PureExprNode => ({ type: 'Num', value });
const strength: PureExprNode = { type: 'Variable', name: '力量', value: 3 };
const sum: PureExprNode = {
  type: 'Binary',
  op: '+',
  l: strength,
  r: { type: 'Variable', name: '敏捷', value: 2 },
};
const rule = (
  op: CountRule['op'],
  value: number | PureExprNode,
  score: CountRule['score'] = 1,
): CountRule => ({ op, value: typeof value === 'number' ? num(value) : value, score });
const pool = (
  counter: number | PureExprNode,
  again: number,
  rules: CountRule[],
  face = 10,
): ExprNode => ({
  type: 'CountRoll',
  counter: typeof counter === 'number' ? num(counter) : counter,
  face,
  again,
  rules,
});

test('dice pools for common rules', () => {
  for (const [source, expected] of [
    ['8d10e10s>=7', pool(8, 10, [rule('>=', 7)])],
    ['5d10s>=6 f=1', pool(5, 0, [rule('>=', 6), rule('=', 1, -1)])],
    ['3d10s<=7 s=1 f=10', pool(3, 0, [rule('<=', 7), rule('=', 1), rule('=', 10, -1)])],
    ['6d4s=3', pool(6, 0, [rule('=', 3)], 4)],
    ['6d4 s=3', pool(6, 0, [rule('=', 3)], 4)],
    ['7d6s>=5 b=1', pool(7, 0, [rule('>=', 5), rule('=', 1, 0)], 6)],
    ['7d6b=1 s>=5', pool(7, 0, [rule('=', 1, 0), rule('>=', 5)], 6)],
    ['8d10s>=7 s=10', pool(8, 0, [rule('>=', 7), rule('=', 10)])],
    ['2d20s<=11 s<=3 b=20', pool(2, 0, [rule('<=', 11), rule('<=', 3), rule('=', 20, 0)], 20)],
    ['d10s>=7', pool(1, 0, [rule('>=', 7)])],
  ] as const) {
    assert.deepEqual(nodes(`.r ${source}`), [expected], source);
    assert.deepEqual(nodes(`{${source}}`), [expected], source);
    assert.deepEqual(nodes(`.ww ${source}`), [expected], source);
  }
});

// Mostly the examples in the manuals of SealDice and other bots.
test('dice pools as dice bots write them', () => {
  for (const [source, expected] of [
    ['8a10', pool(8, 10, [rule('>=', 8)])],
    ['5a6', pool(5, 6, [rule('>=', 8)])],
    ['5a6q4', pool(5, 6, [rule('<=', 4)])],
    ['5a0k6', pool(5, 0, [rule('>=', 6)])],
    ['8A10 K7', pool(8, 10, [rule('>=', 7)])],
    ['10a6k4m9', pool(10, 6, [rule('>=', 4)], 9)],
    ['10a6m9k4', pool(10, 6, [rule('>=', 4)], 9)],
    ['10a5k6m7', pool(10, 5, [rule('>=', 6)], 7)],
    ['7a0m6k5', pool(7, 0, [rule('>=', 5)], 6)],
    ['8a0m8', pool(8, 0, [rule('>=', 8)], 8)],
  ] as const) {
    assert.deepEqual(nodes(`.r ${source}`), [expected], source);
    assert.deepEqual(nodes(`{${source}}`), [expected], source);
    assert.deepEqual(nodes(`.ww${source}`), [expected], source);
  }
  assert.deepEqual(nodes('.ww10a5k2m10+5'), nodes('.r 10d10e5s>=2+5'));
});

test('ordinary dice stay as they are next to dice pools', () => {
  for (const source of ['4d6', '4d6k3', '4d6 f=1', '4d6 b=1', '4d6 s', '4d6 s3']) {
    assert.deepEqual(nodes(`.r ${source}`).map(({ type }) => type)[0], 'Roll', source);
  }
});

test('dice that cannot be read are not rolled from the middle', () => {
  const types = (source: string) => parse(source, env).entities.map(({ type }) => type);
  for (const text of [
    '8d10a8',
    '8d10a10s>=7',
    '8d10a8e10',
    'd10a8',
    '8d10e10',
    '5d10a6f1:1',
    '8d10b3',
    '4d6kh3s>=5',
    '8d10a8 攻击',
  ]) {
    for (const command of ['.r', '.ww']) {
      assert.deepEqual(types(`${command} ${text}`), ['Text'], `${command} ${text}`);
    }
  }
  assert.ok(!nodes('.r 2#8d10a8').some(({ type }) => type !== 'Num'));
  assert.deepEqual(nodes('.r 1+8d10a8'), [num(1)]);
  assert.deepEqual(nodes('.r 8d10a8 1d6'), [{ type: 'Roll', counter: 1, face: 6 }]);
});

test('conditions accept every comparison spelling, with or without spaces and in either case', () => {
  for (const [op, spellings] of [
    ['=', ['=', '＝']],
    ['!=', ['!=', '≠', '！＝']],
    ['>', ['>', '＞']],
    ['<', ['<', '＜']],
    ['>=', ['>=', '≥', '＞＝']],
    ['<=', ['<=', '≤', '＜＝']],
  ] as const) {
    for (const spelling of spellings) {
      const expected = [pool(8, 10, [rule(op, 5), rule(op, 3, -1)])];
      assert.deepEqual(nodes(`.r 8d10e10 s${spelling}5 f${spelling}3`), expected, spelling);
      assert.deepEqual(nodes(`.r 8D10E10S${spelling}5F${spelling}3`), expected, spelling);
    }
  }
});

test('the number of dice and rule values may be expressions with states', () => {
  assert.deepEqual(nodes('.r (力量+敏捷)a10k(力量)'), [pool(sum, 10, [rule('>=', strength)])]);
  assert.deepEqual(nodes('.r （力量+敏捷）d10s>=8f=（力量）'), [
    pool(sum, 0, [rule('>=', 8), rule('=', strength, -1)]),
  ]);
  for (const source of [
    '.r (力量)d10s>=8',
    '.r 8d10s>=(力量)',
    '.r (力量)a10',
    '.r 8a10k(力量)',
    '.ww 力量',
  ]) {
    assert.equal(needsVariableEnvironment(source), true, source);
  }
  for (const source of ['.r 8a10k7', '.ww 8']) {
    assert.equal(needsVariableEnvironment(source), false, source);
  }
});

test('a dice pool is an operand like any other roll', () => {
  const eight = pool(8, 10, [rule('>=', 8)]);
  assert.deepEqual(nodes('.r 8a10k8+1'), [{ type: 'Binary', op: '+', l: eight, r: num(1) }]);
  assert.deepEqual(nodes('.r 2#8a10'), [{ type: 'Repeat', count: 2, node: eight }]);
  const source = '.r 8a10 k7 攻击';
  assert.deepEqual(
    parse(source, env).entities.map(({ start, len }) => source.slice(start, start + len)),
    ['8a10 k7', ' 攻击'],
  );
});

test('text that only resembles a dice pool is not one', () => {
  for (const text of [
    '3a12 房间',
    '3a12房间',
    '8a1',
    '8a01k7',
    '8a7m6k5',
    '8a0m6',
    '8a0m0k1',
    '8a10x',
    '8a10k',
    '8a10k7x',
    '8a10k7k8',
    '8a10m10k7m10',
    '8a10k=7',
    '8a10 k7x',
    '8a10000',
    '(1d4)a10',
    '力量a10',
    '6d4=3',
    '6d4s',
    '6d4s3',
    '6d4s=',
    '6d4s=3x',
    '6d4f=1',
    '6d0s=1',
    '6d4e5s=3',
    '6d4e1s=3',
    '6d4kh3s=3',
    '力量d10s>=8',
  ]) {
    assert.deepEqual(
      parse(text, env).entities.map(({ type }) => type),
      ['Text'],
      text,
    );
    assert.ok(parse(`{${text}}`, env).entities.every(({ type }) => type === 'Text'));
    for (const command of ['.r', '.ww']) {
      const found = nodes(`${command} ${text}`).map(({ type }) => type);
      assert.ok(!found.includes('CountRoll'), `${command} ${text}`);
    }
  }
});

test('.ww rolls a bare number of dice with the default conditions', () => {
  const rules = [rule('>=', 8)];
  assert.deepEqual(nodes('.ww 8'), [pool(8, 10, rules)]);
  assert.deepEqual(nodes('。WW8'), [pool(8, 10, rules)]);
  assert.deepEqual(nodes('.ww 力量+敏捷'), [pool(sum, 10, rules)]);
  assert.deepEqual(nodes('.ww 力量+敏捷 第 2 次攻击'), [pool(sum, 10, rules)]);
  assert.equal(parse('.ww 8').isRoll, true);
  const diceName = { ...env, variables: { [normalizeVariableLookupKey('d20')]: 5 } };
  assert.deepEqual(
    parse('.ww d20', diceName).entities.map((entity) => entity.type === 'Expr' && entity.node),
    [{ type: 'Roll', counter: 1, face: 20 }],
  );
  for (const source of ['.ww 8a10k7+1', '.ww (力量+敏捷)a10k7', '.ww w 5', '.ww 1d6+2']) {
    assert.deepEqual(nodes(source), nodes(source.replace('.ww', '.r')), source);
  }
  for (const source of ['.www.example.com', '.wwx 8']) {
    assert.equal(parse(source, env).isRoll, false, source);
  }
  assert.ok(!nodes('.r ww 8').some(({ type }) => type === 'CountRoll'));
});

test('existing dice pool commands are unchanged', () => {
  const base = { type: 'DicePool', fumble: 1 } as const;
  const wod = { ...base, face: 10, min: 8, critical: 10 };
  assert.deepEqual(nodes('.r w 5'), [{ ...wod, counter: 5, addition: 10 }]);
  assert.deepEqual(nodes('.r w_9 8'), [{ ...wod, counter: 8, addition: 9 }]);
  assert.deepEqual(nodes('.r sr 5'), [
    { ...base, counter: 5, face: 6, min: 5, addition: 0, critical: 6 },
  ]);
});

test('.st rejects dice pools', () => {
  for (const source of [
    '.st hp-(8d10s>=7)',
    '.st hp=8d10s>=7',
    '.st hp-(8a10k7)',
    '.st hp=8a10k7',
    '.st hp-8a10k7',
  ]) {
    assert.ok(parse(source).stateCommand?.diagnostic, source);
  }
});
