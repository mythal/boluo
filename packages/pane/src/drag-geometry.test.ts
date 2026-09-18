import assert from 'node:assert/strict';
import test from 'node:test';
import { getPaneDropIndicator, getPaneDropTarget, type PaneDragRects } from './drag-geometry';
import type { PaneColumn } from './workspace.types';

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});
const columns: PaneColumn[] = [
  {
    id: 'column',
    width: 1,
    collapsed: false,
    tiles: ['a', 'b', 'c'].map((paneId) => ({ paneId, weight: 1, collapsed: false })),
  },
];
const rects: PaneDragRects = {
  columns: new Map([['column', rect(100, 50, 500, 900)]]),
  panes: new Map([
    ['a', rect(100, 50, 500, 100)],
    ['b', rect(100, 150, 500, 500)],
    ['c', rect(100, 650, 500, 300)],
  ]),
};

test('vertical drops and their indicators follow measured pane boundaries', () => {
  const source = { paneId: 'outside', columnId: 'other' } as const;
  for (const { y, index, line } of [
    { y: 60, index: 0, line: 50 },
    { y: 160, index: 1, line: 150 },
    { y: 600, index: 2, line: 650 },
    { y: 940, index: 3, line: 950 },
  ]) {
    const target = getPaneDropTarget(350, y, columns, rects, source, { x: 350, y: 700 });
    assert.deepEqual(target, { kind: 'tile-gap', columnId: 'column', index });
    assert.deepEqual(getPaneDropIndicator(target, columns, rects), {
      left: 100,
      top: line - 2,
      width: 500,
      height: 4,
    });
  }
});

test('same-column drops allow reordering but not self-insertion; side drops stay horizontal', () => {
  const source = { paneId: 'c', columnId: 'column' } as const;
  assert.deepEqual(getPaneDropTarget(350, 160, columns, rects, source, { x: 350, y: 700 }), {
    kind: 'tile-gap',
    columnId: 'column',
    index: 1,
  });
  for (const y of [600, 940])
    assert.deepEqual(getPaneDropTarget(350, y, columns, rects, source, { x: 350, y: 700 }), {
      kind: 'none',
    });
  assert.deepEqual(getPaneDropTarget(110, 700, columns, rects, source, { x: 350, y: 700 }), {
    kind: 'column-gap',
    index: 0,
  });
  assert.deepEqual(getPaneDropTarget(590, 700, columns, rects, source, { x: 350, y: 700 }), {
    kind: 'column-gap',
    index: 1,
  });
  assert.deepEqual(
    getPaneDropTarget(350, 900, columns, rects, { ...source, paneId: 'a' }, { x: 110, y: 70 }),
    { kind: 'tile-gap', columnId: 'column', index: 3 },
  );
});

test('a vertical drag along the side handle reorders instead of creating a column', () => {
  const source = { paneId: 'c', columnId: 'column' } as const;
  assert.deepEqual(getPaneDropTarget(110, 160, columns, rects, source, { x: 110, y: 670 }), {
    kind: 'tile-gap',
    columnId: 'column',
    index: 1,
  });
  assert.deepEqual(getPaneDropTarget(590, 670, columns, rects, source, { x: 110, y: 670 }), {
    kind: 'column-gap',
    index: 1,
  });
});
