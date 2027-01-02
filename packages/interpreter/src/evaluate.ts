import Prando from 'prando';
import { by, byReverse } from '@boluo/sort';
import type { EvaluatedExprNode, ExprNode, FateResult, Roll } from '@boluo/api';
import type { RollFormula } from '@boluo/components/roll';
import { childNodes } from './child-nodes';
import { evaluateCountRoll, isValidDiceFace } from './count-roll';
import type { Formula } from './formula';
import type { Rng } from './rng';
import { drawScriptSeed, type ScriptNode } from './script';

export const MAX_DICE_COUNTER = 64;
export const MAX_EXPRESSION_LAYER = 64;
const MAX_EVALUATED_LEAVES = 10_000;
const MAX_SCRIPT_RUNS = 20;
const MAX_DICE_POOL_SUCCESSES = 1024;
const MAX_DICE_POOL_ROLLS = 10_000;

export const d6ToFateDice = (d6: number): number => {
  if (d6 >= 5) {
    return 1;
  } else if (d6 >= 3) {
    return 0;
  } else {
    return -1;
  }
};

export const fateDice = (rng: Rng): number => {
  return d6ToFateDice(rng.nextInt(1, 6));
};

type AnyExpr = ExprNode | Formula | RollFormula;

const hasInvalidRepeat = (node: AnyExpr): boolean =>
  (node.type === 'Repeat' && (!Number.isSafeInteger(node.count) || node.count < 1)) ||
  childNodes(node).some(hasInvalidRepeat);

const isTooDeep = (node: AnyExpr, layer = 0): boolean =>
  layer > MAX_EXPRESSION_LAYER || childNodes(node).some((child) => isTooDeep(child, layer + 1));

const countEvaluatedLeaves = (node: AnyExpr): number => {
  const count = childNodes(node).reduce((sum, child) => sum + countEvaluatedLeaves(child), 0) || 1;
  return node.type === 'Repeat' ? node.count * count : count;
};

const countScriptRuns = (node: AnyExpr): number => {
  if (node.type === 'ScriptRoll') return 1;
  const count = childNodes(node).reduce((sum, child) => sum + countScriptRuns(child), 0);
  return node.type === 'Repeat' ? node.count * count : count;
};

/** Evaluating such an expression could freeze the page of everyone who sees it. */
export const isTooComplex = (node: AnyExpr): boolean =>
  isTooDeep(node) ||
  hasInvalidRepeat(node) ||
  countEvaluatedLeaves(node) > MAX_EVALUATED_LEAVES ||
  countScriptRuns(node) > MAX_SCRIPT_RUNS;

/** Dice beyond the limits are not rolled, and give 0. */
export const isWithinDiceLimits = ({ counter, face }: Pick<Roll, 'counter' | 'face'>): boolean =>
  Number.isSafeInteger(counter) &&
  counter >= 0 &&
  counter <= MAX_DICE_COUNTER &&
  isValidDiceFace(face);

