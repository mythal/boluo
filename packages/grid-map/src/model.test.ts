import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet, applyCommand, invertCommand } from './command';
import { distance, line, neighbors, translate } from './geometry';
import { execute, redo, undo, emptyHistory } from './history';
import { type Cell, LAYERS, createGridMap, getCell, getVisibleCell } from './model';
import {
  brushFootprint,
  clearSelection,
  duplicateSelection,
  fillSelection,
  moveSelection,
  patchCell,
} from './operations';
import {
  combineSelection,
  rectSelection,
  selectSimilar,
  selectionBounds,
  selectionModeFromModifiers,
} from './selection';
import { autoIncrement, graphemes, isSingleEmoji, normalizeCellText, twemojiName } from './text';

const tree: Cell = { text: '🌲', fg: null, bg: null };
const grass: Cell = { text: '', fg: null, bg: '#86efac' };
const door: Cell = { text: '🚪', fg: null, bg: '#78350f' };

const mapWith = (cells: [number, number, Cell][]) => {
  const changes = new ChangeSet(createGridMap(5, 5));
  for (const [x, y, cell] of cells) changes.set('terrain', x, y, cell);
  return applyCommand(createGridMap(5, 5), changes.toCommand('paint')!);
};

describe('model', () => {
  test('rejects invalid sizes', () => {
    assert.throws(() => createGridMap(0, 5));
    assert.throws(() => createGridMap(101, 5));
    assert.throws(() => createGridMap(2.5, 5));
  });

  test('upper layers cover text and background independently', () => {
    const changes = new ChangeSet(createGridMap(3, 3));
    changes.set('terrain', 1, 1, grass);
    changes.set('creature', 1, 1, { text: '🧙', fg: null, bg: null });
    const map = applyCommand(createGridMap(3, 3), changes.toCommand('paint')!);
    assert.deepEqual(getVisibleCell(map, 1, 1), { text: '🧙', fg: null, bg: '#86efac' });
    assert.equal(getVisibleCell(map, 0, 0), null);
  });
});

describe('commands', () => {
  test('apply and invert are inverse', () => {
    const base = mapWith([[0, 0, tree]]);
    const changes = new ChangeSet(base);
    changes.set('terrain', 0, 0, door);
    changes.set('terrain', 1, 0, grass);
    const command = changes.toCommand('paint')!;
    const applied = applyCommand(base, command);
    assert.deepEqual(getCell(applied, 'terrain', 0, 0), door);
    assert.deepEqual(applyCommand(applied, invertCommand(command)), base);
  });

  test('change set merges writes to the same cell and drops no-ops', () => {
    const base = mapWith([[0, 0, tree]]);
    const changes = new ChangeSet(base);
    changes.set('terrain', 0, 0, door);
    changes.set('terrain', 0, 0, grass);
    changes.set('terrain', 1, 1, grass);
    changes.set('terrain', 1, 1, null);
    assert.deepEqual(changes.changes(), [
      { layer: 'terrain', x: 0, y: 0, before: tree, after: grass },
    ]);
  });

  test('empty cells are stored as nothing', () => {
    const changes = new ChangeSet(createGridMap(2, 2));
    changes.set('terrain', 0, 0, { text: '', fg: null, bg: null });
    assert.equal(changes.toCommand('paint'), null);
  });
});

describe('history', () => {
  test('undo and redo', () => {
    const base = createGridMap(3, 3);
    const changes = new ChangeSet(base);
    changes.set('terrain', 0, 0, tree);
    const edited = execute(base, emptyHistory, changes.toCommand('paint')!);
    const undone = undo(edited.map, edited.history)!;
    assert.deepEqual(undone.map, base);
    assert.equal(undone.history.future[0]?.kind, 'paint');
    const redone = redo(undone.map, undone.history)!;
    assert.deepEqual(redone.map, edited.map);
    assert.equal(redo(redone.map, redone.history), null);
  });
});

describe('selection', () => {
  const map = createGridMap(5, 5);

  test('rectangles are clipped to the map', () => {
    const selection = rectSelection(map, { x: 3, y: 3 }, { x: 9, y: -2 });
    assert.equal(selection.size, 2 * 4);
    assert.deepEqual(selectionBounds(selection), { x0: 3, y0: 0, x1: 4, y1: 3 });
  });

  test('modifiers', () => {
    assert.equal(selectionModeFromModifiers(false, false), 'replace');
    assert.equal(selectionModeFromModifiers(true, false), 'add');
    assert.equal(selectionModeFromModifiers(false, true), 'subtract');
    assert.equal(selectionModeFromModifiers(true, true), 'xor');
  });

  test('combine', () => {
    const a = new Set(['0,0', '1,0']);
    const b = new Set(['1,0', '2,0']);
    assert.deepEqual([...combineSelection(a, b, 'add')].sort(), ['0,0', '1,0', '2,0']);
    assert.deepEqual([...combineSelection(a, b, 'subtract')], ['0,0']);
    assert.deepEqual([...combineSelection(a, b, 'xor')].sort(), ['0,0', '2,0']);
    assert.equal(combineSelection(a, b, 'replace'), b);
  });

  test('similar cells, contiguous or not', () => {
    const trees = mapWith([
      [0, 0, tree],
      [1, 0, tree],
      [3, 0, tree],
    ]);
    assert.equal(selectSimilar(trees, 'terrain', { x: 0, y: 0 }, true).size, 2);
    assert.equal(selectSimilar(trees, 'terrain', { x: 0, y: 0 }, false).size, 3);
  });
});

