import { type IntlShape } from 'react-intl';
import type { EvaluatedExprNode } from '@boluo/api';
import { cocRollSubTypeDisplay, cocSuccessLevelDisplay } from './coc-roll';
import { countRollNotices, countRollToText } from './count-roll';
import { formatTotal, type ScriptNode, scriptCallText } from './script';

const fateDiceToText = (dice: number): string => {
  if (dice > 0) {
    return '+';
  } else if (dice < 0) {
    return '-';
  } else {
    return '▢';
  }
};

export const nodeToText = (
  intl: IntlShape,
  node: EvaluatedExprNode,
  scriptToText: (node: ScriptNode) => string = scriptCallText,
): string => {
  const toText = (node: EvaluatedExprNode): string => nodeToText(intl, node, scriptToText);
  if (node.type === 'Roll') {
    const values = node.values.length > 1 ? `=[${node.values.join(', ')}]` : '';
    const filtered =
      node.filter && node.filtered && node.filtered.length !== node.values.length
        ? `| ${node.filter[0]} ${node.filter[1]}=[${node.filtered.join(', ')}]`
        : '';
    return `${node.counter}d${node.face}${values}${filtered}=${node.value}`;
  } else if (node.type === 'Binary') {
    return `${toText(node.l)}${node.op}${toText(node.r)}=${formatTotal(node.value)}`;
  } else if (node.type === 'Num') {
    return String(node.value);
  } else if (node.type === 'Variable') {
    return `${node.name}[${node.value}]`;
  } else if (node.type === 'SubExpr') {
    const inner = toText(node.evaluatedNode);
    return node.name ? `${node.name}(${inner})` : `(${inner})=${formatTotal(node.value)}`;
  } else if (node.type === 'FateRoll') {
    return `${node.values.map(fateDiceToText).join('')}=${node.value}`;
  } else if (node.type === 'DicePool') {
    return `${node.counter}d${node.face} [${node.values.join(', ')}] ≥ ${node.min} ⇒ ${node.value}`;
  } else if (node.type === 'CountRoll') {
    return countRollToText(node, countRollNotices(intl, node));
  } else if (node.type === 'ScriptRoll') {
    return scriptToText(node);
  } else if (node.type === 'CocRoll') {
    const { subType } = node;
    const typeDisplay = cocRollSubTypeDisplay(subType) || '';
    const modifier =
      node.subType === 'NORMAL'
        ? ''
        : `=${node.rolled}${typeDisplay}[${node.modifiers.join(', ')}]`;
    let successLevel: string = '';
    if (node.targetValue != null) {
      const tagetLabel =
        node.target?.type === 'Variable'
          ? `${node.target.name}[${node.targetValue}]`
          : String(node.targetValue);
      const successLevelLabel = cocSuccessLevelDisplay(intl, node.value, node.targetValue);
      successLevel = `: (${tagetLabel})${successLevelLabel}`;
    }
    return `${node.value}${modifier}${successLevel}`;
  } else if (node.type === 'Repeat') {
    const textList: string[] = node.evaluated.map(toText);
    return `{${textList.join(', ')}}=${formatTotal(node.value)}`;
  }
  return '[???]';
};
