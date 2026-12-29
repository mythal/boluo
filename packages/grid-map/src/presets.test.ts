import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { PALETTE, SYMBOL_GROUPS, colorForDigit, isSymbol, symbolGroupsFor } from './presets';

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

test('typing the keys of any palette color picks it, whichever other pair was current', () => {
  for (const { color, keys } of PALETTE) {
    for (const { color: start, keys: startKeys } of PALETTE) {
      if (startKeys[0] === keys[0]) continue;
      let current: string = start;
      for (const digit of keys) current = colorForDigit(Number(digit), current) ?? current;
      assert.equal(current, color);
    }
  }
});

test('a number key returns to the first color of its pair on the third press', () => {
  const first = colorForDigit(4, '#123456')!;
  assert.equal(colorForDigit(4, colorForDigit(4, first)!), first);
});

test('number keys without a pair pick nothing', () => {
  assert.equal(colorForDigit(9, '#ffffff'), null);
  assert.equal(colorForDigit(0, '#ffffff'), null);
});
