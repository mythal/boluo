import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { gridMapLaser } from './laser';

describe('gridMapLaser awareness parser', () => {
  test('normalizes valid states and strips unknown fields', () => {
    assert.deepEqual(gridMapLaser.parse({ id: 1, pt: [100, 200, 15, -10], extra: 'ignored' }), {
      id: 1,
      pt: [100, 200, 15, -10],
    });
    assert.deepEqual(gridMapLaser.parse({ id: 2, pt: [50, 75], done: true }), {
      id: 2,
      pt: [50, 75],
      done: true,
    });
    assert.deepEqual(gridMapLaser.parse({ id: 3, pt: [50, 75], done: false }), {
      id: 3,
      pt: [50, 75],
    });
  });

  test('returns null for invalid payloads', () => {
    assert.equal(gridMapLaser.parse({ id: 1, pt: [10] }), null);
  });
});
