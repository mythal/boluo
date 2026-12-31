import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApplyEntryBatch } from '@boluo/api';
import { type ScriptRollData, rollPayload } from '@boluo/components/roll';
import type { ScriptNode } from '@boluo/interpreter';
import type { ScriptChange, ScriptOutcome } from '@boluo/interpreter/script';
import type { ScriptState } from '@boluo/ui/entities/script-outcome';
import { commitCounterMessage } from '../counters/api';
import { prepareCounterMessage } from '../counters/prepare-message';
import type { CounterCommitResult } from '../counters/types';
import type { ScopeEntry } from '../entries/scope-entries';
import { resolveEntities } from './state-changes';

const entry = (key: string, components: ScopeEntry['components']): ScopeEntry => ({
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
  components,
});
const state = (key: string, value: number, version = 'v1'): ScopeEntry =>
  entry(key, {
    'core/counter': {
      payloadType: 'JSON',
      schemaVersion: 1,
      version,
      modified: '',
      data: { value, max: 99 },
    },
  });
const script = (key: string, data: Partial<ScriptRollData>): ScopeEntry =>
  entry(key, {
    'core/roll': {
      version: 'v1',
      modified: '',
      ...rollPayload({
        kind: 'script',
        apiVersion: 1,
        scriptAssetId: 'asset',
        params: [],
        states: [],
        ...data,
      }),
    },
  });

const sanityCheck = script('理智检定', { states: ['san', 'hp'] });
const entries = [state('san', 50), state('hp', 10), sanityCheck];
const outcome = (...changes: ScriptChange[]): ScriptOutcome => ({
  type: 'Done',
  value: 1,
  summary: [],
  detail: [],
  changes,
});
const loseSanity = outcome({ type: 'Adjust', state: 'san', delta: -3 });

