import type { ExprNode, ExprOf, Operator, PureExprNode, ScriptArg, ScriptState } from '@boluo/api';
import type {
  FormulaRollData,
  PureRollFormula,
  RollData,
  RollFormula,
  ScriptRollData,
} from '@boluo/components/roll';
import { Err, Ok, type Result } from '@boluo/utils/result';
import { isTooComplex } from './evaluate';
import {
  readVariable,
  type NameTable,
  normalizeVariableLookupKey,
  type Variables,
} from './variables';

export interface Preset {
  name: string;
  /** Null if this version cannot read the preset. */
  data: RollData | null;
  /** Whether a state with the same name takes precedence where a state can be read. */
  yieldsToState?: boolean;
}

export type UsablePreset = Preset & { data: RollData };

export const isUsablePreset = (preset: Preset): preset is UsablePreset => preset.data !== null;

export const mayChangeStates = ({ states }: Pick<ExprOf<'ScriptRoll'>, 'states'>): boolean =>
  states.length > 0;

export type Presets = NameTable<Preset>;

export type PresetIssue = { preset: string } & (
  | { type: 'MissingArgument' | 'InvalidArgument'; parameter: string }
  /** `parameter` is null if the preset itself uses the state. */
  | { type: 'MissingPresetState'; state: string; parameter: string | null }
  /** The preset may change states, so a message can only roll one such preset, on its own. */
  | { type: 'PresetNotAlone' }
  | { type: 'UnsupportedPreset' | 'TooComplexPreset' | 'UnreadableCall' }
);

type ReadVariable = (name: string) => PureExprNode;

const group = <T extends ExprNode>(node: T): T | { type: 'SubExpr'; node: T } =>
  node.type === 'Binary' ? { type: 'SubExpr', node } : node;

const binary = <T extends ExprNode>(op: Operator, l: T, r: T) => {
  const node = { type: 'Binary', op, l, r } as const;
  if (r.type !== 'Num' || r.value >= 0 || (op !== '+' && op !== '-')) return node;
  const opposite: ExprOf<'Num'> = { type: 'Num', value: -r.value };
  return { ...node, op: op === '+' ? '-' : '+', r: opposite } as const;
};

const bindPure = (node: PureRollFormula, read: ReadVariable): PureExprNode => {
  switch (node.type) {
    case 'Num':
      return node;
    case 'Variable':
      return group<PureExprNode>(read(node.name));
    case 'SubExpr': {
      const inner = bindPure(node.node, read);
      return inner.type === 'SubExpr' ? inner : { type: 'SubExpr', node: inner };
    }
    case 'Binary':
      return binary<PureExprNode>(node.op, bindPure(node.l, read), bindPure(node.r, read));
  }
};

const bindValue = (node: PureRollFormula, read: ReadVariable): PureExprNode => {
  const value = bindPure(node, read);
  return value.type === 'SubExpr' ? value.node : value;
};

export const bindRollFormula = (node: RollFormula, read: ReadVariable): ExprNode => {
  const bind = (node: RollFormula) => bindRollFormula(node, read);
  switch (node.type) {
    case 'Num':
    case 'Variable':
      return bindPure(node, read);
    case 'Roll':
    case 'FateRoll':
    case 'DicePool':
      return node;
    case 'SubExpr': {
      const inner = bind(node.node);
      return inner.type === 'SubExpr' ? inner : { type: 'SubExpr', node: inner };
    }
    case 'Binary':
      return binary(node.op, bind(node.l), bind(node.r));
    case 'Repeat':
      return { type: 'Repeat', count: node.count, node: bind(node.node) };
    case 'CocRoll':
      return node.target == null
        ? { type: 'CocRoll', subType: node.subType }
        : { type: 'CocRoll', subType: node.subType, target: bindPure(node.target, read) };
    case 'CountRoll':
      return {
        type: 'CountRoll',
        counter: bindValue(node.counter, read),
        face: node.face,
        again: node.again,
        rules: node.rules.map((rule) => ({ ...rule, value: bindValue(rule.value, read) })),
      };
  }
};

const missingState = (preset: string, state: string): PresetIssue => ({
  type: 'MissingPresetState',
  preset,
  state,
  parameter: null,
});

export const callScript = (
  name: string,
  {
    apiVersion,
    scriptAssetId,
    states,
  }: Pick<ScriptRollData, 'apiVersion' | 'scriptAssetId' | 'states'>,
  args: ScriptArg[],
  variables: Variables,
): Result<ExprNode, PresetIssue> => {
  const values: ScriptState[] = [];
  for (const state of states) {
    const value = readVariable(variables, state);
    if (value === undefined) return new Err(missingState(name, state));
    values.push({ name: state, value });
  }
  const node: ExprNode = {
    type: 'ScriptRoll',
    name,
    apiVersion,
    scriptAssetId,
    args,
    states: values,
  };
  return isTooComplex(node) ? new Err({ type: 'TooComplexPreset', preset: name }) : new Ok(node);
};

const named = (node: ExprNode, name: string): ExprNode => {
  if (node.type === 'CountRoll') return { ...node, name };
  const isGroupedCheck = node.type === 'SubExpr' && node.node.type === 'CocRoll';
  const content = node.type === 'SubExpr' && !isGroupedCheck ? node.node : node;
  return { type: 'SubExpr', node: content, name };
};

/** `args` are in the order of the parameters. */
export const expandPreset = (
  name: string,
  { params, formula }: FormulaRollData,
  args: readonly PureExprNode[],
  variables: Variables,
): Result<ExprNode, PresetIssue> => {
  const byParameter = new Map(
    params.map((param, index) => [normalizeVariableLookupKey(param.name), args[index]]),
  );
  let missing: string | null = null;
  const bound = bindRollFormula(formula, (variable) => {
    const arg = byParameter.get(normalizeVariableLookupKey(variable));
    if (arg !== undefined) return arg;
    const value = readVariable(variables, variable);
    if (value === undefined) missing ??= variable;
    return { type: 'Variable', name: variable, value: value ?? 0 };
  });
  if (missing !== null) {
    return new Err(missingState(name, missing));
  }
  const node = named(bound, name);
  return isTooComplex(node) ? new Err({ type: 'TooComplexPreset', preset: name }) : new Ok(node);
};
