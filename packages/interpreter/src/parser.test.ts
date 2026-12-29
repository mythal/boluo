import assert from 'node:assert/strict';
import test from 'node:test';
import { parse, needsVariableEnvironment } from './parser';
import type { ExprNode } from '@boluo/api';
import { evaluate, makeRng } from './evaluate';
import { normalizeVariableLookupKey } from './variables';

test('message modifiers are reflected in the combined parse result', () => {
  const plain = parse('hello');
  assert.equal(plain.broadcast, true);
  assert.equal(plain.inGame, null);
  assert.equal(plain.isAction, false);

  const parsed = parse('.me .mute .in hello');
  assert.equal(parsed.broadcast, false);
  assert.equal(parsed.inGame, true);
  assert.equal(parsed.isAction, true);
  assert.equal(parsed.text, '.me .mute .in hello');
});

test('roll and check modifiers select the appropriate message grammar', () => {
  const env = {
    defaultDiceFace: 6,
    variables: { [normalizeVariableLookupKey('hp')]: 12 },
  };
  const roll = parse('.r d', env);
  assert.equal(roll.isRoll, true);
  assert.deepEqual(roll.entities, [
    { type: 'Expr', start: 3, len: 1, node: { type: 'Roll', counter: 1, face: 6 } },
  ]);
  const check = parse('.ra hp', env);
  assert.equal(check.isRoll, true);
  assert.deepEqual(check.entities, [
    {
      type: 'Expr',
      start: 4,
      len: 2,
      node: {
        type: 'CocRoll',
        subType: 'NORMAL',
        target: { type: 'Variable', name: 'hp', value: 12 },
      },
    },
  ]);
});

test('.rc rolls the same check as .ra', () => {
  const env = {
    defaultDiceFace: 20,
    variables: { [normalizeVariableLookupKey('侦查')]: 60 },
  };
  for (const target of [' 侦查', '侦查', ' 侦查+20 找线索', ' 侦查/2', ' 60', ' 未知', '']) {
    const rc = parse(`.rc${target}`, env);
    const ra = parse(`.ra${target}`, env);
    assert.deepEqual({ ...rc, text: ra.text }, ra, target);
  }
  assert.deepEqual(
    parse('.rcocb 60', env).entities.map((entity) => entity.type === 'Expr' && entity.node),
    [{ type: 'CocRoll', subType: 'BONUS', target: { type: 'Num', value: 60 } }],
  );
});

test('variable environment detection uses the grammar without requiring values', () => {
  for (const source of [
    'hello',
    '.r d20+2',
    '.ra 60',
    '`{hp}`',
    'https://example.com/hp',
    '.st hp=',
  ])
    assert.equal(needsVariableEnvironment(source), false, source);
  for (const source of [
    '.r d20+hp',
    '.ra 侦查',
    '.rc 侦查',
    '{hp}',
    '.r $[hp:满]',
    '.st hp:12',
    '.st show',
    '.r 2#(d20+hp)',
    '.r coc hp',
    '{hp+} then {mp}',
    // Would be an unreadable call if `hp` were a preset.
    '{hp+}',
  ])
    assert.equal(needsVariableEnvironment(source), true, source);
  assert.ok(parse('{hp}').entities.every((entity) => entity.type === 'Text'));
});

test('expressions nested too deeply are rejected without overflowing the stack', () => {
  const nested = (depth: number) => '('.repeat(depth) + '1' + ')'.repeat(depth);
  const hasExpr = (source: string) => parse(source).entities.some(({ type }) => type === 'Expr');
  const isUpdate = (source: string) => parse(source).stateCommand?.command?.type === 'Update';
  // Run twice, since a rejected input must not use up the depth allowed for the next one.
  for (let round = 0; round < 2; round += 1) {
    assert.equal(hasExpr(`.r ${'('.repeat(5000)}`), false);
    assert.equal(hasExpr(`.rc ${'('.repeat(5000)}`), hasExpr('.rc ('));
    assert.equal(isUpdate(`.st hp=${nested(5000)}`), false);
    assert.equal(isUpdate(`.st hp=${'-'.repeat(5000)}1`), false);
    assert.equal(hasExpr(`.r ${nested(20)}`), true);
    assert.equal(isUpdate(`.st hp=${nested(20)}`), true);
  }
});

test('expressions too long to evaluate stay plain text', () => {
  const chain = (terms: number) => Array(terms).fill('1').join('+');
  const types = (source: string) => parse(source).entities.map(({ type }) => type);
  assert.deepEqual(types(`.r ${chain(65)}`), ['Expr']);
  for (const source of [`.r ${chain(66)}`, `.rc ${chain(66)}`, `{${chain(66)}}`]) {
    assert.deepEqual(types(source), ['Text'], source);
  }
  assert.ok(parse(`.st hp=${chain(66)}`).stateCommand?.diagnostic);
});

test('evaluating a stored expression that is too deep gives an unknown result', () => {
  let node: ExprNode = { type: 'Num', value: 1 };
  for (let depth = 0; depth < 100_000; depth += 1) node = { type: 'SubExpr', node };
  assert.deepEqual(evaluate(node, makeRng([1, 2, 3, 4])), { type: 'Unknown', value: 0 });
});

test('nodes from newer versions give an unknown result and leave the others right', () => {
  const future = { type: 'Future' } as unknown as ExprNode;
  const unknown = { type: 'Unknown', value: 0 };
  assert.deepEqual(evaluate(future, makeRng([1, 2, 3, 4])), unknown);
  const one: ExprNode = { type: 'Num', value: 1 };
  assert.deepEqual(
    evaluate({ type: 'Binary', op: '+', l: future, r: one }, makeRng([1, 2, 3, 4])),
    { type: 'Binary', op: '+', l: unknown, r: one, value: 1 },
  );
});

test('state commands integrate with message modifiers and retain original source ranges', () => {
  const source = '.as @英雄; 。ST力量60敏捷70';
  const parsed = parse(source);
  assert.equal(parsed.text, source);
  assert.deepEqual(parsed.asTarget, { type: 'CharacterReference', identifier: '英雄' });
  const syntax = parsed.stateCommand;
  assert.ok(syntax);
  assert.deepEqual(syntax.command, {
    type: 'Update',
    assignments: [
      {
        type: 'Set',
        name: '力量',
        expr: { type: 'Num', value: 60 },
        exprRange: { start: source.indexOf('60'), len: 2 },
      },
      {
        type: 'Set',
        name: '敏捷',
        expr: { type: 'Num', value: 70 },
        exprRange: { start: source.indexOf('70'), len: 2 },
      },
    ],
  });
  assert.equal(source.slice(syntax.prefix.start, syntax.prefix.start + syntax.prefix.len), '。ST');
  assert.equal(
    source.slice(syntax.body.start, syntax.body.start + syntax.body.len),
    '力量60敏捷70',
  );
  assert.deepEqual(structuredClone(parsed), parsed);

  const invalid = parse('.me .st hp=');
  assert.equal(invalid.isAction, true);
  assert.equal(invalid.stateCommand?.command, null);
  assert.deepEqual(invalid.stateCommand?.diagnostic, {
    type: 'MissingStateValue',
    name: 'hp',
    operator: '=',
  });
  assert.deepEqual(structuredClone(invalid), invalid);

  for (const source of ['hello .st hp:12', '`.st hp:12`', '.status']) {
    assert.equal(parse(source).stateCommand, undefined);
  }
});
