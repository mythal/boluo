import type { DiceExprNode, PureExprNode } from '@boluo/api';

export const describeExpr = (node: PureExprNode | DiceExprNode): string => {
  switch (node.type) {
    case 'Num':
      return String(node.value);
    case 'Variable':
      return `${node.name}[${node.value}]`;
    case 'Binary':
      return `${describeExpr(node.l)}${node.op}${describeExpr(node.r)}`;
    case 'SubExpr':
      return `(${describeExpr(node.node)})`;
    case 'FateRoll':
      return 'dF';
    case 'Roll': {
      const [type, count] = node.filter ?? [];
      return `${node.counter}d${node.face}${type ? `${type === 'HIGH' ? 'kh' : 'kl'}${count}` : ''}`;
    }
    case 'Repeat':
    case 'Unknown':
      return '???';
  }
};

export const describeValue = (node: PureExprNode, value?: number): string => {
  if (node.type === 'SubExpr') return describeValue(node.node, value);
  const text = describeExpr(node);
  const isPlain = node.type === 'Num' || node.type === 'Variable';
  if (isPlain && (value === undefined || value === node.value)) return text;
  return value === undefined ? `(${text})` : `(${text}=${value})`;
};
