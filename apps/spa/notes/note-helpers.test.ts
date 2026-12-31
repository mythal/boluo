import assert from 'node:assert/strict';
import test from 'node:test';
import { displayWidth } from './image-size';
import { describeShortcut } from './shortcut';

test('displayWidth limits the height unless a width was chosen', () => {
  assert.equal(displayWidth({ width: 400, height: 300 }, null), 400);
  assert.equal(displayWidth({ width: 1000, height: 800 }, null), 500);
  assert.equal(displayWidth({ width: 1000, height: 800 }, 800), 800);
});

test('describeShortcut spells the modifiers as people know them', () => {
  assert.equal(describeShortcut('Mod-Shift-z'), 'Ctrl + Shift + Z');
  assert.equal(describeShortcut('Mod-Alt-1'), 'Ctrl + Alt + 1');
});
