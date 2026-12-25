import type { ExprOf, Operator } from '@boluo/api';
import { Ok, type Result } from '@boluo/utils/result';
import { childNodes } from './child-nodes';

interface UnboundVariable {
  type: 'Variable';
  name: string;
}

/** The expressions that `.st` accepts. */
export type Formula<Variable extends UnboundVariable = UnboundVariable> =
  | Variable
  | ExprOf<'Num'>
  | ExprOf<'Roll'>
  | ExprOf<'FateRoll'>
  | { type: 'SubExpr'; node: Formula<Variable> }
  | { type: 'Binary'; op: Operator; l: Formula<Variable>; r: Formula<Variable> };

export type BoundFormula = Formula<ExprOf<'Variable'>>;

export const containsDice = (node: Formula): boolean =>
  node.type === 'Roll' || node.type === 'FateRoll' || childNodes(node).some(containsDice);

/** Returns null if a variable has no value yet. */
export const bindFormula = <E>(
  node: Formula,
  readVariable: (name: string) => Result<number | null, E>,
): Result<BoundFormula | null, E> => {
  switch (node.type) {
    case 'Variable':
      return readVariable(node.name).map((value) => (value === null ? null : { ...node, value }));
    case 'Binary': {
      const l = bindFormula(node.l, readVariable);
      if (!l.isOk) return l;
      return bindFormula(node.r, readVariable).map((r) =>
        l.some === null || r === null ? null : { ...node, l: l.some, r },
      );
    }
    case 'SubExpr':
      return bindFormula(node.node, readVariable).map((inner) =>
        inner === null ? null : { ...node, node: inner },
      );
    case 'Num':
    case 'Roll':
    case 'FateRoll':
      return new Ok(node);
  }
};
