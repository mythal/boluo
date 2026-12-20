import assert from 'node:assert/strict';
import test from 'node:test';
import { createGridMap, type Cell, type GridMap } from '../model';
import { project } from './projection';
import { PROP_MODELS, propGeometry, propModelOf, propPlacer } from './propModels';

const sheetsOf = (grid: GridMap['grid'], texts: Record<string, string>, badge = '') => {
  const base = { ...createGridMap(3, 3), grid };
  const cells: Record<string, Cell> = {};
  for (const [key, text] of Object.entries(texts)) cells[key] = { text, badge, bg: null, fg: null };
  return project(base, [{ ...base.layers[0]!, cells }], false).sheets;
};
const tileOf = (text: string, badge = '', grid: GridMap['grid'] = 'square') =>
  sheetsOf(grid, { '0,0': text }, badge)[0]!.tiles.get(0)!;

test('every registered symbol resolves to one model unless the cell has a badge', () => {
  const seen = new Set<string>();
  for (const model of PROP_MODELS) {
    assert.ok(model.symbols.length);
    for (const symbol of model.symbols) {
      assert.ok(!seen.has(symbol), symbol);
      seen.add(symbol);
      assert.equal(propModelOf(tileOf(symbol)), model, symbol);
      assert.equal(propModelOf(tileOf(symbol, '2')), undefined, symbol);
    }
  }
});

test('only a bare known symbol becomes a model', () => {
  assert.ok(propModelOf(tileOf('📦')));
  assert.ok(propModelOf(tileOf('🪧 Weathered Signpost\nPoints north.')));
  assert.ok(propModelOf(tileOf('📦\nFull of rope')));
  assert.equal(propModelOf(tileOf('??')), undefined);
  assert.equal(propModelOf(tileOf('蜡烛台')), undefined);
  assert.equal(propModelOf(tileOf('🧙')), undefined);
  assert.equal(propModelOf(tileOf('📦📦')), undefined);
  assert.equal(propModelOf(tileOf('石门')), undefined);
});

test('simplified, traditional and emoji symbols share a model', () => {
  for (const [symbol, ...others] of [
    ['🌳', '树', '樹'],
    ['🚪', '门', '門'],
    ['📦', '箱'],
    ['🪨', '石'],
    ['山', '⛰️', '⛰'],
    ['🕳️', '🕳'],
    ['🗝️', '🗝'],
    ['蜡烛', '蠟燭', '🕯️', '🕯'],
    ['蘑菇', '🍄'],
    ['!', '！'],
    ['?', '？'],
    ['‼', '‼️'],
    ['⁉', '⁉️'],
  ] as const) {
    const model = propModelOf(tileOf(symbol));
    assert.ok(model);
    for (const other of others) assert.equal(propModelOf(tileOf(other)), model);
  }
});

test('punctuation fits around the camera-facing pivot', () => {
  for (const symbol of ['!', '！', '?', '？', '❗', '❕', '❓', '❔', '‼️', '⁉️']) {
    const tile = tileOf(symbol);
    const model = propModelOf(tile)!;
    assert.equal(model.stance, 'marker');
    const geometry = propGeometry(model, tile.corners);
    geometry.computeBoundingSphere();
    assert.ok(geometry.boundingSphere!.radius < 0.6, symbol);
    geometry.dispose();
  }
});

test('scenery stays inside its cell and only the key floats above the ground', () => {
  for (const grid of ['square', 'hex', 'flat-hex'] as const) {
    for (const model of PROP_MODELS) {
      if (model.stance === 'marker') continue;
      const symbol = model.symbols[0]!;
      const tile = tileOf(symbol, '', grid);
      const geometry = propGeometry(model, tile.corners);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      geometry.dispose();
      if (symbol === '🗝️') assert.ok(min.y > 0.2 && min.y < 0.4, `key floats at ${min.y}`);
      else assert.ok(min.y > -0.15 && min.y <= 0.01, `${symbol} starts at ${min.y}`);
      const reach = Math.max(...tile.corners.flatMap(({ x, y }) => [x, y]));
      const extent = Math.max(-min.x, -min.z, max.x, max.z);
      assert.ok(extent <= reach + 1e-6, `${symbol} reaches ${extent} in a ${grid} cell`);
    }
  }
});

const doorYaw = (grid: GridMap['grid'], texts: Record<string, string>) => {
  const sheets = sheetsOf(grid, texts);
  const { yaw } = propPlacer(sheets)(
    [...sheets[0]!.tiles.values()].find(({ inline }) => inline === '🚪')!,
  );
  return Math.round(Math.abs((yaw * 180) / Math.PI));
};

test('a door lines up with the walls it interrupts', () => {
  assert.equal(doorYaw('square', { '1,1': '🚪' }), 0);
  assert.equal(doorYaw('square', { '0,1': '━', '1,1': '🚪', '2,1': '━' }), 0);
  assert.equal(doorYaw('square', { '1,0': '┃', '1,1': '🚪', '1,2': '┃' }), 90);
  assert.equal(doorYaw('square', { '1,0': '╵', '1,1': '🚪', '1,2': '╷' }), 90);
  assert.equal(doorYaw('square', { '1,0': '🧱', '1,1': '🚪', '1,2': '🧱' }), 90);
  assert.equal(doorYaw('square', { '1,0': '━', '1,1': '🚪', '1,2': '━' }), 0);
  assert.equal(doorYaw('hex', { '1,0': '🧱', '1,1': '🚪' }), 60);
});

test('models with a front face the viewer unless walls hold them', () => {
  const facesViewer = (texts: Record<string, string>) => {
    const sheets = sheetsOf('square', texts);
    const tile = [...sheets[0]!.tiles.values()].find(({ x, y }) => x === 1 && y === 1)!;
    return propPlacer(sheets)(tile).facesViewer;
  };
  for (const symbol of ['🪧', '📦', '💰', '🚪', '🔥', '🕯️'])
    assert.ok(facesViewer({ '1,1': symbol }), symbol);
  for (const symbol of ['🌳', '💎', '🧱']) assert.ok(!facesViewer({ '1,1': symbol }), symbol);
  assert.ok(!facesViewer({ '0,1': '━', '1,1': '🚪' }));
  assert.ok(!facesViewer({ '0,1': '╴', '1,1': '🚪', '2,1': '╶' }));
  assert.ok(facesViewer({ '1,0': '━', '1,1': '🚪', '1,2': '━' }));
  assert.ok(facesViewer({ '1,0': '╴', '1,1': '🚪', '1,2': '╶' }));
  assert.ok(facesViewer({ '0,1': '━', '1,1': '📦' }));
});

test('overview silhouettes are smaller meshes with vertex colors', () => {
  for (const model of PROP_MODELS) {
    if (!model.overview) continue;
    const symbol = model.symbols[0]!;
    const tile = tileOf(symbol);
    const simple = model.overview(tile.corners);
    const full = propGeometry(model, tile.corners);
    const vertices = simple.getAttribute('position').count;
    assert.ok(vertices > 0 && full.getAttribute('position').count > vertices, symbol);
    assert.equal(simple.getAttribute('color').count, vertices);
    simple.dispose();
    full.dispose();
  }
});
