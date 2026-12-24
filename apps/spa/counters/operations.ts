import { Ok, Err, type Result } from '@boluo/utils/result';
import type { EntryMaybeCounter, CounterMutationPlan, CounterOperationError } from './types';
import type {
  EntryComponentMatch,
  EntryMetadata,
  EntryComponent,
  ComponentChangePreview,
  ComponentPayload,
  ComponentSnapshot,
} from '@boluo/api';
import {
  normalizeVariableLookupKey,
  normalizeVariableSpelling,
  type StateCommand,
  type StateAssignment,
  type VariableLookupKey,
  type Variables,
} from '@boluo/interpreter';
import { isValidEntryKey } from '../entries/metadata';
import { readCounterPayload } from '@boluo/components/counter';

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

const planCounterMutation = (
  scopeId: string,
  command: StateAssignment | { type: 'Remove'; name: string },
  entry: EntryMaybeCounter | undefined,
  previous: CounterMutationPlan | undefined,
): Result<CounterMutationPlan, CounterOperationError> => {
  const name = command.name.trim().normalize('NFC');
  if (!isValidEntryKey(name)) return new Err({ type: 'InvalidName', counterName: name });
  const before = extractPayload(entry?.counter);
  const current = previous ? previous.change.after : before;
  const counter = readCounterPayload(current);
  if (current != null && counter == null)
    return new Err({ type: 'UnsupportedComponent', counterName: name });
  if (command.type !== 'Set' && counter == null)
    return new Err({ type: 'UnknownCounter', counterName: name });

  let after: ComponentPayload | null = null;
  if (command.type !== 'Remove') {
    const max = command.type === 'Set' ? command.max : undefined;
    if (!Number.isSafeInteger(command.value) || (max !== undefined && !Number.isSafeInteger(max)))
      return new Err({ type: 'InvalidNumber', counterName: name });
    const value = command.type === 'Adjust' ? counter!.value + command.value : command.value;
    if (!Number.isSafeInteger(value)) return new Err({ type: 'InvalidNumber', counterName: name });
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

export const planCounterMutations = (
  scopeId: string,
  command: Exclude<StateCommand, { type: 'Show' }>,
  entries: readonly EntryMaybeCounter[],
): Result<CounterMutationPlan[], CounterOperationError> => {
  const plans = new Map<string, CounterMutationPlan>();
  const operations: Array<StateAssignment | { type: 'Remove'; name: string }> =
    command.type === 'Update'
      ? command.assignments
      : command.names.map((name) => ({ type: 'Remove', name }));
  for (const operation of operations) {
    const entry = findCounterEntry(entries, operation.name);
    const key = entry?.id ?? `new:${normalizeVariableLookupKey(operation.name)}`;
    if (operation.type === 'Remove' && plans.has(key)) continue;
    const result = planCounterMutation(scopeId, operation, entry, plans.get(key));
    if (!result.isOk) return result;
    plans.set(key, result.some);
  }
  return new Ok([...plans.values()]);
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
