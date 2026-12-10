import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolvePostDefaultComposeAction,
  shouldAutoSetCreatedCharacterAsDefault,
} from './channelDefaultCharacter';

test('shouldAutoSetCreatedCharacterAsDefault sets default when channel has no default yet', () => {
  assert.equal(
    shouldAutoSetCreatedCharacterAsDefault({ characterId: null, characterName: '' }, 'Alice'),
    true,
  );
  assert.equal(
    shouldAutoSetCreatedCharacterAsDefault(
      { characterId: 'char-1', characterName: 'Bob' },
      'Alice',
    ),
    false,
  );
});

test('shouldAutoSetCreatedCharacterAsDefault upgrades matching temporary default only', () => {
  const memberWithTempDefault = { characterId: null, characterName: 'Narrator' };
  assert.equal(shouldAutoSetCreatedCharacterAsDefault(memberWithTempDefault, 'Narrator'), true);
  assert.equal(shouldAutoSetCreatedCharacterAsDefault(memberWithTempDefault, 'Guard'), false);
});

test('resolvePostDefaultComposeAction sets explicit default target while editing a message', () => {
  assert.equal(
    resolvePostDefaultComposeAction({ hasAsTarget: false, isEditing: true, inGame: true }),
    'USE_DEFAULT_CHARACTER',
  );
  assert.equal(
    resolvePostDefaultComposeAction({ hasAsTarget: true, isEditing: false, inGame: true }),
    'USE_DEFAULT_CHARACTER',
  );
  assert.equal(
    resolvePostDefaultComposeAction({ hasAsTarget: false, isEditing: false, inGame: false }),
    'SET_IN_GAME',
  );
  assert.equal(
    resolvePostDefaultComposeAction({ hasAsTarget: false, isEditing: false, inGame: true }),
    'NONE',
  );
});
