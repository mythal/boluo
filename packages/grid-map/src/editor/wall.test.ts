import assert from 'node:assert/strict';
import test from 'node:test';
import { boxGlyph } from '../boxDrawing';
import { decodeGridMap, encodeGridMap } from '../codec';
import { ChangeSet, applyCommand } from '../command';
import { type GridMap, type Point, createGridMap, getCell } from '../model';
import { createLayerCommand } from '../operations';
import type { Selection } from '../selection';
import {
  type WallPath,
  type WallStroke,
  extendHexWallPath,
  extendWallPath,
  wallCommand,
} from './wall';
import { layoutFor } from './layout';

const draw: WallStroke = { tool: 'wall', operation: 'draw', style: 'light', fg: '#345678' };
const remove: WallStroke = { ...draw, operation: 'remove' };
const points = (...pairs: readonly [number, number][]): Point[] =>
  pairs.map(([x, y]) => ({ x, y }));

const edit = (
  map: GridMap,
  stroke: WallStroke,
  path: WallPath['points'],
  selection: Selection = new Set(),
) => {
  const command = wallCommand(map, 'terrain', stroke, path, selection, true);
  return command == null ? map : applyCommand(map, command);
};
const row = (map: GridMap, y: number) =>
  Array.from({ length: map.width }, (_, x) => getCell(map, 'terrain', x, y)?.text || ' ').join('');

test('wall paths fill fast runs, ignore edge jitter, turn, and retrace the latest edges', () => {
  const map = { width: 6, height: 3 };
  const origin = { x: 0.5, y: 0.5 };
  const right = { x: 3.7, y: 1.03 };
  const jitter = { x: 3.7, y: 1.15 };
  const down = { x: 3.7, y: 2.5 };
  const start: WallPath = { points: points([0, 0]), axis: null };
  const straight = extendWallPath(map, start, origin, right, false);
  assert.deepEqual(straight.points, points([0, 0], [1, 0], [2, 0], [3, 0]));
  assert.equal(extendWallPath(map, straight, right, jitter, false), straight);
  assert.equal(extendWallPath(map, straight, jitter, down, true), straight);
  const turn = extendWallPath(map, straight, jitter, down, false);
  assert.deepEqual(turn.points, [...straight.points, ...points([3, 1], [3, 2])]);
  assert.deepEqual(
    extendWallPath(map, turn, down, { x: 3.7, y: 0.5 }, false).points,
    straight.points,
  );
  const overRuler = extendWallPath(map, turn, down, null, false);
  assert.deepEqual(extendWallPath(map, overRuler, down, { x: 2.5, y: 2.5 }, false).points, [
    ...turn.points,
    null,
    { x: 2, y: 2 },
  ]);
  const diagonal = extendWallPath(map, straight, right, { x: 5.5, y: 2.83 }, false);
  assert.deepEqual(diagonal.points, [...straight.points, ...points([4, 0], [5, 0])]);
});

test('a fast exit draws to the map edge, then breaks the path until reentry', () => {
  const map = createGridMap(8, 3);
  const start: WallPath = { points: points([0, 1], [1, 1]), axis: 'x' };
  const previous = { x: 1.5, y: 1.5 };
  const outside = { x: 30, y: 1.5 };
  const ended = extendWallPath(map, start, previous, outside, false);
  assert.deepEqual(ended.points, [...Array.from({ length: 8 }, (_, x) => ({ x, y: 1 })), null]);
  const drawn = edit(map, draw, ended.points);
  assert.equal(row(drawn, 1), '╶──────╴');
  assert.deepEqual(edit(drawn, remove, ended.points), map);
  const reentered = extendWallPath(map, ended, outside, { x: 7.5, y: 2.5 }, false);
  assert.deepEqual(reentered.points, [...ended.points, { x: 7, y: 2 }]);
  assert.equal(reentered.axis, null);

  const diagonalExit = extendWallPath(map, start, previous, { x: 6.5, y: -2.5 }, true);
  assert.deepEqual(diagonalExit.points, [...points([0, 1], [1, 1], [2, 1], [3, 1]), null]);
});

