import {
  type FormulaRollData,
  readRollPayload,
  ROLL_COMPONENT_TYPE,
  type RollData,
  type RollFormula,
  SCRIPT_API_VERSION,
  type ScriptParamType,
  type ScriptRollSpec,
} from '@boluo/components/roll';
import { MAX_SCRIPT_BYTES } from '@boluo/components/script';
import {
  formatRollFormula,
  formulaVariables,
  isPlainName,
  normalizeVariableLookupKey,
} from '@boluo/interpreter';
import { shallowEqual } from '@boluo/utils/equal';
import { makeId } from '@boluo/utils/id';
import { isValidEntryKey } from '../entries/metadata';
import type { ScopeEntry } from '../entries/scope-entries';
import {
  blankFormula,
  draftFormula,
  formulaUses,
  type FormulaDraft,
  readFormulaDraft,
  renameInFormula,
  sameName,
} from './formula-draft';

export interface ParamDraft {
  id: string;
  name: string;
  /** Only scripts have parameters that take dice. */
  type: ScriptParamType;
  /** The last usable name while a new one is being typed. */
  nameInFormula: string | null;
}

export interface ScriptDraft {
  statesText: string;
  source: string;
  /** Not written by anyone yet, so it can follow the formula. */
  isGenerated: boolean;
}

/** What a preset does, before its script has been uploaded. */
export type RollSpec = FormulaRollData | ScriptRollSpec;

export interface PresetDraft {
  key: string;
  aliases: string[];
  params: ParamDraft[];
  kind: RollData['kind'];
  /** Kept while a new preset switches between the kinds. */
  formula: FormulaDraft;
  script: ScriptDraft;
}

export const blankPresetDraft = (): PresetDraft => ({
  key: '',
  aliases: [],
  params: [],
  kind: 'formula',
  script: { statesText: '', source: '', isGenerated: true },
  formula: blankFormula(),
});

const newParam = (name: string, type: ScriptParamType = 'number'): ParamDraft => ({
  id: makeId(),
  name,
  type,
  nameInFormula: name || null,
});

export const draftFromPreset = (
  { key, aliases }: Pick<ScopeEntry, 'key' | 'aliases'>,
  data: RollSpec,
  source = '',
): PresetDraft => {
  const blank = { ...blankPresetDraft(), key, aliases, kind: data.kind };
  if (data.kind === 'formula') {
    return {
      ...blank,
      params: data.params.map(({ name }) => newParam(name)),
      formula: draftFormula(data.formula),
    };
  }
  return {
    ...blank,
    params: data.params.map(({ name, type }) => newParam(name, type)),
    script: { statesText: data.states.join(', '), source, isGenerated: false },
  };
};

export const draftFromEntry = (entry: ScopeEntry, savedSource?: string): PresetDraft | null => {
  const data = readRollPayload(entry.components[ROLL_COMPONENT_TYPE]);
  return data && draftFromPreset(entry, data, savedSource);
};

export const paramNameIssue = (
  params: readonly ParamDraft[],
  param: ParamDraft,
): 'Invalid' | 'Duplicate' | null => {
  const name = param.name.trim();
  if (!isPlainName(name)) return 'Invalid';
  return params.some((other) => other.id !== param.id && sameName(other.name, name))
    ? 'Duplicate'
    : null;
};

export const renameParam = (draft: PresetDraft, id: string, name: string): PresetDraft => {
  let { formula } = draft;
  const params = draft.params.map((param) => {
    if (param.id !== id) return param;
    const renamed = { ...param, name };
    const nextName = name.trim();
    if (paramNameIssue(draft.params, renamed) !== null) return renamed;
    if (param.nameInFormula !== null && formulaUses(formula, param.nameInFormula)) {
      // Passing through the name of a state must not merge the two.
      if (!sameName(param.nameInFormula, nextName) && formulaUses(formula, nextName))
        return renamed;
      formula = renameInFormula(formula, param.nameInFormula, nextName);
    }
    return { ...renamed, nameInFormula: nextName };
  });
  return { ...draft, params, formula };
};

