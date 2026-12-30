import assert from 'node:assert/strict';
import test from 'node:test';
import type { Message } from '@boluo/api';
import { list } from 'list';
import type { ChatSpaceState } from '../state/chat.reducer';
import { collectSpokenCharacterIds } from './characterHistory';

const channel = (id: string, ...messages: Array<Partial<Message>>) => ({
  id,
  messages: {
    ordered: list(
      ...messages.map((message) => ({
        senderId: 'me',
        inGame: true,
        created: '2026-01-01T00:00:00Z',
        ...message,
      })),
    ),
  },
});

test('own characters are listed from the most recent one, the current channel first', () => {
  const state = {
    channels: {
      other: channel('other', { characterId: 'c' }, { characterId: 'a' }),
      current: channel(
        'current',
        { characterId: 'a' },
        { characterId: 'b' },
        { characterId: 'a' },
        { characterId: 'x', senderId: 'someone' },
        { characterId: 'folded', folded: true },
        { characterId: null },
      ),
    },
  } as unknown as ChatSpaceState;
  assert.deepEqual(collectSpokenCharacterIds(state, 'current', 'me'), ['a', 'b', 'c']);
});
