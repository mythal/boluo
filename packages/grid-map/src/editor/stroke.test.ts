import assert from 'node:assert/strict';
import test from 'node:test';
import { ChangeSet, applyChanges, applyCommand } from '../command';
import { type GridMap, type Point, createGridMap, getCell } from '../model';
import { updateLayerCommand } from '../operations';
import {
  type CellStroke,
  hasUntouchedContent,
  hoverChanges,
  partitionStrokeCells,
  startTrace,
  strokeCommand,
  traceStroke,
} from './stroke';

const previewStroke = (...args: Parameters<typeof hoverChanges>) =>
  applyChanges(args[0], hoverChanges(...args));

const text = (value: string) => ({ text: value, badge: '', fg: null, bg: null });

const withCells = (map: GridMap, cells: readonly [number, number, string][]): GridMap => {
  const changes = new ChangeSet(map);
  for (const [x, y, value] of cells) changes.set('terrain', x, y, text(value));
  return applyCommand(map, changes.toCommand('text')!);
};

const trace = (map: GridMap, stroke: CellStroke, cells: readonly Point[]) =>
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
  assert.deepEqual(getCell(run(remote, strokeCommand(remote, painted, true)), 'terrain', 0, 0), {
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
  const result = run(remote, strokeCommand(remote, erased, true));
  assert.equal(getCell(result, 'terrain', 0, 0), null);
  assert.equal(getCell(result, 'terrain', 1, 0)?.text, 'R');
});

test('cells and layers that no longer exist are dropped', () => {
  const map = createGridMap(2, 1);
  const placed = trace(map, { tool: 'text', text: 'L', badge: '', fg: '#000' }, [{ x: 1, y: 0 }]);
  assert.equal(strokeCommand(createGridMap(1, 1), placed, true), null);
  const withoutTerrain = { ...map, layers: map.layers.filter(({ id }) => id !== 'terrain') };
  assert.equal(strokeCommand(withoutTerrain, placed, true), null);
});

test('background hover blends with the visible lower layer without painting it', () => {
  const map = createGridMap(2, 1);
  const changes = new ChangeSet(map);
  changes.set('terrain', 0, 0, { ...text('A'), bg: '#0000ff' });
  const base = applyCommand(map, changes.toCommand('paint')!);
  const preview = previewStroke(
    base,
    base.layers,
    { tool: 'brush', brushShape: 'grid', brushSize: 2, patch: { bg: '#ff0000' } },
    'object',
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ],
    true,
  );
  assert.equal(getCell(preview, 'object', 0, 0)?.bg, '#800080');
  assert.equal(getCell(preview, 'object', 1, 0)?.bg, '#FF8080');
  assert.equal(getCell(base, 'object', 0, 0), null);
  assert.equal(getCell(preview, 'terrain', 0, 0)?.text, 'A');
});

test('text color preview only changes selected colorable text on the working layer', () => {
  const base = withCells(createGridMap(4, 1), [
    [0, 0, 'A'],
    [1, 0, '😀'],
    [3, 0, 'B'],
  ]);
  const stroke: CellStroke = {
    tool: 'brush',
    brushShape: 'grid',
    brushSize: 4,
    patch: { fg: '#ff0000' },
  };
  const cells = [0, 1, 2, 3].map((x) => ({ x, y: 0 }));
  const { allowed, blocked } = partitionStrokeCells(
    stroke,
    base.layers[0]!,
    new Set(['0,0', '1,0', '2,0']),
    cells,
    base.grid,
    base.layers,
    true,
  );
  assert.deepEqual(blocked, cells.slice(1));
  const preview = previewStroke(base, base.layers, stroke, 'terrain', allowed, true);
  assert.deepEqual(getCell(preview, 'terrain', 0, 0), { ...text('A'), fg: '#ff0000' });
  assert.equal(getCell(base, 'terrain', 0, 0)?.fg, null);
});

test('hovering a badge preserves existing text, and hovering an emoji replaces it', () => {
  const base = withCells(createGridMap(1, 1), [[0, 0, 'A']]);
  const preview = (value: string) =>
    getCell(
      previewStroke(
        base,
        base.layers,
        { tool: 'text', text: value, badge: '2', fg: '#ff0000' },
        'terrain',
        [{ x: 0, y: 0 }],
        true,
      ),
      'terrain',
      0,
      0,
    );
  assert.deepEqual(preview(''), { ...text('A'), badge: '2' });
  assert.deepEqual(preview('😀'), { ...text('😀'), badge: '2' });
});

test('a player stroke is rejected if its target layer turns into a draft mid-gesture', () => {
  const base = createGridMap(2, 2);
  const stroke: CellStroke = {
    tool: 'brush',
    brushShape: 'grid',
    brushSize: 1,
    patch: { bg: '#22c55e' },
  };
  const inProgress = trace(base, stroke, [{ x: 0, y: 0 }]);
  const turnedDraft = applyCommand(base, updateLayerCommand(base, 'terrain', { kind: 'draft' })!);

  assert.equal(strokeCommand(turnedDraft, inProgress, false), null);
  assert.ok(strokeCommand(turnedDraft, inProgress, true));
});

test('a pure facing text stroke patches existing tokens, places on empty cells, and blocks walls', () => {
  const base = createGridMap(3, 1, 'square');
  const setup = new ChangeSet(base);
  setup.set('creature', 0, 0, { text: '🧙 首领\nHP 28', badge: '1', fg: null, bg: null });
  setup.set('creature', 1, 0, { text: '┌', badge: '', fg: null, bg: null });
  const map = applyCommand(base, setup.toCommand('text')!);

  const stroke: CellStroke = { tool: 'text', text: '[↗]', badge: '', fg: '#b91c1c' };
  const cells = [0, 1, 2].map((x) => ({ x, y: 0 }));
  const { allowed, blocked } = partitionStrokeCells(
    stroke,
    map.layers[2]!,
    new Set(),
    cells,
    map.grid,
    map.layers,
    true,
  );
  assert.deepEqual(blocked, [{ x: 1, y: 0 }]);
  assert.deepEqual(allowed, [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
  ]);

  const applied = run(
    map,
    strokeCommand(map, traceStroke(map, startTrace(stroke, 'creature'), allowed), true),
  );
  assert.deepEqual(getCell(applied, 'creature', 0, 0), {
    text: '🧙 首领 [↗]\nHP 28',
    badge: '1',
    fg: '#b91c1c',
    bg: null,
  });
  assert.equal(getCell(applied, 'creature', 1, 0)?.text, '┌');
  assert.deepEqual(getCell(applied, 'creature', 2, 0), {
    text: '[↗]',
    badge: '',
    fg: '#b91c1c',
    bg: null,
  });
});

test('an eraser that comes back to a cell it erased has nothing left to erase there', () => {
  const map = withCells(createGridMap(3, 1), [
    [0, 0, 'A'],
    [1, 0, 'B'],
  ]);
  const eraser = { tool: 'eraser', brushShape: 'grid', brushSize: 1 } as const;
  const [a, b, empty] = [0, 1, 2].map((x) => ({ x, y: 0 })) as [Point, Point, Point];
  const erased = trace(map, eraser, [a]);
  assert.ok(hasUntouchedContent(map, trace(map, eraser, []), [a]));
  assert.ok(!hasUntouchedContent(map, erased, [a]));
  assert.ok(!hasUntouchedContent(map, erased, [a, empty]));
  assert.ok(hasUntouchedContent(map, erased, [a, b]));
});