type Options = Partial<Parameters<typeof prepareCounterMessage>[0]>;
const prepare = (source: string, options: Options = {}) =>
  prepareCounterMessage({
    source,
    editing: false,
    spaceId: 'space',
    character: { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadCanEdit: () => Promise.resolve(true),
    scripts: { prepare: () => Promise.resolve(null), run: () => Promise.resolve(loseSanity) },
    loadEntries: () => Promise.resolve(entries),
    spacePresets: { type: 'Loading' },
    loadSpacePresets: () => Promise.resolve([sanityCheck]),
    ...options,
  });

const send = async (
  result: ScriptOutcome,
  {
    results = ['Applied'],
    latest = entries,
    source = '.r 理智检定',
  }: { results?: CounterCommitResult[]; latest?: ScopeEntry[]; source?: string } = {},
) => {
  const runs: ScriptNode[] = [];
  const prepared = await prepare(source, {
    scripts: {
      prepare: () => Promise.resolve(null),
      run: (node) => {
        runs.push(node);
        return Promise.resolve(result);
      },
    },
  });
  assert.ok(prepared.type === 'Ready' && prepared.batch);
  assert.equal(runs.length, 0, 'must not run before the seed is known');
  const batches: ApplyEntryBatch[] = [];
  const message = { id: 'message', seed: [1, 2, 3, 4] };
  const committed = await commitCounterMessage(prepared.batch, message, {
    commit: (batch) => {
      batches.push(batch);
      return Promise.resolve(results[batches.length - 1]!);
    },
    reload: () => Promise.resolve(latest),
  });
  assert.ok(runs.length <= 1, 'must not run again for a retry');
  const written = batches.map(({ messageId, operations }) => {
    assert.equal(messageId, 'message');
    return operations.map((operation) => {
      assert.ok(operation.type === 'Update' && operation.changes.length === 1);
      const [change] = operation.changes;
      assert.ok(change?.action === 'SET' && change.payloadType === 'JSON');
      return [operation.entryId, change.expectedVersion, change.data];
    });
  });
  return { committed, written, runs };
};

test('changes are applied after sending, for the seed of the message', async () => {
  const { committed, written, runs } = await send(
    outcome({ type: 'Adjust', state: 'san', delta: -3 }, { type: 'Set', state: 'hp', value: -5 }),
  );
  assert.equal(committed, 'Applied');
  assert.deepEqual(runs[0]?.seed, [60726, 50462, 31884, 22174]);
  assert.deepEqual(written, [
    [
      ['san', 'v1', { value: 47, max: 99 }],
      ['hp', 'v1', { value: -5, max: 99 }],
    ],
  ]);
});

test('a script in the middle of a message changes states too', async () => {
  const { written } = await send(loseSanity, {
    source: '{1d6} 看见了它 {理智检定}，后退 {1d4} 步',
  });
  assert.deepEqual(written, [[['san', 'v1', { value: 47, max: 99 }]]]);
});

test('nothing is written without changes, or if the script failed', async () => {
  const failed = await send({ type: 'Failed', failure: { type: 'OutOfSteps' } });
  assert.deepEqual([failed.committed, failed.written], ['Applied', []]);
  assert.deepEqual((await send(outcome())).written, []);
});

test('a script that could not finish is not reported as applied', async () => {
  const { committed, written } = await send({ type: 'Unavailable', reason: 'Unfinished' });
  assert.deepEqual([committed, written], ['WriteFailed', []]);
});

test('after a conflict, a difference applies again to the latest value', async () => {
  const { committed, written } = await send(loseSanity, {
    results: ['Conflict', 'Applied'],
    latest: [state('san', 40, 'v2'), state('hp', 10), sanityCheck],
  });
  assert.equal(committed, 'Applied');
  assert.deepEqual(written, [
    [['san', 'v1', { value: 47, max: 99 }]],
    [['san', 'v2', { value: 37, max: 99 }]],
  ]);
});

test('after a conflict, a fixed value never overwrites the change of someone else', async () => {
  const change = outcome({ type: 'Set', state: 'san', value: 0 });
  const conflicting = await send(change, {
    results: ['Conflict'],
    latest: [state('san', 40, 'v2'), state('hp', 10)],
  });
  assert.equal(conflicting.committed, 'WriteFailed');
  assert.equal(conflicting.written.length, 1);
  const other = await send(change, {
    results: ['Conflict', 'Applied'],
    latest: [state('san', 50), state('hp', 3, 'v2')],
  });
  assert.equal(other.committed, 'Applied');
});

test('every reason that blocks sending is told apart', async () => {
  const preset = '理智检定';
  const missing = (reason: 'Engine' | 'Script'): Options => ({
    scripts: { prepare: () => Promise.resolve(reason), run: () => assert.fail('must not run') },
  });
  const cases: Array<[string, Options, object]> = [
    [
      '.r 理智检定',
      { character: undefined },
      { type: 'PresetNeedsCharacter', preset, state: 'san' },
    ],
    [
      '.r 理智检定',
      { loadCanEdit: () => Promise.resolve(false) },
      { type: 'PresetNeedsEditPermission', preset },
    ],
    ['.r 理智检定', { loadCanEdit: () => Promise.resolve(null) }, { type: 'LoadFailed' }],
    [
      '.r 理智检定',
      { loadEntries: () => Promise.resolve([state('san', 50), sanityCheck]) },
      { type: 'MissingPresetState', preset, parameter: null, state: 'hp' },
    ],
    [
      '.r 理智检定',
      {
        loadEntries: () =>
          Promise.resolve([{ ...state('理智', 50), aliases: ['san', 'hp'] }, sanityCheck]),
      },
      { type: 'SamePresetState', states: ['san', 'hp'] },
    ],
    ['.r 理智检定', missing('Engine'), { type: 'PresetUnavailable', preset, reason: 'Engine' }],
    ['.r 理智检定', missing('Script'), { type: 'PresetUnavailable', preset, reason: 'Script' }],
    ['.r 理智检定', { editing: true }, { type: 'PresetWhileEditing', preset }],
    ['.r (理智检定)+1', {}, { type: 'PresetNotAlone', preset }],
    ['.r 3#(理智检定)', {}, { type: 'PresetNotAlone', preset }],
    ['{(理智检定)+1}', {}, { type: 'PresetNotAlone', preset }],
    ['{理智检定} {理智检定}', {}, { type: 'PresetNotAlone', preset }],
    ['.r 理智检定 {理智检定}', {}, { type: 'PresetNotAlone', preset }],
    ['看见了它 {理智检定}', { editing: true }, { type: 'PresetWhileEditing', preset }],
  ];
  for (const [source, options, error] of cases) {
    assert.deepEqual(await prepare(source, options), { type: 'Error', error }, source);
  }
});

test('a script without states can be rolled by anyone, and needs nothing before sending', async () => {
  const prepared = await prepare('.r (欲望骰)+1', {
    character: undefined,
    loadCanEdit: () => assert.fail('nothing would change'),
    loadSpacePresets: () => Promise.resolve([script('欲望骰', {})]),
    scripts: { prepare: () => assert.fail(), run: () => assert.fail() },
  });
  assert.ok(prepared.type === 'Ready');
  assert.equal(prepared.batch, null);
});

test('the message only reports states that the script changed', async () => {
  const prepared = await prepare('.r 理智检定');
  assert.ok(prepared.type === 'Ready');
  const { entities } = prepared.parsed;
  const read = (state: ScriptState, hasEffects = false) => {
    const resolved = resolveEntities(entities, [1, 2, 3, 4], () => state, hasEffects);
    const report = resolved.find((entity) => entity.type === 'ComponentReport')?.report;
    return report?.items.map((item) => ('key' in item ? item.key : ''));
  };
  assert.deepEqual(read(loseSanity), ['san']);
  assert.equal(read(outcome()), undefined);
  assert.equal(read({ type: 'Pending' }), undefined);
  assert.deepEqual(read({ type: 'Pending' }, true), ['san', 'hp']);
  assert.equal(read({ type: 'Failed', failure: { type: 'OutOfMemory' } }), undefined);
  assert.deepEqual(read({ type: 'Unavailable', reason: 'Script' }), ['san', 'hp']);
});
