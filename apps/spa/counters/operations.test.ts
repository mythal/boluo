import { Err } from '@boluo/utils/result';
import type { EntryMaybeCounter } from './types';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  lookupVariable,
  normalizeVariableLookupKey,
  type StateAssignment,
} from '@boluo/interpreter';
import {
  buildVariableEnv,
  findCounterEntry,
  planCounterRemovals,
  planCounterUpdates,
  mergeCounterEntries,
  counterSnapshot,
} from './operations';

const hp = {
  id: 'entry',
  scopeId: 'scope',
  key: 'hp',
  aliases: ['血量'],
  displayName: 'Hit Points',
  referenceNoteId: null,
  tags: [],
  posP: 1,
  posQ: 1,
  pos: 1,
  metadataVersion: 'metadata',
  created: '',
  modified: '',
  counter: {
    payloadType: 'JSON',
    schemaVersion: 1,
    version: 'counter-version',
    modified: '',
    data: { value: 12, max: 20, extra: 'preserve' },
  },
} satisfies EntryMaybeCounter;

type LiteralAssignment = { name: string; value: number } & (
  { type: 'Set'; max?: number } | { type: 'Adjust' }
);

const planUpdates = (assignments: LiteralAssignment[], entries: readonly EntryMaybeCounter[]) =>
  planCounterUpdates(
    'scope',
    assignments.map(({ value, ...assignment }): StateAssignment => {
      const number = assignment.type === 'Set' ? value : Math.abs(value);
      const formula = {
        expr: { type: 'Num', value: number },
        exprRange: { start: 0, len: 0 },
      } as const;
      return assignment.type === 'Set'
        ? { ...assignment, ...formula }
        : { ...assignment, ...formula, sign: value < 0 ? -1 : 1 };
    }),
    entries,
  ).map(({ plans }) => plans);

const planCounterMutation = (
  command: LiteralAssignment | { type: 'Remove'; name: string },
  entries: readonly EntryMaybeCounter[],
) =>
  (command.type === 'Remove'
    ? planCounterRemovals('scope', [command.name], entries)
    : planUpdates([command], entries)
  ).map((plans) => plans[0]!.operation);

test('aliases share a value and changing a value preserves unrelated JSON and the precondition', () => {
  assert.equal(buildVariableEnv([hp])[normalizeVariableLookupKey('血量')], 12);
  const plan = planCounterMutation({ type: 'Adjust', name: '血量', value: -15 }, [hp]).unwrap();
  assert.ok(plan.type === 'Update');
  assert.equal(plan.entryId, hp.id);
  assert.deepEqual(plan.changes, [
    {
      action: 'SET',
      componentType: 'core/counter',
      expectedVersion: 'counter-version',
      payloadType: 'JSON',
      schemaVersion: 1,
      data: { value: -3, max: 20, extra: 'preserve' },
    },
  ]);
  assert.equal(buildVariableEnv([hp])[normalizeVariableLookupKey('hp')], 12);
});

test('deletion only removes the number component', () => {
  const plan = planCounterMutation({ type: 'Remove', name: 'HP' }, [hp]).unwrap();
  assert.ok(plan.type === 'Update');
  assert.deepEqual(plan.changes, [
    { action: 'REMOVE', componentType: 'core/counter', expectedVersion: 'counter-version' },
  ]);
});

test('new counters leave display names empty and retain their full keys', () => {
  for (const name of ['力', 'a', '😀', 'hp', 'x'.repeat(64)]) {
    const plan = planCounterMutation({ type: 'Set', name, value: 12 }, []).unwrap();
    assert.ok(plan.type === 'Create');
    assert.equal(plan.key, name);
    assert.equal(plan.displayName, '');
    assert.deepEqual(plan.components, {
      'core/counter': { payloadType: 'JSON', schemaVersion: 1, data: { value: 12 } },
    });
  }
});

test('adjusting an unknown counter fails', () => {
  assert.deepEqual(
    planCounterMutation({ type: 'Adjust', name: 'hp', value: -1 }, []),
    new Err({ type: 'UnknownCounter', counterName: 'hp' }),
  );
});

