import assert from 'node:assert/strict';
import test from 'node:test';
import type { DiceExprNode, ExprNode } from '@boluo/api';
import type { ScriptRollData } from '@boluo/components/roll';
import { evaluate, makeRng, scriptNodes } from './evaluate';
import { nodeToText } from './node-to-text';
import type { MessageParseEnv } from './message-parser';
import { parse } from './parser';
import type { Preset } from './preset';
import { normalizeVariableLookupKey } from './variables';

const script = (data: Partial<ScriptRollData>): ScriptRollData => ({
  kind: 'script',
  apiVersion: 1,
  scriptAssetId: 'asset',
  params: [],
  states: [],
  ...data,
});

const env: MessageParseEnv = {
  defaultDiceFace: 20,
  variables: { [normalizeVariableLookupKey('san')]: 60, [normalizeVariableLookupKey('力量')]: 3 },
  presets: Object.fromEntries(
    [
      {
        name: '理智检定',
        data: script({
          params: [
            { name: '成功', type: 'dice' },
            { name: '失败', type: 'dice' },
          ],
          states: ['SAN'],
        }),
      },
      { name: '欲望骰', data: script({ params: [{ name: '骰数', type: 'number' }] }) },
      { name: '伤害', data: script({ params: [{ name: '骰', type: 'dice' }] }) },
      { name: '体质', data: script({ states: ['CON'] }) },
    ].map((preset) => [normalizeVariableLookupKey(preset.name), preset as Preset]),
  ),
};
const nodes = (source: string): ExprNode[] => {
  const { entities, presetIssue } = parse(source, env);
  assert.equal(presetIssue, undefined, source);
  return entities.flatMap((entity) => (entity.type === 'Expr' ? [entity.node] : []));
};
const issue = (source: string) => parse(source, env).presetIssue;
test('an expression runs scripts only a few times', () => {
  assert.equal(nodes('.r 20#欲望骰 3')[0]?.type, 'Repeat');
  const expected = { type: 'TooComplexPreset', preset: '欲望骰' };
  for (const source of [
    '.r 21#欲望骰 3',
    '.r 3#7#欲望骰 3',
    '.r 11#((欲望骰 3) + (欲望骰 3))',
    '.r 1d6 + 21#欲望骰 3',
    '{21#欲望骰 3}',
  ]) {
    assert.deepEqual(issue(source), expected, source);
  }
});

const diceArg = (source: string): DiceExprNode => {
  const [node] = nodes(`.r 伤害 ${source}`);
  assert.ok(node?.type === 'ScriptRoll', source);
  const [arg] = node.args;
  assert.ok(arg?.type === 'dice', source);
  return arg.value;
};

test('a call keeps the version of the script, its arguments and the states it reads', () => {
  assert.deepEqual(nodes('.r 理智检定 1 1d6+力量 看见怪物'), [
    {
      type: 'ScriptRoll',
      name: '理智检定',
      apiVersion: 1,
      scriptAssetId: 'asset',
      args: [
        { name: '成功', type: 'dice', value: { type: 'Num', value: 1 } },
        {
          name: '失败',
          type: 'dice',
          value: {
            type: 'Binary',
            op: '+',
            l: { type: 'Roll', counter: 1, face: 6 },
            r: { type: 'Variable', name: '力量', value: 3 },
          },
        },
      ],
      states: [{ name: 'SAN', value: 60 }],
    },
  ]);
});

test('a dice argument takes the dice that a roll command takes', () => {
  assert.deepEqual(diceArg('d'), { type: 'Roll', counter: 1, face: 20 });
  assert.deepEqual(diceArg('4d6k3'), { type: 'Roll', counter: 4, face: 6, filter: ['HIGH', 3] });
  assert.deepEqual(diceArg('(dF)'), { type: 'SubExpr', node: { type: 'FateRoll' } });
  for (const source of ['65d6', 'coc', '1d6x']) {
    const { type } = issue(`.r 伤害 ${source}`) ?? {};
    assert.ok(type === 'InvalidArgument' || type === 'MissingPresetState', source);
  }
  assert.deepEqual(issue('.r 欲望骰 1d6'), {
    type: 'InvalidArgument',
    preset: '欲望骰',
    parameter: '骰数',
  });
});

test('a script that may change states must be rolled on its own', () => {
  const notAlone = { type: 'PresetNotAlone', preset: '理智检定' };
  for (const source of ['.r (理智检定 1 1) + 1', '.r 1 + 理智检定 1 1', '.r 2#理智检定 1 1d6']) {
    assert.deepEqual(issue(source), notAlone, source);
  }
  assert.equal(nodes('.r 2#欲望骰 5').length, 1);
  assert.equal(nodes('.r (欲望骰 5) + 1').length, 1);
});

test('missing states and half loaded presets are reported', () => {
  assert.deepEqual(issue('.r 体质'), {
    type: 'MissingPresetState',
    preset: '体质',
    state: 'CON',
    parameter: null,
  });
});

test('dice after a script do not depend on it, and totals wait for it', () => {
  const [node] = nodes('.r (欲望骰 5) + 1d100 * 2');
  assert.ok(node);
  const seed = [1, 2, 3, 4];
  const pending = evaluate(node, makeRng(seed));
  const done = evaluate(node, makeRng(seed), () => 7);
  assert.ok(pending.type === 'Binary' && done.type === 'Binary');
  assert.deepEqual(pending.r, done.r);
  assert.equal(pending.value, NaN);
  assert.equal(done.value, 7 + done.r.value);
  assert.deepEqual(
    scriptNodes(pending).map(({ seed }) => seed),
    [[60726, 50462, 31884, 22174]],
  );
  assert.match(nodeToText({} as never, pending), /=\?\?$/);
});

test('each repetition has its own seed', () => {
  const [node] = nodes('.r 3#欲望骰 5');
  assert.ok(node);
  const seeds = scriptNodes(evaluate(node, makeRng([1, 2, 3, 4]))).map(({ seed }) => seed.join());
  assert.equal(new Set(seeds).size, 3);
});
