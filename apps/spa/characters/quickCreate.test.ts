import assert from 'node:assert/strict';
import test from 'node:test';
import { makeCharacterKey } from './quickCreate';

test('makeCharacterKey normalizes unicode names and falls back to character', () => {
  assert.equal(makeCharacterKey('  Alice Smith! '), 'alice_smith');
  assert.equal(makeCharacterKey('爱丽丝'), '爱丽丝');
  assert.equal(makeCharacterKey('   ...  '), 'character');
});
