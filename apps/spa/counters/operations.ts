import { Ok, Err, type Result } from '@boluo/utils/result';
import type {
  CounterErrorReason,
  CounterMutationPlan,
  CounterOperationError,
  ShownFormulas,
} from './types';
import type {
  EntryComponent,
  ComponentChangePreview,
  ComponentPayload,
  ComponentSnapshot,
} from '@boluo/api';
import {
  bindFormula,
  buildVariables,
  containsDice,
  evaluate,
  findByVariableName,
  makeRng,
  normalizeVariableLookupKey,
  type StateAssignment,
  type StateCommand,
  type Variables,
} from '@boluo/interpreter';
import { isValidEntryKey } from '../entries/metadata';
import type { ScopeEntry } from '../entries/scope-entries';
import { ROLL_COMPONENT_TYPE } from '@boluo/components/roll';
import {
  COUNTER_COMPONENT_TYPE,
  type CounterPreviewData,
  readCounterPayload,
  readCounterPreviewPayload,
} from '@boluo/components/counter';

const counterOf = (entry: ScopeEntry | undefined): EntryComponent | undefined =>
  entry?.components[COUNTER_COMPONENT_TYPE];

const isPresetOnly = (entry: ScopeEntry | undefined): boolean =>
  entry?.components[ROLL_COMPONENT_TYPE] != null && counterOf(entry) == null;

export const buildVariableEnv = (entries: readonly ScopeEntry[]): Variables =>
  buildVariables(entries, (entry) => readCounterPayload(counterOf(entry))?.value);

const extractPayload = (component: EntryComponent | undefined): ComponentPayload | null => {
  if (component == null) return null;
  if (component.payloadType === 'ASSET')
    return { payloadType: 'ASSET', assetId: component.assetId };
  return { payloadType: 'JSON', schemaVersion: component.schemaVersion, data: component.data };
};

interface CounterWrite {
  /** Null while it waits for dice. */
  value: number | null;
  max?: number;
}

const readCurrentCounter = (
  entry: ScopeEntry | undefined,
  previous: CounterMutationPlan | undefined,
): Result<
  (CounterPreviewData & { data?: object }) | null,
  'UnsupportedComponent' | 'PresetEntry'
> => {
  if (isPresetOnly(entry)) return new Err('PresetEntry');
  const payload = previous ? previous.change.after : extractPayload(counterOf(entry));
  const counter = previous ? readCounterPreviewPayload(payload) : readCounterPayload(payload);
  return payload != null && counter == null ? new Err('UnsupportedComponent') : new Ok(counter);
};

const planCounterMutation = (
  scopeId: string,
  rawName: string,
  write: (counter: CounterPreviewData | null) => Result<CounterWrite | null, CounterErrorReason>,
  entry: ScopeEntry | undefined,
  previous: CounterMutationPlan | undefined,
): Result<CounterMutationPlan, CounterOperationError> => {
  const name = rawName.trim().normalize('NFC');
  if (!isValidEntryKey(name)) return new Err({ type: 'InvalidName', counterName: name });
  const before = extractPayload(counterOf(entry));
  const current = readCurrentCounter(entry, previous);
  if (!current.isOk) return new Err({ type: current.err, counterName: name });
  const counter = current.some;
  const result = write(counter);
  if (!result.isOk) return new Err({ type: result.err, counterName: name });
  const written = result.some;
  if (written != null && entry?.components[ROLL_COMPONENT_TYPE] != null)
    return new Err({ type: 'PresetEntry', counterName: name });
  let after: ComponentPayload | null = null;
  if (written != null) {
    const { value, max } = written;
    if (
      (value !== null && !Number.isSafeInteger(value)) ||
      (max !== undefined && !Number.isSafeInteger(max))
    )
      return new Err({ type: 'InvalidNumber', counterName: name });
    after = {
      payloadType: 'JSON',
      schemaVersion: 1,
      data: { ...counter?.data, value, ...(max !== undefined ? { max } : {}) },
    };
  }

  const change: ComponentChangePreview = {
    component: {
      entryId: entry?.id ?? null,
      scopeId,
      key: entry?.key ?? previous?.change.component.key ?? name,
      componentType: COUNTER_COMPONENT_TYPE,
    },
    displayName: entry?.displayName ?? '',
    before,
    after,
  };
  if (written?.value === null) return new Ok({ change, operation: null });
  if (entry == null) {
    return new Ok({
      change,
      operation: {
        type: 'Create',
        key: change.component.key,
        aliases: [],
        displayName: '',
        referenceDocumentId: null,
        components: { [COUNTER_COMPONENT_TYPE]: after! },
      },
    });
  }
  return new Ok({
    change,
    operation: {
      type: 'Update',
      entryId: entry.id,
      changes: [
        after == null
          ? {
              action: 'REMOVE',
              componentType: COUNTER_COMPONENT_TYPE,
              expectedVersion: counterOf(entry)?.version ?? null,
            }
          : {
              action: 'SET',
              componentType: COUNTER_COMPONENT_TYPE,
              expectedVersion: counterOf(entry)?.version ?? null,
              ...after,
            },
      ],
    },
  });
};

