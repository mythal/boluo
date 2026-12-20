import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CAMERA_OFFSET } from './projection';
import { MIN_POLAR } from './standing';
import { snapView } from './viewSnap';

const DEGREE = Math.PI / 180;

test('a view close to a grid side squares up without unwinding full turns', () => {
  const azimuth = (grid: 'square' | 'hex', degrees: number) =>
    Math.round(snapView(grid, { azimuth: degrees * DEGREE, polar: 1 }).azimuth / DEGREE);
  assert.equal(azimuth('square', 5), 0);
  assert.equal(azimuth('square', 86), 90);
  assert.equal(azimuth('square', -364), -360);
  assert.equal(azimuth('hex', 57), 60);
  assert.equal(azimuth('square', 57), 57);
  assert.equal(azimuth('square', 12), 12);
});

test('a view almost at the top goes all the way up', () => {
  const polar = (value: number) => snapView('square', { azimuth: 0.5, polar: value }).polar;
  assert.equal(polar(MIN_POLAR + 0.1), MIN_POLAR);
  assert.equal(polar(0.5), 0.5);
});

test('the default view is left alone', () => {
  const view = {
    azimuth: Math.atan2(DEFAULT_CAMERA_OFFSET.x, DEFAULT_CAMERA_OFFSET.z),
    polar: 0.8,
  };
  assert.deepEqual(snapView('square', view), view);
});