test('adjacent parallel walls stay separate until a stroke explicitly connects them', () => {
  const base = createGridMap(3, 3);
  const top = edit(base, draw, points([0, 0], [1, 0], [2, 0]));
  const parallel = edit(top, draw, points([0, 1], [1, 1], [2, 1]));
  assert.equal(row(parallel, 0), '╶─╴');
  assert.equal(row(parallel, 1), '╶─╴');
  const connected = edit(parallel, draw, points([1, 0], [1, 1], [1, 2]));
  assert.equal(row(connected, 0), '╶┬╴');
  assert.equal(row(connected, 1), '╶┼╴');
  assert.equal(row(connected, 2), ' ╵ ');
  assert.deepEqual(edit(connected, remove, points([1, 0], [1, 1], [1, 2])), parallel);
});

test('wall paths stop on protected text and selection gaps, then resume beyond them', () => {
  const base = createGridMap(8, 1);
  const changes = new ChangeSet(base);
  const marked = { text: '', badge: 'A', bg: '#123456', fg: null };
  changes.set('terrain', 0, 0, marked);
  changes.set('terrain', 2, 0, { ...marked, text: '🌲' });
  changes.set('object', 1, 0, { ...marked, text: '╳' });
  const map = applyCommand(base, changes.toCommand('text')!);
  const selection = new Set(['0,0', '1,0', '2,0', '3,0', '4,0', '6,0', '7,0']);
  const path = Array.from({ length: map.width }, (_, x) => ({ x, y: 0 }));
  const drawn = edit(map, draw, path, selection);
  assert.equal(row(drawn, 0), '╶╴🌲╶╴ ╶╴');
  assert.deepEqual(getCell(drawn, 'terrain', 0, 0), { ...marked, text: '╶', fg: draw.fg });
  assert.equal(getCell(drawn, 'object', 1, 0)?.text, '╳');
  assert.deepEqual(edit(drawn, remove, path, selection), map);
});

test('short double walls keep their style and direction after splitting and reloading', () => {
  const double: WallStroke = { ...draw, style: 'double' };
  const base = createGridMap(4, 1);
  const drawn = edit(base, double, points([0, 0], [1, 0], [2, 0], [3, 0]));
  const split = edit(drawn, remove, points([1, 0], [2, 0]));
  const reloaded = decodeGridMap(JSON.parse(JSON.stringify(encodeGridMap(split))));
  const short = edit(base, double, points([0, 0], [1, 0]));
  const glyphs = (map: GridMap, count: number) =>
    Array.from({ length: count }, (_, x) => boxGlyph(getCell(map, 'terrain', x, 0)?.text ?? ''));
  assert.deepEqual(
    glyphs(reloaded, 4),
    (['right', 'left', 'right', 'left'] as const).map((side) => ({
      kind: 'arms',
      weight: 'double',
      arms: [side],
    })),
  );
  assert.deepEqual(glyphs(short, 2), glyphs(reloaded, 4).slice(0, 2));
  assert.deepEqual(edit(reloaded, draw, points([1, 0], [2, 0])), drawn);
});

test('adding a rounded corner and extending a manually placed wall preserve existing colors', () => {
  const map = createGridMap(3, 2);
  const changes = new ChangeSet(map);
  changes.set('terrain', 0, 0, { text: '╻', fg: '#ff00ff', bg: null, badge: '' });
  const remote = applyCommand(map, changes.toCommand('text')!);
  const drawn = edit(remote, { ...draw, style: 'rounded' }, points([0, 0], [1, 0], [1, 1]));
  assert.equal(row(drawn, 0), '┏╮ ');
  assert.equal(getCell(drawn, 'terrain', 0, 0)?.fg, '#ff00ff');
  assert.equal(row(drawn, 1), ' ╵ ');
});

test('isolated clicks and stale layers produce no wall command', () => {
  const base = createGridMap(2, 2);
  assert.equal(wallCommand(base, 'terrain', draw, points([0, 0]), new Set(), true), null);
  const withoutTerrain = { ...base, layers: base.layers.filter(({ id }) => id !== 'terrain') };
  const path = points([0, 0], [1, 0]);
  assert.equal(wallCommand(withoutTerrain, 'terrain', draw, path, new Set(), true), null);
});

test('hex walls draw, remove, and round-trip through storage encoding', () => {
  const base = createGridMap(4, 4, 'hex');
  const drawn = edit(base, { ...draw, style: 'double' }, points([0, 0], [1, 0], [1, 1]));
  assert.equal(getCell(drawn, 'terrain', 0, 0)?.text, '═E');
  assert.equal(getCell(drawn, 'terrain', 1, 0)?.text, '═SE,W');
  assert.equal(getCell(drawn, 'terrain', 1, 1)?.text, '═NW');

  const reloaded = decodeGridMap(encodeGridMap(drawn));
  assert.deepEqual(reloaded, drawn);

  const trimmed = edit(reloaded, remove, points([1, 0], [1, 1]));
  assert.equal(getCell(trimmed, 'terrain', 1, 0)?.text, '═W');
  assert.equal(getCell(trimmed, 'terrain', 1, 1), null);
});

