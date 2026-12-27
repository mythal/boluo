import assert from 'node:assert/strict';
import test from 'node:test';
import type { SpaceMemberWithUser } from '@boluo/api';
import { sortSpaceMembers } from './space-member-order';

const member = (id: string, joinDate: string, isAdmin = false) =>
  ({
    user: { id, username: id },
    space: { userId: id, joinDate, isAdmin },
  }) as SpaceMemberWithUser;

const sortedIds = (members: SpaceMemberWithUser[], ownerId?: string) =>
  sortSpaceMembers(Object.fromEntries(members.map((m) => [m.user.id, m])), ownerId).map(
    (m) => m.user.id,
  );

const owner = member('owner', '2026-01-05T00:00:00Z', true);
const earlyAdmin = member('early-admin', '2026-01-03T00:00:00Z', true);
const lateAdmin = member('late-admin', '2026-01-04T00:00:00Z', true);
const early = member('early', '2026-01-01T00:00:00Z');
const twinA = member('twin-a', '2026-01-02T00:00:00Z');
const twinB = member('twin-b', '2026-01-02T00:00:00Z');

test('lists the owner, then admins, then other members by join date and username', () => {
  const expected = ['owner', 'early-admin', 'late-admin', 'early', 'twin-a', 'twin-b'];
  const members = [twinB, lateAdmin, early, owner, twinA, earlyAdmin];
  assert.deepStrictEqual(sortedIds(members, 'owner'), expected);
  assert.deepStrictEqual(sortedIds([...members].reverse(), 'owner'), expected);
});

test('ranks the owner first even without the admin flag', () => {
  const plainOwner = member('owner', '2026-01-05T00:00:00Z');
  assert.deepStrictEqual(sortedIds([early, earlyAdmin, plainOwner], 'owner'), [
    'owner',
    'early-admin',
    'early',
  ]);
});
