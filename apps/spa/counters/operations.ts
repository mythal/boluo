import { Ok, Err, type Result } from '@boluo/utils/result';
import type {
  CounterErrorReason,
  EntryMaybeCounter,
  CounterMutationPlan,
  CounterOperationError,
  ShownFormulas,
} from './types';
import type {
  EntryComponentMatch,
  EntryMetadata,
  EntryComponent,
  ComponentChangePreview,
  ComponentPayload,
  ComponentSnapshot,
} from '@boluo/api';
import {
  buildVariables,
  containsDice,
  evaluate,
  findByVariableName,
  makeRng,
  mapFormulaVariables,
  normalizeVariableLookupKey,
  type StateAssignment,
  type StateCommand,
  type Variables,
} from '@boluo/interpreter';
import { isValidEntryKey } from '../entries/metadata';
import { type CounterData, readCounterPayload } from '@boluo/components/counter';

export const mergeCounterEntries = (
  entries: readonly EntryMetadata[],
  counters: readonly EntryComponentMatch[],
): EntryMaybeCounter[] => {
  const components = new Map(counters.map((entry) => [entry.id, entry.component]));
  return entries.map((entry) => ({ ...entry, counter: components.get(entry.id) }));
};

export const buildVariableEnv = (entries: readonly EntryMaybeCounter[]): Variables =>
  buildVariables(entries, (entry) => readCounterPayload(entry.counter)?.value);

const extractPayload = (component: EntryComponent | undefined): ComponentPayload | null => {
  if (component == null) return null;
  if (component.payloadType === 'ASSET')
    return { payloadType: 'ASSET', assetId: component.assetId };
  return { payloadType: 'JSON', schemaVersion: component.schemaVersion, data: component.data };
};

interface CounterWrite {
  value: number;
  max?: number;
  /** The value is a placeholder until the dice are rolled. */
  undecided?: boolean;
}

const planCounterMutation = (
  scopeId: string,
  rawName: string,
  write: (counter: CounterData | null) => Result<CounterWrite | null, CounterErrorReason>,
  entry: EntryMaybeCounter | undefined,
  previous: CounterMutationPlan | undefined,
): Result<CounterMutationPlan, CounterOperationError> => {
  const name = rawName.trim().normalize('NFC');
  if (!isValidEntryKey(name)) return new Err({ type: 'InvalidName', counterName: name });
  const before = extractPayload(entry?.counter);
  const current = previous ? previous.change.after : before;
  const counter = readCounterPayload(current);
  if (current != null && counter == null)
    return new Err({ type: 'UnsupportedComponent', counterName: name });
  const result = write(counter);
  if (!result.isOk) return new Err({ type: result.err, counterName: name });
  const written = result.some;
  let after: ComponentPayload | null = null;
  if (written != null) {
    const { value, max, undecided } = written;
    if (
      (!undecided && !Number.isSafeInteger(value)) ||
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
      componentType: 'core/counter',
    },
    displayName: entry?.displayName ?? '',
    before,
    after,
    ...(written?.undecided ? { undecided: true } : {}),
  };
  if (entry == null) {
    return new Ok({
      change,
      operation: {
        type: 'Create',
        key: change.component.key,
        aliases: [],
        displayName: '',
        referenceNoteId: null,
        components: { 'core/counter': after! },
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
              componentType: 'core/counter',
              expectedVersion: entry.counter?.version ?? null,
            }
          : {
              action: 'SET',
              componentType: 'core/counter',
              expectedVersion: entry.counter?.version ?? null,
              ...after,
            },
      ],
    },
  });
};

const planKey = (entry: EntryMaybeCounter | undefined, name: string): string =>
  entry?.id ?? `new:${normalizeVariableLookupKey(name)}`;

