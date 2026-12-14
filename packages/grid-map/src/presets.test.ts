import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { SYMBOL_GROUPS, isSymbol, symbolGroupsFor } from './presets';

describe('symbol groups', () => {
  for (const group of SYMBOL_GROUPS) {
    test(`${group.id} lists each symbol once`, () => {
      const { symbols } = group;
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

test('line symbols are the last category for square text and are omitted for hex text', () => {
  assert.equal(symbolGroupsFor('square', 'text').at(-1)?.id, 'line');
  assert.ok(symbolGroupsFor('hex', 'text').every(({ id }) => id !== 'line'));
});

test('isSymbol recognizes preset non-emoji arrows for both text and badge, and lines for text only', () => {
  assert.equal(isSymbol('↑'), true);
  assert.equal(isSymbol('↑', 'badge'), true);
  assert.equal(isSymbol('─'), true);
  assert.equal(isSymbol('─', 'badge'), false);
  assert.equal(isSymbol('A'), false);
});
