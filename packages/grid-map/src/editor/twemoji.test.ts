import assert from 'node:assert/strict';
import test from 'node:test';
import { twemojiName } from './twemoji';

test('twemoji names', () => {
  assert.equal(twemojiName('🚪'), '1f6aa');
  assert.equal(twemojiName('⛰️'), '26f0');
  assert.equal(twemojiName('🧑‍🚒'), '1f9d1-200d-1f692');
  assert.equal(twemojiName('🏳️‍🌈'), '1f3f3-fe0f-200d-1f308');
});
