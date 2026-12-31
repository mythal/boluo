import assert from 'node:assert/strict';
import test from 'node:test';
import type { ScriptNode } from '@boluo/interpreter';
import type { ScriptOutcome } from '@boluo/interpreter/script';
import { store } from '@boluo/store';
import {
  MAX_KEPT_RUNS,
  retryScript,
  scriptOutcome,
  scriptRunner,
  scriptStateAtom,
} from './script-runs';

const roll = (seed: number): ScriptNode => ({
  type: 'ScriptRoll',
  name: '欲望骰',
  apiVersion: 1,
  scriptAssetId: 'asset',
  args: [],
  states: [],
  seed: [seed],
  value: NaN,
});
const done: ScriptOutcome = { type: 'Done', value: 1, summary: [], detail: [], changes: [] };
const unavailable: ScriptOutcome = { type: 'Unavailable', reason: 'Script' };

test('old results are dropped, but not those in use or waiting for a retry', async (t) => {
  let isOffline = true;
  const run = t.mock.method(scriptRunner, 'run', () =>
    Promise.resolve(isOffline ? unavailable : done),
  );
  const request = (seed: number) => scriptOutcome('space', roll(seed));

  const failed = scriptStateAtom('space', roll(-1));
  await request(-1);
  isOffline = false;
  await request(0);
  await request(1);
  const shown = scriptStateAtom('space', roll(1));
  for (let seed = 2; seed < MAX_KEPT_RUNS; seed++) {
    await request(seed);
    await request(0);
  }
  run.mock.resetCalls();

  await request(0);
  assert.equal(run.mock.callCount(), 0, 'was used recently');
  await request(1);
  assert.equal(run.mock.callCount(), 1, 'was dropped');
  assert.equal(store.get(shown).type, 'Done', 'what is on screen stays');

  assert.equal(store.get(failed).type, 'Unavailable');
  await retryScript('space', roll(0));
  await request(-1);
  assert.equal(store.get(failed).type, 'Done');
});

test('cached script runs are scoped by space', async (t) => {
  const run = t.mock.method(scriptRunner, 'run', ({ spaceId }: { spaceId: string }) =>
    Promise.resolve(spaceId === 'space-a' ? done : unavailable),
  );
  const node = roll(9999);
  assert.equal((await scriptOutcome('space-a', node)).type, 'Done');
  assert.equal((await scriptOutcome('space-b', node)).type, 'Unavailable');
  assert.equal(store.get(scriptStateAtom('space-a', node)).type, 'Done');
  assert.equal(store.get(scriptStateAtom('space-b', node)).type, 'Unavailable');
  assert.equal(run.mock.callCount(), 2);
});