const planKey = (entry: ScopeEntry | undefined, name: string): string =>
  entry?.id ?? `new:${normalizeVariableLookupKey(name)}`;

export const planCounterRemovals = (
  scopeId: string,
  names: readonly string[],
  entries: readonly ScopeEntry[],
): Result<CounterMutationPlan[], CounterOperationError> => {
  const plans = new Map<string, CounterMutationPlan>();
  for (const name of names) {
    const entry = findByVariableName(entries, name);
    const key = planKey(entry, name);
    if (plans.has(key)) continue;
    const result = planCounterMutation(
      scopeId,
      name,
      (counter) => (counter == null ? new Err('UnknownCounter') : new Ok(null)),
      entry,
      undefined,
    );
    if (!result.isOk) return result;
    plans.set(key, result.some);
  }
  return new Ok([...plans.values()]);
};

export const planPendingChanges = (
  scopeId: string,
  names: readonly string[],
  entries: readonly ScopeEntry[],
): Result<ComponentChangePreview[], CounterOperationError> => {
  const changes: ComponentChangePreview[] = [];
  for (const name of names) {
    const result = planCounterMutation(
      scopeId,
      name,
      (counter) => {
        if (counter == null) return new Err('UnknownCounter');
        return Number.isInteger(counter.value) ? new Ok({ value: null }) : new Err('InvalidNumber');
      },
      findByVariableName(entries, name),
      undefined,
    );
    if (!result.isOk) return result;
    changes.push(result.some.change);
  }
  return new Ok(changes);
};

export interface CounterUpdatePlan {
  plans: CounterMutationPlan[];
  /**
   * The formula to show for each assignment, with variables filled in. Null if there is nothing
   * to add to the source text: a plain number, or a value that waits for dice.
   */
  formulas: ShownFormulas;
  hasDice: boolean;
}

/**
 * Plans assignments in order, so each one sees the values set before it.
 *
 * Without `sent`, values that depend on dice are left undecided. With it, dice are rolled in the
 * order the message shows them, and formulas already shown there keep their variable values.
 */
export const planCounterUpdates = (
  scopeId: string,
  assignments: readonly StateAssignment[],
  entries: readonly ScopeEntry[],
  sent?: { formulas: ShownFormulas; seed: number[] },
): Result<CounterUpdatePlan, CounterOperationError> => {
  const plans = new Map<string, CounterMutationPlan>();
  const formulas: ShownFormulas = [];
  const rng = makeRng(sent?.seed ?? []);

  for (const [index, assignment] of assignments.entries()) {
    const variables: Array<{ name: string; value: number | null }> = [];
    const sentFormula = sent?.formulas[index];
    const bound = sentFormula
      ? new Ok(sentFormula)
      : bindFormula<CounterOperationError>(assignment.expr, (name) => {
          const entry = findByVariableName(entries, name);
          const current = readCurrentCounter(entry, plans.get(planKey(entry, name)));
          if (!current.isOk) return new Err({ type: current.err, counterName: name });
          if (current.some == null) return new Err({ type: 'UnknownCounter', counterName: name });
          const { value } = current.some;
          variables.push({ name, value });
          return new Ok(value);
        });
    if (!bound.isOk) return bound;
    const formula = bound.some;

    const rolls = containsDice(assignment.expr);
    const pending = variables.find(({ value }) => value === null);
    if (rolls && pending)
      return new Err({ type: 'PendingRollReference', counterName: pending.name });
    formulas.push(rolls || variables.length > 0 ? formula : null);
    const waitsForDice = formula === null || (sent == null && rolls);

    const fractional = variables.find(({ value }) => value !== null && !Number.isInteger(value));
    if (waitsForDice && fractional)
      return new Err({ type: 'InvalidNumber', counterName: fractional.name });

    const entry = findByVariableName(entries, assignment.name);
    const key = planKey(entry, assignment.name);
    const previous = plans.get(key);
    const max = assignment.type === 'Set' ? assignment.max : undefined;
    const result = planCounterMutation(
      scopeId,
      assignment.name,
      (counter) => {
        if (assignment.type === 'Adjust' && counter == null) {
          const nameMayIncludeValue = /\p{N}$/u.test(assignment.name.trim());
          if (assignment.sign < 0 || nameMayIncludeValue) return new Err('UnknownCounter');
        }
        const base = assignment.type === 'Adjust' && counter != null ? counter.value : 0;
        if (waitsForDice || base === null) {
          return base === null || Number.isInteger(base)
            ? new Ok({ value: null, max })
            : new Err('InvalidNumber');
        }
        const { value } = evaluate(formula, rng);
        if (!Number.isSafeInteger(value)) return new Err('InvalidNumber');
        return new Ok({
          value: assignment.type === 'Set' ? value : base + assignment.sign * value,
          max,
        });
      },
      entry,
      previous,
    );
    if (!result.isOk) return result;
    plans.set(key, result.some);
  }
  return new Ok({
    plans: [...plans.values()],
    formulas,
    hasDice: assignments.some(({ expr }) => containsDice(expr)),
  });
};

