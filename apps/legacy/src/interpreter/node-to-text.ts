import { countRollToText, MAX_STARTING_DICE, MAX_TOTAL_DICE } from '@boluo/interpreter/count-roll';
import { formatTotal, scriptCallText } from '@boluo/interpreter/script';
import { type CocRoll, type CountRollResult, type EvaluatedExprNode } from './entities';

export const cocRollSubTypeDisplay = (subType: CocRoll['subType']): string | null => {
  let modifierName: string | null = null;
  if (subType === 'BONUS') {
    modifierName = '奖';
  } else if (subType === 'BONUS_2') {
    modifierName = '奖²';
  } else if (subType === 'PENALTY') {
    modifierName = '罚';
  } else if (subType === 'PENALTY_2') {
    modifierName = '罚²';
  }
  return modifierName;
};

export const cocSuccessLevelDisplay = (value: number, targetValue: number): string => {
  let successName: string;
  if (value === 100 || (targetValue < 50 && value > 95)) {
    successName = '大失败';
  } else if (value === 1) {
    successName = '大成功';
  } else if (value > targetValue) {
    successName = '失败';
  } else if (value <= Math.floor(targetValue / 5)) {
    successName = '⅕极难成功';
  } else if (value <= targetValue >> 1) {
    successName = '½困难成功';
  } else {
    successName = '常规成功';
  }
  return successName;
};

export const countRollNotices = (node: CountRollResult): string[] => [
  ...(node.counterValue > MAX_STARTING_DICE ? [`起始骰子最多 ${MAX_STARTING_DICE} 颗`] : []),
  ...(node.addedDiceLimited ? [`达到 ${MAX_TOTAL_DICE} 颗上限，停止加骰`] : []),
];

export const SCRIPT_NOTICE = '请在新版中查看结果';

const fateDiceToText = (dice: number): string => {
  if (dice > 0) {
    return '+';
  } else if (dice < 0) {
    return '-';
  } else {
    return '▢';
  }
};

export const nodeToText = (node: EvaluatedExprNode): string => {
  if (node.type === 'Roll') {
    const values = node.values.length > 1 ? `=[${node.values.join(', ')}]` : '';
    const filtered =
      node.filter && node.filtered && node.filtered.length !== node.values.length
        ? `| ${node.filter[0]} ${node.filter[1]}=[${node.filtered.join(', ')}]`
        : '';
    return `${node.counter}d${node.face}${values}${filtered}=${node.value}`;
  } else if (node.type === 'Binary') {
    return `${nodeToText(node.l)}${node.op}${nodeToText(node.r)}=${formatTotal(node.value)}`;
  } else if (node.type === 'Num') {
    return String(node.value);
  } else if (node.type === 'Variable') {
    return `${node.name}[${node.value}]`;
  } else if (node.type === 'SubExpr') {
    const inner = nodeToText(node.evaluatedNode);
    return node.name ? `${node.name}(${inner})` : `(${inner})=${formatTotal(node.value)}`;
  } else if (node.type === 'FateRoll') {
    return `${node.values.map(fateDiceToText).join('')}=${node.value}`;
  } else if (node.type === 'DicePool') {
    return `${node.counter}d${node.face} [${node.values.join(', ')}] ≥ ${node.min} ⇒ ${node.value}`;
  } else if (node.type === 'CountRoll') {
    return countRollToText(node, countRollNotices(node));
  } else if (node.type === 'ScriptRoll') {
    return `${scriptCallText(node)}: ${SCRIPT_NOTICE}`;
  } else if (node.type === 'CocRoll') {
    const { subType } = node;
    const typeDisplay = cocRollSubTypeDisplay(subType) || '';
    const modifier =
      node.subType === 'NORMAL'
        ? ''
        : `=${node.rolled}${typeDisplay}[${node.modifiers.join(', ')}]`;
    const successLevel =
      node.targetValue == null
        ? ''
        : `: (基准${node.targetValue})${cocSuccessLevelDisplay(node.value, node.targetValue)}`;
    return `${node.value}${modifier}${successLevel}`;
  } else if (node.type === 'Repeat') {
    const textList: string[] = node.evaluated.map(nodeToText);
    return `{${textList.join(', ')}}=${formatTotal(node.value)}`;
  }
  return '[未知]';
};
