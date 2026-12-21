import assert from 'node:assert/strict';
import test from 'node:test';
import { ChangeSet, applyCommand } from '../command';
import { type GridMap, type Layer, cellKey, createGridMap } from '../model';
import { previewLayers } from './content';
import { layoutFor } from './layout';
import { MAX_LAYER_LIFT, floorsOf, levelHeight, nextRaisedLevel } from './layerLift';

const layerWith = (
  grid: GridMap['grid'],
  kind: Layer['kind'],
  cells: readonly (readonly [x: number, y: number, text: string, bg: string | null])[],
) => {
  const map = createGridMap(8, 8, grid);
  const changes = new ChangeSet(map);
  for (const [x, y, text, bg] of cells) {
    changes.set('terrain', x, y, { text, bg, fg: null, badge: '' });
  }
  const layer = { ...applyCommand(map, changes.toCommand('paint')!).layers[0]!, kind };
  const floorOf = floorsOf(layer, layoutFor(map), grid);
  return (x: number, y: number) => floorOf.get(cellKey(x, y))!;
};

test('neighbors that look alike float as one floor', () => {
  const floor = layerWith('square', 'normal', [
    [1, 1, '', '#475569'],
    [2, 1, '', '#475569'],
    [2, 2, '', '#475569'],
    [3, 2, '', '#fca5a5'],
    [5, 5, '', '#475569'],
  ]);
  assert.equal(floor(1, 1), floor(2, 2));
  assert.equal(floor(1, 1).size, 3);
  assert.notEqual(floor(3, 2), floor(2, 2));
  assert.notEqual(floor(5, 5), floor(1, 1));
});

test('tokens side by side stay apart', () => {
  const floor = layerWith('square', 'normal', [
    [1, 1, '🐺', null],
    [2, 1, '🐺', null],
    [1, 2, '🧙', '#fca5a5'],
    [2, 2, '🧝', '#fca5a5'],
  ]);
  assert.notEqual(floor(1, 1), floor(2, 1));
  assert.notEqual(floor(1, 2), floor(2, 2));
});

test('the pieces of a wall make one floor', () => {
  const floor = layerWith('square', 'normal', [
    [1, 1, '┌', null],
    [2, 1, '─', null],
    [1, 2, '│', '#eadbbc'],
    [3, 1, '🚪', null],
  ]);
  assert.equal(floor(1, 1), floor(2, 1));
  assert.equal(floor(1, 1), floor(1, 2));
  assert.notEqual(floor(3, 1), floor(2, 1));
});

test('a mask without a color is one floor', () => {
  const floor = layerWith('hex', 'mask', [
    [1, 1, '?', null],
    [2, 1, '?', null],
  ]);
  assert.equal(floor(1, 1), floor(2, 1));
});

test('a floor is tied to the map at its outermost corners across the lift', () => {
  const floor = layerWith('square', 'normal', [
    [1, 1, '', '#475569'],
    [2, 1, '', '#475569'],
    [3, 1, '', '#475569'],
  ]);
  // Corners run clockwise from the top left. The lift points up and a little to the left.
  assert.deepEqual(floor(2, 1).outermost, [
    { cell: cellKey(1, 1), corner: 3 },
    { cell: cellKey(3, 1), corner: 1 },
  ]);
});

test('many layers share the room above the map', () => {
  assert.equal(levelHeight(50, 1), 9);
  for (const count of [1, 4, 19]) {
    assert.ok(levelHeight(200, count) * count <= MAX_LAYER_LIFT);
  }
});

test('upper layers rise and fall one level at a time', () => {
  const steps = (from: number | null, goal: number | null) => {
    const levels: (number | null)[] = [];
    for (let level = from; level !== goal;) levels.push((level = nextRaisedLevel(level, goal)));
    return levels;
  };
  assert.deepEqual(steps(null, 3), [1, 2, 3]);
  assert.deepEqual(steps(3, null), [2, 1, null]);
  // With no layer above, the lower layers are still set apart.
  assert.deepEqual(steps(null, 0), [0]);
  assert.deepEqual(steps(0, null), [null]);
  assert.deepEqual(steps(3, 1), [1]);
});

test('a preview of a move changes the floors', () => {
  const map = createGridMap(8, 8);
  const changes = new ChangeSet(map);
  for (const x of [1, 2, 3])
    changes.set('terrain', x, 1, { text: '', bg: '#475569', fg: null, badge: '' });
  const { layers } = applyCommand(map, changes.toCommand('paint')!);
  const [previewed] = previewLayers(layers, [
    { layer: 'terrain', x: 2, y: 1, before: null, after: null },
    {
      layer: 'terrain',
      x: 5,
      y: 5,
      before: null,
      after: { text: '', bg: null, fg: null, badge: '1' },
    },
  ]);
  const floorOf = floorsOf(previewed!, layoutFor(map), map.grid);
  assert.equal(floorOf.has(cellKey(2, 1)), false);
  assert.notEqual(floorOf.get(cellKey(1, 1)), floorOf.get(cellKey(3, 1)));
  assert.equal(floorOf.get(cellKey(5, 5))?.size, 1);
});
