import type { ExprNode } from '@boluo/api';
import type { RollFormula } from '@boluo/components/roll';
import type { Formula } from './formula';

/** Every direct child of a node, including the ones only read for their value. */
export function childNodes(node: Formula): readonly Formula[];
export function childNodes(node: RollFormula): readonly RollFormula[];
export function childNodes(node: ExprNode | Formula): readonly ExprNode[];
export function childNodes(node: ExprNode | RollFormula): ReadonlyArray<ExprNode | RollFormula>;
export function childNodes(
  node: ExprNode | Formula | RollFormula,
): ReadonlyArray<ExprNode | Formula | RollFormula>;
export function childNodes(
  node: ExprNode | Formula | RollFormula,
): ReadonlyArray<ExprNode | Formula | RollFormula> {
  switch (node.type) {
    case 'Binary':
      return [node.l, node.r];
    case 'SubExpr':
    case 'Repeat':
    case 'Max':
    case 'Min':
      return [node.node];
    case 'CocRoll':
      return node.target == null ? [] : [node.target];
    case 'CountRoll':
      return [node.counter, ...node.rules.map(({ value }) => value)];
    case 'ScriptRoll':
      return node.args.map(({ value }) => value);
    case 'Num':
    case 'Variable':
    case 'Roll':
    case 'FateRoll':
    case 'DicePool':
    case 'Unknown':
    default:
      // Messages from newer versions may contain nodes that are not known here.
      return [];
  }
}
