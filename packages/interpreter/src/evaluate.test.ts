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
