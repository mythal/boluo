import assert from 'node:assert/strict';
import test from 'node:test';
import { ChangeSet, applyCommand } from '../command';
import { type GridMap, type Layer, createGridMap } from '../model';
import { previewLayers } from './content';
import { MAX_LAYER_LIFT, levelHeight, nextRaisedLevel, sharesFloor } from './layerLift';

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
  return (ax: number, ay: number, bx: number, by: number) =>
    sharesFloor(layer, grid, { x: ax, y: ay }, { x: bx, y: by });
};

test('neighbors that look alike float as one floor', () => {
  const shares = layerWith('square', 'normal', [
    [1, 1, '', '#475569'],
    [2, 1, '', '#475569'],
    [2, 2, '', '#475569'],
    [3, 2, '', '#fca5a5'],
  ]);
  assert.ok(shares(1, 1, 2, 1));
  assert.ok(shares(2, 1, 2, 2));
  assert.ok(!shares(3, 2, 2, 2));
  assert.ok(!shares(2, 1, 3, 1));
});

test('tokens side by side stay apart', () => {
  const shares = layerWith('square', 'normal', [
    [1, 1, '🐺', null],
    [2, 1, '🐺', null],
    [1, 2, '🧙', '#fca5a5'],
    [2, 2, '🧝', '#fca5a5'],
  ]);
  assert.ok(!shares(1, 1, 2, 1));
  assert.ok(!shares(1, 2, 2, 2));
});

test('the pieces of a wall make one floor', () => {
  const shares = layerWith('square', 'normal', [
    [1, 1, '┌', null],
    [2, 1, '─', null],
    [1, 2, '│', '#eadbbc'],
    [3, 1, '🚪', null],
  ]);
  assert.ok(shares(1, 1, 2, 1));
  assert.ok(shares(1, 1, 1, 2));
  assert.ok(!shares(3, 1, 2, 1));
});

test('a mask without a color is one floor', () => {
  const shares = layerWith('hex', 'mask', [
    [1, 1, '?', null],
    [2, 1, '?', null],
  ]);
  assert.ok(shares(1, 1, 2, 1));
});

test('many layers share the room above the map', () => {
  assert.equal(levelHeight(50, 1), 9);
  for (const count of [1, 4, 19]) {
    assert.ok(levelHeight(200, count) * count <= MAX_LAYER_LIFT);
  }
});

test('layers are set apart and brought back one level at a time', () => {
  const steps = (from: number, goal: number) => {
    const levels: number[] = [];
    for (let level = from; level !== goal;) levels.push((level = nextRaisedLevel(level, goal)));
    return levels;
  };
  assert.deepEqual(steps(0, 3), [1, 2, 3]);
  assert.deepEqual(steps(3, 0), [2, 1, 0]);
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
  ]);
  assert.ok(sharesFloor(layers[0]!, map.grid, { x: 1, y: 1 }, { x: 2, y: 1 }));
  assert.ok(!sharesFloor(previewed!, map.grid, { x: 1, y: 1 }, { x: 2, y: 1 }));
});
