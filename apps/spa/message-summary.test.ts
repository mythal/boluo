import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from '@boluo/interpreter';
import { messageSummary } from './message-summary';
import { intl } from './test-helpers/intl';

const text = 'The key is under the mat.';
const message = { text, entities: parse(text).entities };

test('a summary shows the text of a message, but never that of a whisper', () => {
  assert.equal(messageSummary(intl, { ...message, whisperToUsers: null }), text);
  assert.equal(messageSummary(intl, { ...message, whisperToUsers: [] }), '[Whisper]');
  assert.equal(messageSummary(intl, { ...message, whisperToUsers: ['user'] }), '[Whisper]');
});
