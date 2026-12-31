import type { IntlShape } from 'react-intl';
import type {
  CountDie,
  CountRuleOp,
  EvaluatedExprOf,
  ExprOf,
  MaybeEvalutedExprOf,
  PureExprNode,
} from '@boluo/api';
import { describeValue } from './describe-value';
import type { Rng } from './rng';

// The legacy app shares this module, so it must not depend on the message parser.

export const MAX_STARTING_DICE = 64;
export const MAX_TOTAL_DICE = 256;
export const MAX_DICE_FACE = 121072;

export const isValidDiceFace = (face: number): boolean =>
  Number.isSafeInteger(face) && face >= 1 && face <= MAX_DICE_FACE;

const satisfies = (die: number, op: CountRuleOp, value: number): boolean => {
  switch (op) {
    case '=':
      return die === value;
    case '!=':
      return die !== value;
    case '>':
      return die > value;
    case '<':
      return die < value;
    case '>=':
      return die >= value;
    case '<=':
      return die <= value;
  }
};

export const evaluateCountRoll = (
  node: ExprOf<'CountRoll'>,
  rng: Rng,
  readValue: (node: PureExprNode) => number,
): EvaluatedExprOf<'CountRoll'> => {
  const counterValue = Math.floor(readValue(node.counter));
  const rules = node.rules.map((rule) => ({
    ...rule,
    result: { value: readValue(rule.value), count: 0 },
  }));
  const rollDie = (): CountDie => {
    const die: CountDie = { value: rng.nextInt(1, node.face), score: 0, marked: false };
    for (const { op, score, result } of rules) {
      if (!satisfies(die.value, op, result.value)) continue;
      result.count += 1;
      die.score += score;
      if (score === 0) die.marked = true;
    }
    return die;
  };

  const rounds: CountDie[][] = [];
  let total = 0;
  let addedDiceLimited = false;
  let pending = isValidDiceFace(node.face) ? Math.min(counterValue, MAX_STARTING_DICE) : 0;
  while (pending > 0) {
    const round: CountDie[] = [];
    for (let i = 0; i < pending; i += 1) round.push(rollDie());
    rounds.push(round);
    total += round.length;
    const added = node.again > 0 ? round.filter(({ value }) => value >= node.again).length : 0;
    pending = Math.min(added, MAX_TOTAL_DICE - total);
    addedDiceLimited ||= pending < added;
  }
  return {
    ...node,
    counterValue,
    ruleResults: rules.map(({ result }) => result),
    rounds,
    addedDiceLimited,
    value: rounds.flat().reduce((sum, { score }) => sum + score, 0),
  };
};

const HIT = '✓';
const PENALTY = '✗';
const MARK = '◆';
export const COUNT_RULE_SYMBOLS: Record<CountRuleOp, string> = {
  '=': '=',
  '!=': '≠',
  '>': '>',
  '<': '<',
  '>=': '≥',
  '<=': '≤',
};

const scoreSymbol = (score: number): string => {
  if (score === 0) return '';
  const times = Math.abs(score);
  return `${score > 0 ? HIT : PENALTY}${times > 1 ? `×${times}` : ''}`;
};

/** Hits, penalties and marks as symbols, so that they never depend on color. */
export const dieSymbols = ({ score, marked }: CountDie): string =>
  `${scoreSymbol(score)}${marked ? MARK : ''}`;

export interface CountRollLegendItem {
  type: 'Again' | 'Hit' | 'Penalty' | 'Mark';
  text: string;
}

export const countRollLegend = (node: MaybeEvalutedExprOf<'CountRoll'>): CountRollLegendItem[] => {
  const results = 'ruleResults' in node ? node.ruleResults : [];
  const again: CountRollLegendItem[] =
    node.again > 0 ? [{ type: 'Again', text: `↻≥${node.again}` }] : [];
  const rules = node.rules.map(({ op, value, score }, index): CountRollLegendItem => {
    const result = results[index];
    const condition = `${COUNT_RULE_SYMBOLS[op]}${describeValue(value, result?.value)}`;
    if (score === 0) {
      return { type: 'Mark', text: `${MARK}${condition}${result ? `: ${result.count}` : ''}` };
    }
    return { type: score > 0 ? 'Hit' : 'Penalty', text: `${scoreSymbol(score)}${condition}` };
  });
  return [...again, ...rules];
};

export const countRollDice = (node: MaybeEvalutedExprOf<'CountRoll'>): string =>
  `${describeValue(node.counter, 'counterValue' in node ? node.counterValue : undefined)}d${node.face}`;

export const countRollNotices = (intl: IntlShape, node: EvaluatedExprOf<'CountRoll'>): string[] => {
  const notices: string[] = [];
  if (node.counterValue > MAX_STARTING_DICE) {
    notices.push(
      intl.formatMessage(
        { defaultMessage: 'Limited to {max} starting dice' },
        { max: MAX_STARTING_DICE },
      ),
    );
  }
  if (node.addedDiceLimited) {
    notices.push(
      intl.formatMessage(
        { defaultMessage: 'Stopped adding dice at {max}' },
        { max: MAX_TOTAL_DICE },
      ),
    );
  }
  return notices;
};

export const countRollLegendText = (node: MaybeEvalutedExprOf<'CountRoll'>): string =>
  `(${countRollLegend(node)
    .map(({ text }) => text)
    .join(', ')})`;

export const countRollRoundsText = ({ rounds }: EvaluatedExprOf<'CountRoll'>): string => {
  const texts = rounds.map(
    (round) => `[${round.map((die) => `${die.value}${dieSymbols(die)}`).join(', ')}]`,
  );
  return texts.join(' + ') || '[]';
};

export const countRollToText = (node: EvaluatedExprOf<'CountRoll'>, notices: string[]): string => {
  const name = node.name ? `${node.name}: ` : '';
  const notice = notices.length > 0 ? ` (${notices.join(', ')})` : '';
  return `${name}${countRollDice(node)} ${countRollRoundsText(node)} ${countRollLegendText(node)} ⇒ ${node.value}${notice}`;
};
