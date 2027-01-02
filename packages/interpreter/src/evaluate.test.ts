import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExprNode } from '@boluo/api';
import { evaluate, makeRng } from './evaluate';
import { parse } from './parser';
import { parseRollFormula } from './roll-formula';

const repeated = (...counts: number[]): ExprNode =>
  counts.reduceRight<ExprNode>((node, count) => ({ type: 'Repeat', count, node }), {
    type: 'Roll',
    counter: 1,
    face: 6,
  });

test('nested repeats are only evaluated up to a limit', () => {
  const rng = makeRng([1, 2, 3, 4]);
  assert.equal(evaluate(repeated(99, 99), rng).type, 'Repeat');
  assert.deepEqual(evaluate(repeated(99, 99, 99, 99), rng), { type: 'Unknown', value: 0 });
});

test('too many nested repeats are read as text in messages, and not accepted in presets', () => {
  const types = (source: string) => parse(source).entities.map(({ type }) => type);
  assert.deepEqual(types('.r 99#99#1d6'), ['Expr']);
  assert.ok(!types('.r 99#99#99#99#1d6').includes('Expr'));
  assert.notEqual(parseRollFormula('99#99#1d6'), null);
  assert.equal(parseRollFormula('99#99#99#99#1d6'), null);
});

test('non-positive repeat counts cannot cancel out complexity limits', () => {
  const rng = makeRng([1, 2, 3, 4]);
  const scriptNode: ExprNode = {
    type: 'ScriptRoll',
    name: 'test',
    apiVersion: 1,
    scriptAssetId: 'asset',
    args: [],
    states: [],
  };
  for (const node of [
    repeated(0),
    repeated(-1),
    { type: 'Binary', op: '+', l: repeated(-1_000_000), r: repeated(1_000_000) },
    {
      type: 'Binary',
      op: '+',
      l: { type: 'Repeat', count: -1_000_000, node: scriptNode },
      r: { type: 'Repeat', count: 1_000_000, node: scriptNode },
    },
  ] satisfies ExprNode[]) {
    assert.deepEqual(evaluate(node, rng), { type: 'Unknown', value: 0 });
  }
});

test('out-of-range dice and pools return zero without throwing', () => {
  const rng = makeRng([1, 2, 3, 4]);
  for (const node of [
    { type: 'Roll', counter: -1, face: 6 },
    { type: 'Roll', counter: 1, face: 0 },
    { type: 'Roll', counter: 1, face: -6 },
    { type: 'DicePool', counter: -3, face: 0, min: 1, addition: 0 },
    { type: 'DicePool', counter: 3, face: 0, min: 1, addition: 0 },
    { type: 'DicePool', counter: 3, face: 200_000, min: 1, addition: 0 },
  ] satisfies ExprNode[]) {
    assert.deepEqual(evaluate(node, rng), { ...node, value: 0, values: [] });
  }
});

test('large dice pools keep rolling past 1024 dice while capping runaway rolls', () => {
  const pool = (source: string) => {
    const entity = parse(source).entities.find((entry) => entry.type === 'Expr');
    assert.ok(entity?.type === 'Expr');
    const result = evaluate(entity.node, makeRng([1, 2, 3, 4]));
    assert.ok(result.type === 'DicePool');
    return result;
  };
  assert.equal(pool('.r sr 1024').values.length, 1024);
  assert.equal(pool('.r sr 1025').values.length, 1025);
  assert.ok(pool('.r sr 1025').value > 0);
  assert.equal(pool('.r sr 1500').values.length, 1500);
  assert.ok(pool('.r sr 1500').value > pool('.r sr 1024').value);
  assert.equal(pool('.r srp 3000').value, 1024);

  const neverSucceeds = evaluate(
    { type: 'DicePool', counter: 1_000_000, face: 6, min: 7, addition: 0 },
    makeRng([1, 2, 3, 4]),
  );
  assert.ok(neverSucceeds.type === 'DicePool');
  assert.equal(neverSucceeds.values.length, 10_000);
  assert.equal(neverSucceeds.value, 0);

  const ones = evaluate(
    { type: 'DicePool', counter: 1_000_000, face: 1, min: 1, addition: 0 },
    makeRng([1, 2, 3, 4]),
  );
  assert.ok(ones.type === 'DicePool');
  assert.equal(ones.values.length, 10_000);
  assert.equal(ones.value, 10_000);
});
