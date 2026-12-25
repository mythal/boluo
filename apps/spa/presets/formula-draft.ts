import type { CocRollSubType, CountRuleOp } from '@boluo/api';
import type { CountRuleFormula, PureRollFormula, RollFormula } from '@boluo/components/roll';
import {
  countRollSyntax,
  formatRollFormula,
  formulaVariables,
  isPure,
  MAX_DICE_COUNTER,
  normalizeVariableLookupKey,
  parsePureRollFormula,
  parseRollFormula,
  renameFormulaVariable,
} from '@boluo/interpreter';
import { makeId } from '@boluo/utils/id';

export interface RuleFields {
  id: string;
  score: number;
  op: CountRuleOp;
  value: string;
}

export interface PoolFields {
  type: 'Pool';
  counter: string;
  /** Empty if dice are never added. */
  again: string;
  face: string;
  rules: RuleFields[];
}

export interface DiceFields {
  type: 'Dice';
  count: string;
  face: string;
  keep: 'ALL' | 'HIGH' | 'LOW';
  keepCount: string;
  /** What is added to the dice. May start with a sign. */
  modifier: string;
}

export interface CocFields {
  type: 'Coc';
  subType: CocRollSubType;
  /** Empty to only roll. */
  target: string;
}

export type FormulaFields = PoolFields | DiceFields | CocFields;

export type FormType = FormulaFields['type'];
export type FormulaType = FormType | 'Other';

export interface FormulaDraft {
  /** What gets saved. The form only helps to write it. */
  text: string;
  /** Null if no form can write the text. The last form stays while the text has no dice to read. */
  fields: FormulaFields | null;
  lastTexts: Partial<Record<FormulaType, string>>;
}

export interface FieldsReading {
  formula: RollFormula | null;
  /** The names of fields, the ids of rules, or `success` if no rule gives one. */
  invalid: ReadonlySet<string>;
}

const MAX_FACE = 9999;

const readInteger = (text: string, min: number, max: number): number | null => {
  const trimmed = text.trim();
  const value = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
  return value >= min && value <= max ? value : null;
};

const reading = (formula: RollFormula | null, valid: Record<string, boolean>): FieldsReading => {
  const invalid = new Set(Object.keys(valid).filter((name) => !valid[name]));
  return { formula: invalid.size === 0 ? formula : null, invalid };
};

const readPool = (fields: PoolFields): FieldsReading => {
  const counter = parsePureRollFormula(fields.counter);
  const face = readInteger(fields.face, 1, MAX_FACE);
  const again = fields.again.trim() === '' ? 0 : readInteger(fields.again, 2, face ?? MAX_FACE);
  const rules = fields.rules.map(({ op, score, value }): CountRuleFormula | null => {
    const read = parsePureRollFormula(value);
    return read && { op, value: read, score };
  });
  const formula = counter !== null &&
    face !== null &&
    again !== null && {
      type: 'CountRoll' as const,
      counter,
      face,
      again,
      rules: rules.filter((rule) => rule !== null),
    };
  return reading(formula || null, {
    counter: counter !== null,
    face: face !== null,
    again: again !== null,
    // Without one, the text would read back with the default condition added.
    success: fields.rules.some(({ score }) => score > 0),
    ...Object.fromEntries(fields.rules.map(({ id }, index) => [id, rules[index] !== null])),
  });
};

type DiceFormula = Extract<RollFormula, { type: 'Roll' }>;

const SIGN = /^\s*[-+＋－−]\s*/;

/** Splits dice such as `1d20+a-b` from what is added to them. */
const splitModifier = (formula: RollFormula): { dice: DiceFormula; modifier: string } | null => {
  let dice = formula;
  while (dice.type === 'Binary' && (dice.op === '+' || dice.op === '-') && isPure(dice.r)) {
    dice = dice.l;
  }
  if (dice.type !== 'Roll') return null;
  const modifier = formatRollFormula(formula).slice(formatRollFormula(dice).length);
  return { dice, modifier: modifier.replace(/^\+/, '') };
};

const addModifier = (dice: DiceFormula, modifier: string): RollFormula | null => {
  if (modifier.trim() === '') return dice;
  const sign = SIGN.test(modifier) ? '' : '+';
  const formula = parseRollFormula(`${formatRollFormula(dice)}${sign}${modifier}`);
  return formula && splitModifier(formula) && formula;
};

