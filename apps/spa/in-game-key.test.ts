import assert from 'node:assert/strict';
import test from 'node:test';
import { isInGameKeyPress } from './in-game-key';

const press = (
  key: string,
  modifiers: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {},
) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers });

test('only the chosen key toggles in game', () => {
  assert.ok(isInGameKeyPress('escape', press('Escape')));
  assert.ok(isInGameKeyPress('tab', press('Tab')));
  assert.ok(!isInGameKeyPress('tab', press('Escape')));
  assert.ok(!isInGameKeyPress('escape', press('Tab')));
  for (const key of ['Escape', 'Tab']) assert.ok(!isInGameKeyPress('none', press(key)));
});

test('Shift+Tab still leaves the text box', () => {
  assert.ok(!isInGameKeyPress('tab', press('Tab', { shiftKey: true })));
});

test('typing the letter i is not the shortcut', () => {
  assert.ok(!isInGameKeyPress('mod-i', press('i')));
  assert.ok(isInGameKeyPress('mod-i', press('i', { ctrlKey: true })));
  assert.ok(isInGameKeyPress('mod-i', press('I', { metaKey: true })));
  assert.ok(!isInGameKeyPress('mod-i', press('I', { ctrlKey: true, shiftKey: true })));
});