test('unsupported schemas cannot be referenced, displayed as counters or overwritten', () => {
  const unsupported = {
    ...hp,
    counter: {
      ...hp.counter,
      payloadType: 'JSON' as const,
      schemaVersion: 2,
      data: { value: 12 },
    },
  };
  assert.equal(buildVariableEnv([unsupported])[normalizeVariableLookupKey('hp')], undefined);
  assert.deepEqual(
    counterSnapshot([unsupported]),
    new Err({ type: 'UnsupportedComponent', counterName: 'hp' }),
  );
  assert.deepEqual(
    planCounterMutation({ type: 'Set', name: 'hp', value: 1 }, [unsupported]),
    new Err({ type: 'UnsupportedComponent', counterName: 'hp' }),
  );
});

test('writes require safe integers while reading existing decimals remains supported', () => {
  for (const value of [1.5, Number.MAX_SAFE_INTEGER + 1, Infinity]) {
    assert.deepEqual(
      planCounterMutation({ type: 'Set', name: 'hp', value }, [hp]),
      new Err({ type: 'InvalidNumber', counterName: 'hp' }),
    );
  }
  const entry = (value: number): EntryMaybeCounter => ({
    ...hp,
    counter: {
      ...hp.counter,
      payloadType: 'JSON',
      schemaVersion: 1,
      data: { value, min: -0.5, max: 20.5 },
    },
  });
  assert.equal(buildVariableEnv([entry(1.5)])[normalizeVariableLookupKey('hp')], 1.5);
  assert.deepEqual(
    planCounterMutation({ type: 'Adjust', name: 'hp', value: 1 }, [entry(Number.MAX_SAFE_INTEGER)]),
    new Err({ type: 'InvalidNumber', counterName: 'hp' }),
  );
  assert.deepEqual(
    planCounterMutation({ type: 'Adjust', name: 'hp', value: 0.5 }, [entry(1.5)]),
    new Err({ type: 'InvalidNumber', counterName: 'hp' }),
  );
});

test('multiple assignments accumulate by entry and alias, using one original version lock', () => {
  const plans = planUpdates(
    [
      { type: 'Adjust', name: 'HP', value: -3 },
      { type: 'Set', name: 'mp', value: 10 },
      { type: 'Adjust', name: '血量', value: -2 },
      { type: 'Adjust', name: 'MP', value: 1 },
    ],
    [hp],
  ).unwrap();
  assert.equal(plans.length, 2);
  const [health, magic] = plans;
  assert.ok(health && magic);
  assert.deepEqual(health.change.before, {
    payloadType: 'JSON',
    schemaVersion: 1,
    data: { value: 12, max: 20, extra: 'preserve' },
  });
  assert.deepEqual(health.change.after, {
    payloadType: 'JSON',
    schemaVersion: 1,
    data: { value: 7, max: 20, extra: 'preserve' },
  });
  assert.equal(health.change.component.entryId, hp.id);
  assert.ok(health.operation.type === 'Update');
  assert.deepEqual(health.operation.changes, [
    {
      action: 'SET',
      componentType: 'core/counter',
      expectedVersion: 'counter-version',
      payloadType: 'JSON',
      schemaVersion: 1,
      data: { value: 7, max: 20, extra: 'preserve' },
    },
  ]);
  assert.ok(magic.operation.type === 'Create');
  assert.equal(magic.operation.key, 'mp');
  assert.deepEqual(magic.operation.components, {
    'core/counter': { payloadType: 'JSON', schemaVersion: 1, data: { value: 11 } },
  });
  assert.equal(magic.change.component.entryId, null);
  assert.deepEqual(magic.change.after, {
    payloadType: 'JSON',
    schemaVersion: 1,
    data: { value: 11 },
  });
  assert.equal(buildVariableEnv([hp])[normalizeVariableLookupKey('hp')], 12);
});

test('metadata-only entries are restored without creating a duplicate entry', () => {
  const entries = mergeCounterEntries([hp], []);
  const [plan] = planUpdates([{ type: 'Set', name: '血量', value: 5 }], entries).unwrap();
  assert.ok(plan?.operation.type === 'Update');
  assert.equal(plan.operation.entryId, hp.id);
  assert.equal(plan.operation.changes[0]?.expectedVersion, null);
  assert.equal(plan.change.before, null);
});