const readDice = ({ count, face, keep, keepCount, modifier }: DiceFields): FieldsReading => {
  const counter = readInteger(count, 1, MAX_DICE_COUNTER);
  const faces = readInteger(face, 1, MAX_FACE);
  const kept = keep === 'ALL' ? 0 : readInteger(keepCount, 1, counter ?? MAX_DICE_COUNTER);
  const dice: DiceFormula = { type: 'Roll', counter: counter ?? 1, face: faces ?? 1 };
  if (keep !== 'ALL' && kept !== null) dice.filter = [keep, kept];
  const formula = addModifier(dice, modifier);
  return reading(formula, {
    count: counter !== null,
    face: faces !== null,
    keepCount: kept !== null,
    modifier: formula !== null,
  });
};

const readCoc = ({ subType, target }: CocFields): FieldsReading => {
  if (target.trim() === '') return reading({ type: 'CocRoll', subType }, {});
  const value = parsePureRollFormula(target);
  // Anything longer needs parentheses, since `coc 60+20` adds 20 to the roll.
  const grouped: PureRollFormula | null =
    value?.type === 'Binary' ? { type: 'SubExpr', node: value } : value;
  return reading(grouped && { type: 'CocRoll', subType, target: grouped }, {
    target: value !== null,
  });
};

export const readFields = (fields: FormulaFields): FieldsReading => {
  switch (fields.type) {
    case 'Pool':
      return readPool(fields);
    case 'Dice':
      return readDice(fields);
    case 'Coc':
      return readCoc(fields);
  }
};

export const newRule = (score: number, op: CountRuleOp, value: string): RuleFields => ({
  id: makeId(),
  score,
  op,
  value,
});

export function withoutGroup(formula: PureRollFormula): PureRollFormula;
export function withoutGroup(formula: RollFormula): RollFormula;
export function withoutGroup(formula: RollFormula): RollFormula {
  return formula.type === 'SubExpr' ? withoutGroup(formula.node) : formula;
}

const formFields = (formula: RollFormula): FormulaFields | null => {
  switch (formula.type) {
    case 'CountRoll':
      return {
        type: 'Pool',
        counter: formatRollFormula(formula.counter),
        again: formula.again === 0 ? '' : String(formula.again),
        face: String(formula.face),
        rules: formula.rules.map(({ score, op, value }) =>
          newRule(score, op, formatRollFormula(value)),
        ),
      };
    case 'CocRoll': {
      const target = formula.target ? formatRollFormula(withoutGroup(formula.target)) : '';
      return { type: 'Coc', subType: formula.subType, target };
    }
    default: {
      const split = splitModifier(formula);
      if (split === null) return null;
      const { dice, modifier } = split;
      const [keep, keepCount] = dice.filter ?? ['ALL', 1];
      return {
        type: 'Dice',
        count: String(dice.counter),
        face: String(dice.face),
        keep,
        keepCount: String(keepCount),
        modifier,
      };
    }
  }
};

const fieldsOf = (formula: RollFormula): FormulaFields | null => {
  const fields = formFields(formula);
  return fields && readFields(fields).formula && fields;
};

export const formulaType = ({ fields }: FormulaDraft): FormulaType => fields?.type ?? 'Other';

export const readFormulaDraft = ({ text, fields }: FormulaDraft): RollFormula | null =>
  fields !== null && readFields(fields).formula === null ? null : parseRollFormula(text);

export const draftFormula = (formula: RollFormula): FormulaDraft => ({
  text: formatRollFormula(formula),
  fields: fieldsOf(formula),
  lastTexts: {},
});

/**
 * Whether the form shows an earlier expression. A lone number counts, since it is most likely the
 * start of dice such as `1d20`.
 */
export const isFormOutdated = ({ text }: FormulaDraft): boolean => {
  const parsed = parseRollFormula(text);
  return parsed === null || isPure(parsed);
};

export const editFormulaText = (formula: FormulaDraft, text: string): FormulaDraft => {
  const edited = { ...formula, text };
  const parsed = isFormOutdated(edited) ? null : parseRollFormula(text);
  return parsed ? { ...edited, fields: fieldsOf(parsed) } : edited;
};

export const editFields = (formula: FormulaDraft, fields: FormulaFields): FormulaDraft => {
  const parsed = readFields(fields).formula;
  return { ...formula, text: parsed ? formatRollFormula(parsed) : formula.text, fields };
};

