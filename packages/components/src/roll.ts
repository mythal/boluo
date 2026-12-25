import type {
  CocRoll,
  ComponentPayload,
  CountRoll,
  CountRule,
  CountRuleOp,
  DicePool,
  Operator,
  Roll,
  ScriptArg,
} from '@boluo/types/bindings';

export const ROLL_COMPONENT_TYPE = 'core/roll';
export const ROLL_SCHEMA_VERSION = 1;

/** Arithmetic without dice. Variables are parameters or states, and get values when called. */
export type PureRollFormula =
  | { type: 'Num'; value: number }
  | { type: 'Variable'; name: string }
  | { type: 'SubExpr'; node: PureRollFormula }
  | { type: 'Binary'; op: Operator; l: PureRollFormula; r: PureRollFormula };

export type CountRuleFormula = Omit<CountRule, 'value'> & { value: PureRollFormula };

export type CountRollFormula = Pick<CountRoll, 'face' | 'again'> & {
  type: 'CountRoll';
  counter: PureRollFormula;
  rules: CountRuleFormula[];
};

/** The syntax tree of a preset. It is stored, so existing fields must keep their meaning. */
export type RollFormula =
  | PureRollFormula
  | ({ type: 'Roll' } & Roll)
  | { type: 'FateRoll' }
  | ({ type: 'DicePool' } & DicePool)
  | (Pick<CocRoll, 'subType'> & { type: 'CocRoll'; target?: PureRollFormula })
  | CountRollFormula
  | { type: 'SubExpr'; node: RollFormula }
  | { type: 'Binary'; op: Operator; l: RollFormula; r: RollFormula }
  | { type: 'Repeat'; node: RollFormula; count: number };

export interface FormulaRollData {
  kind: 'formula';
  params: Array<{ name: string }>;
  formula: RollFormula;
}

export const SCRIPT_API_VERSION = 1;

export type ScriptParamType = ScriptArg['type'];

export interface ScriptRollParam {
  name: string;
  type: ScriptParamType;
}

export interface ScriptRollSpec {
  kind: 'script';
  apiVersion: typeof SCRIPT_API_VERSION;
  params: ScriptRollParam[];
  /** The states that the script may read and change. */
  states: string[];
}

export interface ScriptRollData extends ScriptRollSpec {
  /** Never changes or goes away, so any copy of this data has the script it was saved with. */
  scriptAssetId: string;
}

export type RollData = FormulaRollData | ScriptRollData;

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isInteger = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): boolean =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;

const isOptionalInteger = (value: unknown): boolean => value == null || isInteger(value, 0);

const OPERATORS: ReadonlySet<unknown> = new Set<Operator>(['+', '-', '×', '÷']);
const RULE_OPS: ReadonlySet<unknown> = new Set<CountRuleOp>(['=', '!=', '>', '<', '>=', '<=']);
const COC_SUB_TYPES: ReadonlySet<unknown> = new Set<CocRoll['subType']>([
  'NORMAL',
  'BONUS',
  'BONUS_2',
  'PENALTY',
  'PENALTY_2',
]);

const isPureFormula = (node: unknown): node is PureRollFormula => {
  if (!isFields(node)) return false;
  switch (node.type) {
    case 'Num':
      return Number.isFinite(node.value);
    case 'Variable':
      return typeof node.name === 'string';
    case 'SubExpr':
      return isPureFormula(node.node);
    case 'Binary':
      return OPERATORS.has(node.op) && isPureFormula(node.l) && isPureFormula(node.r);
    default:
      return false;
  }
};

const isCountRule = (rule: unknown): boolean =>
  isFields(rule) &&
  RULE_OPS.has(rule.op) &&
  isInteger(rule.score, -1, 1) &&
  isPureFormula(rule.value);

const isKeepFilter = (filter: unknown): boolean =>
  Array.isArray(filter) &&
  filter.length === 2 &&
  (filter[0] === 'LOW' || filter[0] === 'HIGH') &&
  isInteger(filter[1], 0);

const isRollFormula = (node: unknown): node is RollFormula => {
  if (!isFields(node)) return false;
  switch (node.type) {
    case 'SubExpr':
      return isRollFormula(node.node);
    case 'Binary':
      return OPERATORS.has(node.op) && isRollFormula(node.l) && isRollFormula(node.r);
    case 'Repeat':
      return isInteger(node.count, 1, 99) && isRollFormula(node.node);
    case 'Roll':
      return (
        isInteger(node.counter, 1) &&
        isInteger(node.face, 1) &&
        (node.filter == null || isKeepFilter(node.filter))
      );
    case 'FateRoll':
      return true;
    case 'DicePool':
      return (
        isInteger(node.counter, 1) &&
        isInteger(node.face, 1) &&
        isInteger(node.min, 0) &&
        isInteger(node.addition, 0) &&
        isOptionalInteger(node.critical) &&
        isOptionalInteger(node.fumble)
      );
    case 'CocRoll':
      return COC_SUB_TYPES.has(node.subType) && (node.target == null || isPureFormula(node.target));
    case 'CountRoll':
      return (
        isInteger(node.face, 1) &&
        isInteger(node.again, 0) &&
        node.again !== 1 &&
        isPureFormula(node.counter) &&
        Array.isArray(node.rules) &&
        node.rules.every(isCountRule)
      );
    default:
      return isPureFormula(node);
  }
};

const readAll = <T>(values: unknown, read: (value: unknown) => T | null): T[] | null => {
  if (!Array.isArray(values)) return null;
  const results = values.map(read);
  return results.includes(null) ? null : (results as T[]);
};

const readString = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const readParam = (value: unknown): { name: string } | null =>
  isFields(value) && typeof value.name === 'string' ? { name: value.name } : null;

const readScriptParam = (value: unknown): ScriptRollParam | null => {
  const param = readParam(value);
  const type = isFields(value) ? value.type : null;
  return param && (type === 'number' || type === 'dice') ? { ...param, type } : null;
};

/** Returns null for damaged data, and for kinds that this version does not know. */
export const readRollPayload = (payload: ComponentPayload | null | undefined): RollData | null => {
  if (payload?.payloadType !== 'JSON' || payload.schemaVersion !== ROLL_SCHEMA_VERSION) return null;
  const data: unknown = payload.data;
  if (!isFields(data)) return null;
  if (data.kind === 'formula') {
    const params = readAll(data.params, readParam);
    return params && isRollFormula(data.formula)
      ? { kind: 'formula', params, formula: data.formula }
      : null;
  }
  if (data.kind === 'script' && data.apiVersion === SCRIPT_API_VERSION) {
    const params = readAll(data.params, readScriptParam);
    const states = readAll(data.states, readString);
    const scriptAssetId = readString(data.scriptAssetId);
    if (!params || !states || !scriptAssetId) return null;
    return { kind: 'script', apiVersion: SCRIPT_API_VERSION, scriptAssetId, params, states };
  }
  return null;
};

export const rollPayload = (data: RollData): ComponentPayload => ({
  payloadType: 'JSON',
  schemaVersion: ROLL_SCHEMA_VERSION,
  data:
    data.kind === 'formula'
      ? { kind: data.kind, params: data.params, formula: data.formula }
      : {
          kind: data.kind,
          apiVersion: data.apiVersion,
          scriptAssetId: data.scriptAssetId,
          params: data.params.map(({ name, type }) => ({ name, type })),
          states: data.states,
        },
});
