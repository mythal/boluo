import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExprOf } from '@boluo/api';
import { describeExpr, describeValue } from './describe-value';

const strength = { type: 'Variable', name: '力量', value: 3 } as const;
const one = { type: 'Num', value: 1 } as const;
const sum: ExprOf<'Binary'> & { l: typeof strength; r: typeof one } = {
  type: 'Binary',
  op: '+',
  l: strength,
  r: one,
};

test('states are described with the value they had', () => {
  const dice = { type: 'Roll', counter: 1, face: 6 } as const;
  assert.equal(describeExpr({ type: 'Binary', op: '+', l: dice, r: strength }), '1d6+力量[3]');
});

test('a value is described with its result only if that adds something', () => {
  assert.equal(describeValue({ type: 'Num', value: 7 }, 7), '7');
  assert.equal(describeValue(strength, 3), '力量[3]');
  assert.equal(describeValue(sum, 4), '(力量[3]+1=4)');
  assert.equal(describeValue({ type: 'SubExpr', node: sum }, 4), '(力量[3]+1=4)');
  assert.equal(describeValue(sum), '(力量[3]+1)');
});
