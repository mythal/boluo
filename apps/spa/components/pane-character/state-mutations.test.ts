import assert from 'node:assert/strict';
import test from 'node:test';
import type { AccessPolicy, Channel } from '@boluo/api';
import { clampCounterStep, parseInlineCounterInput } from '@boluo/ui/states/counterInput';
import {
  buildCounterBatchOperations,
  buildCounterBatchRemoveOperations,
  buildStateChangeNewMessage,
  collectOtherScopeIdentifiers,
  hasStateKeyConflict,
  formatStateChangeCommand,
  sortAndInferLogChannels,
} from './state-mutations';

const makeChannel = (id: string, name: string): Channel =>
  ({ id, name, spaceId: 'space-1' }) as Channel;

test('parseInlineCounterInput handles absolute, negative explicit, relative delta, and fullwidth signs', () => {
  assert.deepEqual(parseInlineCounterInput('38', 53), { ok: true, nextValue: 38, isDelta: false });
  assert.deepEqual(parseInlineCounterInput('=-2', 5), { ok: true, nextValue: -2, isDelta: false });
  assert.deepEqual(parseInlineCounterInput('＝－4', 5), {
    ok: true,
    nextValue: -4,
    isDelta: false,
  });
  assert.deepEqual(parseInlineCounterInput('-15', 53), { ok: true, nextValue: 38, isDelta: true });
  assert.deepEqual(parseInlineCounterInput('＋4', 8), { ok: true, nextValue: 12, isDelta: true });
  assert.deepEqual(parseInlineCounterInput('−3', 10), { ok: true, nextValue: 7, isDelta: true });
  assert.deepEqual(parseInlineCounterInput('-2', -2), { ok: true, nextValue: -4, isDelta: true });
  assert.deepEqual(parseInlineCounterInput('abc', 10), { ok: false });
  assert.deepEqual(parseInlineCounterInput('  ', 10), { ok: false });
});

test('clampCounterStep clamps normally and steps smoothly back from overflow/underflow', () => {
  assert.equal(clampCounterStep(6, 1, 0, 6), 6);
  assert.equal(clampCounterStep(0, -1, 0, 6), 0);
  assert.equal(clampCounterStep(8, -1, 0, 6), 7);
  assert.equal(clampCounterStep(-2, 1, 0, 6), -1);
  assert.equal(clampCounterStep(10, 5, null, null), 15);
});

test('buildStateChangeNewMessage creates canonical in-game .st Change report', () => {
  const items = [
    {
      entryId: 'e1',
      key: 'hp',
      scopeId: 's1',
      expectedVersion: 'v1',
      beforeValue: 53,
      afterValue: 38,
      min: 0,
      max: 53,
    },
    {
      entryId: 'e2',
      key: 'mp',
      scopeId: 's1',
      expectedVersion: 'v2',
      beforeValue: 6,
      afterValue: 8,
      min: 0,
      max: 12,
    },
  ];
  assert.equal(formatStateChangeCommand(items), '.st hp-15 mp+2');
  const msg = buildStateChangeNewMessage({
    spaceId: 'sp1',
    channelId: 'ch1',
    character: { id: 'c1', name: 'Lin', color: '#2b6cb0', scopeId: 's1' },
    items,
  });
  assert.equal(msg.text, '.st hp-15 mp+2');
  assert.equal(msg.inGame, true);
  assert.equal(msg.characterId, 'c1');
  assert.equal(msg.entities?.length, 1);
  assert.equal(msg.entities?.[0]?.type, 'ComponentReport');

  const ops = buildCounterBatchOperations(items);
  assert.equal(ops.length, 2);
  assert.equal(ops[0]?.type, 'Update');
});

