import assert from 'node:assert/strict';
import test from 'node:test';
import { ChangeSet, applyCommand } from '../command';
import { type GridMap, type Point, createGridMap, getCell } from '../model';
import { type Stroke, startTrace, strokeCommand, traceStroke } from './stroke';

const text = (value: string) => ({ text: value, badge: '', fg: null, bg: null });

const withCells = (map: GridMap, cells: readonly [number, number, string][]): GridMap => {
  const changes = new ChangeSet(map);
  for (const [x, y, value] of cells) changes.set('terrain', x, y, text(value));
  return applyCommand(map, changes.toCommand('text')!);
};

const trace = (map: GridMap, stroke: Stroke, cells: readonly Point[]) =>
  traceStroke(map, startTrace(stroke, 'terrain'), cells);

const run = (map: GridMap, command: ReturnType<typeof strokeCommand>) =>
  command == null ? map : applyCommand(map, command);

test('a brush keeps what someone else changed in the same cell', () => {
  const map = createGridMap(1, 1);
  const painted = trace(
    map,
    { tool: 'brush', patch: { bg: '#f00' }, brushShape: 'grid', brushSize: 1 },
    [{ x: 0, y: 0 }],
  );
  const remote = withCells(map, [[0, 0, 'R']]);
  assert.deepEqual(getCell(run(remote, strokeCommand(remote, painted)), 'terrain', 0, 0), {
    ...text('R'),
    bg: '#f00',
  });
});

test('an eraser skips cells that changed after it passed', () => {
  const map = withCells(createGridMap(2, 1), [
    [0, 0, 'A'],
    [1, 0, 'B'],
  ]);
  const erased = trace(map, { tool: 'eraser', brushShape: 'grid', brushSize: 1 }, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ]);
  const remote = withCells(map, [[1, 0, 'R']]);
  const result = run(remote, strokeCommand(remote, erased));
  assert.equal(getCell(result, 'terrain', 0, 0), null);
  assert.equal(getCell(result, 'terrain', 1, 0)?.text, 'R');
});

test('cells and layers that no longer exist are dropped', () => {
  const map = createGridMap(2, 1);
  const placed = trace(map, { tool: 'text', text: 'L', badge: '', fg: '#000' }, [{ x: 1, y: 0 }]);
  assert.equal(strokeCommand(createGridMap(1, 1), placed), null);
  const withoutTerrain = { ...map, layers: map.layers.filter(({ id }) => id !== 'terrain') };
  assert.equal(strokeCommand(withoutTerrain, placed), null);
});
