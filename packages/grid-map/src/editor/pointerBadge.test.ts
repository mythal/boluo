import assert from 'node:assert/strict';
import test from 'node:test';
import { pointerBadgePosition } from './pointerBadge';

const badge = { width: 50, height: 20 };
const viewport = { width: 400, height: 300 };

test('the badge sits below and to the right of the mouse', () => {
  const { x, y } = pointerBadgePosition({ x: 100, y: 100 }, badge, viewport, false);
  assert.ok(x > 100 && y > 100);
});

test('the badge flips to stay inside the viewport', () => {
  const { x, y } = pointerBadgePosition({ x: 390, y: 290 }, badge, viewport, false);
  assert.ok(x + badge.width < 390 && y + badge.height < 290);
});

test('the badge sits above a finger, or below it at the top edge', () => {
  assert.ok(pointerBadgePosition({ x: 100, y: 100 }, badge, viewport, true).y + badge.height < 100);
  assert.ok(pointerBadgePosition({ x: 100, y: 10 }, badge, viewport, true).y > 10);
});

test('the badge above a finger stays inside the left and right edges', () => {
  assert.equal(pointerBadgePosition({ x: 5, y: 100 }, badge, viewport, true).x, 0);
  assert.equal(
    pointerBadgePosition({ x: 395, y: 100 }, badge, viewport, true).x + badge.width,
    viewport.width,
  );
});