test('hex walls do not overwrite cells with non-wall text', () => {
  const base = createGridMap(4, 2, 'hex');
  const changes = new ChangeSet(base);
  changes.set('terrain', 1, 0, { text: '🚪', fg: null, bg: null, badge: '' });
  const withDoor = applyCommand(base, changes.toCommand('text')!);
  const drawn = edit(withDoor, draw, points([0, 0], [1, 0], [2, 0]));
  assert.equal(getCell(drawn, 'terrain', 0, 0), null);
  assert.equal(getCell(drawn, 'terrain', 1, 0)?.text, '🚪');
  assert.equal(getCell(drawn, 'terrain', 2, 0), null);
});

test('flat-hex walls use flat-top compass directions', () => {
  const base = createGridMap(4, 4, 'flat-hex');
  const drawn = edit(base, draw, points([0, 0], [0, 1], [1, 1]));
  assert.equal(getCell(drawn, 'terrain', 0, 0)?.text, '─S');
  assert.equal(getCell(drawn, 'terrain', 0, 1)?.text, '─N,SE');
  assert.equal(getCell(drawn, 'terrain', 1, 1)?.text, '─NW');
});

test('extendHexWallPath interpolates drags, backtracks, and locks to hex axes with shift', () => {
  const map = createGridMap(6, 6, 'hex');
  const layout = layoutFor(map);
  const view = { x: 0, y: 0, cellSize: 40 };
  const center = (x: number, y: number) => layout.center(view, { x, y });

  const start: WallPath = { points: [{ x: 1, y: 1 }], axis: null, hexAxis: null };
  const moved = extendHexWallPath(map, layout, view, start, center(3, 1), false);
  assert.deepEqual(moved.points, [
    { x: 1, y: 1 },
    { x: 2, y: 1 },
    { x: 3, y: 1 },
  ]);

  // Backtrack one cell.
  const back = extendHexWallPath(map, layout, view, moved, center(2, 1), false);
  assert.deepEqual(back.points, [
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ]);

  // Shift keeps the path locked on the horizontal axis even when the pointer drifts south.
  const locked = extendHexWallPath(map, layout, view, back, center(3, 3), true);
  assert.ok(locked.points.every((point) => point != null && point.y === 1));

  // Dragging directly outside the map still traverses up to the boundary before breaking.
  const exited = extendHexWallPath(map, layout, view, start, center(7, 1), false);
  assert.deepEqual(exited.points, [
    { x: 1, y: 1 },
    { x: 2, y: 1 },
    { x: 3, y: 1 },
    { x: 4, y: 1 },
    { x: 5, y: 1 },
    null,
  ]);

  // Shift projection outside the map still steps through the remaining in-bounds cells.
  const shiftStart: WallPath = {
    points: [
      { x: 0, y: 3 },
      { x: 1, y: 4 },
    ],
    axis: null,
    hexAxis: 1,
  };
  const shiftClamped = extendHexWallPath(map, layout, view, shiftStart, center(5, 4), true);
  assert.deepEqual(shiftClamped.points, [
    { x: 0, y: 3 },
    { x: 1, y: 4 },
    { x: 1, y: 5 },
  ]);
});

test('player-view wall strokes skip cells hidden under a mask layer', () => {
  let map = createGridMap(4, 1);
  const mask = createLayerCommand(map, {
    kind: 'mask',
    name: { kind: 'custom', text: 'Fog' },
    fillMask: false,
  })!;
  map = applyCommand(map, mask.command);
  const fog = new ChangeSet(map);
  fog.set(mask.layerId, 2, 0, { text: '', badge: '', fg: null, bg: '#334155' });
  map = applyCommand(map, fog.toCommand('paint')!);

  const path = points([0, 0], [1, 0], [2, 0], [3, 0]);
  const playerCommand = wallCommand(map, 'terrain', draw, path, new Set(), false)!;
  const playerMap = applyCommand(map, playerCommand);
  assert.equal(row(playerMap, 0), '╶╴  ');

  const gmCommand = wallCommand(map, 'terrain', draw, path, new Set(), true)!;
  const gmMap = applyCommand(map, gmCommand);
  assert.equal(row(gmMap, 0), '╶──╴');
});
