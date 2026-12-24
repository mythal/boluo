import type { ExprNode, ExprOf } from '@boluo/api';

export const containsVariable = (node: ExprNode): boolean => {
  switch (node.type) {
    case 'Variable':
      return true;
    case 'Binary':
      return containsVariable(node.l) || containsVariable(node.r);
    case 'SubExpr':
    case 'Repeat':
      return containsVariable(node.node);
    case 'CocRoll':
      return node.target != null && containsVariable(node.target);
    case 'Num':
    case 'Roll':
    case 'Max':
    case 'Min':
    case 'DicePool':
    case 'FateRoll':
    case 'Unknown':
      return false;
  }
};

export const containsDice = (node: ExprNode): boolean => {
  switch (node.type) {
    case 'Num':
    case 'Variable':
    case 'Unknown':
      return false;
    case 'Binary':
      return containsDice(node.l) || containsDice(node.r);
    case 'SubExpr':
    case 'Repeat':
      return containsDice(node.node);
    case 'Roll':
    case 'Max':
    case 'Min':
    case 'CocRoll':
    case 'DicePool':
    case 'FateRoll':
      return true;
  }
};

export const mapFormulaVariables = (
  node: ExprNode,
  map: (variable: ExprOf<'Variable'>) => ExprOf<'Variable'>,
): ExprNode => {
  switch (node.type) {
    case 'Variable':
      return map(node);
    case 'Binary':
      return { ...node, l: mapFormulaVariables(node.l, map), r: mapFormulaVariables(node.r, map) };
    case 'SubExpr':
      return { ...node, node: mapFormulaVariables(node.node, map) };
    default:
      return node;
  }
};
