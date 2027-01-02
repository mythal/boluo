import assert from 'node:assert/strict';
import test from 'node:test';
import { indentShortcutDelta } from './indentShortcut';

test('the indent shortcut follows the key labels of a Japanese keyboard', () => {
  assert.equal(indentShortcutDelta({ key: '[', code: 'BracketRight' }), -1);
  assert.equal(indentShortcutDelta({ key: ']', code: 'Backslash' }), 1);
});

test('the indent shortcut uses the key position in layouts without bracket keys', () => {
  assert.equal(indentShortcutDelta({ key: 'х', code: 'BracketLeft' }), -1);
  assert.equal(indentShortcutDelta({ key: 'ъ', code: 'BracketRight' }), 1);
  assert.equal(indentShortcutDelta({ key: 'p', code: 'KeyP' }), null);
});
