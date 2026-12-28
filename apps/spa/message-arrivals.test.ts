import assert from 'node:assert/strict';
import test from 'node:test';
import { from } from 'list';
import { findArrivals } from './message-arrivals';

const at = (second: number) => ({ created: new Date(second * 1000).toISOString() });
const seconds = (messages: { created: string }[]) =>
  messages.map(({ created }) => Date.parse(created) / 1000);

test('the first message of an empty channel is new', () => {
  const { latestCreatedAt, arrived } = findArrivals(from([]), 1000);
  assert.deepEqual(arrived, []);
  assert.deepEqual(seconds(findArrivals(from([at(2)]), latestCreatedAt).arrived), [2]);
});

test('new messages are found once, in chat order, even at the position of an old preview', () => {
  const messages = from([at(1), at(5), at(2), at(4)]);
  const { latestCreatedAt, arrived } = findArrivals(messages, 2000);
  assert.deepEqual(seconds(arrived), [5, 4]);
  assert.deepEqual(findArrivals(messages, latestCreatedAt).arrived, []);
});

test('older history that loads later is not new', () => {
  assert.deepEqual(findArrivals(from([at(1), at(2), at(3)]), 3000).arrived, []);
});
