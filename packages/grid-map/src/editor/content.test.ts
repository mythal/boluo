import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { decodeGridMap, encodeGridMap } from '../codec';
import { type CellChange, applyChanges } from '../command';
import { createGridMap } from '../model';
import { noteLayerFinder } from '../notes';
import { ContentRenderer, dirtyTiles, previewLayers, tileSpan } from './content';
import { MAP_BACKGROUND } from './halo';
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

const stubGlobals = (t: TestContext, stubs: Readonly<Record<string, unknown>>) => {
  for (const name of Object.keys(stubs)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  Object.assign(globalThis, stubs);
};

const dirtyAreas = (...frames: Parameters<typeof dirtyTiles>) => {
  const dirty = dirtyTiles(...frames);
  assert.ok(dirty instanceof Map);
  return dirty;
};

test('a continuing brush stroke only repaints the new tip and neighbors', () => {
  const start = change(1, 1);
  const tip = change(70, 30);
  const prev = { ...frame, preview: [start] };
  const next = { ...frame, preview: [start, tip] };
  const dirty = dirtyAreas(prev, next);
  const center = frame.layout.center(frame.view, tip);
  const area = dirty && [...dirty.values()].find((a) => a.x < center.x && a.x + a.width > center.x);
  assert.ok(area && area.width < 100 && area.height < 100);
  const jump = dirtyAreas(prev, { ...frame, preview: [tip] });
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
  const expected = dirtyAreas(prev, { ...frame, layers: local.layers });
  assert.ok(expected && expected.size > 0);
  assert.deepEqual(dirtyTiles(prev, { ...frame, layers: remote.layers }), expected);
});

test('a stroke across a tile corner invalidates all four pieces, including on cancellation', () => {
  const base = { ...frame, view: { x: 311, y: 312, cellSize: 15 } };
  const preview = { ...base, preview: [change(0, 0)] };
  const dirty = dirtyAreas(base, preview);
  assert.ok(dirty);
  assert.deepEqual([...dirty.keys()], [0, 1, 5, 6]);
  assert.deepEqual(dirtyTiles(preview, base), dirty);
  assert.equal(dirtyTiles(preview, { ...preview, emojiVersion: 1 }), 'all');
});

test('moving an eraser repaints only the cells that change between marked and unmarked', () => {
  const marking = (...cells: string[]) => ({
    ...frame,
    erasing: { layer: 'terrain', cells: new Set(cells) },
  });
  const one = dirtyAreas(frame, { ...frame, preview: [change(70, 30)] });
  assert.deepEqual(dirtyTiles(frame, marking('70,30')), one);
  assert.deepEqual(dirtyTiles(marking('70,30'), frame), one);
  assert.deepEqual(dirtyTiles(marking('1,1'), marking('1,1', '70,30')), one);
  assert.equal(dirtyAreas(marking('1,1'), marking('1,1')).size, 0);
  const otherLayer = { ...frame, erasing: { layer: 'object', cells: new Set(['70,30']) } };
  assert.deepEqual(dirtyTiles(marking('70,30'), otherLayer), one);
});

test('lookup previews preserve neighboring notes and shadow erasures without touching the map', () => {
  const base = applyChanges(map, [change(0, 0), change(1, 0)]);
  const layers = previewLayers(base.layers, [{ ...change(0, 0), after: null }, change(2, 0)]);
  const note = noteLayerFinder(layers, true, 'square');
  assert.equal(note(0, 0), null);
  assert.equal(note(1, 0), 'terrain');
  assert.equal(note(2, 0), 'terrain');
  assert.equal(noteLayerFinder(base.layers, true, 'square')(0, 0), 'terrain');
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
  const stubs = { Path2D: Path };
  stubGlobals(t, stubs);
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
  drawContent(ctx, {
    ...frame,
    layers,
    presentation: { kind: 'shift', focus: 'object', raised: Infinity },
  });
  // The map and the backgrounds of the lower layer.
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

test('an edit to a layer set apart repaints as far as the layer is drawn from its cells', () => {
  const [lowest, , highest] = map.layers.filter(({ kind }) => kind !== 'mask');
  assert.ok(lowest != null && highest != null);
  const edit = (layer: string) => ({ ...frame, preview: [{ ...change(5, 5), layer }] });
  const widthOf = (...frames: Parameters<typeof dirtyTiles>) => {
    const [area] = dirtyAreas(...frames).values();
    return area!.width;
  };
  const presentation = { kind: 'shift', focus: map.layers[1]!.id, raised: 1 } as const;
  for (const layer of [lowest.id, highest.id]) {
    const shifted = widthOf({ ...frame, presentation }, { ...edit(layer), presentation });
    assert.ok(shifted > widthOf(frame, edit(layer)));
  }
});

test('a player does not see the focused layer under a mask that the parts above it cover', (t) => {
  const created = createGridMap(4, 4, 'square');
  const [terrain, mask, creature] = created.layers;
  assert.ok(terrain != null && mask != null && creature != null);
  const square = {
    ...created,
    layers: created.layers.map((layer) =>
      layer === mask ? { ...layer, kind: 'mask' as const } : layer,
    ),
  };
  const put = (layer: string, text: string, bg: string | null): CellChange => ({
    layer,
    x: 1,
    y: 1,
    before: null,
    after: { bg, fg: null, badge: '', text },
  });
  const { layers } = applyChanges(square, [
    put(terrain.id, 'low', null),
    put(mask.id, '', null),
    // Text and a background make the visible parts complete above the mask.
    put(creature.id, 'top', '#123456'),
  ]);
  const drawn: string[] = [];
  // Stands in for the canvas, the paths and the page at once: all that matters is the text.
  const recorder: unknown = new Proxy(function () {}, {
    apply: () => recorder,
    get: (_, name) =>
      name === 'fillText' || name === 'strokeText'
        ? (text: string) => drawn.push(text)
        : name === 'width' || name === 'height'
          ? 8
          : recorder,
    set: () => true,
    construct: () => recorder as object,
  });
  const stubs = { Path2D: recorder, document: { createElement: () => recorder } };
  stubGlobals(t, stubs);
  const draw = (gmMode: boolean) => {
    drawn.length = 0;
    drawContent(recorder as CanvasRenderingContext2D, {
      ...frame,
      map: square,
      layout: layoutFor(square),
      layers,
      view: { cellSize: 48, x: 100, y: 100 },
      gmMode,
      presentation: { kind: 'shift', focus: terrain.id, raised: Infinity },
    });
    return drawn.join(' ');
  };
  assert.match(draw(false), /top/);
  assert.doesNotMatch(draw(false), /low/);
  assert.match(draw(true), /low/);
});

test('a sheet holds one layer, with the backgrounds others cover but nothing under a mask', (t) => {
  const created = createGridMap(4, 4, 'square');
  const [terrain, creature, mask] = created.layers;
  assert.ok(terrain != null && creature != null && mask != null);
  const square = {
    ...created,
    layers: created.layers.map((layer) =>
      layer === mask ? { ...layer, kind: 'mask' as const } : layer,
    ),
  };
  const put = (layer: string, x: number, text: string, bg: string | null): CellChange => ({
    layer,
    x,
    y: 0,
    before: null,
    after: { bg, fg: null, badge: '', text },
  });
  const { layers } = applyChanges(square, [
    put(terrain.id, 0, 'low', '#111111'),
    put(creature.id, 0, 'top', '#222222'),
    put(terrain.id, 1, 'lost', '#333333'),
    put(mask.id, 1, '', '#444444'),
  ]);
  let fillStyle: unknown;
  const drawn = new Set<unknown>();
  const recorder: unknown = new Proxy(function () {}, {
    apply: () => recorder,
    get: (_, name) => {
      if (name === 'fill' || name === 'fillRect') return () => drawn.add(fillStyle);
      if (name === 'fillText') return (text: string) => drawn.add(text);
      return recorder;
    },
    set: (_, name, value) => {
      if (name === 'fillStyle') fillStyle = value;
      return true;
    },
    construct: () => recorder as object,
  });
  stubGlobals(t, { Path2D: recorder });
  const drawnOn = (layer: string, hasGround: boolean) => {
    drawn.clear();
    drawContent(recorder as CanvasRenderingContext2D, {
      ...frame,
      map: square,
      layout: layoutFor(square),
      layers,
      view: { cellSize: 48, x: 100, y: 100 },
      gmMode: false,
      sheet: { layer, hasGround },
    });
    return [...drawn];
  };
  assert.deepEqual(drawnOn(terrain.id, true), [MAP_BACKGROUND, '#111111']);
  assert.deepEqual(drawnOn(creature.id, false), ['#222222', 'top']);
  assert.deepEqual(drawnOn(mask.id, false), ['#444444']);
});

test('cells below the minimum text size still show walls', (t) => {
  const square = createGridMap(4, 4, 'square');
  const wallColor = '#111111';
  const put = (x: number, text: string, fg: string): CellChange => ({
    layer: square.layers[0]!.id,
    x,
    y: 0,
    before: null,
    after: { bg: null, fg, badge: '', text },
  });
  const { layers } = applyChanges(square, [put(0, '━', wallColor), put(2, 'word', '#222222')]);
  const usedColors = new Set<unknown>();
  const texts = new Set<string>();
  const recorder: unknown = new Proxy(function () {}, {
    apply: () => recorder,
    get: (_, name) =>
      name === 'fillText'
        ? (text: string) => texts.add(text)
        : name === 'width' || name === 'height'
          ? 8
          : recorder,
    set: (_, name, value) => {
      if (name === 'fillStyle' || name === 'strokeStyle') usedColors.add(value);
      return true;
    },
    construct: () => recorder as object,
  });
  stubGlobals(t, { Path2D: recorder, document: { createElement: () => recorder } });
  const draw = (cellSize: number) => {
    usedColors.clear();
    texts.clear();
    drawContent(recorder as CanvasRenderingContext2D, {
      ...frame,
      map: square,
      layout: layoutFor(square),
      layers,
      view: { cellSize, x: 0, y: 0 },
      gmMode: false,
      minTextCellSize: 20,
    });
    return { showsWall: usedColors.has(wallColor), showsText: texts.size > 0 };
  };
  assert.deepEqual(draw(19), { showsWall: true, showsText: false });
  assert.deepEqual(draw(20), { showsWall: true, showsText: true });
});

const rendererOnFakePage = (t: TestContext) => {
  // Disposed before the globals are restored.
  const renderer = new ContentRenderer();
  t.after(() => renderer.dispose());
  let paints = 0;
  let requestedFrames = 0;
  const context: unknown = new Proxy(function () {}, {
    apply: () => context,
    get: (_, name) => (name === 'clearRect' ? () => paints++ : context),
    set: () => true,
  });
  class FakeElement extends EventTarget {
    style = {};
    width = 0;
    height = 0;
    parentNode: FakeElement | null = null;
    append(child: FakeElement) {
      child.parentNode = this;
    }
    remove() {
      this.parentNode = null;
    }
    getContext() {
      return context;
    }
  }
  const canvases: FakeElement[] = [];
  const stubs = {
    document: {
      createElement: (name: string) => {
        const element = new FakeElement();
        if (name === 'canvas') canvases.push(element);
        return element;
      },
    },
    window: { setTimeout: () => 0, clearTimeout() {} },
    // Tiles off screen are painted between frames, which never come here.
    requestAnimationFrame: () => ++requestedFrames,
    cancelAnimationFrame() {},
    Path2D: class {
      moveTo() {}
      lineTo() {}
    },
  };
  for (const [name, value] of Object.entries(stubs)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  const container = new FakeElement() as unknown as HTMLDivElement;
  const focus = map.layers[1]!.id;
  const paintsFor = (next: Parameters<ContentRenderer['draw']>[1]) => {
    paints = 0;
    renderer.draw(container, next, { focus, progress: 0 }, false);
    return paints;
  };
  const risen = (raised: number, base: typeof frame = frame) => ({
    ...base,
    presentation: { kind: 'shift', focus, raised } as const,
  });
  const preparesOffscreen = (next: Parameters<ContentRenderer['draw']>[1]) => {
    const before = requestedFrames;
    paintsFor(next);
    return requestedFrames > before;
  };
  return { canvases, paintsFor, preparesOffscreen, risen };
};

test('tiles emptied by a GPU reset are repainted, on screen or hidden', (t) => {
  const { canvases, paintsFor, risen } = rendererOnFakePage(t);
  const visible = paintsFor(frame);
  assert.ok(visible > 0);
  assert.equal(paintsFor(frame), 0);

  const stillTiles = [...canvases];
  for (const canvas of stillTiles) canvas.dispatchEvent(new Event('contextrestored'));
  assert.equal(paintsFor(frame), visible);

  assert.ok(paintsFor(risen(1)) > 0);
  for (const canvas of stillTiles) canvas.dispatchEvent(new Event('contextrestored'));
  assert.equal(paintsFor(frame), visible);
});

test('layers pass the levels they have been through without repainting them', (t) => {
  const { paintsFor, risen } = rendererOnFakePage(t);
  const visible = paintsFor(frame);
  assert.equal(paintsFor(risen(1)), visible);
  assert.equal(paintsFor(risen(2)), visible);
  assert.equal(paintsFor(risen(1)), 0);
  assert.equal(paintsFor(frame), 0);

  const { layers } = applyChanges(map, [change(5, 5)]);
  const edited = paintsFor(risen(2, { ...frame, layers }));
  assert.ok(edited > 0 && edited < visible);
  assert.equal(paintsFor(risen(1, { ...frame, layers })), edited);
});

test('a level that was painted at another zoom is painted again, not stretched', (t) => {
  const { paintsFor, risen } = rendererOnFakePage(t);
  paintsFor(risen(1));
  const zoomed = { ...frame, view: { ...frame.view, cellSize: 16 } };
  const visible = paintsFor(zoomed);
  assert.ok(visible > 0);
  assert.ok(paintsFor(risen(1, zoomed)) >= visible);
});

test('only the level where the layers come to rest prepares the tiles off screen', (t) => {
  const { preparesOffscreen } = rendererOnFakePage(t);
  const largerThanScreen = { ...frame, view: { ...frame.view, cellSize: 60 } };
  assert.ok(preparesOffscreen(largerThanScreen));
  const fromBelow = (raised: number) =>
    preparesOffscreen({
      ...largerThanScreen,
      presentation: { kind: 'shift', focus: map.layers[0]!.id, raised },
    });
  assert.ok(!fromBelow(1));
  assert.ok(fromBelow(map.layers.length - 1));
});