describe('operations', () => {
  test('brush footprint', () => {
    const map = createGridMap(5, 5);
    assert.equal(brushFootprint(map, { x: 2, y: 2 }, 1).length, 1);
    assert.equal(brushFootprint(map, { x: 2, y: 2 }, 3).length, 9);
    assert.equal(brushFootprint(map, { x: 0, y: 0 }, 3).length, 4);
  });

  test('line points', () => {
    assert.deepEqual(line('square', { x: 0, y: 0 }, { x: 3, y: 1 }), [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
    ]);
    assert.deepEqual(line('square', { x: 2, y: 2 }, { x: 2, y: 2 }), [{ x: 2, y: 2 }]);
  });

  test('patch keeps unspecified fields', () => {
    assert.deepEqual(patchCell(door, { bg: null }), { text: '🚪', fg: null, bg: null });
    assert.deepEqual(patchCell(null, { text: 'A' }), { text: 'A', fg: null, bg: null });
  });

  test('fill and clear selection', () => {
    const map = mapWith([[0, 0, tree]]);
    const selection = rectSelection(map, { x: 0, y: 0 }, { x: 1, y: 0 });
    const filled = applyCommand(map, fillSelection(map, 'terrain', selection, { bg: '#fff' })!);
    assert.deepEqual(getCell(filled, 'terrain', 0, 0), { text: '🌲', fg: null, bg: '#fff' });
    assert.deepEqual(getCell(filled, 'terrain', 1, 0), { text: '', fg: null, bg: '#fff' });
    const cleared = applyCommand(filled, clearSelection(filled, LAYERS, selection)!);
    assert.equal(getVisibleCell(cleared, 0, 0), null);
  });

  test('move records results and drops cells outside the map', () => {
    const map = mapWith([
      [3, 0, tree],
      [4, 0, door],
    ]);
    const selection = rectSelection(map, { x: 3, y: 0 }, { x: 4, y: 0 });
    const { command, selection: moved } = moveSelection(
      map,
      'terrain',
      selection,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      false,
    );
    const result = applyCommand(map, command!);
    assert.equal(getCell(result, 'terrain', 3, 0), null);
    assert.deepEqual(getCell(result, 'terrain', 4, 0), tree);
    assert.deepEqual([...moved], ['4,0']);
  });

  test('empty selected cells do not overwrite the target', () => {
    const map = mapWith([
      [0, 0, tree],
      [2, 0, door],
    ]);
    const selection = rectSelection(map, { x: 0, y: 0 }, { x: 1, y: 0 });
    const { command } = moveSelection(
      map,
      'terrain',
      selection,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      false,
    );
    const result = applyCommand(map, command!);
    assert.equal(getCell(result, 'terrain', 0, 0), null);
    assert.deepEqual(getCell(result, 'terrain', 1, 0), tree);
    assert.deepEqual(getCell(result, 'terrain', 2, 0), door);
  });

  test('duplicate places a copy next to the selection and selects it', () => {
    const map = mapWith([
      [0, 0, tree],
      [1, 0, door],
    ]);
    const selection = rectSelection(map, { x: 0, y: 0 }, { x: 1, y: 0 });
    const right = duplicateSelection(map, 'terrain', selection);
    const result = applyCommand(map, right.command!);
    assert.deepEqual(getCell(result, 'terrain', 2, 0), tree);
    assert.deepEqual(getCell(result, 'terrain', 3, 0), door);
    assert.deepEqual(getCell(result, 'terrain', 0, 0), tree);
    assert.deepEqual([...right.selection].sort(), ['2,0', '3,0']);
    // At the right edge, the copy goes below instead.
    const edge = rectSelection(map, { x: 3, y: 0 }, { x: 4, y: 0 });
    assert.deepEqual([...duplicateSelection(map, 'terrain', edge).selection].sort(), [
      '3,1',
      '4,1',
    ]);
  });

  test('copy keeps the source', () => {
    const map = mapWith([[0, 0, tree]]);
    const selection = rectSelection(map, { x: 0, y: 0 }, { x: 0, y: 0 });
    const { command } = moveSelection(
      map,
      'terrain',
      selection,
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      true,
    );
    const result = applyCommand(map, command!);
    assert.deepEqual(getCell(result, 'terrain', 0, 0), tree);
    assert.deepEqual(getCell(result, 'terrain', 0, 1), tree);
    assert.equal(command!.kind, 'copy');
  });
});