export type MutatingCommand = Exclude<StateCommand, { type: 'Show' }>;

export const planCommand = (
  scopeId: string,
  command: MutatingCommand,
  entries: readonly ScopeEntry[],
  sent?: { formulas: ShownFormulas; seed: number[] },
): Result<CounterUpdatePlan, CounterOperationError> => {
  switch (command.type) {
    case 'Remove':
      return planCounterRemovals(scopeId, command.names, entries).map((plans) => ({
        plans,
        formulas: [],
        hasDice: false,
      }));
    case 'Update':
      return planCounterUpdates(scopeId, command.assignments, entries, sent);
  }
};

/** Adding and subtracting can build on someone else's change; setting and removing would discard it. */
export const canRepeatCommand = (
  command: MutatingCommand,
  original: readonly ScopeEntry[],
  latest: readonly ScopeEntry[],
): boolean => {
  const isUnchanged = (name: string, canBuildOn: boolean): boolean => {
    const before = findByVariableName(original, name);
    const after = findByVariableName(latest, name);
    if (before != null && after?.id !== before.id) return false;
    const counterBefore = counterOf(before);
    const counterAfter = counterOf(after);
    if (counterBefore == null) return canBuildOn || counterAfter == null;
    if (counterAfter == null) return false;
    return canBuildOn || counterAfter.version === counterBefore.version;
  };
  switch (command.type) {
    case 'Remove':
      return command.names.every((name) => isUnchanged(name, false));
    case 'Update':
      return command.assignments.every(({ name, type }) => isUnchanged(name, type === 'Adjust'));
  }
};

export const counterSnapshot = (
  entries: readonly ScopeEntry[],
  names?: readonly [string, ...string[]],
): Result<ComponentSnapshot[], CounterOperationError> => {
  const selected = names
    ? names.map((name) => ({ name, entry: findByVariableName(entries, name) }))
    : entries
        .filter((entry) => counterOf(entry) != null)
        .sort((a, b) => a.pos - b.pos)
        .map((entry) => ({ name: entry.key, entry }));
  const seenIds = new Set<string>();
  const snapshots: ComponentSnapshot[] = [];
  for (const { entry, name } of selected) {
    const component = counterOf(entry);
    if (entry == null || component == null) {
      const type = isPresetOnly(entry) ? 'PresetEntry' : 'UnknownShownCounter';
      return new Err({ type, counterName: name });
    }
    if (seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    if (component.payloadType !== 'JSON' || readCounterPayload(component) == null)
      return new Err({ type: 'UnsupportedComponent', counterName: entry.key });
    snapshots.push({
      component: {
        entryId: entry.id,
        scopeId: entry.scopeId,
        key: entry.key,
        componentType: COUNTER_COMPONENT_TYPE,
      },
      displayName: entry.displayName,
      payload: {
        payloadType: 'JSON',
        schemaVersion: component.schemaVersion,
        data: component.data,
      },
    });
  }
  return new Ok(snapshots);
};
