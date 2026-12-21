import assert from 'node:assert/strict';
import test from 'node:test';
import { createGridMap, type Cell, type GridMap } from '../model';
import { project } from './projection';
import { PROP_MODELS, propGeometries, propModelOf, propPlacer } from './propModels';

const sheetsOf = (grid: GridMap['grid'], texts: Record<string, string>, badge = '') => {
  const base = { ...createGridMap(3, 3), grid };
  const cells: Record<string, Cell> = {};
  for (const [key, text] of Object.entries(texts)) cells[key] = { text, badge, bg: null, fg: null };
  return project(base, [{ ...base.layers[0]!, cells }], false).sheets;
};
const tileOf = (text: string, badge = '', grid: GridMap['grid'] = 'square') =>
  sheetsOf(grid, { '0,0': text }, badge)[0]!.tiles.get(0)!;

test('every registered symbol resolves to the same model with or without a badge', () => {
  const seen = new Set<string>();
  for (const model of PROP_MODELS) {
    assert.ok(model.symbols.length);
    for (const symbol of model.symbols) {
      assert.ok(!seen.has(symbol), symbol);
      seen.add(symbol);
      assert.equal(propModelOf(tileOf(symbol)), model, symbol);
      assert.equal(propModelOf(tileOf(symbol, '2')), model, symbol);
    }
  }
});

test('only a bare known symbol becomes a model', () => {
  assert.ok(propModelOf(tileOf('📦')));
  assert.ok(propModelOf(tileOf('🪧 Weathered Signpost\nPoints north.')));
  assert.ok(propModelOf(tileOf('📦\nFull of rope')));
  assert.equal(propModelOf(tileOf('', '2')), undefined);
  assert.equal(propModelOf(tileOf('🐺', '2')), undefined);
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
    ['⛩️', '⛩', '鸟居', '鳥居'],
    ['🪟', '窗', '窗户', '窗戶'],
    ['📦', '箱'],
    ['⚰️', '⚰', '棺材'],
    ['📚', '书堆', '書堆'],
    ['📜', '卷轴', '卷軸'],
    ['🛏️', '🛏', '床'],
    ['🌫️', '🌫', '雾', '霧', '雾气', '霧氣'],
    ['🌾', '稻穗'],
    ['🌿', '草药', '草藥'],
    ['🪵', '原木', '木柴'],
    ['🛋️', '🛋', '沙发', '沙發'],
    ['🍺', '啤酒'],
    ['🍷', '红酒', '紅酒', '葡萄酒'],
    ['🛢️', '🛢', '桶', '木桶', '油桶'],
    ['🪜', '梯', '梯子', '木梯'],
    ['🪨', '石'],
    ['⛺', '⛺️', '帐篷', '帳篷'],
    ['山', '⛰️', '⛰'],
    ['🏔️', '🏔', '雪山'],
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
    const { detailed: geometry } = propGeometries(model, tile.corners);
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
      const { detailed: geometry } = propGeometries(model, tile.corners);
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

test('doors, windows and torii line up with the walls they interrupt', () => {
  for (const symbol of ['🚪', '🪟', '⛩️']) {
    const yaw = (grid: GridMap['grid'], neighbors: Record<string, string>) => {
      const sheets = sheetsOf(grid, { ...neighbors, '1,1': symbol });
      const tile = [...sheets[0]!.tiles.values()].find(({ inline }) => inline === symbol)!;
      return Math.round(Math.abs((propPlacer(grid, sheets)(tile).yaw * 180) / Math.PI));
    };
    assert.equal(yaw('square', {}), 0);
    assert.equal(yaw('square', { '0,1': '━', '2,1': '━' }), 0);
    assert.equal(yaw('square', { '1,0': '┃', '1,2': '┃' }), 90);
    assert.equal(yaw('square', { '1,0': '╵', '1,2': '╷' }), 90);
    assert.equal(yaw('square', { '1,0': '🧱', '1,2': '🧱' }), 90);
    assert.equal(yaw('square', { '1,0': '━', '1,2': '━' }), 0);
    assert.equal(yaw('hex', { '1,0': '🧱' }), 60);
  }
});

test('a model turns its front to where its cell faces, unless walls hold it', () => {
  const placed = (grid: GridMap['grid'], texts: Record<string, string>) => {
    const sheets = sheetsOf(grid, texts);
    const tile = [...sheets[0]!.tiles.values()].find(({ x, y }) => x === 1 && y === 1)!;
    const { yaw, facesViewer } = propPlacer(grid, sheets)(tile);
    return { degrees: Math.round((yaw * 180) / Math.PI), facesViewer };
  };
  assert.deepEqual(placed('square', { '1,1': '🪑 [→]' }), { degrees: 90, facesViewer: false });
  assert.deepEqual(placed('square', { '1,1': '🪑 [↑]' }), { degrees: 180, facesViewer: false });
  assert.deepEqual(placed('hex', { '1,1': '🪑 [↘]' }), { degrees: 30, facesViewer: false });
  assert.deepEqual(placed('square', { '1,1': '🚪 [→]', '1,0': '┃', '1,2': '┃' }), {
    degrees: -90,
    facesViewer: false,
  }); // Bricks keep to the outline of their cell.
  assert.deepEqual(placed('square', { '1,1': '🧱 [↘]' }), { degrees: 0, facesViewer: false });
});

test('models with a front face the viewer unless walls hold them', () => {
  const facesViewer = (texts: Record<string, string>) => {
    const sheets = sheetsOf('square', texts);
    const tile = [...sheets[0]!.tiles.values()].find(({ x, y }) => x === 1 && y === 1)!;
    return propPlacer('square', sheets)(tile).facesViewer;
  };
  for (const symbol of [
    '🪧',
    '🪜',
    '📚',
    '📜',
    '🛏️',
    '🛋️',
    '🍺',
    '🍷',
    '⛺',
    '📦',
    '💰',
    '🔥',
    '🕯️',
  ])
    assert.ok(facesViewer({ '1,1': symbol }), symbol);
  for (const symbol of ['🌳', '💎', '🧱', '⚰️', '🌾'])
    assert.ok(!facesViewer({ '1,1': symbol }), symbol);
  for (const symbol of ['🚪', '🪟', '⛩️']) {
    assert.ok(facesViewer({ '1,1': symbol }));
    assert.ok(!facesViewer({ '0,1': '━', '1,1': symbol }));
    assert.ok(!facesViewer({ '0,1': '╴', '1,1': symbol, '2,1': '╶' }));
    assert.ok(facesViewer({ '1,0': '━', '1,1': symbol, '1,2': '━' }));
    assert.ok(facesViewer({ '1,0': '╴', '1,1': symbol, '1,2': '╶' }));
  }
  assert.ok(facesViewer({ '0,1': '━', '1,1': '📦' }));
});

test('overview silhouettes are smaller meshes with vertex colors', () => {
  for (const model of PROP_MODELS) {
    if (!model.overview) continue;
    const symbol = model.symbols[0]!;
    const tile = tileOf(symbol);
    const { detailed: full, overview: simple } = propGeometries(model, tile.corners);
    assert.ok(simple);
    const vertices = simple.getAttribute('position').count;
    assert.ok(vertices > 0 && full.getAttribute('position').count > vertices, symbol);
    assert.equal(simple.getAttribute('color').count, vertices);
    simple.dispose();
    full.dispose();
  }
});

test('mist retains soft edges and different drift speeds at both detail levels', () => {
  const tile = tileOf('🌫️');
  const model = propModelOf(tile)!;
  for (const geometry of Object.values(propGeometries(model, tile.corners))) {
    assert.ok(geometry);
    const colors = geometry.getAttribute('color');
    const drift = geometry.getAttribute('drift');
    assert.equal(colors.itemSize, 4);
    assert.equal(drift.count, colors.count);
    const alpha = Array.from({ length: colors.count }, (_, i) => colors.getW(i));
    assert.ok(Math.min(...alpha) < 0.01);
    assert.ok(Math.max(...alpha) > 0.5 && Math.max(...alpha) < 1);
    const speeds = Array.from({ length: drift.count }, (_, i) => drift.getY(i));
    assert.ok(Math.min(...speeds) > 0 && Math.max(...speeds) > 2 * Math.min(...speeds));
    geometry.dispose();
  }
});

test('fire and candle motion leaves the base and wax fixed at every detail level', () => {
  for (const symbol of ['🔥', '🕯️']) {
    const tile = tileOf(symbol);
    const model = propModelOf(tile)!;
    for (const geometry of Object.values(propGeometries(model, tile.corners))) {
      if (!geometry) continue;
      const position = geometry.getAttribute('position');
      const motion = geometry.getAttribute('flicker');
      assert.equal(motion.count, position.count);
      let moving = false;
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) <= (symbol === '🔥' ? 0 : 0.62)) assert.equal(motion.getX(i), 0);
        if (motion.getX(i) > 0) moving = true;
      }
      assert.ok(moving);
      geometry.dispose();
    }
  }
});

