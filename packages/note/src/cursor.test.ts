import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseNoteCursor } from './cursor';

test('reads a cursor that went through JSON', () => {
  const cursor = { anchor: { client: 4294967295, clock: 12 }, head: 'End' };
  assert.deepEqual(parseNoteCursor(JSON.parse(JSON.stringify(cursor))), cursor);
});

test('ignores anything else', () => {
  const position = { client: 1, clock: 2 };
  for (const value of [
    null,
    'End',
    {},
    { anchor: position },
    { anchor: position, head: 'Start' },
    { anchor: position, head: { client: 1 } },
    { anchor: position, head: { client: '1', clock: 2 } },
    { anchor: position, head: { client: 1, clock: -1 } },
  ]) {
    assert.equal(parseNoteCursor(value), null);
  }
});
