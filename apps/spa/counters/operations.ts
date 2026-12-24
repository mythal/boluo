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
  ExprNode,
  ExprOf,
} from '@boluo/api';
import {
  evaluate,
  makeRng,
  normalizeVariableLookupKey,
  normalizeVariableSpelling,
  type StateAssignment,
  type VariableLookupKey,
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

export const findCounterEntry = <T extends Pick<EntryMetadata, 'key' | 'aliases'>>(
  entries: readonly T[],
  name: string,
): T | undefined => {
  const findBy = (normalize: (name: string) => VariableLookupKey, identifier: VariableLookupKey) =>
    entries.find((entry) =>
      [entry.key, ...entry.aliases].some((name) => normalize(name) === identifier),
    );
  const lookupKey = normalizeVariableLookupKey(name);
  // Keep this order in step with buildVariableEnv and lookupVariable.
  return (
    findBy(normalizeVariableSpelling, normalizeVariableSpelling(name)) ??
    findBy(normalizeVariableSpelling, lookupKey) ??
    findBy(normalizeVariableLookupKey, lookupKey)
  );
};

export const buildVariableEnv = (entries: readonly EntryMaybeCounter[]): Variables => {
  const variables: Partial<Record<VariableLookupKey, number>> = Object.create(null) as Partial<
    Record<VariableLookupKey, number>
  >;
  // Exact spellings go first, so a folded name never hides another entry's own name.
  for (const normalize of [normalizeVariableSpelling, normalizeVariableLookupKey]) {
    for (const entry of entries) {
      const counter = readCounterPayload(entry.counter ?? null);
      if (counter == null) continue;
      for (const name of [entry.key, ...entry.aliases])
        variables[normalize(name)] ??= counter.value;
    }
  }
  return variables;
};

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
    const { value, max } = written;
    if (!Number.isSafeInteger(value) || (max !== undefined && !Number.isSafeInteger(max)))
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
    const entry = findCounterEntry(entries, name);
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

const containsDice = (node: ExprNode): boolean => {
  switch (node.type) {
    case 'Num':
    case 'Variable':
      return false;
    case 'Binary':
      return containsDice(node.l) || containsDice(node.r);
    case 'SubExpr':
      return containsDice(node.node);
    default:
      return true;
  }
};

const mapVariables = (
  node: ExprNode,
  map: (variable: ExprOf<'Variable'>) => ExprOf<'Variable'>,
): ExprNode => {
  switch (node.type) {
    case 'Variable':
      return map(node);
    case 'Binary':
      return { ...node, l: mapVariables(node.l, map), r: mapVariables(node.r, map) };
    case 'SubExpr':
      return { ...node, node: mapVariables(node.node, map) };
    default:
      return node;
  }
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
  entries: readonly EntryMaybeCounter[],
  sent?: { formulas: ShownFormulas; seed: number[] },
): Result<CounterUpdatePlan, CounterOperationError> => {
  const plans = new Map<string, CounterMutationPlan>();
  const formulas: ShownFormulas = [];
  const rng = makeRng(sent?.seed ?? []);
  const targets = new Set(
    assignments.map(({ name }) => planKey(findCounterEntry(entries, name), name)),
  );
  let hasDice = false;

  for (const [index, assignment] of assignments.entries()) {
    const sentFormula = sent?.formulas[index];
    let error: CounterOperationError | undefined;
    let waitsForDice = false;
    let hasVariable = false;
    const fail = (type: CounterErrorReason, counterName: string) => {
      error ??= { type, counterName };
    };
    let pendingName = '';
    const formula = mapVariables(sentFormula ?? assignment.expr, (variable) => {
      hasVariable = true;
      const entry = findCounterEntry(entries, variable.name);
      const key = planKey(entry, variable.name);
      const plan = plans.get(key);
      const payload = plan ? plan.change.after : extractPayload(entry?.counter);
      const counter = readCounterPayload(payload);
      if (counter == null) {
        fail(payload == null ? 'UnknownCounter' : 'UnsupportedComponent', variable.name);
        return variable;
      }
      if (plan?.change.undecided) {
        waitsForDice = true;
        pendingName ||= variable.name;
      }
      if (sentFormula == null) return { ...variable, value: counter.value };
      // Keep what the message shows, unless that would overwrite someone else's change.
      if (targets.has(key) && counter.value !== variable.value)
        fail('InvalidNumber', variable.name);
      return variable;
    });
    if (error) return new Err(error);

    const rolls = containsDice(formula);
    hasDice ||= rolls;
    if (rolls && waitsForDice)
      return new Err({ type: 'PendingRollReference', counterName: pendingName });
    formulas.push((rolls || hasVariable) && !waitsForDice ? formula : null);
    const formulaUndecided = sent == null && (rolls || waitsForDice);

    const entry = findCounterEntry(entries, assignment.name);
    const key = planKey(entry, assignment.name);
    const previous = plans.get(key);
    const max = assignment.type === 'Set' ? assignment.max : undefined;
    const result = planCounterMutation(
      scopeId,
      assignment.name,
      (counter) => {
        if (assignment.type === 'Adjust' && assignment.sign < 0 && counter == null)
          return new Err('UnknownCounter');
        const undecided =
          formulaUndecided || (assignment.type === 'Adjust' && previous?.change.undecided);
        if (undecided) {
          const before = readCounterPayload(extractPayload(entry?.counter));
          return new Ok({ value: before?.value ?? 0, max, undecided: true });
        }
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
  return new Ok({ plans: [...plans.values()], formulas, hasDice });
};

export const counterSnapshot = (
  entries: readonly EntryMaybeCounter[],
  names?: readonly [string, ...string[]],
): Result<ComponentSnapshot[], CounterOperationError> => {
  const selected = names
    ? names.map((name) => ({ name, entry: findCounterEntry(entries, name) }))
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