test('sortAndInferLogChannels prioritizes visible played channels and falls back to silent', () => {
  const channels = [makeChannel('a', 'A'), makeChannel('b', 'B'), makeChannel('c', 'C')];
  const res1 = sortAndInferLogChannels({
    accessPolicy: 'PUBLIC',
    joinedChannels: channels,
    visibleChannelIds: ['c', 'b'],
    openChannelIds: ['a', 'b', 'c'],
    playedChannelIds: ['b'],
  });
  assert.equal(res1.inferredChannelId, 'b');
  assert.equal(res1.sortedChannels[0]?.id, 'b');

  const res2 = sortAndInferLogChannels({
    accessPolicy: 'PUBLIC',
    joinedChannels: channels,
    visibleChannelIds: [],
    openChannelIds: ['a'],
    playedChannelIds: ['c'],
  });
  assert.equal(res2.inferredChannelId, null);
  assert.equal(res2.sortedChannels[0]?.id, 'a');
});

test('restricted characters never infer a log channel', () => {
  const inferFor = (accessPolicy: AccessPolicy) =>
    sortAndInferLogChannels({
      accessPolicy,
      joinedChannels: [makeChannel('a', 'A')],
      visibleChannelIds: ['a'],
      openChannelIds: ['a'],
      playedChannelIds: ['a'],
    }).inferredChannelId;
  assert.equal(inferFor('COLLABORATIVE'), 'a');
  for (const accessPolicy of ['PERSONAL', 'SECRET', 'GAME_MASTER'] as const) {
    assert.equal(inferFor(accessPolicy), null);
  }
});

test('collectOtherScopeIdentifiers excludes current entry and normalizes case', () => {
  const used = collectOtherScopeIdentifiers(
    [
      { id: '1', key: 'HP', aliases: ['生命'] },
      { id: '2', key: 'MP', aliases: ['Mana'] },
    ],
    '1',
  );
  assert.equal(used.has('hp'), false);
  assert.equal(used.has('mp'), true);
  assert.equal(used.has('mana'), true);
});

test('formatStateChangeCommand falls back to an assignment for unchanged values', () => {
  assert.equal(
    formatStateChangeCommand([
      { key: 'hp:base', beforeValue: 10, afterValue: 7 },
      { key: 'mp', beforeValue: 5, afterValue: 5 },
    ]),
    '.st $[hp:base]-3 mp:5',
  );
});

test('buildCounterBatchRemoveOperations removes counter entries even with unsupported payloads', () => {
  const ops = buildCounterBatchRemoveOperations([
    {
      id: 'e1',
      scopeId: 's1',
      key: 'hp',
      displayName: 'HP',
      aliases: [],
      pos: 1,
      metadataVersion: 'mv1',
      component: {
        type: 'core/counter',
        version: 'cv1',
        payloadType: 'JSON',
        schemaVersion: 1,
        data: { value: 10, min: 0, max: 20 },
      },
    } as never,
    {
      id: 'e2',
      scopeId: 's1',
      key: 'unsupported',
      displayName: 'Unsupported',
      aliases: [],
      pos: 2,
      metadataVersion: 'mv2',
      component: {
        type: 'core/counter',
        version: 'cv2',
        payloadType: 'JSON',
        schemaVersion: 99,
        data: { broken: true },
      },
    } as never,
  ]);
  assert.deepEqual(ops, [
    {
      type: 'Update',
      entryId: 'e1',
      onEmpty: 'Delete',
      changes: [
        {
          action: 'REMOVE',
          componentType: 'core/counter',
          expectedVersion: 'cv1',
        },
      ],
    },
    {
      type: 'Update',
      entryId: 'e2',
      onEmpty: 'Delete',
      changes: [
        {
          action: 'REMOVE',
          componentType: 'core/counter',
          expectedVersion: 'cv2',
        },
      ],
    },
  ]);
});

test('hasStateKeyConflict allows other-width aliases and unchanged keys of existing states', () => {
  const conflict = (key: string, savedKey: string | undefined, aliases: string[], other = '') =>
    hasStateKeyConflict({ key, savedKey, aliases, otherIdentifiers: new Set([other]) });

  assert.equal(conflict('射击:手枪', '射击:手枪', ['射击：手枪']), false);
  assert.equal(conflict('hp', 'mp', ['HP']), true);
  assert.equal(conflict('射击：手枪', '射击：手枪', [], '射击:手枪'), false);
  assert.equal(conflict('射击：手枪', 'hp', [], '射击:手枪'), true);
  assert.equal(conflict('射击：手枪', undefined, [], '射击:手枪'), true);
});