test('only the loose leaf moves on detailed trees and overview trees stay still', () => {
  for (const symbol of ['🌲', '🌳']) {
    const tile = tileOf(symbol);
    const model = propModelOf(tile)!;
    const parts = model.parts(tile.corners);
    const leafVertices = parts.at(-1)!.getAttribute('position').count;
    parts.forEach((part) => part.dispose());
    const { detailed, overview } = propGeometries(model, tile.corners);
    const flags = [...detailed.getAttribute('fallingLeaf').array];
    assert.equal(flags.length, detailed.getAttribute('position').count);
    assert.ok(flags.slice(-leafVertices).every((flag) => flag === 1));
    assert.ok(flags.slice(0, -leafVertices).every((flag) => flag === 0));
    const still = overview!.getAttribute('fallingLeaf');
    assert.equal(still.count, overview!.getAttribute('position').count);
    assert.ok(still.array.every((flag) => flag === 0));
    detailed.dispose();
    overview!.dispose();
  }
});

test('grass and grain pivot at the root in both detail meshes', () => {
  for (const symbol of ['草', '🌾']) {
    const tile = tileOf(symbol);
    const model = propModelOf(tile)!;
    for (const part of [...model.parts(tile.corners), model.overview!(tile.corners)]) {
      const hinge = part.getAttribute('hinge');
      assert.equal(hinge.count, part.getAttribute('position').count);
      assert.equal(hinge.getY(0), 0);
      assert.ok(hinge.getZ(0) > 0);
      for (let i = 1; i < hinge.count; i++) {
        assert.equal(hinge.getX(i), hinge.getX(0));
        assert.equal(hinge.getY(i), hinge.getY(0));
        assert.equal(hinge.getZ(i), hinge.getZ(0));
        assert.equal(hinge.getW(i), hinge.getW(0));
      }
      part.dispose();
    }
  }
});

test('herb leaves pivot at their attachment to a stationary stem', () => {
  const tile = tileOf('🌿');
  const model = propModelOf(tile)!;
  const [stem, ...leaves] = model.parts(tile.corners);
  assert.ok(!stem!.hasAttribute('hinge'));
  stem!.dispose();
  for (const leaf of leaves) {
    const hinge = leaf.getAttribute('hinge');
    leaf.computeBoundingBox();
    assert.ok(hinge.getZ(0) > 0);
    assert.equal(hinge.getY(0), leaf.boundingBox!.min.y);
    leaf.dispose();
  }
});
