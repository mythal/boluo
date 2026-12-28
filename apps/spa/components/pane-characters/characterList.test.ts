import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character } from '@boluo/api';
import {
  groupDirectoryCharacters,
  matchesCharacterSearch,
  selectSidebarCharacters,
  SIDEBAR_CHARACTER_CAP,
} from './characterList';

const makeCharacter = (
  overrides: Partial<Character> & { id: string; name: string },
): Character => ({
  key: overrides.id,
  aliases: [],
  description: '',
  color: '',
  spaceId: 'space-1',
  scopeId: `scope-${overrides.id}`,
  ownerId: 'user-1',
  accessPolicy: 'PUBLIC',
  accessChannelId: null,
  scopeVersion: 'v1',
  archivedAt: null,
  tags: [],
  created: '2026-01-01T00:00:00Z',
  modified: '2026-01-01T00:00:00Z',
  version: 'v1',
  ...overrides,
});

test('selectSidebarCharacters orders owned active characters first and caps the list', () => {
  const characters = [
    makeCharacter({ id: 'shared-1', name: 'Shared NPC', ownerId: 'user-2' }),
    makeCharacter({ id: 'own-1', name: 'Alice', ownerId: 'user-1' }),
    makeCharacter({ id: 'own-2', name: 'Milo', ownerId: 'user-1' }),
    makeCharacter({ id: 'own-3', name: 'Clara', ownerId: 'user-1' }),
    makeCharacter({ id: 'own-4', name: 'Dorian', ownerId: 'user-1' }),
    makeCharacter({ id: 'own-5', name: 'Elena', ownerId: 'user-1' }),
    makeCharacter({
      id: 'archived-1',
      name: 'Old PC',
      ownerId: 'user-1',
      archivedAt: '2026-01-02T00:00:00Z',
    }),
  ];

  const result = selectSidebarCharacters(characters, 'user-1', SIDEBAR_CHARACTER_CAP);

  assert.deepEqual(
    result.visibleActive.map((c) => c.id),
    ['own-1', 'own-2', 'own-3', 'own-4', 'own-5'],
  );
  assert.equal(result.totalActiveCount, 6);
  assert.equal(result.archivedCount, 1);
});

test('selectSidebarCharacters tracks archived count when all portrayable characters are archived', () => {
  const characters = [
    makeCharacter({
      id: 'archived-1',
      name: 'Old PC',
      ownerId: 'user-1',
      archivedAt: '2026-01-02T00:00:00Z',
    }),
  ];

  const result = selectSidebarCharacters(characters, 'user-1');

  assert.deepEqual(result.visibleActive, []);
  assert.equal(result.totalActiveCount, 0);
  assert.equal(result.archivedCount, 1);
});

test('matchesCharacterSearch matches name, key, alias, and leading @key queries', () => {
  const character = { name: '艾莉丝 · 林', key: 'alice_lin', aliases: ['al', '表匠'] };

  assert.equal(matchesCharacterSearch(character, ''), true);
  assert.equal(matchesCharacterSearch(character, '艾莉丝'), true);
  assert.equal(matchesCharacterSearch(character, 'ALICE'), true);
  assert.equal(matchesCharacterSearch(character, '@alice'), true);
  assert.equal(matchesCharacterSearch(character, '@al'), true);
  assert.equal(matchesCharacterSearch(character, '表匠'), true);
  assert.equal(matchesCharacterSearch(character, 'bob'), false);
});