/** Uses a parameter if there is one, which also shows how to refer to it. */
const exampleText = (type: FormType, param: string | undefined): string => {
  switch (type) {
    case 'Pool':
      return param === undefined ? '5d10s>=8' : `(${param})d10s>=8`;
    case 'Dice':
      return param === undefined ? '1d20' : `1d20+${param}`;
    case 'Coc':
      return `coc ${param ?? 50}`;
  }
};

export const blankFormula = (type: FormType = 'Pool'): FormulaDraft =>
  draftFormula(parseRollFormula(exampleText(type, undefined))!);

export const switchFormulaType = (
  formula: FormulaDraft,
  type: FormulaType,
  param?: string,
): FormulaDraft => {
  const lastTexts = { ...formula.lastTexts, [formulaType(formula)]: formula.text };
  if (type === 'Other') return { text: lastTexts.Other ?? formula.text, fields: null, lastTexts };
  const read = (text: string | undefined): FormulaDraft | null => {
    const parsed = text === undefined ? null : parseRollFormula(text);
    const draft = parsed && draftFormula(parsed);
    return draft && formulaType(draft) === type ? draft : null;
  };
  const draft = read(lastTexts[type]) ?? read(exampleText(type, param)) ?? blankFormula(type);
  return { ...draft, lastTexts };
};

export const sameName = (a: string, b: string): boolean =>
  normalizeVariableLookupKey(a) === normalizeVariableLookupKey(b);

const splitSign = (text: string): [sign: string, rest: string] => {
  const sign = text.match(SIGN)?.[0] ?? '';
  return [sign, text.slice(sign.length)];
};

const mapExpressions = (fields: FormulaFields, change: (text: string) => string): FormulaFields => {
  switch (fields.type) {
    case 'Pool':
      return {
        ...fields,
        counter: change(fields.counter),
        rules: fields.rules.map((rule) => ({ ...rule, value: change(rule.value) })),
      };
    case 'Dice':
      return { ...fields, modifier: change(fields.modifier) };
    case 'Coc':
      return { ...fields, target: change(fields.target) };
  }
};

export const formulaUses = ({ text, fields }: FormulaDraft, name: string): boolean => {
  const texts = [text];
  if (fields) {
    mapExpressions(fields, (part) => {
      texts.push(part);
      return part;
    });
  }
  return texts.some((text) => {
    const parsed = parseRollFormula(splitSign(text)[1]);
    return parsed !== null && formulaVariables(parsed).some((used) => sameName(used, name));
  });
};

export const renameInFormula = (
  { text, fields, lastTexts }: FormulaDraft,
  from: string,
  to: string,
): FormulaDraft => {
  const rename = (text: string): string => {
    const [sign, rest] = splitSign(text);
    const parsed = parseRollFormula(rest);
    return parsed ? sign + formatRollFormula(renameFormulaVariable(parsed, from, to)) : text;
  };
  return {
    text: rename(text),
    fields: fields && mapExpressions(fields, rename),
    lastTexts: Object.fromEntries(
      Object.entries(lastTexts).map(([type, text]) => [type, rename(text)]),
    ),
  };
};

/** The part of the expression that each field writes, in order. Empty if the form is not valid. */
export const fieldSyntax = (fields: FormulaFields): Record<string, string> => {
  const { formula } = readFields(fields);
  if (formula === null) return {};
  const text = formatRollFormula(formula);
  switch (formula.type) {
    case 'CountRoll': {
      const { rules, ...syntax } = countRollSyntax(formula);
      return { ...syntax, rules: rules.join(' ') };
    }
    case 'CocRoll': {
      const [, type = '', subType = '', target = ''] = text.match(/^(coc)(\w*) ?(.*)$/) ?? [];
      return { type, subType, target };
    }
    default: {
      const dice = splitModifier(formula)?.dice;
      if (dice === undefined) return {};
      const modifier = text.slice(formatRollFormula(dice).length);
      const [, count = '', face = '', keep = ''] =
        formatRollFormula(dice).match(/^(\d+d)(\d+)(.*)$/) ?? [];
      return { count, face, keep, modifier };
    }
  }
};

export const suggestParentheses = (text: string): string | null => {
  const changed = text.replace(/[{｛【]/g, '(').replace(/[}｝】]/g, ')');
  const parsed = changed === text ? null : parseRollFormula(changed);
  return parsed && formatRollFormula(parsed);
};
