import assert from 'node:assert/strict';
import test from 'node:test';
import { cellKey, createGridMap } from '../model';
import { layoutFor, selectionInView } from './layout';

const view = { x: 0, y: 0, cellSize: 20 };
const square = layoutFor(createGridMap(10, 10));

test('selection visibility includes a partial cell but excludes a touching edge', () => {
  const selection = new Set([cellKey(1, 1)]);
  const area = { x: 40, y: 20, width: 60, height: 60 };
  assert.equal(selectionInView(square, view, selection, area), false);
  assert.equal(selectionInView(square, { ...view, x: 1 }, selection, area), true);
});

test('an empty gap between selected cells does not keep an offscreen selection active', () => {
  const selection = new Set([cellKey(0, 1), cellKey(6, 1)]);
  assert.equal(
    selectionInView(square, view, selection, { x: 30, y: 10, width: 80, height: 80 }),
    false,
  );
});

test('a hexagon tip can be visible without its center or a corner of its bounding box', () => {
  const hex = layoutFor(createGridMap(10, 10, 'hex'));
  const selection = new Set([cellKey(0, 0)]);
  const area = { x: 0, y: 0, width: 2, height: 2 };
  assert.equal(selectionInView(hex, view, selection, area), false);
  assert.equal(selectionInView(hex, view, selection, { ...area, x: 9 }), true);
});
