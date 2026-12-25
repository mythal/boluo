import type { ComponentChangePreview, ComponentReport, Entity, ExprOf } from '@boluo/api';
import {
  mayChangeStates,
  type ParseResult,
  type ScriptNode,
  type StateAssignment,
} from '@boluo/interpreter';
import type { ScriptChange } from '@boluo/interpreter/script';
import { type ScriptState, scriptValue } from '@boluo/ui/entities/script-outcome';
import { planPendingChanges } from '../counters/operations';
import type { CounterOperationError } from '../counters/types';
import type { ScopeEntry } from '../entries/scope-entries';
import type { PresetCallIssue } from '../presets/types';
import { type EvaluatedEntity, evaluateEntities, messageScripts } from './evaluate';

/** The parser only allows one such roll in a message, outside arithmetic. */
const findStateRoll = (entities: readonly Entity[]): ExprOf<'ScriptRoll'> | null => {
  for (const entity of entities) {
    if (entity.type !== 'Expr' || entity.node.type !== 'ScriptRoll') continue;
    if (mayChangeStates(entity.node)) return entity.node;
  }
  return null;
};

export const hasStateRoll = (entities: readonly Entity[]): boolean =>
  findStateRoll(entities) !== null;

/** Changes to both would add up, although the script takes them for two states. */
const findSameState = (
  names: readonly string[],
  changes: readonly ComponentChangePreview[],
): readonly [string, string] | null => {
  const nameById = new Map<string | null, string>();
  for (const [index, { component }] of changes.entries()) {
    const name = names[index]!;
    const other = nameById.get(component.entryId);
    if (other !== undefined) return [other, name];
    nameById.set(component.entryId, name);
  }
  return null;
};

export type StateRollPreparation = { parsed: ParseResult } & (
  | { type: 'NotApplicable' }
  /** `parsed` also tells below the roll which states it may change, in the order of the states. */
  | { type: 'Ready'; stateRoll: ExprOf<'ScriptRoll'> }
  | { type: 'Error'; error: PresetCallIssue | CounterOperationError | { type: 'LoadFailed' } }
);

export const prepareStateRoll = (
  parsed: ParseResult,
  {
    editing,
    canEdit,
    scopeId,
    entries,
    mode,
  }: {
    editing: boolean;
    /** Whether the user can edit the character. Null if unknown. */
    canEdit: boolean | null;
    scopeId: string;
    entries: readonly ScopeEntry[];
    mode: 'preview' | 'message';
  },
): StateRollPreparation => {
  const stateRoll = findStateRoll(parsed.entities);
  if (!stateRoll) return { type: 'NotApplicable', parsed };
  const { name: preset, states } = stateRoll;
  if (editing) return { type: 'Error', parsed, error: { type: 'PresetWhileEditing', preset } };
  if (canEdit === null) return { type: 'Error', parsed, error: { type: 'LoadFailed' } };
  if (!canEdit) {
    return { type: 'Error', parsed, error: { type: 'PresetNeedsEditPermission', preset } };
  }
  const names = states.map(({ name }) => name);
  const planned = planPendingChanges(scopeId, names, entries);
  if (!planned.isOk) return { type: 'Error', parsed, error: planned.err };
  const same = findSameState(names, planned.some);
  if (same) return { type: 'Error', parsed, error: { type: 'SamePresetState', states: same } };
  const report: ComponentReport =
    mode === 'preview'
      ? { type: 'ChangePreview', items: planned.some }
      : { type: 'Change', items: planned.some.map(({ component }) => component) };
  const entity: Entity = { type: 'ComponentReport', start: parsed.text.length, len: 0, report };
  return {
    type: 'Ready',
    parsed: { ...parsed, entities: [...parsed.entities, entity] },
    stateRoll,
  };
};

export const toAssignments = (changes: readonly ScriptChange[]): StateAssignment[] =>
  changes.map((change): StateAssignment => {
    const exprRange = { start: 0, len: 0 };
    return change.type === 'Set'
      ? { name: change.state, type: 'Set', expr: { type: 'Num', value: change.value }, exprRange }
      : {
          name: change.state,
          type: 'Adjust',
          sign: 1,
          expr: { type: 'Num', value: change.delta },
          exprRange,
        };
  });

/**
 * Leaves out the states that the script did not change, which would read as unconfirmed.
 * Returns null if there is nothing to report.
 */
const actualChangeReport = (
  report: ComponentReport,
  { states }: Pick<ScriptNode, 'states'>,
  outcome: ScriptState,
  hasEntryEffects: boolean,
): ComponentReport | null => {
  if (report.type !== 'Change') return report;
  if (outcome.type === 'Done') {
    const changed = new Set(outcome.changes.map(({ state }) => state));
    const items = report.items.filter((_, index) => changed.has(states[index]?.name ?? ''));
    return items.length > 0 ? { ...report, items } : null;
  }
  const mayHaveChanged = hasEntryEffects || outcome.type === 'Unavailable';
  return mayHaveChanged ? report : null;
};

/** Rolls the dice of a message, with what is known of its scripts so far. */
export const resolveEntities = (
  entities: readonly Entity[],
  seed: number[],
  readScript: (node: ScriptNode) => ScriptState,
  hasEntryEffects: boolean,
): EvaluatedEntity[] => {
  const evaluated = evaluateEntities(entities, seed, (node) => scriptValue(readScript(node)));
  const stateRoll = messageScripts(evaluated).find(mayChangeStates);
  if (!stateRoll) return evaluated;
  return evaluated.flatMap((entity): EvaluatedEntity[] => {
    if (entity.type !== 'ComponentReport') return [entity];
    const outcome = readScript(stateRoll);
    const report = actualChangeReport(entity.report, stateRoll, outcome, hasEntryEffects);
    return report ? [{ ...entity, report }] : [];
  });
};
