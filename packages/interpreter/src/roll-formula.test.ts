import assert from 'node:assert/strict';
import test from 'node:test';
import Prando from 'prando';
import type { CountRuleOp, Operator } from '@boluo/api';
import type { CountRuleFormula, PureRollFormula, RollFormula } from '@boluo/components/roll';
import { isTooComplex } from './evaluate';
import { isPlainName } from './message-parser';
import {
  formatRollFormula,
  formulaVariables,
  parsePureRollFormula,
  parseRollFormula,
  renameFormulaVariable,
} from './roll-formula';

const NAMES = [
  '等级',
  '判定值',
  'level_2',
  '力量a10',
  // These read as dice unless they are quoted.
  ...['d20', 'w8', 'coc', 'sr', 'w', 'dF', 'fate', 'hp:满', 'a b', '3d'],
];
const OPS: CountRuleOp[] = ['=', '!=', '>', '<', '>=', '<='];

const generate = (seed: number): RollFormula => {
  const rng = new Prando(seed);
  const int = (min: number, max: number) => rng.nextInt(min, max);
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)]!;

  // `last` marks the end of an expression. A repeat or the target of a coc check extends that far.
  type Atom<T> = (depth: number, last: boolean) => T;
  const chain = <T>(atom: Atom<T>, binary: (op: Operator, l: T, r: T) => T, depth: number): T => {
    const term = (last: boolean): T => {
      const factors = int(1, 2);
      let node = atom(depth, last && factors === 1);
      if (factors === 2) node = binary(pick(['×', '÷']), node, atom(depth, last));
      return node;
    };
    const terms = int(1, 3);
    let node = term(terms === 1);
    for (let index = 2; index <= terms; index += 1)
      node = binary(pick(['+', '-']), node, term(index === terms));
    return node;
  };
  const pure = (depth: number): PureRollFormula =>
    chain<PureRollFormula>(pureAtom, (op, l, r) => ({ type: 'Binary', op, l, r }), depth);
  const group = <T extends RollFormula>(node: T): T | { type: 'SubExpr'; node: T } =>
    node.type === 'SubExpr' ? node : { type: 'SubExpr', node };
  const pureAtom = (depth: number): PureRollFormula => {
    const kind = int(0, depth > 0 ? 2 : 1);
    if (kind === 0) return { type: 'Num', value: int(0, 99999) };
    if (kind === 1) return { type: 'Variable', name: pick(NAMES) };
    return group<PureRollFormula>(pure(depth - 1));
  };
  const value = (depth: number): PureRollFormula => {
    const node = pure(depth);
    return node.type === 'SubExpr' ? node.node : node;
  };
  const countRoll = (depth: number): RollFormula => {
    const face = int(2, 20);
    const rule = (score: number): CountRuleFormula => ({
      op: pick(OPS),
      value: value(depth),
      score,
    });
    const rules = Array.from({ length: int(0, 3) }, () => rule(int(-1, 1)));
    rules.splice(int(0, rules.length), 0, rule(1));
    return { type: 'CountRoll', counter: value(depth), face, again: pick([0, face, 2]), rules };
  };
  const atom = (depth: number, last: boolean): RollFormula => {
    switch (int(0, last ? 7 : 6)) {
      case 0:
        return pureAtom(depth);
      case 1:
        return depth > 0 ? group(expression(depth - 1)) : { type: 'FateRoll' };
      case 2: {
        const roll = { type: 'Roll', counter: int(1, 64), face: int(1, 1000) } as const;
        return int(0, 1) ? roll : { ...roll, filter: [pick(['LOW', 'HIGH']), int(1, 9)] };
      }
      case 3: {
        const subType = pick(['NORMAL', 'BONUS', 'BONUS_2', 'PENALTY', 'PENALTY_2'] as const);
        const base = { type: 'CocRoll', subType } as const;
        return last && int(0, 1) ? { ...base, target: pure(depth) } : base;
      }
      case 4: {
        const wod = { face: 10, min: 8, addition: int(4, 10), critical: 10 };
        const sr = { face: 6, min: 5, addition: pick([0, 6]), critical: 6 };
        return { type: 'DicePool', counter: int(1, 99), fumble: 1, ...pick([wod, sr]) };
      }
      case 5:
      case 6:
        return countRoll(depth);
      default:
        return { type: 'Repeat', count: int(1, 99), node: expression(Math.max(depth - 1, 0)) };
    }
  };
  const expression = (depth: number): RollFormula =>
    chain<RollFormula>(atom, (op, l, r) => ({ type: 'Binary', op, l, r }), depth);
  return expression(2);
};

