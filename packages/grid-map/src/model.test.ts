import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet, applyCommand, invertCommand } from './command';
import { distance, line, neighbors, translate } from './geometry';
import { execute, redo, undo, emptyHistory } from './history';
import {
  type Cell,
  type GridMap,
  createGridMap,
  getCell,
  getVisibleCell,
  topmostLayerAt,
} from './model';
import {
  brushFootprint,
  clearSelection,
  countCroppedCells,
  duplicateSelection,
  fillSelection,
  moveSelection,
  patchCell,
  resizeGridMap,
} from './operations';
import {
  combineSelection,
  rectSelection,
  selectAll,
  selectSimilar,
  selectionBounds,
  selectionModeFromModifiers,
} from './selection';
import { graphemes, isSingleEmoji, nextBadge, normalizeBadge, normalizeText } from './text';

const tree: Cell = { text: '🌲', badge: '', fg: null, bg: null };
const grass: Cell = { text: '', badge: '', fg: null, bg: '#86efac' };
const door: Cell = { text: '🚪', badge: '', fg: null, bg: '#78350f' };

const mapWith = (cells: [number, number, Cell][]) => {
  const changes = new ChangeSet(createGridMap(5, 5));
  for (const [x, y, cell] of cells) changes.set('terrain', x, y, cell);
  return applyCommand(createGridMap(5, 5), changes.toCommand('paint')!);
};

const only = (map: GridMap, id: string) => map.layers.filter((layer) => layer.id === id);

