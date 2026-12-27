import assert from 'node:assert/strict';
import test from 'node:test';
import type { MemberWithUser, UserStatus } from '@boluo/api';
import { sortChannelMembers } from './channelMemberOrder';

const member = (id: string, isMaster = false) =>
  ({
    user: { id, username: id },
    channel: { userId: id, isMaster },
  }) as MemberWithUser;

const status = (kind: UserStatus['kind']): UserStatus => ({ timestamp: 0, kind, focus: [] });

const assertOrder = (
  members: MemberWithUser[],
  statusMap: Record<string, UserStatus> | undefined,
  expected: string[],
) => {
  for (const input of [members, [...members].reverse()]) {
    assert.deepStrictEqual(
      sortChannelMembers(input, statusMap).map((m) => m.user.id),
      expected,
    );
  }
};

const gm = member('zed-gm', true);
const amy = member('amy');
const bob = member('bob');
const cat = member('cat');
const dan = member('dan');
const eve = member('eve');

test('lists the GM, then online members, then everyone else by username', () => {
  assertOrder(
    [gm, dan, amy, eve, cat, bob],
    {
      'zed-gm': status('ONLINE'),
      eve: status('ONLINE'),
      dan: status('ONLINE'),
      cat: status('OFFLINE'),
      amy: status('AWAY'),
    },
    ['zed-gm', 'dan', 'eve', 'amy', 'bob', 'cat'],
  );
});

test('keeps the GM first when the GM has no status', () => {
  assertOrder([amy, gm, bob], { bob: status('ONLINE') }, ['zed-gm', 'bob', 'amy']);
});

test('sorts before any status has arrived', () => {
  assertOrder([bob, gm, amy], undefined, ['zed-gm', 'amy', 'bob']);
  assertOrder([bob, gm, amy], {}, ['zed-gm', 'amy', 'bob']);
});