test('text generated from a formula reads back as the same formula', () => {
  const seen = new Set<string>();
  let skipped = 0;
  for (let seed = 1; seed <= 5000; seed += 1) {
    const formula = generate(seed);
    if (isTooComplex(formula)) {
      skipped += 1;
      continue;
    }
    const text = formatRollFormula(formula);
    assert.deepEqual(parseRollFormula(text), formula, text);
    const visit = (node: RollFormula) => {
      seen.add(node.type);
      if ('node' in node) visit(node.node);
      if (node.type === 'Binary') [node.l, node.r].forEach(visit);
    };
    visit(formula);
  }
  assert.equal(seen.size, 10);
  assert.ok(skipped < 250, `${skipped} skipped`);
});

test('defaults become explicit, and text is written in one form', () => {
  for (const [source, expected] of [
    ['8a10', '8d10e10s>=8'],
    ['6a0k5m6', '6d6s>=5'],
    ['（等级）A0Q（判定值）', '(等级)d10s<=(判定值)'],
    ['（等级）D10S≤（判定值）S＝1F=10', '(等级)d10s<=(判定值) s=1 f=10'],
    ['d6 s=3', '1d6s=3'],
    ['d', '1d20'],
    ['4d6dl1', '4d6kh3'],
    ['5d6 + 2 × 力量', '5d6+2*力量'],
    ['$[力量]', '力量'],
    ['coc 力量 + 20', 'coc 力量+20'],
    ['coc 力量 * 2 / 3', 'coc 力量*2/3'],
    ['(coc 力量) + 20', '(coc 力量)+20'],
    ['coc 力量 + d6', 'coc 力量+1d6'],
    ['coc 力量 + w 8', 'coc 力量+w 8'],
    ['$[d20]+1', '$[d20]+1'],
  ] as const) {
    const formula = parseRollFormula(source);
    assert.ok(formula, source);
    assert.equal(formatRollFormula(formula), expected);
  }
});

test('incomplete or unknown text is not a formula', () => {
  for (const source of [
    '',
    '8a',
    '3a10k',
    '8a10 攻击',
    '6d4s',
    '6d4f=1',
    '5a0k6 f=1',
    '(1+2',
    '共鸣判定 3 7',
    '1+',
    '$[ ]',
    '65d6',
    '2#(1+65d6)',
    '1d121073',
  ]) {
    assert.equal(parseRollFormula(source), null, source);
  }
  assert.equal(parseRollFormula('('.repeat(80) + '1' + ')'.repeat(80)), null);
  for (const source of ['d6', '1+d6', '8d10e10s>=8']) {
    assert.equal(parsePureRollFormula(source), null, source);
  }
  assert.deepEqual(parsePureRollFormula('(1+力量)'), parsePureRollFormula('1+力量'));
});

test('variables are listed once and renamed everywhere', () => {
  const formula = parseRollFormula('(等级+1)d10s<=(判定值) f=(等级)')!;
  assert.deepEqual(formulaVariables(formula), ['等级', '判定值']);
  assert.equal(
    formatRollFormula(renameFormulaVariable(formula, '等级', 'd20')),
    '($[d20]+1)d10s<=(判定值) f=($[d20])',
  );
});

test('a plain name does not read as dice, even before a number', () => {
  for (const name of ['共鸣判定', 'resonance', 'WoD', '_x', 'level2', 'dg', '判定a10']) {
    assert.equal(isPlainName(name), true, name);
  }
  for (const name of [
    ...['w8', 'w', 'W', 'coc', 'COCbb', 'd20', 'd', 'sr', 'srp', 'fate', 'dF'],
    ...['', '2x', 'a b', ' a', 'a ', 'hp:满', 'hp-1', '$[hp]', '🎲', '3a10', 'a+b'],
  ]) {
    assert.equal(isPlainName(name), false, name);
  }
});
