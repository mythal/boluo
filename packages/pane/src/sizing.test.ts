import assert from 'node:assert/strict';
import test from 'node:test';
import {
  distributeSizes,
  resizePair,
  measureLayoutSizes,
  columnWidthUnit,
  sizeToWeight,
  MIN_PANE_HEIGHT,
  SEPARATOR_SIZE,
} from './sizing';
import type { PaneColumn } from './workspace.types';
const column = (id: string, weights: number[]): PaneColumn => ({
  id,
  width: 1,
  collapsed: false,
  tiles: weights.map((weight, index) => ({ paneId: `${id}-${index}`, weight, collapsed: false })),
});

test('respects proportions until a pane reaches its minimum height', () => {
  assert.deepEqual(distributeSizes([1, 2, 1], 800, 160), [200, 400, 200]);
  assert.deepEqual(distributeSizes([0.01, 1, 3], 800, 160), [160, 160, 480]);
  assert.deepEqual(distributeSizes([1, 2, 10], 200, 160), [160, 160, 160]);
});

test('resizing only redistributes the neighboring panes and clamps both sides', () => {
  assert.deepEqual(resizePair([200, 300, 400], 0, 50, 160), [250, 250, 400]);
  assert.deepEqual(resizePair([200, 300, 400], 0, -500, 160), [160, 340, 400]);
  assert.deepEqual(resizePair([200, 300, 400], 1, 500, 160), [200, 540, 160]);
});

test('committed sizes reproduce the preview, including previously clamped panes', () => {
  const columns = [column('first', [0.01, 1, 3]), column('second', [1])];
  const initial = measureLayoutSizes(columns, 1200, 800);
  const widths = resizePair(initial.widths, 0, 100, 320);
  const heights = resizePair(initial.heights[0]!, 1, 100, MIN_PANE_HEIGHT);
  const changed = columns.map((column, index) => ({
    ...column,
    width: sizeToWeight(widths[index]!, columnWidthUnit(1200)),
    tiles: column.tiles.map((tile, i) => ({
      ...tile,
      weight: index === 0 ? sizeToWeight(heights[i]!, MIN_PANE_HEIGHT) : tile.weight,
    })),
  }));
  const committed = measureLayoutSizes(changed, 1200, 800);
  committed.widths.forEach((size, i) => assert.ok(Math.abs(size - widths[i]!) < 0.5));
  committed.heights[0]!.forEach((size, i) => assert.ok(Math.abs(size - heights[i]!) < 0.5));
});

test('a single column fits a narrow viewport and stacked panes can overflow vertically', () => {
  const result = measureLayoutSizes([column('first', [1, 1, 1])], 390, 300);
  assert.deepEqual(result.widths, [390]);
  assert.deepEqual(result.heights, [[160, 160, 160]]);
  assert.ok(result.heights[0]!.reduce((sum, size) => sum + size, 2 * SEPARATOR_SIZE) > 300);
});
