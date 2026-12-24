import type { ExprOf, Operator } from '@boluo/api';
import { Ok, type Result } from '@boluo/utils/result';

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

export const containsDice = (node: Formula): boolean => {
  switch (node.type) {
    case 'Num':
    case 'Variable':
      return false;
    case 'Roll':
    case 'FateRoll':
      return true;
    case 'Binary':
      return containsDice(node.l) || containsDice(node.r);
    case 'SubExpr':
      return containsDice(node.node);
  }
};

export const bindFormula = <E>(
  node: Formula,
  readVariable: (name: string) => Result<number, E>,
): Result<BoundFormula, E> => {
  switch (node.type) {
    case 'Variable':
      return readVariable(node.name).map((value) => ({ ...node, value }));
    case 'Binary': {
      const l = bindFormula(node.l, readVariable);
      if (!l.isOk) return l;
      return bindFormula(node.r, readVariable).map((r) => ({ ...node, l: l.some, r }));
    }
    case 'SubExpr':
      return bindFormula(node.node, readVariable).map((inner) => ({ ...node, node: inner }));
    case 'Num':
    case 'Roll':
    case 'FateRoll':
      return new Ok(node);
  }
};
