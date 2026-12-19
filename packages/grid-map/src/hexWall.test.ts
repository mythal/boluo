import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  type HexEdge,
  hexDirection,
  hexWallCharacter,
  hexWallGlyph,
  isHexWallText,
  oppositeHexEdge,
} from './hexWall';
import { normalizeText } from './text';

describe('hexWall', () => {
  test('encodes and parses pointy-top hex walls in canonical clockwise order', () => {
    const token = hexWallCharacter('hex', 'light', [3, 0, 5]);
    assert.equal(token, '─E,W,NE');
    assert.deepEqual(hexWallGlyph('hex', token), { style: 'light', edges: [0, 3, 5] });
    assert.deepEqual(hexWallGlyph('hex', '─W,E'), { style: 'light', edges: [0, 3] });
    assert.equal(hexWallCharacter('hex', 'double', [1, 4]), '═SE,NW');
    assert.equal(hexWallCharacter('hex', 'heavy', [2]), '━SW');
    assert.equal(hexWallCharacter('hex', 'rounded', [0, 2]), '╭E,SW');
    assert.equal(hexWallCharacter('hex', 'light', []), '');
  });

  test('encodes and parses flat-top hex walls in canonical clockwise order', () => {
    const token = hexWallCharacter('flat-hex', 'heavy', [0, 3, 2]);
    assert.equal(token, '━N,NE,S');
    assert.deepEqual(hexWallGlyph('flat-hex', token), { style: 'heavy', edges: [3, 2, 0] });
  });

  test('rejects invalid directions, duplicates, and mismatched grid kinds', () => {
    assert.equal(hexWallGlyph('square', '─E,W'), null);
    assert.equal(hexWallGlyph('hex', '─N,S'), null);
    assert.equal(hexWallGlyph('flat-hex', '─E,W'), null);
    assert.equal(hexWallGlyph('hex', '─E,E'), null);
    assert.equal(hexWallGlyph('hex', '─'), null);
    assert.equal(hexWallGlyph('hex', 'E,W'), null);
    assert.equal(isHexWallText('─N,E'), false);
    assert.equal(isHexWallText('─E,SE,SW,W,NW,NE'), true);
    assert.equal(isHexWallText('═N,NE,SE,S,SW,NW'), true);
  });

  test('normalizeText preserves full hex-wall tokens while capping long normal text', () => {
    const full = '─E,SE,SW,W,NW,NE';
    assert.equal(normalizeText(`  ${full}  `), full);
    assert.equal(normalizeText('  abcdef  '), 'abcdef');
    assert.equal(normalizeText('a'.repeat(250)).length, 200);
  });

  test('hexDirection matches adjacent cells and oppositeHexEdge pairs opposite sides', () => {
    for (const grid of ['hex', 'flat-hex'] as const) {
      const origin = { x: 2, y: 2 };
      const sample = grid === 'hex' ? { x: 3, y: 2 } : { x: 2, y: 3 };
      const forward = hexDirection(grid, origin, sample);
      assert.equal(forward, 0);
      assert.equal(hexDirection(grid, sample, origin), oppositeHexEdge(forward as HexEdge));
      assert.equal(hexDirection(grid, origin, { x: 5, y: 5 }), null);
    }
  });
});