export const planCounterRemovals = (
  scopeId: string,
  names: readonly string[],
  entries: readonly EntryMaybeCounter[],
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

export interface CounterUpdatePlan {
  plans: CounterMutationPlan[];
  /**
   * The formula to show for each assignment, with variables filled in. Null if there is nothing
   * to add to the source text: a plain number, or a value that waitsForDice for dice.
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
  entries: readonly EntryMaybeCounter[],
  sent?: { formulas: ShownFormulas; seed: number[] },
): Result<CounterUpdatePlan, CounterOperationError> => {
  const plans = new Map<string, CounterMutationPlan>();
  const formulas: ShownFormulas = [];
  const rng = makeRng(sent?.seed ?? []);
  const waitingForDice = new Set<string>();

  for (const [index, assignment] of assignments.entries()) {
    const sentFormula = sent?.formulas[index];
    let error: CounterOperationError | undefined;
    const variables: Array<{ name: string; value: number; waitsForDice: boolean }> = [];
    const formula = mapFormulaVariables(sentFormula ?? assignment.expr, (variable) => {
      const { name } = variable;
      const entry = findByVariableName(entries, name);
      const key = planKey(entry, name);
      const plan = plans.get(key);
      const payload = plan ? plan.change.after : extractPayload(entry?.counter);
      const counter = readCounterPayload(payload);
      if (counter == null) {
        error ??= {
          type: payload == null ? 'UnknownCounter' : 'UnsupportedComponent',
          counterName: name,
        };
        return variable;
      }
      variables.push({ name, value: counter.value, waitsForDice: waitingForDice.has(key) });
      return sentFormula == null ? { ...variable, value: counter.value } : variable;
    });
    if (error) return new Err(error);

    const rolls = containsDice(formula);
    const pending = variables.find(({ waitsForDice }) => waitsForDice);
    if (rolls && pending)
      return new Err({ type: 'PendingRollReference', counterName: pending.name });
    formulas.push((rolls || variables.length > 0) && !pending ? formula : null);
    const formulaUndecided = sent == null && (rolls || pending != null);

    const fractional = variables.find(
      ({ value, waitsForDice }) => !waitsForDice && !Number.isInteger(value),
    );
    if (formulaUndecided && fractional)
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
        if (formulaUndecided || (assignment.type === 'Adjust' && waitingForDice.has(key))) {
          if (
            assignment.type === 'Adjust' &&
            counter != null &&
            !waitingForDice.has(key) &&
            !Number.isInteger(counter.value)
          )
            return new Err('InvalidNumber');
          waitingForDice.add(key);
          const before = readCounterPayload(extractPayload(entry?.counter));
          return new Ok({ value: before?.value ?? 0, max, undecided: true });
        }
        waitingForDice.delete(key);
        const { value } = evaluate(formula, rng);
        if (!Number.isSafeInteger(value)) return new Err('InvalidNumber');
        return new Ok({
          value:
            assignment.type === 'Set' ? value : (counter?.value ?? 0) + assignment.sign * value,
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
  entries: readonly EntryMaybeCounter[],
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
  original: readonly EntryMaybeCounter[],
  latest: readonly EntryMaybeCounter[],
): boolean => {
  const isUnchanged = (name: string, canBuildOn: boolean): boolean => {
    const before = findByVariableName(original, name);
    const after = findByVariableName(latest, name);
    if (before?.counter == null) return canBuildOn || after?.counter == null;
    if (after?.counter == null || after.id !== before.id) return false;
    return canBuildOn || after.counter.version === before.counter.version;
  };
  switch (command.type) {
    case 'Remove':
      return command.names.every((name) => isUnchanged(name, false));
    case 'Update':
      return command.assignments.every(({ name, type }) => isUnchanged(name, type === 'Adjust'));
  }
};

export const counterSnapshot = (
  entries: readonly EntryMaybeCounter[],
  names?: readonly [string, ...string[]],
): Result<ComponentSnapshot[], CounterOperationError> => {
  const selected = names
    ? names.map((name) => ({ name, entry: findByVariableName(entries, name) }))
    : entries
        .filter((entry) => entry.counter != null)
        .sort((a, b) => a.pos - b.pos)
        .map((entry) => ({ name: entry.key, entry }));
  const seenIds = new Set<string>();
  const snapshots: ComponentSnapshot[] = [];
  for (const { entry, name } of selected) {
    if (!entry?.counter) return new Err({ type: 'UnknownCounter', counterName: name });
    if (seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    const component = entry.counter;
    if (component.payloadType !== 'JSON' || readCounterPayload(component) == null)
      return new Err({ type: 'UnsupportedComponent', counterName: entry.key });
    snapshots.push({
      component: {
        entryId: entry.id,
        scopeId: entry.scopeId,
        key: entry.key,
        componentType: 'core/counter',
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
