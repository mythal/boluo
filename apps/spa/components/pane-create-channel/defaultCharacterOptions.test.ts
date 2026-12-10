import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDefaultCharacterOptions,
  resolveAvailableCharacterId,
} from './defaultCharacterOptions';

test('buildDefaultCharacterOptions disambiguates duplicate names with character keys', () => {
  assert.deepStrictEqual(
    buildDefaultCharacterOptions([
      { id: 'c1', name: 'Guard', key: 'guard_north' },
      { id: 'c2', name: 'Alice', key: 'alice' },
      { id: 'c3', name: 'Guard', key: 'guard_south' },
    ]),
    [
      { id: 'c1', label: 'Guard (@guard_north)' },
      { id: 'c2', label: 'Alice' },
      { id: 'c3', label: 'Guard (@guard_south)' },
    ],
  );
});

test('resolveAvailableCharacterId clears IDs that are no longer available', () => {
  const available = [{ id: 'c1' }, { id: 'c2' }];
  assert.equal(resolveAvailableCharacterId('c1', available), 'c1');
  assert.equal(resolveAvailableCharacterId('c-archived', available), '');
  assert.equal(resolveAvailableCharacterId('c1', []), '');
  assert.equal(resolveAvailableCharacterId('', available), '');
  assert.equal(resolveAvailableCharacterId('c1', undefined), 'c1');
});