const evaluateNode = (
  node: ExprNode,
  rng: Rng,
  readScript: (node: ScriptNode) => number,
): EvaluatedExprNode => {
  if (node.type === 'Num' || node.type === 'Variable') {
    return node;
  } else if (node.type === 'Roll') {
    if (!isWithinDiceLimits(node)) {
      return { ...node, value: 0, values: [] };
    }
    const values: number[] = [];
    if (node.face === 1) {
      values.push(...Array<number>(node.counter).fill(1));
    } else {
      for (let i = 0; i < node.counter; i++) {
        const x = rng.nextInt(1, node.face);
        values.push(x);
      }
    }
    if (node.filter) {
      const [type, counter] = node.filter;
      let filtered: number[];
      if (type === 'HIGH') {
        filtered = values.sort(by).slice(0, counter);
      } else {
        filtered = values.sort(byReverse).slice(0, counter);
      }
      const value = filtered.reduce((a, b) => a + b, 0);
      return { ...node, values, value, filtered };
    }
    const value = values.reduce((a, b) => a + b, 0);
    return { ...node, values, value };
  } else if (node.type === 'FateRoll') {
    const values: FateResult['values'] = [
      fateDice(rng),
      fateDice(rng),
      fateDice(rng),
      fateDice(rng),
    ];
    const value = values.reduce((a: number, b: number) => a + b, 0);
    return { type: 'FateRoll', value, values };
  } else if (node.type === 'DicePool') {
    if (!Number.isSafeInteger(node.counter) || node.counter <= 0 || !isValidDiceFace(node.face)) {
      return { ...node, value: 0, values: [] };
    }
    if (node.face === 1) {
      const count = Math.min(node.counter, MAX_DICE_POOL_ROLLS);
      return { ...node, value: count, values: new Array<number>(count).fill(1) };
    }
    const values: number[] = [];
    let value = 0;
    const doAdditionRoll = node.addition > node.face >> 1;
    for (
      let i = 0;
      i < node.counter && value < MAX_DICE_POOL_SUCCESSES && values.length < MAX_DICE_POOL_ROLLS;
      i++
    ) {
      const x = rng.nextInt(1, node.face);
      values.push(x);
      if (doAdditionRoll && x >= node.addition) {
        i--;
      }
      if (x >= node.min) {
        value++;
      }
    }
    return { ...node, value, values };
  } else if (node.type === 'CountRoll') {
    return evaluateCountRoll(node, rng, (value) => evaluateNode(value, rng, readScript).value);
  } else if (node.type === 'ScriptRoll') {
    const seed = drawScriptSeed(rng);
    const roll: ScriptNode = { ...node, seed, value: NaN };
    return { ...roll, value: readScript(roll) };
  } else if (node.type === 'CocRoll') {
    const ones = rng.nextInt(0, 9);
    const tens = rng.nextInt(0, 9) * 10;
    let rolled = tens + ones;
    if (rolled === 0) {
      rolled = 100;
    }
    let value = rolled;
    let modifier: number = rng.nextInt(0, 9) * 10;
    const modifiers: number[] = [modifier];
    switch (node.subType) {
      case 'NORMAL':
        modifiers.pop();
        break;
      case 'BONUS_2':
        if (modifier + ones !== 0 && modifier + ones < value) {
          value = modifier + ones;
        }
        modifier = rng.nextInt(0, 9) * 10;
        modifiers.push(modifier);
        if (modifier > modifiers[0]!) {
          break;
        }
      // eslint-disable-next-line no-fallthrough
      case 'BONUS':
        if (modifier + ones !== 0 && modifier + ones < value) {
          value = modifier + ones;
        }
        break;
      case 'PENALTY_2':
        if (modifier > tens || (modifier === 0 && ones === 0)) {
          value = modifier + ones;
          if (value === 0) {
            value = 100;
          }
        }
        modifier = rng.nextInt(0, 9) * 10;
        modifiers.push(modifier);
        if (modifier < modifiers[0]!) {
          break;
        }
      // eslint-disable-next-line no-fallthrough
      case 'PENALTY':
        if (modifier > tens || (modifier === 0 && ones === 0)) {
          value = modifier + ones;
          if (value === 0) {
            value = 100;
          }
        }
        break;
    }
    let targetValue: number | undefined = undefined;
    if (node.target) {
      const inner = evaluateNode(node.target, rng, readScript);
      targetValue = inner.value;
    }

    return { ...node, rolled, modifiers, value, targetValue };
  } else if (node.type === 'Binary') {
    const l = evaluateNode(node.l, rng, readScript);
    const r = evaluateNode(node.r, rng, readScript);
    let value;
    switch (node.op) {
      case '+':
        value = l.value + r.value;
        break;
      case '-':
        value = l.value - r.value;
        break;
      case '×':
        value = l.value * r.value;
        break;
      case '÷':
        // Dice are rolled after sending, so division must always have a result.
        value = r.value === 0 ? 0 : Math.floor(l.value / r.value);
        break;
    }

    return { ...node, l, r, value };
  } else if (node.type === 'Max') {
    const inner = evaluateNode(node.node, rng, readScript);
    if (inner.type !== 'Roll') {
      return inner;
    }
    return { type: 'Max', node: inner, value: Math.max(...inner.values) };
  } else if (node.type === 'Min') {
    const inner = evaluateNode(node.node, rng, readScript);
    if (inner.type !== 'Roll') {
      return inner;
    }
    return { type: 'Min', node: inner, value: Math.min(...inner.values) };
  } else if (node.type === 'SubExpr') {
    const inner = evaluateNode(node.node, rng, readScript);
    return { ...node, evaluatedNode: inner, value: inner.value };
  } else if (node.type === 'Repeat') {
    const evaluated = [];
    let value = 0;
    for (let i = 0; i < node.count; i++) {
      const result = evaluateNode(node.node, rng, readScript);
      value += result.value;
      evaluated.push(result);
    }
    return { ...node, evaluated, value };
  } else {
    return { type: 'Unknown', value: 0 };
  }
};

/**
 * Never throws, since one bad message must not break the whole channel or an export.
 * A script without a result yet has the value NaN, and so does the arithmetic around it.
 */
export const evaluate = (
  node: ExprNode,
  rng: Rng,
  readScript: (node: ScriptNode) => number = () => NaN,
): EvaluatedExprNode =>
  isTooComplex(node) ? { type: 'Unknown', value: 0 } : evaluateNode(node, rng, readScript);

export const scriptNodes = (node: EvaluatedExprNode): ScriptNode[] => {
  switch (node.type) {
    case 'ScriptRoll':
      return [node];
    case 'Binary':
      return [...scriptNodes(node.l), ...scriptNodes(node.r)];
    case 'SubExpr':
      return scriptNodes(node.evaluatedNode);
    case 'Repeat':
      return node.evaluated.flatMap(scriptNodes);
    default:
      return [];
  }
};

export const makeRng = (seed: number[]): Prando => {
  let a = 0;
  for (const i of seed) {
    a = a * 256 + i;
  }
  return new Prando(a);
};
