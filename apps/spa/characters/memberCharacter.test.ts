import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character } from '@boluo/api';
import { indexCharactersById, resolveMemberCharacter } from './memberCharacter';

const character = {
  id: 'character-1',
  name: 'Alice Renamed',
} as Character;

test('resolves live character name when characterId matches a visible character', () => {
  const byId = indexCharactersById([character]);
  assert.deepStrictEqual(
    resolveMemberCharacter({ characterId: 'character-1', characterName: 'Alice Old' }, byId),
    {
      type: 'Character',
      characterId: 'character-1',
      character,
      name: 'Alice Renamed',
    },
  );
});

test('falls back to snapshot name when bound character is private or not loaded', () => {
  const byId = indexCharactersById([]);
  assert.deepStrictEqual(
    resolveMemberCharacter(
      { characterId: 'character-private', characterName: 'Secret Hero' },
      byId,
    ),
    {
      type: 'Character',
      characterId: 'character-private',
      character: undefined,
      name: 'Secret Hero',
    },
  );
});

test('resolves temporary name when characterId is null and name is non-empty', () => {
  const byId = indexCharactersById([character]);
  assert.deepStrictEqual(
    resolveMemberCharacter({ characterId: null, characterName: 'Narrator' }, byId),
    {
      type: 'TemporaryName',
      name: 'Narrator',
    },
  );
});

test('returns None for empty or missing channel member', () => {
  assert.deepStrictEqual(
    resolveMemberCharacter({ characterId: null, characterName: '' }, undefined),
    {
      type: 'None',
      name: '',
    },
  );
  assert.deepStrictEqual(resolveMemberCharacter(null, undefined), {
    type: 'None',
    name: '',
  });
});
