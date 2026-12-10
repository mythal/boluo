import assert from 'node:assert/strict';
import test from 'node:test';
import { list } from 'list';
import type { Message } from '@boluo/api';
import type { ChatSpaceState } from '../../state/chat.reducer';
import { collectTemporaryNameHistory } from './temporaryNameHistory';

const makeMessage = (overrides: Partial<Message>): Message =>
  ({
    id: 'msg-1',
    senderId: 'user-1',
    name: 'Guard',
    inGame: true,
    folded: false,
    characterId: null,
    created: '2026-08-16T00:00:00Z',
    ...overrides,
  }) as Message;

test('collectTemporaryNameHistory skips character-bound messages and keeps temporary names', () => {
  const state = {
    channels: {
      'channel-1': {
        id: 'channel-1',
        messages: {
          length: 4,
          ordered: list(
            makeMessage({ id: 'm1', name: 'Old Character Snapshot', characterId: 'char-1' }),
            makeMessage({ id: 'm2', name: 'Innkeeper', characterId: null }),
            makeMessage({ id: 'm3', name: 'OOC Name', inGame: false, characterId: null }),
            makeMessage({ id: 'm4', name: 'Guard', characterId: null }),
          ),
        },
      },
    },
  } as unknown as ChatSpaceState;

  assert.deepStrictEqual(
    collectTemporaryNameHistory(state, 'channel-1', 'user-1', 'Narrator', new Set(['Innkeeper'])),
    ['Narrator', 'Guard'],
  );
});

test('collectTemporaryNameHistory excludes messages from other users and folded messages', () => {
  const state = {
    channels: {
      'channel-1': {
        id: 'channel-1',
        messages: {
          length: 3,
          ordered: list(
            makeMessage({ id: 'm1', senderId: 'user-2', name: 'Other NPC' }),
            makeMessage({ id: 'm2', folded: true, name: 'Folded NPC' }),
            makeMessage({ id: 'm3', name: 'Merchant' }),
          ),
        },
      },
    },
  } as unknown as ChatSpaceState;

  assert.deepStrictEqual(collectTemporaryNameHistory(state, 'channel-1', 'user-1'), ['Merchant']);
});

test('collectTemporaryNameHistory prioritizes current channel, orders other channels by latest message, and deduplicates newest-first', () => {
  const state = {
    channels: {
      'channel-current': {
        id: 'channel-current',
        messages: {
          length: 3,
          ordered: list(
            makeMessage({ id: 'c1', name: 'Older', created: '2026-08-16T01:00:00Z' }),
            makeMessage({ id: 'c2', name: 'Recent', created: '2026-08-16T02:00:00Z' }),
            makeMessage({ id: 'c3', name: 'Older', created: '2026-08-16T03:00:00Z' }),
          ),
        },
      },
      'channel-stale': {
        id: 'channel-stale',
        messages: {
          length: 2,
          ordered: list(
            makeMessage({ id: 's1', name: 'Stale Only', created: '2026-08-16T04:00:00Z' }),
            makeMessage({ id: 's2', name: 'Shared', created: '2026-08-16T05:00:00Z' }),
          ),
        },
      },
      'channel-fresh': {
        id: 'channel-fresh',
        messages: {
          length: 2,
          ordered: list(
            makeMessage({ id: 'f1', name: 'Fresh First', created: '2026-08-16T08:00:00Z' }),
            makeMessage({ id: 'f2', name: 'Older', created: '2026-08-16T09:00:00Z' }),
          ),
        },
      },
      'channel-empty': {
        id: 'channel-empty',
        messages: {
          length: 0,
          ordered: list(),
        },
      },
    },
  } as unknown as ChatSpaceState;

  assert.deepStrictEqual(collectTemporaryNameHistory(state, 'channel-current', 'user-1'), [
    'Older',
    'Recent',
    'Fresh First',
    'Shared',
    'Stale Only',
  ]);
});
