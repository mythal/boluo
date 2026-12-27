import assert from 'node:assert/strict';
import test from 'node:test';
import { createGridMap } from '../model';
import { protrudingCornerMarks, silhouetteCorners } from './cellCursor';
import { layoutFor } from './layout';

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

test('only the corners where a brush juts out are marked', () => {
  const view = { x: 0, y: 0, cellSize: 10 };
  const marks = (grid: 'square' | 'flat-hex', cells: { x: number; y: number }[], inset = 0) =>
    protrudingCornerMarks(layoutFor(createGridMap(5, 5, grid)), view, cells, inset);
  assert.equal(marks('square', [{ x: 1, y: 1 }]).length, 4);
  assert.equal(marks('flat-hex', [{ x: 1, y: 1 }]).length, 6);
  const block = [0, 1, 2].flatMap((x) => [0, 1, 2].map((y) => ({ x, y })));
  const tips = marks('square', block).map(([, corner]) => `${corner.x},${corner.y}`);
  assert.deepEqual(new Set(tips), new Set(['0,0', '30,0', '30,30', '0,30']));
  const [first] = marks('square', [{ x: 0, y: 0 }], 2);
  assert.deepEqual(first![1], { x: 2, y: 2 });
});