test('snapshot uses entry order and aliases, preserving payloads without live component metadata', () => {
  const later = { ...hp, id: 'later', key: 'mp', aliases: [], pos: 2 };
  const empty = { ...hp, id: 'empty', key: 'empty', aliases: [], counter: undefined };
  const entries = [later, empty, hp];
  assert.deepEqual(
    counterSnapshot(entries)
      .unwrap()
      .map((item) => item.component.key),
    ['hp', 'mp'],
  );
  assert.deepEqual(
    counterSnapshot(entries, ['missing']),
    new Err({ type: 'UnknownCounter', counterName: 'missing' }),
  );
  const [snapshot] = counterSnapshot(entries, ['血量']).unwrap();
  assert.deepEqual(snapshot, {
    component: { entryId: hp.id, scopeId: 'scope', key: 'hp', componentType: 'core/counter' },
    displayName: hp.displayName,
    payload: {
      payloadType: 'JSON',
      schemaVersion: 1,
      data: { value: 12, max: 20, extra: 'preserve' },
    },
  });
  assert.deepEqual(
    counterSnapshot(entries, ['mp', 'hp', '血量'])
      .unwrap()
      .map((item) => item.component.key),
    ['mp', 'hp'],
  );
  assert.equal(entries[0], later);
});

test('multi-remove deduplicates aliases pointing to the same entry', () => {
  const mp = { ...hp, id: 'mp-entry', key: 'mp', aliases: [] };
  const plans = planCounterRemovals('scope', ['HP', 'mp', '血量'], [hp, mp]).unwrap();
  assert.equal(plans.length, 2);
  assert.deepEqual(
    plans.map((plan) => plan.change.component.key),
    ['hp', 'mp'],
  );
});

test('set assignments with max create or update max while preserving existing fields', () => {
  const created = planCounterMutation(
    { type: 'Set', name: '生命值', value: 12, max: 10 },
    [],
  ).unwrap();
  assert.ok(created.type === 'Create');
  assert.deepEqual(created.components, {
    'core/counter': { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 10 } },
  });

  const updated = planUpdates(
    [
      { type: 'Set', name: 'hp', value: 12, max: 15 },
      { type: 'Adjust', name: '血量', value: -2 },
    ],
    [hp],
  ).unwrap();
  assert.equal(updated.length, 1);
  assert.deepEqual(updated[0]?.change.after, {
    payloadType: 'JSON',
    schemaVersion: 1,
    data: { value: 10, max: 15, extra: 'preserve' },
  });

  assert.deepEqual(
    planCounterMutation({ type: 'Set', name: 'hp', value: 12, max: 10.5 }, [hp]),
    new Err({ type: 'InvalidNumber', counterName: 'hp' }),
  );
});

test('fullwidth and halfwidth colons and parentheses refer to the same state', () => {
  for (const [key, typed] of [
    ['科学（化学）', '科学(化学)'],
    ['射击:手枪', '射击：手枪'],
  ] as const) {
    const entry = { ...hp, key, aliases: [] };
    const [plan] = planUpdates([{ type: 'Adjust', name: typed, value: 1 }], [entry]).unwrap();
    assert.equal(plan?.operation.type, 'Update');
    assert.equal(plan?.change.component.key, key);
    assert.equal(lookupVariable(buildVariableEnv([entry]), typed), 12);
  }

  const created = planUpdates(
    [
      { type: 'Set', name: '科学（化学）', value: 30 },
      { type: 'Adjust', name: '科学(化学)', value: 5 },
    ],
    [],
  ).unwrap();
  assert.equal(created.length, 1);
  assert.equal(created[0]?.change.component.key, '科学（化学）');
});

test('states differing only in punctuation width resolve alike for commands and variables', () => {
  const state = (key: string, value: number) => ({
    ...hp,
    id: key,
    key,
    aliases: [],
    counter: { ...hp.counter, data: { value } },
  });
  const half = state('射击(手枪)', 50);
  const full = state('射击（手枪）', 60);
  for (const entries of [
    [half, full],
    [full, half],
  ]) {
    const env = buildVariableEnv(entries);
    for (const [name, entry, value] of [
      ['射击(手枪)', half, 50],
      ['射击（手枪）', full, 60],
      ['射击（手枪)', half, 50],
    ] as const) {
      assert.equal(findCounterEntry(entries, name), entry, name);
      assert.equal(lookupVariable(env, name), value, name);
    }
  }
});
