import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { SYMBOL_GROUPS, symbolGroupsFor } from './presets';

describe('symbol groups', () => {
  for (const group of SYMBOL_GROUPS) {
    test(`${group.id} lists each symbol once`, () => {
      const symbols = [...group.symbols, ...group.more];
      assert.equal(new Set(symbols).size, symbols.length);
    });
  }
});

test('badges offer markers and effects first, and no lines', () => {
  const ids = (grid: 'square' | 'hex', target: 'text' | 'badge') =>
    symbolGroupsFor(grid, target).map(({ id }) => id);
  assert.deepEqual(ids('square', 'badge'), ['marker', 'effect', 'terrain', 'object', 'creature']);
  assert.deepEqual(ids('hex', 'badge'), ids('square', 'badge'));
  assert.deepEqual(
    ids('square', 'text'),
    SYMBOL_GROUPS.map(({ id }) => id),
  );
  assert.deepEqual(ids('hex', 'text'), ['terrain', 'object', 'effect', 'creature', 'marker']);
});