describe('hex grid', () => {
  const sorted = (points: { x: number; y: number }[]) =>
    points.map(({ x, y }) => `${x},${y}`).sort();

  test('neighbors depend on row parity', () => {
    // Odd rows are shifted right by half a cell.
    assert.deepEqual(sorted(neighbors('hex', { x: 2, y: 2 })), [
      '1,1',
      '1,2',
      '1,3',
      '2,1',
      '2,3',
      '3,2',
    ]);
    assert.deepEqual(sorted(neighbors('hex', { x: 2, y: 1 })), [
      '1,1',
      '2,0',
      '2,2',
      '3,0',
      '3,1',
      '3,2',
    ]);
  });

  test('distance', () => {
    assert.equal(distance('hex', { x: 0, y: 0 }, { x: 0, y: 2 }), 2);
    assert.equal(distance('hex', { x: 0, y: 0 }, { x: 3, y: 0 }), 3);
    assert.equal(distance('hex', { x: 0, y: 0 }, { x: 0, y: 1 }), 1);
    assert.equal(distance('hex', { x: 0, y: 0 }, { x: 1, y: 1 }), 2);
    assert.equal(distance('square', { x: 0, y: 0 }, { x: 2, y: 3 }), 3);
  });

  test('lines have no gaps', () => {
    const points = line('hex', { x: 0, y: 0 }, { x: 4, y: 5 });
    assert.equal(points.length, distance('hex', { x: 0, y: 0 }, { x: 4, y: 5 }) + 1);
    for (let i = 1; i < points.length; i++) {
      assert.equal(distance('hex', points[i - 1]!, points[i]!), 1);
    }
  });

  test('translation keeps shapes across row parity', () => {
    // A cell and its east neighbor stay neighbors after moving down by one row.
    const from = { x: 0, y: 0 };
    const to = { x: 0, y: 1 };
    const a = translate('hex', { x: 2, y: 2 }, from, to);
    const b = translate('hex', { x: 3, y: 2 }, from, to);
    assert.equal(distance('hex', a, b), 1);
    assert.equal(a.y, b.y);
    // A vertical pair (two rows apart in the same column) keeps its column.
    const c = translate('hex', { x: 2, y: 4 }, from, to);
    assert.equal(c.x, a.x);
  });

  test('brush footprint is a hex radius', () => {
    const map = createGridMap(9, 9, 'hex');
    assert.equal(brushFootprint(map, { x: 4, y: 4 }, 1).length, 1);
    assert.equal(brushFootprint(map, { x: 4, y: 4 }, 2).length, 7);
    assert.equal(brushFootprint(map, { x: 4, y: 3 }, 3).length, 19);
  });

  test('similar contiguous cells use six neighbors', () => {
    const changes = new ChangeSet(createGridMap(5, 5, 'hex'));
    // (2,1) and (3,2) touch only on a hex grid (odd row 1 is shifted right).
    changes.set('terrain', 2, 1, tree);
    changes.set('terrain', 3, 2, tree);
    const map = applyCommand(createGridMap(5, 5, 'hex'), changes.toCommand('paint')!);
    assert.equal(selectSimilar(map, 'terrain', { x: 2, y: 1 }, true).size, 2);
    const squareChanges = new ChangeSet(createGridMap(5, 5));
    squareChanges.set('terrain', 2, 1, tree);
    squareChanges.set('terrain', 3, 2, tree);
    const square = applyCommand(createGridMap(5, 5), squareChanges.toCommand('paint')!);
    assert.equal(selectSimilar(square, 'terrain', { x: 2, y: 1 }, true).size, 1);
  });
});

describe('text', () => {
  test('graphemes keep emoji sequences together', () => {
    assert.deepEqual(graphemes('🧑‍🚒A🇯🇵'), ['🧑‍🚒', 'A', '🇯🇵']);
    assert.equal(normalizeCellText('  abcdef '), 'abcd');
  });

  test('single emoji detection', () => {
    assert.ok(isSingleEmoji('🚪'));
    assert.ok(isSingleEmoji('⛰️'));
    assert.ok(isSingleEmoji('🧑‍🚒'));
    assert.ok(isSingleEmoji('🇯🇵'));
    assert.ok(isSingleEmoji('1️⃣'));
    assert.ok(!isSingleEmoji('A'));
    assert.ok(!isSingleEmoji('1'));
    assert.ok(!isSingleEmoji('🚪🚪'));
  });

  test('twemoji names', () => {
    assert.equal(twemojiName('🚪'), '1f6aa');
    assert.equal(twemojiName('⛰️'), '26f0');
    assert.equal(twemojiName('🧑‍🚒'), '1f9d1-200d-1f692');
    assert.equal(twemojiName('🏳️‍🌈'), '1f3f3-fe0f-200d-1f308');
  });

  test('auto increment', () => {
    assert.deepEqual(autoIncrement('Goblin++'), { text: 'Goblin1', next: 'Goblin2++' });
    assert.deepEqual(autoIncrement('A9++'), { text: 'A9', next: 'A10++' });
    assert.deepEqual(autoIncrement('07++'), { text: '07', next: '08++' });
    assert.equal(autoIncrement('A+'), null);
  });
});
