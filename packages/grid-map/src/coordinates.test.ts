import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { columnLabel, formatCoordinate, rowLabel } from './coordinates';

describe('coordinates', () => {
  test('columnLabel uses Excel bijective base-26 lettering', () => {
    assert.equal(columnLabel(0), 'A');
    assert.equal(columnLabel(25), 'Z');
    assert.equal(columnLabel(26), 'AA');
    assert.equal(columnLabel(27), 'AB');
    assert.equal(columnLabel(51), 'AZ');
    assert.equal(columnLabel(52), 'BA');
    assert.equal(columnLabel(99), 'CV');
    assert.equal(columnLabel(701), 'ZZ');
    assert.equal(columnLabel(702), 'AAA');
  });

  test('rowLabel is 1-based', () => {
    assert.equal(rowLabel(0), '1');
    assert.equal(rowLabel(99), '100');
  });

  test('formatCoordinate handles square and doubled-column hex grids', () => {
    assert.equal(formatCoordinate('square', { x: 0, y: 0 }), 'A1');
    assert.equal(formatCoordinate('square', { x: 13, y: 6 }), 'N7');
    assert.equal(formatCoordinate('square', { x: 99, y: 99 }), 'CV100');
    assert.equal(formatCoordinate('hex', { x: 0, y: 0 }), 'A1');
    assert.equal(formatCoordinate('hex', { x: 1, y: 0 }), 'C1');
    assert.equal(formatCoordinate('hex', { x: 0, y: 1 }), 'B2');
    assert.equal(formatCoordinate('hex', { x: 1, y: 1 }), 'D2');
    assert.equal(formatCoordinate('hex', { x: 99, y: 1 }), 'GR2');
  });

  test('formatCoordinate uses doubled rows on flat-hex grids', () => {
    assert.equal(formatCoordinate('flat-hex', { x: 0, y: 0 }), 'A1');
    assert.equal(formatCoordinate('flat-hex', { x: 0, y: 1 }), 'A3');
    assert.equal(formatCoordinate('flat-hex', { x: 1, y: 0 }), 'B2');
    assert.equal(formatCoordinate('flat-hex', { x: 1, y: 1 }), 'B4');
    assert.equal(formatCoordinate('flat-hex', { x: 1, y: 99 }), 'B200');
  });

  test('rejects negative or non-integer indices', () => {
    assert.throws(() => columnLabel(-1), RangeError);
    assert.throws(() => columnLabel(1.5), RangeError);
    assert.throws(() => rowLabel(-1), RangeError);
    assert.throws(() => rowLabel(Number.NaN), RangeError);
  });
});
