import type { ScopeEntry } from '../entries/scope-entries';
import assert from 'node:assert/strict';
import test from 'node:test';
import { commitCounterMessage } from './api';
import { prepareCounterMessage } from './prepare-message';
import { noScripts } from '../test-helpers/scripts';
import type { ApplyEntryBatch } from '@boluo/api';
import type { CounterCommitResult } from './types';

test('sending reads current values and versions for both changes and dice references', async () => {
  const entry: ScopeEntry = {
    id: 'hp',
    scopeId: 'scope',
    key: 'hp',
    aliases: [],
    displayName: '',
    referenceDocumentId: null,
    tags: [],
    posP: 1,
    posQ: 1,
    pos: 1,
    metadataVersion: 'metadata',
    created: '',
    modified: '',
    components: {
      'core/counter': {
        payloadType: 'JSON',
        schemaVersion: 1,
        version: 'fresh-version',
        modified: '',
        data: { value: 8 },
      },
    },
  };
  let reads = 0;
  const options = {
    editing: false,
    spaceId: 'space',
    character: { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadCanEdit: () => Promise.resolve(true),
    scripts: noScripts,
    spacePresets: { type: 'Loading' } as const,
    loadSpacePresets: () => Promise.resolve([]),
    loadEntries: (spaceId: string, scopeId: string) => {
      assert.equal(spaceId, 'space');
      assert.equal(scopeId, 'scope');
      reads++;
      return Promise.resolve([entry]);
    },
  };
  const change = await prepareCounterMessage({ ...options, source: '.st hp-3 mp10' });
  assert.equal(change.type, 'Ready');
  assert.ok(change.batch);
  assert.equal(change.batch.spaceId, 'space');
  assert.equal(change.batch.scopeId, 'scope');
  const operations = await change.batch.resolve([0, 0, 0, 0]);
  assert.equal(operations?.length, 2);
  const update = operations[0]!;
  assert.equal(update.type, 'Update');
  assert.deepEqual(update.changes, [
    {
      action: 'SET',
      componentType: 'core/counter',
      expectedVersion: 'fresh-version',
      payloadType: 'JSON',
      schemaVersion: 1,
      data: { value: 5 },
    },
  ]);
  const roll = await prepareCounterMessage({ ...options, source: '.r hp' });
  assert.equal(roll.type, 'Ready');
  assert.equal(roll.batch, null);
  assert.match(JSON.stringify(roll.parsed.entities), /"value":8/);
  assert.equal(reads, 2);
  await prepareCounterMessage({ ...options, source: '.r d20' });
  assert.equal(reads, 2);
});

test('failed counter reads block sending, while ordinary text needs no read', async () => {
  const options = {
    editing: false,
    spaceId: 'space',
    character: { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadCanEdit: () => Promise.resolve(true),
    scripts: noScripts,
    spacePresets: { type: 'Loading' } as const,
    loadSpacePresets: () => Promise.resolve([]),
    loadEntries: (): Promise<ScopeEntry[]> => Promise.reject(new Error('offline')),
  };
  for (const source of ['.st hp12', '.r hp', 'HP: {$[hp]}']) {
    assert.deepEqual(await prepareCounterMessage({ ...options, source }), {
      type: 'Error',
      error: { type: 'LoadFailed' },
    });
  }
  const text = await prepareCounterMessage({ ...options, source: 'hello' });
  assert.equal(text.type, 'Ready');
  assert.equal(text.batch, null);
});

test('variable references reuse cachedEntries, while all .st commands always reload', async () => {
  const cachedEntry: ScopeEntry = {
    id: 'hp',
    scopeId: 'scope',
    key: 'hp',
    aliases: [],
    displayName: '',
    referenceDocumentId: null,
    tags: [],
    posP: 1,
    posQ: 1,
    pos: 1,
    metadataVersion: 'metadata',
    created: '',
    modified: '',
    components: {
      'core/counter': {
        payloadType: 'JSON',
        schemaVersion: 1,
        version: 'cached-version',
        modified: '',
        data: { value: 12 },
      },
    },
  };
  const freshEntry: ScopeEntry = {
    ...cachedEntry,
    components: {
      'core/counter': {
        payloadType: 'JSON',
        schemaVersion: 1,
        version: 'fresh-version',
        modified: '',
        data: { value: 8 },
      },
    },
  };
  let reads = 0;
  const options = {
    editing: false,
    spaceId: 'space',
    character: { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadCanEdit: () => Promise.resolve(true),
    scripts: noScripts,
    spacePresets: { type: 'Loading' } as const,
    loadSpacePresets: () => Promise.resolve([]),
    cachedEntries: [cachedEntry],
    loadEntries: () => {
      reads++;
      return Promise.resolve([freshEntry]);
    },
  };
  for (const source of ['.r hp', '.ra hp', '{hp}']) {
    const result = await prepareCounterMessage({ ...options, source });
    assert.equal(result.type, 'Ready', source);
    assert.equal(result.batch, null, source);
    assert.match(JSON.stringify(result.parsed.entities), /"value":12/, source);
  }
  assert.equal(reads, 0);

  for (const source of ['.st', '.st show']) {
    const result = await prepareCounterMessage({ ...options, source });
    assert.equal(result.type, 'Ready', source);
    assert.equal(result.batch, null, source);
    assert.match(JSON.stringify(result.parsed.entities), /"value":8/, source);
  }
  assert.equal(reads, 2);

  for (const source of ['.st hp-3', '.st hp12', '.st del hp']) {
    const result = await prepareCounterMessage({ ...options, source });
    assert.equal(result.type, 'Ready', source);
    assert.ok(result.batch != null, source);
  }
  assert.equal(reads, 5);

  const withoutCache = await prepareCounterMessage({
    ...options,
    cachedEntries: undefined,
    source: '.r hp',
  });
  assert.equal(withoutCache.type, 'Ready');
  assert.match(JSON.stringify(withoutCache.parsed.entities), /"value":8/);
  assert.equal(reads, 6);
});

test('command preconditions fail before loading any entries', async () => {
  const options = {
    editing: false,
    spaceId: 'space',
    character: { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadCanEdit: () => Promise.resolve(true),
    scripts: noScripts,
    spacePresets: { type: 'Loading' } as const,
    loadSpacePresets: () => Promise.resolve([]),
    loadEntries: (): Promise<ScopeEntry[]> => assert.fail('must not load entries'),
  };
  for (const [overrides, error] of [
    [{ source: '.st hp1.5' }, { type: 'InvalidStateCommand' }],
    [{ source: '.st hp12', editing: true }, { type: 'EditingCommand' }],
    [{ source: '.st hp12', character: undefined }, { type: 'MissingCharacter' }],
  ] as const) {
    assert.deepEqual(await prepareCounterMessage({ ...options, ...overrides }), {
      type: 'Error',
      error,
    });
  }
});

const counterEntry = (key: string, value: number, version = 'v1'): ScopeEntry => ({
  id: key,
  scopeId: 'scope',
  key,
  aliases: [],
  displayName: '',
  referenceDocumentId: null,
  tags: [],
  posP: 1,
  posQ: 1,
  pos: 1,
  metadataVersion: 'metadata',
  created: '',
  modified: '',
  components: {
    'core/counter': {
      payloadType: 'JSON',
      schemaVersion: 1,
      version,
      modified: '',
      data: { value },
    },
  },
});

const commitWithConflict = async (
  source: string,
  entries: ScopeEntry[],
  reload: () => Promise<ScopeEntry[]>,
  results: CounterCommitResult[] = ['Conflict', 'Applied'],
) => {
  const prepared = await prepareCounterMessage({
    source,
    editing: false,
    spaceId: 'space',
    character: { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadCanEdit: () => Promise.resolve(true),
    scripts: noScripts,
    spacePresets: { type: 'Loading' } as const,
    loadSpacePresets: () => Promise.resolve([]),
    loadEntries: () => Promise.resolve(entries),
  });
  assert.ok(prepared.type === 'Ready' && prepared.batch);
  const batches: ApplyEntryBatch[] = [];
  const message = { id: 'message', seed: [1, 2, 3, 4] };
  const result = await commitCounterMessage(prepared.batch, message, {
    commit: (batch) => {
      batches.push(batch);
      return Promise.resolve(results[batches.length - 1]!);
    },
    reload,
  });
  return { result, batches };
};

test('a conflict is retried once with fresh values and versions', async () => {
  const retried = await commitWithConflict('.st hp-3', [counterEntry('hp', 10)], () =>
    Promise.resolve([counterEntry('hp', 8, 'v2')]),
  );
  assert.equal(retried.result, 'Applied');
  assert.deepEqual(
    retried.batches.map(({ messageId, operations: [operation] }) => {
      assert.ok(operation?.type === 'Update' && operation.changes[0]?.action === 'SET');
      const change = operation.changes[0];
      assert.ok(change.payloadType === 'JSON');
      return [messageId, change.expectedVersion, change.data];
    }),
    [
      ['message', 'v1', { value: 7 }],
      ['message', 'v2', { value: 5 }],
    ],
  );

  const twice = await commitWithConflict(
    '.st hp-3',
    [counterEntry('hp', 10)],
    () => Promise.resolve([counterEntry('hp', 8, 'v2')]),
    ['Conflict', 'Conflict'],
  );
  assert.equal(twice.result, 'Conflict');
  assert.equal(twice.batches.length, 2);
});

test('a conflict is not retried when entries are gone or cannot be reloaded', async () => {
  for (const reload of [() => Promise.resolve([]), () => Promise.reject(new Error('offline'))]) {
    const { result, batches } = await commitWithConflict(
      '.st hp-3',
      [counterEntry('hp', 10)],
      reload,
    );
    assert.equal(result, 'WriteFailed');
    assert.equal(batches.length, 1);
  }
});
