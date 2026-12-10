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
  for (const grid of ['square', 'hex'] as const) {
    const ids = symbolGroupsFor(grid, 'badge').map(({ id }) => id);
    assert.deepEqual(ids.slice(0, 2), ['marker', 'effect']);
    assert.equal(ids.includes('line'), false);
  }
});

test('line symbols are offered for square text only', () => {
  assert.ok(symbolGroupsFor('square', 'text').some(({ id }) => id === 'line'));
  assert.ok(symbolGroupsFor('hex', 'text').every(({ id }) => id !== 'line'));
});
