import assert from 'node:assert/strict';
import test from 'node:test';
import { presetCommand, presetCommandName } from './command';

test('a preset is rolled with a dot, or with .r if its name looks like a command', () => {
  assert.deepEqual(presetCommand('sc', ['1', '1d6']), { name: '.sc', full: '.sc 1 1d6' });
  assert.deepEqual(presetCommand('stunt', []), { name: '.stunt', full: '.stunt' });
  assert.deepEqual(presetCommand('stunt', ['5']), { name: '.r stunt', full: '.r stunt 5' });
});

test('the name to type may depend on whether the preset takes arguments', () => {
  assert.equal(presetCommandName('stunt', []), '.stunt');
  assert.equal(presetCommandName('stunt', ['bonus']), '.r stunt');
});