/** Keeps the formula and what it calls the parameters, in case the user switches back. */
export const turnIntoScript = (
  draft: PresetDraft,
  data: ScriptRollSpec,
  source: string,
): PresetDraft => ({
  ...draft,
  kind: 'script',
  // The code uses them as numbers, whatever an earlier script did.
  params: draft.params.map((param) => ({ ...param, type: 'number' })),
  script: { statesText: data.states.join(', '), source, isGenerated: true },
});

export const addParam = (draft: PresetDraft, name = ''): PresetDraft => ({
  ...draft,
  params: [...draft.params, newParam(name)],
});

export const setParamType = (
  draft: PresetDraft,
  id: string,
  type: ScriptParamType,
): PresetDraft => ({
  ...draft,
  params: draft.params.map((param) => (param.id === id ? { ...param, type } : param)),
});

export const removeParam = (draft: PresetDraft, id: string): PresetDraft => ({
  ...draft,
  params: draft.params.filter((param) => param.id !== id),
});

export const moveParamUp = (draft: PresetDraft, id: string): PresetDraft => {
  const index = draft.params.findIndex((param) => param.id === id);
  if (index < 1) return draft;
  const params = [...draft.params];
  [params[index - 1], params[index]] = [params[index]!, params[index - 1]!];
  return { ...draft, params };
};

export const splitVariables = (
  formula: RollFormula,
  params: ReadonlyArray<{ name: string }>,
): { unusedParams: string[]; states: string[] } => {
  const paramNames = params.map(({ name }) => name.trim()).filter(Boolean);
  const names = formulaVariables(formula);
  const without = (from: readonly string[], others: readonly string[]) =>
    from.filter((name) => !others.some((other) => sameName(other, name)));
  return { unusedParams: without(paramNames, names), states: without(names, paramNames) };
};

export const isValidPresetKey = (key: string): boolean => isValidEntryKey(key) && isPlainName(key);

const readStateNames = (text: string): string[] =>
  text
    .split(/[,，、;；\n]/)
    .map((name) => name.trim())
    .filter(Boolean);

export const stateNamesIssue = (text: string): 'Invalid' | 'Duplicate' | null => {
  const names = readStateNames(text);
  if (!names.every(isValidEntryKey)) return 'Invalid';
  return new Set(names.map(normalizeVariableLookupKey)).size < names.length ? 'Duplicate' : null;
};

export const isScriptTooLarge = (source: string): boolean =>
  new TextEncoder().encode(source).length > MAX_SCRIPT_BYTES;

export const readPresetDraft = (draft: PresetDraft): RollSpec | null => {
  if (draft.params.some((param) => paramNameIssue(draft.params, param) !== null)) return null;
  const params = draft.params.map(({ name, type }) => ({ name: name.trim(), type }));
  if (draft.kind === 'script') {
    const { statesText, source } = draft.script;
    if (source.trim() === '' || isScriptTooLarge(source) || stateNamesIssue(statesText) !== null) {
      return null;
    }
    return {
      kind: 'script',
      apiVersion: SCRIPT_API_VERSION,
      params,
      states: readStateNames(statesText),
    };
  }
  const formula = readFormulaDraft(draft.formula);
  return formula && { kind: 'formula', params: params.map(({ name }) => ({ name })), formula };
};

const comparable = (data: RollSpec | RollData) =>
  data.kind === 'formula'
    ? [data.params.map(({ name }) => name), formatRollFormula(data.formula)]
    : [
        data.apiVersion,
        data.params.map(({ name, type }) => [name, type]),
        data.states,
        'scriptAssetId' in data ? data.scriptAssetId : null,
      ];

export const isSameRoll = <T extends RollSpec>(a: T, b: T): boolean =>
  JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));

export const isSameMetadata = (
  a: Pick<PresetDraft, 'key' | 'aliases'>,
  b: Pick<PresetDraft, 'key' | 'aliases'>,
): boolean => a.key.trim() === b.key.trim() && shallowEqual(a.aliases, b.aliases);

export const hasDraftChanged = (draft: PresetDraft, original: PresetDraft): boolean => {
  if (!isSameMetadata(draft, original)) return true;
  const current = readPresetDraft(draft);
  const before = readPresetDraft(original);
  if (current === null || before === null || !isSameRoll(current, before)) return true;
  return draft.kind === 'script' && draft.script.source !== original.script.source;
};