describe('model', () => {
  test('rejects invalid sizes', () => {
    assert.throws(() => createGridMap(0, 5));
    assert.throws(() => createGridMap(101, 5));
    assert.throws(() => createGridMap(2.5, 5));
  });

  test('upper layers cover text and background independently', () => {
    const changes = new ChangeSet(createGridMap(3, 3));
    changes.set('terrain', 1, 1, { text: '🌲', badge: '9', fg: null, bg: '#86efac' });
    changes.set('creature', 1, 1, { text: '🧙', badge: '', fg: null, bg: null });
    const map = applyCommand(createGridMap(3, 3), changes.toCommand('paint')!);
    assert.deepEqual(getVisibleCell(map.layers, 1, 1), {
      text: '🧙',
      badge: '',
      fg: null,
      bg: '#86efac',
    });
    assert.equal(getVisibleCell(map.layers, 0, 0), null);
    assert.equal(topmostLayerAt(map.layers, 1, 1)?.id, 'creature');
    assert.equal(topmostLayerAt(map.layers, 0, 0), null);
    assert.deepEqual(getVisibleCell(only(map, 'terrain'), 1, 1), {
      text: '🌲',
      badge: '9',
      fg: null,
      bg: '#86efac',
    });
    assert.equal(topmostLayerAt(only(map, 'terrain'), 1, 1)?.id, 'terrain');
    assert.equal(getVisibleCell(only(map, 'object'), 1, 1), null);
    assert.equal(topmostLayerAt(only(map, 'object'), 1, 1), null);

    const withOverlay = new ChangeSet(map);
    withOverlay.set('overlay', 1, 1, { text: '', badge: '3', fg: null, bg: null });
    const overlaid = applyCommand(map, withOverlay.toCommand('text')!);
    assert.deepEqual(getVisibleCell(overlaid.layers, 1, 1), {
      text: '🧙',
      badge: '3',
      fg: null,
      bg: '#86efac',
    });
  });

  test('a text color is kept only where there is text to color', () => {
    const paintFg = (cell: Cell | null) => {
      const changes = new ChangeSet(createGridMap(1, 1));
      if (cell != null) changes.set('terrain', 0, 0, cell);
      changes.set('terrain', 0, 0, patchCell(changes.get('terrain', 0, 0), { fg: '#ff0000' }));
      return changes.get('terrain', 0, 0);
    };
    assert.equal(paintFg(null), null);
    assert.deepEqual(paintFg({ text: '🚪', badge: '', fg: null, bg: '#ffffff' }), {
      text: '🚪',
      badge: '',
      fg: null,
      bg: '#ffffff',
    });
    assert.equal(paintFg({ text: '', badge: '1', fg: null, bg: null })?.fg, null);
    assert.equal(paintFg({ text: 'G', badge: '', fg: null, bg: null })?.fg, '#ff0000');
    assert.equal(paintFg({ text: '─', badge: '', fg: null, bg: null })?.fg, '#ff0000');
  });

  test('commands address layers by id, so they survive reordering and renaming', () => {
    const map = createGridMap(3, 3);
    const changes = new ChangeSet(map);
    changes.set('terrain', 0, 0, { text: '', badge: '', fg: null, bg: '#86efac' });
    const command = changes.toCommand('paint')!;
    const [terrain, ...rest] = map.layers;
    const reordered: GridMap = {
      ...map,
      layers: [...rest, { ...terrain!, name: { kind: 'custom', text: 'Ground' } }],
    };
    const painted = applyCommand(reordered, command);
    assert.deepEqual(
      painted.layers.map(({ id }) => id),
      ['object', 'effect', 'creature', 'overlay', 'terrain'],
    );
    assert.equal(getCell(painted, 'terrain', 0, 0)?.bg, '#86efac');
    assert.deepEqual(painted.layers.at(-1)!.name, { kind: 'custom', text: 'Ground' });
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
    changes.set('terrain', 0, 0, { text: '', badge: '', fg: null, bg: null });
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
    assert.deepEqual(combineSelection(a, b, 'replace'), b);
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

  test('round brushes keep the square anchor and clip at the map edge', () => {
    const map = createGridMap(9, 9);
    const center = { x: 4, y: 4 };
    const rows = (size: number) => {
      const cells = brushFootprint(map, center, size, 'circle');
      return Array.from(
        { length: size },
        (_, i) => cells.filter(({ y }) => y === i + 4 - Math.floor((size - 1) / 2)).length,
      );
    };
    assert.deepEqual(rows(1), [1]);
    assert.deepEqual(rows(3), [1, 3, 1]);
    assert.deepEqual(rows(4), [2, 4, 4, 2]);
    assert.deepEqual(rows(5), [3, 5, 5, 5, 3]);
    assert.deepEqual(brushFootprint(map, { x: 0, y: 0 }, 3, 'circle'), [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ]);
  });

  test('round hex brushes reach the tips of the circle on both odd and even rows', () => {
    const map = createGridMap(15, 15, 'hex');
    for (const y of [6, 7]) {
      const cells = brushFootprint(map, { x: 7, y }, 4, 'circle');
      assert.equal(cells.length, 43);
      assert.deepEqual(
        cells.filter((p) => p.y === y - 4),
        [{ x: 7, y: y - 4 }],
      );
      assert.deepEqual(
        cells.filter((p) => p.y === y + 3).map((p) => p.x),
        y === 6 ? [5, 6, 7, 8] : [6, 7, 8, 9],
      );
    }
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
    assert.deepEqual(patchCell(door, { bg: null }), { text: '🚪', badge: '', fg: null, bg: null });
    assert.deepEqual(patchCell(door, { badge: 'A' }), {
      text: '🚪',
      badge: 'A',
      fg: null,
      bg: '#78350f',
    });
    assert.deepEqual(patchCell(null, { text: 'A' }), { text: 'A', badge: '', fg: null, bg: null });
  });

  test('fill and clear selection', () => {
    const map = mapWith([[0, 0, tree]]);
    const selection = rectSelection(map, { x: 0, y: 0 }, { x: 1, y: 0 });
    const filled = applyCommand(map, fillSelection(map, 'terrain', selection, { bg: '#fff' })!);
    assert.deepEqual(getCell(filled, 'terrain', 0, 0), {
      text: '🌲',
      badge: '',
      fg: null,
      bg: '#fff',
    });
    assert.deepEqual(getCell(filled, 'terrain', 1, 0), {
      text: '',
      badge: '',
      fg: null,
      bg: '#fff',
    });
    const cleared = applyCommand(filled, clearSelection(filled, 'terrain', selection)!);
    assert.equal(getVisibleCell(cleared.layers, 0, 0), null);
  });

  test('clearing the selected layer preserves overlapping cells on other layers', () => {
    const changes = new ChangeSet(createGridMap(3, 3));
    changes.set('terrain', 0, 0, door);
    changes.set('creature', 0, 0, { text: '🧙', badge: '', fg: null, bg: null });
    changes.set('terrain', 1, 0, door);
    const map = applyCommand(createGridMap(3, 3), changes.toCommand('paint')!);
    const selection = new Set(['0,0', '1,0']);
    const cleared = applyCommand(map, clearSelection(map, 'terrain', selection)!);
    assert.equal(getCell(cleared, 'terrain', 0, 0), null);
    assert.deepEqual(getCell(cleared, 'creature', 0, 0), getCell(map, 'creature', 0, 0));
    assert.equal(getVisibleCell(cleared.layers, 1, 0), null);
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

  test('empty selected cells do not overwrite the target and collapse out of the selection', () => {
    const map = mapWith([
      [0, 0, tree],
      [2, 0, door],
    ]);
    const selection = rectSelection(map, { x: 0, y: 0 }, { x: 1, y: 0 });
    const { command, selection: moved } = moveSelection(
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
    assert.deepEqual([...moved], ['1,0']);
  });

  test('moving an empty selection leaves the selection intact', () => {
    const map = mapWith([[0, 0, tree]]);
    const selection = rectSelection(map, { x: 2, y: 2 }, { x: 3, y: 3 });
    const { command, selection: moved } = moveSelection(
      map,
      'terrain',
      selection,
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      false,
    );
    assert.equal(command, null);
    assert.deepEqual(moved, selection);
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
    const edgeMap = mapWith([
      [3, 0, tree],
      [4, 0, door],
    ]);
    const edge = rectSelection(edgeMap, { x: 3, y: 0 }, { x: 4, y: 0 });
    assert.deepEqual([...duplicateSelection(edgeMap, 'terrain', edge).selection].sort(), [
      '3,1',
      '4,1',
    ]);
  });

  test('duplicate keeps the selection when no complete copy fits', () => {
    const map = mapWith([[0, 0, tree]]);
    const selection = selectAll(map);
    const result = duplicateSelection(map, 'terrain', selection);
    assert.equal(result.command, null);
    assert.deepEqual(result.selection, selection);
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

  test('copy onto an identical cell still advances the selection', () => {
    const map = mapWith([
      [0, 0, tree],
      [1, 0, tree],
    ]);
    const selection = rectSelection(map, { x: 0, y: 0 }, { x: 0, y: 0 });
    const { command, selection: moved } = moveSelection(
      map,
      'terrain',
      selection,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      true,
    );
    assert.equal(command, null);
    assert.deepEqual([...moved], ['1,0']);
  });

  test('move across multiple layers moves only the specified layers together', () => {
    const base = createGridMap(4, 4);
    const setup = new ChangeSet(base);
    setup.set('terrain', 0, 0, tree);
    setup.set('object', 0, 0, door);
    setup.set('creature', 0, 0, { ...tree, text: '🧙' });
    const map = applyCommand(base, setup.toCommand('paint')!);
    const selection = rectSelection(map, { x: 0, y: 0 }, { x: 0, y: 0 });
    const { command, selection: moved } = moveSelection(
      map,
      ['terrain', 'object'],
      selection,
      { x: 0, y: 0 },
      { x: 2, y: 1 },
      false,
    );
    const result = applyCommand(map, command!);
    assert.equal(getCell(result, 'terrain', 0, 0), null);
    assert.equal(getCell(result, 'object', 0, 0), null);
    assert.deepEqual(getCell(result, 'terrain', 2, 1), tree);
    assert.deepEqual(getCell(result, 'object', 2, 1), door);
    assert.deepEqual(getCell(result, 'creature', 0, 0), { ...tree, text: '🧙' });
    assert.equal(getCell(result, 'creature', 2, 1), null);
    assert.deepEqual([...moved], ['2,1']);
  });
});

describe('hex grid', () => {
  const sorted = (points: { x: number; y: number }[]) =>
    points.map(({ x, y }) => `${x},${y}`).sort();

  test('neighbors depend on row parity', () => {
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

  test('lines connect the requested endpoints without gaps', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 4, y: 5 };
    const points = line('hex', from, to);
    assert.deepEqual(points[0], from);
    assert.deepEqual(points.at(-1), to);
    assert.equal(points.length, distance('hex', from, to) + 1);
    for (let i = 1; i < points.length; i++) {
      assert.equal(distance('hex', points[i - 1]!, points[i]!), 1);
    }
  });

  test('translation keeps shapes across row parity', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 0, y: 1 };
    const a = translate('hex', { x: 2, y: 2 }, from, to);
    const b = translate('hex', { x: 3, y: 2 }, from, to);
    assert.equal(distance('hex', a, b), 1);
    assert.equal(a.y, b.y);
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

describe('flat-hex grid', () => {
  const sorted = (points: { x: number; y: number }[]) =>
    points.map(({ x, y }) => `${x},${y}`).sort();

  test('neighbors depend on column parity', () => {
    assert.deepEqual(sorted(neighbors('flat-hex', { x: 2, y: 2 })), [
      '1,1',
      '1,2',
      '2,1',
      '2,3',
      '3,1',
      '3,2',
    ]);
    assert.deepEqual(sorted(neighbors('flat-hex', { x: 1, y: 2 })), [
      '0,2',
      '0,3',
      '1,1',
      '1,3',
      '2,2',
      '2,3',
    ]);
  });

  test('distance, lines and translation follow the transposed hex grid', () => {
    assert.equal(distance('flat-hex', { x: 0, y: 0 }, { x: 2, y: 0 }), 2);
    assert.equal(distance('flat-hex', { x: 0, y: 0 }, { x: 0, y: 3 }), 3);
    assert.equal(distance('flat-hex', { x: 0, y: 0 }, { x: 1, y: 0 }), 1);
    const from = { x: 0, y: 0 };
    const to = { x: 5, y: 4 };
    const points = line('flat-hex', from, to);
    assert.deepEqual(points[0], from);
    assert.deepEqual(points.at(-1), to);
    for (let i = 1; i < points.length; i++) {
      assert.equal(distance('flat-hex', points[i - 1]!, points[i]!), 1);
    }
    const a = translate('flat-hex', { x: 2, y: 2 }, { x: 0, y: 0 }, { x: 1, y: 0 });
    const b = translate('flat-hex', { x: 2, y: 3 }, { x: 0, y: 0 }, { x: 1, y: 0 });
    assert.equal(distance('flat-hex', a, b), 1);
    assert.equal(a.x, b.x);
  });

  test('brush footprints stay inside narrow maps', () => {
    const map = createGridMap(9, 3, 'flat-hex');
    assert.equal(brushFootprint(map, { x: 4, y: 1 }, 2).length, 7);
    const points = brushFootprint(map, { x: 4, y: 0 }, 3);
    assert.ok(points.every(({ x, y }) => x >= 0 && x < 9 && y >= 0 && y < 3));
    assert.equal(brushFootprint(createGridMap(9, 9, 'flat-hex'), { x: 3, y: 4 }, 3).length, 19);
  });
});

describe('text', () => {
  test('graphemes keep emoji sequences together', () => {
    assert.deepEqual(graphemes('🧑‍🚒A🇯🇵'), ['🧑‍🚒', 'A', '🇯🇵']);
    assert.equal(normalizeText('  abcdef '), 'abcd');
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

  test('badge normalization and the next badge', () => {
    assert.equal(normalizeBadge('  12345 '), '1234');
    assert.equal(nextBadge('1'), '2');
    assert.equal(nextBadge('09'), '10');
    assert.equal(nextBadge('  A08  '), 'A09');
    assert.equal(nextBadge('A9'), 'A10');
    assert.equal(nextBadge('Orc9'), 'Or10');
    assert.equal(nextBadge('A'), 'B');
    assert.equal(nextBadge('a'), 'b');
    assert.equal(nextBadge(''), '1');
    assert.equal(nextBadge(' '), '1');
    assert.equal(nextBadge('Z'), null);
    assert.equal(nextBadge('门'), null);
    assert.equal(nextBadge('9'.repeat(40_000) + 'x'), null);
  });
});

describe('resizeGridMap', () => {
  test('expands and shifts cells according to the anchor', () => {
    let map = createGridMap(4, 3);
    const changes = new ChangeSet(map);
    changes.set('terrain', 0, 0, grass);
    changes.set('object', 3, 2, door);
    map = applyCommand(map, changes.toCommand('paint')!);
    const expanded = resizeGridMap(map, 6, 5, { x: 'right', y: 'bottom' });
    assert.equal(expanded.width, 6);
    assert.equal(expanded.height, 5);
    assert.deepEqual(getCell(expanded, 'terrain', 2, 2), grass);
    assert.deepEqual(getCell(expanded, 'object', 5, 4), door);
    assert.equal(getCell(expanded, 'terrain', 0, 0), null);
  });

  test('crops out-of-bounds cells and counts distinct cropped coordinates across layers', () => {
    let map = createGridMap(4, 4);
    const changes = new ChangeSet(map);
    changes.set('terrain', 0, 0, grass);
    changes.set('terrain', 3, 3, grass);
    changes.set('object', 3, 3, door);
    map = applyCommand(map, changes.toCommand('paint')!);
    assert.equal(countCroppedCells(map, 3, 3, { x: 'left', y: 'top' }), 1);
    const shrunk = resizeGridMap(map, 3, 3, { x: 'left', y: 'top' });
    assert.deepEqual(getCell(shrunk, 'terrain', 0, 0), grass);
    assert.equal(getCell(shrunk, 'terrain', 3, 3), null);
    assert.equal(getCell(shrunk, 'object', 3, 3), null);
  });

  test('keeps hex parity intact when shifting rows or columns', () => {
    let hex = createGridMap(4, 4, 'hex');
    const hexChanges = new ChangeSet(hex);
    hexChanges.set('terrain', 1, 1, grass);
    hex = applyCommand(hex, hexChanges.toCommand('paint')!);
    const grownHex = resizeGridMap(hex, 4, 7, { x: 'left', y: 'bottom' });
    assert.deepEqual(getCell(grownHex, 'terrain', 1, 3), grass);

    let flat = createGridMap(4, 4, 'flat-hex');
    const flatChanges = new ChangeSet(flat);
    flatChanges.set('terrain', 1, 1, grass);
    flat = applyCommand(flat, flatChanges.toCommand('paint')!);
    const grownFlat = resizeGridMap(flat, 7, 4, { x: 'right', y: 'top' });
    assert.deepEqual(getCell(grownFlat, 'terrain', 3, 1), grass);
  });

  test('rejects invalid dimensions and returns the same map when unchanged', () => {
    const map = createGridMap(4, 4);
    assert.equal(resizeGridMap(map, 4, 4), map);
    assert.throws(() => resizeGridMap(map, 0, 4), RangeError);
    assert.throws(() => resizeGridMap(map, 4, 101), RangeError);
  });
});
