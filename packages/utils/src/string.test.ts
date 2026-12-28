import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeRegExp } from './string';

test('escaped text matches itself, with or without the `u` flag', () => {
  for (const text of ['SAN-上限', '1+1=2?', '$[HP]', 'a.b*c^d|e', '(x) {y} \\d', "'/#&,"]) {
    for (const flags of ['', 'u']) {
      assert.equal(new RegExp(`^${escapeRegExp(text)}$`, flags).test(text), true, text);
    }
  }
  assert.equal(new RegExp(escapeRegExp('a.b')).test('axb'), false);
});
