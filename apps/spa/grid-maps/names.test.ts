import assert from 'node:assert/strict';
import test from 'node:test';
import { unusedName } from './names';

test('a name nobody uses is kept', () => {
  assert.equal(unusedName('Lair', ['Crypt']), 'Lair');
});

test('a used name gets the first free number', () => {
  assert.equal(unusedName('Lair', ['Lair']), 'Lair (2)');
  assert.equal(unusedName('Lair', ['Lair', 'Lair (2)', 'Lair (3)']), 'Lair (4)');
});

test('a numbered name counts up from its own number', () => {
  assert.equal(unusedName('Lair (2)', ['Lair', 'Lair (2)']), 'Lair (3)');
});
