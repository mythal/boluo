import assert from 'node:assert/strict';
import test from 'node:test';
import { silhouetteCorners } from './cellCursor';

test('leaders start at the outermost corners across their direction', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  const corners = silhouetteCorners(square, { x: 5, y: 10 })!;
  assert.deepEqual(new Set(corners), new Set([square[1], square[3]]));
  assert.equal(silhouetteCorners([], { x: 0, y: 1 }), null);
});
