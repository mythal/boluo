import assert from 'node:assert/strict';
import test from 'node:test';
import Prando from 'prando';
import type { CountRule, EvaluatedExprOf, ExprNode, ExprOf } from '@boluo/api';
import { countRollRoundsText } from './count-roll';
import { evaluate, makeRng } from './evaluate';

// Deals the listed dice in order, then keeps repeating the last one.
const riggedRng = (...dice: number[]): Prando => {
  const rng = new Prando(1);
  rng.nextInt = () => (dice.length > 1 ? dice.shift()! : dice[0]!);
  return rng;
};
const num = (value: number) => ({ type: 'Num', value }) as const;
const rule = (op: CountRule['op'], value: number, score: CountRule['score'] = 1): CountRule => ({
  op,
  value: num(value),
  score,
});
const countRoll = (
  counter: number,
  rules: CountRule[],
  { face = 10, again = 0 } = {},
): ExprOf<'CountRoll'> => ({ type: 'CountRoll', counter: num(counter), face, again, rules });
const roll = (node: ExprNode, rng: Prando): EvaluatedExprOf<'CountRoll'> => {
  const result = evaluate(node, rng);
  assert.ok(result.type === 'CountRoll');
  return result;
};
const values = (result: EvaluatedExprOf<'CountRoll'>) =>
  result.rounds.map((round) => round.map(({ value }) => value));

test('the scores of every matching rule add up', () => {
  const rules = [rule('<=', 7), rule('=', 1), rule('=', 10, -1)];
  const result = roll(countRoll(4, rules), riggedRng(1, 7, 8, 10));
  assert.deepEqual(
    result.rounds.flat().map(({ score }) => score),
    [2, 1, 0, -1],
  );
  assert.equal(result.value, 2);
  assert.equal(roll(countRoll(2, rules), riggedRng(10)).value, -2);
});

test('marks are counted without changing the successes', () => {
  const result = roll(countRoll(3, [rule('>=', 5), rule('=', 6, 0)]), riggedRng(6, 5, 1));
  assert.deepEqual(result.rounds, [
    [
      { value: 6, score: 1, marked: true },
      { value: 5, score: 1, marked: false },
      { value: 1, score: 0, marked: false },
    ],
  ]);
  assert.deepEqual(
    result.ruleResults.map(({ count }) => count),
    [2, 1],
  );
  assert.equal(result.value, 2);
});

test('every comparison is applied to single dice', () => {
  for (const [op, expected] of [
    ['=', 1],
    ['!=', 2],
    ['>', 1],
    ['<', 1],
    ['>=', 2],
    ['<=', 2],
  ] as const) {
    assert.equal(roll(countRoll(3, [rule(op, 5)]), riggedRng(4, 5, 6)).value, expected, op);
  }
});

test('added dice are scored and can add more dice', () => {
  const result = roll(countRoll(3, [rule('>=', 8)], { again: 9 }), riggedRng(9, 2, 10, 9, 8, 1));
  assert.deepEqual(values(result), [[9, 2, 10], [9, 8], [1]]);
  assert.equal(result.value, 4);
  assert.deepEqual(values(roll(countRoll(2, [rule('>=', 8)]), riggedRng(10))), [[10, 10]]);
});

test('the limit on added dice is reported only when dice are left out', () => {
  const limits = (counter: number, again: number, rng: Prando) => {
    const result = roll(countRoll(counter, [rule('>=', 8)], { again }), rng);
    return [result.rounds.flat().length, result.addedDiceLimited];
  };
  assert.deepEqual(limits(64, 0, riggedRng(10)), [64, false]);
  assert.deepEqual(limits(65, 0, riggedRng(10)), [64, false]);
  assert.deepEqual(limits(1, 10, riggedRng(10)), [256, true]);
  assert.deepEqual(limits(100, 10, riggedRng(10)), [256, true]);
  const exactly256 = [...Array<number>(255).fill(10), 1];
  assert.deepEqual(limits(1, 10, riggedRng(...exactly256)), [256, false]);
  // The last dice add none, but the round before them was cut short.
  const cutShort = [...Array<number>(240).fill(10), ...Array<number>(16).fill(1)];
  assert.deepEqual(limits(60, 10, riggedRng(...cutShort)), [256, true]);
});

test('the number of dice is rounded down and may be zero or less', () => {
  for (const [counter, expected] of [
    [2.9, 2],
    [0.5, 0],
    [0, 0],
    [-3, 0],
  ] as const) {
    const result = roll(countRoll(counter, [rule('>=', 1)]), riggedRng(10));
    assert.equal(result.rounds.flat().length, expected);
    assert.equal(result.value, expected);
  }
});

test('counts and rule values nested too deeply give an unknown result', () => {
  let deep: ExprOf<'CountRoll'>['counter'] = num(1);
  for (let depth = 0; depth < 100_000; depth += 1) deep = { type: 'SubExpr', node: deep };
  for (const node of [
    { ...countRoll(1, []), counter: deep },
    countRoll(1, [{ op: '=', value: deep, score: 1 }]),
  ] satisfies ExprNode[]) {
    assert.equal(evaluate(node, makeRng([1, 2, 3, 4])).type, 'Unknown');
  }
});

test('the text of a roll keeps the starting dice apart from each round of added dice', () => {
  const result = roll(countRoll(2, [rule('>=', 8)], { again: 10 }), riggedRng(10, 3, 9));
  assert.equal(countRollRoundsText(result), '[10✓, 3] + [9✓]');
});

test('invalid die faces roll no dice', () => {
  for (const face of [0, -10, 200_000]) {
    const result = roll(countRoll(3, [rule('>=', 1)], { face }), riggedRng(10));
    assert.deepEqual(result.rounds, []);
    assert.equal(result.addedDiceLimited, false);
    assert.equal(result.value, 0);
  }
});
