import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeGridMap, encodeGridMap } from '../codec';
import { type CellChange, applyChanges } from '../command';
import { createGridMap } from '../model';
import { noteLayerFinder } from '../notes';
import { dirtyTiles, previewLayers, tileSpan } from './content';
import { layoutFor } from './layout';
import { drawContent } from './render';
import { TwemojiCache } from './twemoji';

const map = createGridMap(83, 46, 'flat-hex');
const frame = {
  map,
  layout: layoutFor(map),
  layers: map.layers,
  preview: [],
  width: 1440,
  height: 900,
  ratio: 1,
  view: { cellSize: 15, x: 100, y: 100 },
  emoji: new TwemojiCache(undefined),
  emojiVersion: 0,
  gmMode: true,
  presentation: { kind: 'normal' } as const,
};
const change = (x: number, y: number): CellChange => ({
  layer: 'terrain',
  x,
  y,
  before: null,
  after: { bg: '#123456', fg: null, badge: '', text: 'A detailed note' },
});

test('a continuing brush stroke only repaints the new tip and neighbors', () => {
  const start = change(1, 1);
  const tip = change(70, 30);
  const prev = { ...frame, preview: [start] };
  const next = { ...frame, preview: [start, tip] };
  const dirty = dirtyTiles(prev, next);
  const center = frame.layout.center(frame.view, tip);
  const area = dirty && [...dirty.values()].find((a) => a.x < center.x && a.x + a.width > center.x);
  assert.ok(area && area.width < 100 && area.height < 100);
  const jump = dirtyTiles(prev, { ...frame, preview: [tip] });
  assert.ok(jump && jump.size > dirty.size);
  assert.ok([...jump.values()].every((a) => a.x < 320 || a.x > 900));
  assert.deepEqual(dirtyTiles(next, prev), dirty);
  assert.equal(dirtyTiles(prev, { ...next, gmMode: false }), null);
  assert.equal(dirtyTiles(prev, { ...next, layers: [...map.layers].reverse() }), null);
  assert.deepEqual(dirtyTiles(frame, { ...frame, layers: applyChanges(map, [tip]).layers }), dirty);
});

test('a decoded remote map only repaints the cells that differ', () => {
  const base = applyChanges(map, [change(1, 1), change(40, 20)]);
  const local = applyChanges(base, [change(70, 30)]);
  const prev = { ...frame, layers: base.layers };
  const remote = decodeGridMap(encodeGridMap(local));
  const expected = dirtyTiles(prev, { ...frame, layers: local.layers });
  assert.ok(expected && expected.size > 0);
  assert.deepEqual(dirtyTiles(prev, { ...frame, layers: remote.layers }), expected);
});

test('a stroke across a tile corner invalidates all four pieces, including on cancellation', () => {
  const base = { ...frame, view: { x: 311, y: 312, cellSize: 15 } };
  const preview = { ...base, preview: [change(0, 0)] };
  const dirty = dirtyTiles(base, preview);
  assert.ok(dirty);
  assert.deepEqual([...dirty.keys()], [0, 1, 5, 6]);
  assert.deepEqual(dirtyTiles(preview, base), dirty);
  assert.equal(dirtyTiles(preview, { ...preview, emojiVersion: 1 }), null);
});

test('lookup previews preserve neighboring notes and shadow erasures without touching the map', () => {
  const base = applyChanges(map, [change(0, 0), change(1, 0)]);
  const layers = previewLayers(base.layers, [{ ...change(0, 0), after: null }, change(2, 0)]);
  const note = noteLayerFinder(layers, true);
  assert.equal(note(0, 0), null);
  assert.equal(note(1, 0), 'terrain');
  assert.equal(note(2, 0), 'terrain');
  assert.equal(noteLayerFinder(base.layers, true)(0, 0), 'terrain');
  assert.equal(Object.keys(layers[0]!.cells).length, 2);
});

test('dense hex backgrounds stay batched without quadratic path closure during a shift', (t) => {
  const cells = Array.from({ length: map.width * map.height }, (_, i) => ({
    ...change(i % map.width, Math.floor(i / map.width)),
    after: { text: '', badge: '', bg: '#123456', fg: null },
  }));
  const { layers } = applyChanges(map, cells);
  let fills = 0;
  let lines = 0;
  // Count operations instead of relying on machine-specific timings.
  class Path {
    moveTo() {}
    lineTo() {
      lines++;
    }
    closePath() {
      assert.fail('compound hex path calls closePath');
    }
  }
  const original = globalThis.Path2D;
  t.after(() => {
    if (original) globalThis.Path2D = original;
    else Reflect.deleteProperty(globalThis, 'Path2D');
  });
  Object.assign(globalThis, { Path2D: Path });
  const ctx = Object.assign(new Path(), {
    save() {},
    restore() {},
    translate() {},
    clearRect() {},
    beginPath() {},
    clip() {},
    stroke() {},
    fill() {
      fills++;
    },
  }) as unknown as CanvasRenderingContext2D;
  drawContent(ctx, { ...frame, layers, presentation: { kind: 'shift', focus: 'object' } });
  assert.equal(fills, 2);
  assert.ok(lines >= cells.length * 6);
});

test('tiles cover whole device pixels and overlap their neighbors at any zoom', () => {
  for (const density of [0.67, 1, 1.25, 1.2312, 1.5, 2.9541]) {
    for (let start = 0; start < 3200; start += 320) {
      const tile = tileSpan(start, density);
      assert.ok(Number.isInteger(tile.from) && Number.isInteger(tile.length));
      assert.equal(tile.from + tile.length - tileSpan(start + 320, density).from, 4);
    }
  }
});