test('groupDirectoryCharacters splits characters into mine, others, and archived without duplicates, portrayable ones first', () => {
  const ownActive = makeCharacter({ id: 'own-1', name: 'Alice', key: 'alice', ownerId: 'user-1' });
  const sharedActive = makeCharacter({
    id: 'shared-1',
    name: 'Guard',
    key: 'guard',
    ownerId: 'user-2',
  });
  const otherPublic = makeCharacter({
    id: 'other-1',
    name: 'Bob PC',
    key: 'bob_pc',
    ownerId: 'user-3',
  });
  const ownArchived = makeCharacter({
    id: 'arch-1',
    name: 'Retired',
    key: 'retired',
    ownerId: 'user-1',
    archivedAt: '2026-01-03T00:00:00Z',
  });
  const otherArchived = makeCharacter({
    id: 'arch-2',
    name: 'Fallen NPC',
    key: 'fallen',
    ownerId: 'user-2',
    archivedAt: '2026-01-03T00:00:00Z',
  });

  const spaceCharacters = [otherPublic, sharedActive, ownActive, otherArchived, ownArchived];
  const portrayableCharacters = [sharedActive, ownActive, ownArchived];

  const grouped = groupDirectoryCharacters({
    spaceCharacters,
    portrayableCharacters,
    currentUserId: 'user-1',
    query: '',
  });

  assert.deepEqual(
    grouped.mine.map((c) => c.id),
    ['own-1'],
  );
  assert.deepEqual(
    grouped.others.map((c) => c.id),
    ['shared-1', 'other-1'],
  );
  assert.deepEqual(
    grouped.archived.map((c) => c.id),
    ['arch-1', 'arch-2'],
  );

  const searched = groupDirectoryCharacters({
    spaceCharacters,
    portrayableCharacters,
    currentUserId: 'user-1',
    query: '@fallen',
  });
  assert.deepEqual(searched.mine, []);
  assert.deepEqual(searched.others, []);
  assert.deepEqual(
    searched.archived.map((c) => c.id),
    ['arch-2'],
  );
});

test('groupDirectoryCharacters deduplicates conflicting archive states across queries', () => {
  const activeStale = makeCharacter({
    id: 'char-1',
    name: 'Alice',
    ownerId: 'user-1',
    archivedAt: null,
    modified: '2026-01-01T00:00:00Z',
  });
  const archivedFresh = makeCharacter({
    id: 'char-1',
    name: 'Alice',
    ownerId: 'user-1',
    archivedAt: '2026-01-02T00:00:00Z',
    modified: '2026-01-02T00:00:00Z',
  });

  // portrayable has stale active, space has fresh archived -> only in archived
  const archivedInSpace = groupDirectoryCharacters({
    spaceCharacters: [archivedFresh],
    portrayableCharacters: [activeStale],
    currentUserId: 'user-1',
    query: '',
  });
  assert.deepEqual(archivedInSpace.mine, []);
  assert.deepEqual(archivedInSpace.others, []);
  assert.deepEqual(
    archivedInSpace.archived.map((c) => c.id),
    ['char-1'],
  );

  // portrayable has fresh archived, space has stale active -> only in archived (never in others)
  const archivedInPortrayable = groupDirectoryCharacters({
    spaceCharacters: [activeStale],
    portrayableCharacters: [archivedFresh],
    currentUserId: 'user-1',
    query: '',
  });
  assert.deepEqual(archivedInPortrayable.mine, []);
  assert.deepEqual(archivedInPortrayable.others, []);
  assert.deepEqual(
    archivedInPortrayable.archived.map((c) => c.id),
    ['char-1'],
  );

  // portrayable has fresh restored active, space has stale archived -> only in mine
  const restoredFresh = makeCharacter({
    id: 'char-1',
    name: 'Alice',
    ownerId: 'user-1',
    archivedAt: null,
    modified: '2026-01-03T00:00:00Z',
  });
  const restoredInPortrayable = groupDirectoryCharacters({
    spaceCharacters: [archivedFresh],
    portrayableCharacters: [restoredFresh],
    currentUserId: 'user-1',
    query: '',
  });
  assert.deepEqual(
    restoredInPortrayable.mine.map((c) => c.id),
    ['char-1'],
  );
  assert.deepEqual(restoredInPortrayable.others, []);
  assert.deepEqual(restoredInPortrayable.archived, []);
});
