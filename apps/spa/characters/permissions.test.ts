import assert from 'node:assert/strict';
import test from 'node:test';
import type { AccessPolicy } from '@boluo/api';
import { canEditResource, canEditWithMembership } from '../access/permissions';
import { isCharacterAccessSelectionInvalid } from './permissions';

const canEdit = (
  accessPolicy: AccessPolicy,
  overrides: Partial<Parameters<typeof canEditResource>[0]> = {},
): boolean =>
  canEditResource({
    accessPolicy,
    ownerId: 'owner',
    userId: 'member',
    isResourceMember: true,
    isGameMaster: false,
    canManageSpace: false,
    ...overrides,
  });

test('matches server character edit access rules', () => {
  assert.equal(canEdit('PUBLIC'), false);
  assert.equal(canEdit('PUBLIC', { isGameMaster: true }), true);
  assert.equal(canEdit('COLLABORATIVE'), true);
  assert.equal(canEdit('PERSONAL', { userId: 'owner' }), true);
  assert.equal(canEdit('PERSONAL', { userId: 'owner', isResourceMember: false }), false);
  assert.equal(canEdit('SECRET', { isGameMaster: true }), true);
  assert.equal(canEdit('GAME_MASTER'), false);
  assert.equal(canEdit('GAME_MASTER', { isGameMaster: true }), true);
  assert.equal(canEdit('PUBLIC', { canManageSpace: true, isResourceMember: false }), true);
  assert.equal(canEdit('COLLABORATIVE', { userId: null }), false);
});

test('target access policy may be stricter than current edit access', () => {
  const access = {
    ownerId: 'owner',
    userId: 'member',
    isResourceMember: true,
    isGameMaster: false,
    canManageSpace: false,
  };

  assert.equal(canEditResource({ ...access, accessPolicy: 'COLLABORATIVE' }), true);
  assert.equal(canEditResource({ ...access, accessPolicy: 'PUBLIC' }), false);
  assert.equal(canEditResource({ ...access, accessPolicy: 'PERSONAL' }), false);
  assert.equal(canEditResource({ ...access, accessPolicy: 'SECRET' }), false);
  assert.equal(canEditResource({ ...access, accessPolicy: 'GAME_MASTER' }), false);
});

test('only rejects an access selection after authorization data loads successfully', () => {
  assert.equal(isCharacterAccessSelectionInvalid(true, false, false), false);
  assert.equal(isCharacterAccessSelectionInvalid(false, true, false), false);
  assert.equal(isCharacterAccessSelectionInvalid(false, false, false), true);
  assert.equal(isCharacterAccessSelectionInvalid(false, false, true), false);
});

test('an unknown membership only matters if the permission depends on it', () => {
  const resource = { ownerId: 'owner', userId: 'admin' };
  const admin = { ...resource, canManageSpace: true };
  assert.equal(canEditWithMembership({ ...admin, accessPolicy: 'PUBLIC' }, null), true);
  assert.equal(canEditWithMembership({ ...admin, accessPolicy: 'COLLABORATIVE' }, null), true);
  assert.equal(canEditWithMembership({ ...admin, accessPolicy: 'SECRET' }, null), null);
  const member = { ...resource, canManageSpace: false, accessPolicy: 'COLLABORATIVE' as const };
  assert.equal(canEditWithMembership(member, null), null);
  const outsider = { isResourceMember: false, isGameMaster: false };
  assert.equal(canEditWithMembership(member, outsider), false);
});
