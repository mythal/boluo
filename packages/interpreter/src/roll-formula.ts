import type { CocRollSubType, ExprNode, Operator } from '@boluo/api';
import type { CountRuleFormula, PureRollFormula, RollFormula } from '@boluo/components/roll';
import { childNodes } from './child-nodes';
import { isTooComplex, isWithinDiceLimits } from './evaluate';
import type { Formula } from './formula';
import { formatVariableReference, isPure, parseUnboundExpression } from './message-parser';
import { bindRollFormula } from './preset';
import { normalizeVariableLookupKey } from './variables';

const unbindPure = (node: ExprNode): PureRollFormula | null => {
  const formula = unbind(node);
  return formula && isPure(formula) ? formula : null;
};

/** Drops the values of variables. Returns null for what a preset cannot store. */
const unbind = (node: ExprNode): RollFormula | null => {
  switch (node.type) {
    case 'Num':
    case 'FateRoll':
      return node;
    case 'Roll':
      return isWithinDiceLimits(node) ? node : null;
    case 'Variable': {
      const name = node.name.trim();
      return name === '' ? null : { type: 'Variable', name };
    }
    case 'DicePool':
      return Number.isSafeInteger(node.counter) ? node : null;
    case 'SubExpr': {
      const inner = unbind(node.node);
      return inner && { type: 'SubExpr', node: inner };
    }
    case 'Repeat': {
      const inner = unbind(node.node);
      return inner && { type: 'Repeat', count: node.count, node: inner };
    }
    case 'Binary': {
      const l = unbind(node.l);
      const r = unbind(node.r);
      return l && r && { type: 'Binary', op: node.op, l, r };
    }
    case 'CocRoll': {
      if (node.target == null) return { type: 'CocRoll', subType: node.subType };
      const target = unbindPure(node.target);
      return target && { type: 'CocRoll', subType: node.subType, target };
    }
    case 'CountRoll': {
      const counter = unbindPure(node.counter);
      const rules: CountRuleFormula[] = [];
      for (const { op, value, score } of node.rules) {
        const unbound = unbindPure(value);
        if (unbound == null) return null;
        rules.push({ op, value: unbound, score });
      }
      return counter && { type: 'CountRoll', counter, face: node.face, again: node.again, rules };
    }
    case 'Min':
    case 'Max':
    case 'ScriptRoll':
    case 'Unknown':
      return null;
  }
};

export const parseRollFormula = (source: string): RollFormula | null => {
  const node = parseUnboundExpression(source.trim());
  return node == null || isTooComplex(node) ? null : unbind(node);
};

/** Reads a value inside a dice pool, such as the number of dice. */
export const parsePureRollFormula = (source: string): PureRollFormula | null => {
  const formula = parseRollFormula(source);
  if (formula == null || !isPure(formula)) return null;
  return formula.type === 'SubExpr' ? formula.node : formula;
};

const OPERATOR_TEXT: Record<Operator, string> = { '+': '+', '-': '-', '×': '*', '÷': '/' };
const COC_TEXT: Record<CocRollSubType, string> = {
  NORMAL: 'coc',
  BONUS: 'cocb',
  BONUS_2: 'cocbb',
  PENALTY: 'cocp',
  PENALTY_2: 'cocpp',
};

const formatPoolValue = (node: PureRollFormula): string =>
  node.type === 'Num' ? String(node.value) : `(${formatRollFormula(node)})`;

const formatRule = ({ op, value, score }: CountRuleFormula): string =>
  `${score > 0 ? 's' : score < 0 ? 'f' : 'b'}${op}${formatPoolValue(value)}`;

type CountRollFormula = Extract<RollFormula, { type: 'CountRoll' }>;

export const countRollSyntax = ({ counter, again, face, rules }: CountRollFormula) => ({
  counter: `${formatPoolValue(counter)}d`,
  face: String(face),
  again: again === 0 ? '' : `e${again}`,
  rules: rules.map(formatRule),
});

const lastUnparenthesized = (node: RollFormula): RollFormula =>
  node.type === 'Binary' ? lastUnparenthesized(node.r) : node;

const precedence = (op: Operator): number => (op === '+' || op === '-' ? 1 : 2);

const leftTailNeedsParens = (op: Operator, l: RollFormula, r: RollFormula): boolean => {
  const tail = lastUnparenthesized(l);
  if (tail.type === 'Repeat') return true;
  if (tail.type !== 'CocRoll' || tail.target == null) return false;
  return (
    isPure(r) || (tail.target.type === 'Binary' && precedence(tail.target.op) < precedence(op))
  );
};

const needsLeftParens = (op: Operator, l: RollFormula, r: RollFormula): boolean =>
  leftTailNeedsParens(op, l, r) || (l.type === 'Binary' && precedence(l.op) < precedence(op));

const needsRightParens = (op: Operator, r: RollFormula): boolean =>
  r.type === 'Binary' && precedence(r.op) <= precedence(op);

export const formatRollFormula = (node: RollFormula): string => {
  switch (node.type) {
    case 'Num':
      return String(node.value);
    case 'Variable':
      return formatVariableReference(node.name);
    case 'SubExpr':
      return `(${formatRollFormula(node.node)})`;
    case 'Binary': {
      const left = formatRollFormula(node.l);
      const right = formatRollFormula(node.r);
      const groupedLeft = needsLeftParens(node.op, node.l, node.r) ? `(${left})` : left;
      const groupedRight = needsRightParens(node.op, node.r) ? `(${right})` : right;
      return `${groupedLeft}${OPERATOR_TEXT[node.op]}${groupedRight}`;
    }
    case 'Repeat':
      return `${node.count}#${formatRollFormula(node.node)}`;
    case 'Roll': {
      const filter = node.filter
        ? `${node.filter[0] === 'HIGH' ? 'kh' : 'kl'}${node.filter[1]}`
        : '';
      return `${node.counter}d${node.face}${filter}`;
    }
    case 'FateRoll':
      return 'dF';
    case 'DicePool':
      if (node.face === 6) return `sr${node.addition > 0 ? 'p' : ''} ${node.counter}`;
      return `w${node.addition === 10 ? '' : `_${node.addition}`} ${node.counter}`;
    case 'CocRoll': {
      const name = COC_TEXT[node.subType];
      return node.target == null ? name : `${name} ${formatRollFormula(node.target)}`;
    }
    case 'CountRoll': {
      const { counter, face, again, rules } = countRollSyntax(node);
      return `${counter}${face}${again}${rules.join(' ')}`;
    }
  }
};

export const formulaVariables = (node: ExprNode | Formula | RollFormula): string[] => {
  const names = new Map<string, string>();
  const visit = (node: ExprNode | Formula | RollFormula) => {
    if (node.type === 'Variable') {
      const key = normalizeVariableLookupKey(node.name);
      if (!names.has(key)) names.set(key, node.name);
    }
    childNodes(node).forEach(visit);
  };
  visit(node);
  return [...names.values()];
};

export const renameFormulaVariable = (node: RollFormula, from: string, to: string): RollFormula => {
  const key = normalizeVariableLookupKey(from);
  const renamed = bindRollFormula(node, (name) => ({
    type: 'Variable',
    name: normalizeVariableLookupKey(name) === key ? to : name,
    value: 0,
  }));
  return unbind(renamed) ?? node;
};
