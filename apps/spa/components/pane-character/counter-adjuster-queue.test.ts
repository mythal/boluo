import assert from 'node:assert/strict';
import test from 'node:test';
import type { EntryComponentMatch } from '@boluo/api';
import { readCounterPayload } from '@boluo/components/counter';
import {
  deriveOptimisticEntries,
  enqueueCounterIntent,
  type InFlightCounterBatch,
  materializeBatchAgainstServer,
  type QueuedCounterBatch,
  sealAllQueuedBatches,
} from './counter-adjuster-queue';

const makeCounterEntry = (
  id: string,
  key: string,
  value: number,
  version = 'v1',
): EntryComponentMatch =>
  ({
    id,
    key,
    aliases: [],
    scopeId: 'scope-1',
    displayName: key,
    componentType: 'core/counter',
    component: {
      payloadType: 'JSON',
      schemaVersion: 1,
      version,
      data: { value },
    },
  }) as unknown as EntryComponentMatch;

const readValue = (
  entries: readonly EntryComponentMatch[] | undefined,
  id: string,
): number | undefined =>
  readCounterPayload(entries?.find((entry) => entry.id === id)?.component)?.value;

test('keeps relative clicks intact across unrelated server refreshes and remote updates', () => {
  const serverV1 = [makeCounterEntry('hp', 'hp', 10, 'v1')];
  let queued: QueuedCounterBatch[] = [];

  for (let i = 0; i < 3; i++) {
    queued = enqueueCounterIntent({
      queued,
      serverEntries: serverV1,
      inFlight: null,
      entryId: 'hp',
      incoming: { mode: 'adjust', delta: -1 },
      channelId: 'ch-1',
    });
  }
  assert.equal(readValue(deriveOptimisticEntries(serverV1, null, queued), 'hp'), 7);

  // Unrelated refresh returns server HP = 10 again; 4th click must still yield 6 (not 9).
  const serverRefreshed = [makeCounterEntry('hp', 'hp', 10, 'v1')];
  queued = enqueueCounterIntent({
    queued,
    serverEntries: serverRefreshed,
    inFlight: null,
    entryId: 'hp',
    incoming: { mode: 'adjust', delta: -1 },
    channelId: 'ch-1',
  });
  assert.equal(readValue(deriveOptimisticEntries(serverRefreshed, null, queued), 'hp'), 6);

  // Remote edit advances server HP to 15 (v2); derived value becomes 11 and materializes 15 -> 11.
  const serverRemote = [makeCounterEntry('hp', 'hp', 15, 'v2')];
  assert.equal(readValue(deriveOptimisticEntries(serverRemote, null, queued), 'hp'), 11);
  const { items } = materializeBatchAgainstServer(queued[0]!, serverRemote);
  assert.equal(items.length, 1);
  assert.equal(items[0]?.beforeValue, 15);
  assert.equal(items[0]?.afterValue, 11);
  assert.equal(items[0]?.expectedVersion, 'v2');
});

test('keeps silent and channel-logged batches strictly separated', () => {
  const server = [makeCounterEntry('hp', 'hp', 10, 'v1')];
  let queued: QueuedCounterBatch[] = [];

  queued = enqueueCounterIntent({
    queued,
    serverEntries: server,
    inFlight: null,
    entryId: 'hp',
    incoming: { mode: 'adjust', delta: -1 },
    channelId: null,
  });
  queued = enqueueCounterIntent({
    queued,
    serverEntries: server,
    inFlight: null,
    entryId: 'hp',
    incoming: { mode: 'adjust', delta: -2 },
    channelId: 'ch-1',
  });

  assert.equal(queued.length, 2);
  assert.equal(queued[0]?.channelId, null);
  assert.equal(queued[0]?.sealed, true);
  assert.equal(queued[1]?.channelId, 'ch-1');
  assert.equal(queued[1]?.sealed, false);
  assert.equal(readValue(deriveOptimisticEntries(server, null, queued), 'hp'), 7);
});

test('in-flight overlay hands off cleanly when server version advances without double counting', () => {
  const serverV1 = [makeCounterEntry('hp', 'hp', 10, 'v1')];
  const serverV2 = [makeCounterEntry('hp', 'hp', 9, 'v2')];

  const inFlight: InFlightCounterBatch = {
    ops: new Map([['hp', { mode: 'adjust', delta: -1 }]]),
    baseVersions: new Map([['hp', 'v1']]),
  };
  const queued = sealAllQueuedBatches([
    {
      channelId: 'ch-1',
      sealed: false,
      ops: new Map([['hp', { mode: 'adjust', delta: -1 }]]),
    },
  ]);

  // While server is still v1, both inFlight (-1) and queued (-1) apply => 8.
  assert.equal(readValue(deriveOptimisticEntries(serverV1, inFlight, queued), 'hp'), 8);
  // Once server advances to v2 (9), inFlight stops applying automatically; queued (-1) still yields 8.
  assert.equal(readValue(deriveOptimisticEntries(serverV2, inFlight, queued), 'hp'), 8);
});

test('cancels out net-zero edits inside an unsealed batch and supports set + delta folding', () => {
  const server = [makeCounterEntry('hp', 'hp', 10, 'v1')];
  let queued: QueuedCounterBatch[] = [];

  queued = enqueueCounterIntent({
    queued,
    serverEntries: server,
    inFlight: null,
    entryId: 'hp',
    incoming: { mode: 'adjust', delta: -1 },
    channelId: 'ch-1',
  });
  queued = enqueueCounterIntent({
    queued,
    serverEntries: server,
    inFlight: null,
    entryId: 'hp',
    incoming: { mode: 'adjust', delta: 1 },
    channelId: 'ch-1',
  });
  assert.equal(queued.length, 0);

  queued = enqueueCounterIntent({
    queued,
    serverEntries: server,
    inFlight: null,
    entryId: 'hp',
    incoming: { mode: 'set', value: 20 },
    channelId: 'ch-1',
  });
  queued = enqueueCounterIntent({
    queued,
    serverEntries: server,
    inFlight: null,
    entryId: 'hp',
    incoming: { mode: 'adjust', delta: -3 },
    channelId: 'ch-1',
  });
  assert.equal(readValue(deriveOptimisticEntries(server, null, queued), 'hp'), 17);
  assert.deepEqual(queued[0]?.ops.get('hp'), { mode: 'set', value: 17 });

  // Setting back to current base value cancels out.
  queued = enqueueCounterIntent({
    queued,
    serverEntries: server,
    inFlight: null,
    entryId: 'hp',
    incoming: { mode: 'set', value: 10 },
    channelId: 'ch-1',
  });
  assert.equal(queued.length, 0);
});
