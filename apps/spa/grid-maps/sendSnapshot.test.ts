import type { ChannelWithMaybeMember } from '@boluo/api';
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  buildMapSnapshotMessage,
  inferSnapshotChannelId,
  isUncertainSendError,
  sortSnapshotChannels,
} from './sendSnapshot';

const makeChannel = (
  id: string,
  options: { joined?: boolean; archived?: boolean } = {},
): ChannelWithMaybeMember =>
  ({
    channel: {
      id,
      name: `Channel ${id}`,
      spaceId: 'space-1',
      isArchived: options.archived ?? false,
      type: 'IN_GAME',
    },
    member: options.joined === false ? null : { channelId: id, characterName: 'Alice' },
  }) as unknown as ChannelWithMaybeMember;

describe('inferSnapshotChannelId', () => {
  const joinedChannels = [
    makeChannel('ch-1'),
    makeChannel('ch-2'),
    makeChannel('ch-archived', { archived: true }),
    makeChannel('ch-unjoined', { joined: false }),
  ];

  test('preselects a visible joined channel regardless of map access policy', () => {
    assert.equal(
      inferSnapshotChannelId({
        accessChannelId: null,
        joinedChannels,
        visibleChannelIds: ['ch-unjoined', 'ch-2', 'ch-1'],
      }),
      'ch-2',
    );
  });

  test('only preselects the scoped channel when it is visible and joined', () => {
    assert.equal(
      inferSnapshotChannelId({
        accessChannelId: 'ch-1',
        joinedChannels,
        visibleChannelIds: ['ch-2'],
      }),
      '',
    );
    assert.equal(
      inferSnapshotChannelId({
        accessChannelId: 'ch-1',
        joinedChannels,
        visibleChannelIds: ['ch-2', 'ch-1'],
      }),
      'ch-1',
    );
    assert.equal(
      inferSnapshotChannelId({
        accessChannelId: 'ch-archived',
        joinedChannels,
        visibleChannelIds: ['ch-archived'],
      }),
      '',
    );
  });

  test('sorts visible channels before open channels before remaining channels', () => {
    const active = joinedChannels.filter(
      ({ channel, member }) => member != null && !channel.isArchived,
    );
    const extra = [...active, makeChannel('ch-3')];
    const sorted = sortSnapshotChannels(extra, ['ch-3'], ['ch-2']);
    assert.deepEqual(
      sorted.map(({ channel }) => channel.id),
      ['ch-3', 'ch-2', 'ch-1'],
    );
  });
});

describe('buildMapSnapshotMessage', () => {
  const base = {
    spaceId: 'space-1',
    documentId: 'doc-1',
    title: 'River Crossing',
    fallbackTitle: 'Map',
    origin: 'https://boluo.example',
    accessChannelId: null as string | null,
    targetChannelId: 'ch-1',
  };

  test('links map title for public/collaborative maps without caption or with matching caption', () => {
    for (const rawCaption of ['', '   ', 'River Crossing']) {
      const built = buildMapSnapshotMessage({
        ...base,
        accessPolicy: 'COLLABORATIVE',
        rawCaption,
      });
      assert.equal(built.text, 'River Crossing');
      assert.equal(built.entities.length, 1);
      const link = built.entities[0]!;
      assert.equal(link.type, 'Link');
      if (link.type === 'Link') {
        assert.equal(link.start, 0);
        assert.equal(link.len, 'River Crossing'.length);
        assert.ok(
          typeof link.href === 'string' &&
            link.href.startsWith('https://boluo.example/#route=space-1&'),
        );
        assert.deepEqual(link.child, { type: 'Text', start: 0, len: 'River Crossing'.length });
      }
    }
  });

  test('combines linked map title and caption when caption differs from title', () => {
    const built = buildMapSnapshotMessage({
      ...base,
      accessPolicy: 'PUBLIC',
      rawCaption: 'Round 3 positions',
    });
    assert.equal(built.text, 'River Crossing · Round 3 positions');
    assert.equal(built.entities.length, 2);
    assert.equal(built.entities[0]?.type, 'Link');
    assert.deepEqual(built.entities[1], {
      type: 'Text',
      start: 'River Crossing'.length,
      len: ' · Round 3 positions'.length,
    });
  });

  test('omits link when a channel-scoped public map is sent to a different channel', () => {
    const sameChannel = buildMapSnapshotMessage({
      ...base,
      accessPolicy: 'PUBLIC',
      accessChannelId: 'ch-1',
      targetChannelId: 'ch-1',
      rawCaption: '',
    });
    assert.equal(sameChannel.entities[0]?.type, 'Link');

    const otherChannel = buildMapSnapshotMessage({
      ...base,
      accessPolicy: 'PUBLIC',
      accessChannelId: 'ch-1',
      targetChannelId: 'ch-2',
      rawCaption: 'Outside view',
    });
    assert.equal(otherChannel.text, 'Outside view');
    assert.deepEqual(otherChannel.entities, [
      { type: 'Text', start: 0, len: 'Outside view'.length },
    ]);
  });

  test('omits link for non-public maps to avoid dead links for players', () => {
    for (const accessPolicy of ['PERSONAL', 'SECRET', 'GAME_MASTER'] as const) {
      const withCaption = buildMapSnapshotMessage({
        ...base,
        accessPolicy,
        rawCaption: 'Player snapshot',
      });
      assert.equal(withCaption.text, 'Player snapshot');
      assert.deepEqual(withCaption.entities, [
        { type: 'Text', start: 0, len: 'Player snapshot'.length },
      ]);

      const withoutCaption = buildMapSnapshotMessage({
        ...base,
        accessPolicy,
        rawCaption: '',
      });
      assert.equal(withoutCaption.text, 'River Crossing');
      assert.deepEqual(withoutCaption.entities, [
        { type: 'Text', start: 0, len: 'River Crossing'.length },
      ]);
    }
  });
});

test('isUncertainSendError identifies timeout, fetch, and non-JSON failures', () => {
  assert.equal(isUncertainSendError('REQUEST_TIMEOUT'), true);
  assert.equal(isUncertainSendError('FETCH_FAIL'), true);
  assert.equal(isUncertainSendError('NOT_JSON'), true);
  assert.equal(isUncertainSendError('NO_PERMISSION'), false);
  assert.equal(isUncertainSendError('BAD_REQUEST'), false);
});
