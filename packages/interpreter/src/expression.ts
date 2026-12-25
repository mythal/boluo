import type { Operator } from '@boluo/api';
import { createParserCombinators, Parser } from './parser-combinator';

const DIVIDE = new Set(['÷', '/', '／']);
const toOperator = (symbol: string): Operator => {
  if (/[+＋]/.test(symbol)) return '+';
  if (/[-－−]/.test(symbol)) return '-';
  return DIVIDE.has(symbol) ? '÷' : '×';
};

export type OperatorSymbols = { additive: RegExp; multiplicative: RegExp };

const chainl1 = <T, Env>(
  operator: Parser<Operator, Env>,
  operand: Parser<T, Env>,
  binary: (op: Operator, l: T, r: T) => T,
): Parser<T, Env> => {
  const tail = operator.and(operand);
  return new Parser((state, env) => {
    const first = operand.run(state, env);
    if (first == null) return null;
    let [node, next] = first;
    for (;;) {
      const result = tail.run(next, env);
      // Keep the state before the operator if its right operand cannot be parsed.
      if (result == null) return [node, next];
      const [[op, right], after] = result;
      node = binary(op, node, right);
      next = after;
    }
  });
};

/** Builds left-associative arithmetic, from tightest to loosest, over the given atoms. */
export const arithmetic = <T, Env>(
  atom: Parser<T, Env>,
  binary: (op: Operator, l: T, r: T) => T,
  {
    additive = /^[-+]/,
    multiplicative = /^[*/×÷]/,
    space = /^\s*/,
    beforeAdditive,
  }: Partial<OperatorSymbols> & {
    space?: RegExp;
    /** Where this fails, `+` and `-` do not continue the expression. */
    beforeAdditive?: Parser<unknown, Env>;
  } = {},
) => {
  const { regex } = createParserCombinators<Env>();
  const gap = regex(space, true);
  const operator = (symbols: RegExp) =>
    gap
      .with(regex(symbols, true))
      .skip(gap)
      .map(([symbol]) => toOperator(symbol));
  const additiveOperator = beforeAdditive
    ? beforeAdditive.with(operator(additive))
    : operator(additive);
  const term = chainl1(operator(multiplicative), atom, binary);
  return { additiveOperator, term, expr: chainl1(additiveOperator, term, binary) };
};

// The count after a modifier may be omitted only when the face is explicit,
// so words such as `dl` are not read as dice.
const ROLL =
  /^(\d{0,3})d(?:(\d{1,4}|%)(?:(kh|kl|dh|dl|[klhq])(\d{0,3}))?|(?:([klh])(\d{1,3}))?)(?![a-z0-9])/i;

export interface RollSyntax {
  text: string;
  counter: number | null;
  face: number | null;
  filter?: { type: 'HIGH' | 'LOW'; drop: boolean; count: number };
}

export const matchRoll = (source: string): RollSyntax | null => {
  const match = source.match(ROLL);
  if (match == null) return null;
  const [text, counter, face, explicitModifier, explicitCount, modifier, count] = match;
  const roll: RollSyntax = {
    text,
    counter: counter ? Number(counter) : null,
    face: face == null ? null : face === '%' ? 100 : Number(face),
  };
  const keyword = (explicitModifier ?? modifier)?.toLowerCase();
  if (keyword == null) return roll;
  return {
    ...roll,
    filter: {
      type: ['l', 'kl', 'dl', 'q'].includes(keyword) ? 'LOW' : 'HIGH',
      drop: keyword.length === 2 && keyword.startsWith('d'),
      count: Number((explicitModifier ? explicitCount : count) || 1),
    },
  };
};

/** Turns "drop" into the opposite "keep". Returns null when nothing would be left or dropped. */
export const keepFilter = (
  { type, drop, count }: NonNullable<RollSyntax['filter']>,
  counter: number,
): ['HIGH' | 'LOW', number] | null => {
  if (!drop) return [type, count];
  if (count < 1 || count >= counter) return null;
  return [type === 'LOW' ? 'HIGH' : 'LOW', counter - count];
};
