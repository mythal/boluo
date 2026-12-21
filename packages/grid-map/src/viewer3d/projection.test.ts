import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleLayers } from '../editor/state';
import { createGridMap, viewableLayers, type Layer } from '../model';
import { propModelOf } from './propModels';
import {
  cardFacing,
  DEFAULT_CAMERA_OFFSET,
  effectiveFocus,
  edgeMiddles,
  endpointKey,
  isCardPiece,
  isHiddenByFog,
  layerAccent,
  overlapPinOffset,
  project,
  sideFacing,
  sharedEdges,
  stackSheets,
} from './projection';

const base = createGridMap(1, 1);
const layer = (index: number, text: string, badge = '', bg: string | null = null): Layer => ({
  ...base.layers[index]!,
  cells: { '0,0': { text, badge, bg, fg: null } },
});

test('masks remove hidden pieces, walls and badges before geometry or picking', () => {
  const mask: Layer = { ...layer(0, '', '', '#aaaaaa'), id: 'fog', kind: 'mask' };
  const draft: Layer = { ...layer(2, 'secret', '1'), id: 'draft', kind: 'draft' };
  const map = { ...base, layers: [layer(0, '┌'), layer(1, 'chest', '2'), mask, draft] };
  const shown = (layers: readonly Layer[], gm: boolean) =>
    project(map, layers, gm).sheets.flatMap((sheet) => [...sheet.tiles.values()]);
  const player = shown(visibleLayers(map, new Set()), false);
  assert.equal(player.length, 1);
  assert.equal(player[0]!.parts?.mask, 'fog');
  assert.equal(player[0]!.parts?.bg?.value, '#aaaaaa');
  assert.equal(isCardPiece(player[0]!), false);
  assert.deepEqual(player[0]!.arms, []);
  const gm = shown(visibleLayers(map, new Set(), true), true);
  assert.deepEqual(
    gm.map((tile) => tile.text),
    ['┌', 'chest', '', 'secret'],
  );
  const above = shown(
    viewableLayers({ ...map, layers: [...map.layers, layer(2, 'visible')] }, false),
    false,
  );
  assert.deepEqual(
    above.map((tile) => tile.text),
    ['', 'visible'],
  );
});

for (const [grid, glyph] of [
  ['square', '┌'],
  ['hex', '─E,W'],
  ['flat-hex', '─N,S'],
] as const) {
  test(grid + ' walls reach the edges even on a creature layer', () => {
    const cell = project({ ...base, grid }, [layer(2, glyph)], false).sheets[0]!.tiles.get(0)!;
    assert.equal(isCardPiece(cell), false);
    assert.equal(cell.arms.length, 2);
    for (const arm of cell.arms) assert.ok(Math.abs(Math.hypot(arm.x, arm.y) - 0.5) < 0.0001);
  });
}

test('F8 preserves independent sources and drops everything below the highest player mask', () => {
  const map = createGridMap(6, 8);
  const atF8 = (
    id: string,
    text: string,
    badge = '',
    bg: string | null = null,
    kind: Layer['kind'] = 'normal',
  ): Layer => ({
    ...layer(0, ''),
    id,
    kind,
    name: { kind: 'custom', text: '同名' },
    cells: { '5,7': { text, badge, bg, fg: null } },
  });
  const tree = atF8('yard', '树', '', '#bbccaa');
  const guard = atF8('guard', '甲', '2');
  const turn = atF8('turn', '', '3');
  const data = project(map, [tree, guard, turn], false);
  assert.deepEqual(
    data.sheets.map((s) => s.tiles.get(47)?.parts?.badge?.value),
    [undefined, '2', '3'],
  );
  const stack = [
    tree,
    atF8('fog', '隐藏', '', '#889999', 'mask'),
    guard,
    atF8('fog2', '', '', null, 'mask'),
    turn,
    atF8('draft', 'secret', '', null, 'draft'),
  ];
  const player = project(map, viewableLayers({ ...map, layers: stack }, false), false);
  assert.deepEqual(
    player.sheets.map((s) => s.tiles.size),
    [0, 0, 0, 1, 1],
  );
  assert.equal(player.sheets[3]!.tiles.get(47)!.parts?.mask, 'fog2');
  assert.equal(project(map, stack, true).sheets.filter((s) => s.tiles.size).length, 6);
});

test('focus follows layer IDs across reordering, deletion and single layer', () => {
  const a = layer(0, '树');
  const b = layer(1, '树');
  assert.equal(effectiveFocus(a.id, [b, a]), a.id);
  assert.equal(effectiveFocus(a.id, [b]), null);
  assert.equal(effectiveFocus(a.id, [a]), null);
  assert.equal(effectiveFocus(null, [a, b]), null);
  assert.equal(project(base, [], false).sheets.length, 0);
});

test('card classification, accents, and overlap pin offsets behave consistently', () => {
  const terrainPlain = project(base, [layer(0, '草')], false).sheets[0]!.tiles.get(0)!;
  const terrainEmoji = project(base, [layer(0, '🌲')], false).sheets[0]!.tiles.get(0)!;
  const wallTile = project(base, [layer(0, '┌')], false).sheets[0]!.tiles.get(0)!;
  const badgeOnly = project(base, [layer(0, ''), layer(1, '', '3')], false).sheets[1]!.tiles.get(
    0,
  )!;

  assert.equal(isCardPiece(terrainPlain), true);
  assert.equal(isCardPiece(terrainEmoji), true);
  assert.equal(isCardPiece(badgeOnly), true);
  assert.equal(isCardPiece(wallTile), false);
  const wallBadge = project(base, [layer(0, '┌', '3')], false).sheets[0]!.tiles.get(0)!;
  assert.equal(isCardPiece(wallBadge), true);

  const pureFacing = project(base, [layer(0, '[↑]')], false).sheets[0]!.tiles.get(0)!;
  assert.equal(isCardPiece(pureFacing), false);
  assert.equal(pureFacing.inline, '');
  assert.equal(pureFacing.text, '[↑]');

  const facedWizard = project(base, [layer(2, '🧙 [↗]')], false).sheets[0]!.tiles.get(0)!;
  assert.equal(isCardPiece(facedWizard), true);
  assert.equal(facedWizard.inline, '🧙');

  const facedChair = project(base, [layer(1, '🪑 [→]')], false).sheets[0]!.tiles.get(0)!;
  assert.equal(facedChair.inline, '🪑');
  assert.ok(propModelOf(facedChair) != null);

  assert.deepEqual(overlapPinOffset(0, 1), { towardCameraRight: 0, lift: 0 });
  for (const count of [2, 3, 5]) {
    let prevLift = 0;
    for (let i = 0; i < count; i++) {
      const offset = overlapPinOffset(i, count);
      assert.ok(offset.lift > prevLift, `overlapping pin ${i}/${count} climbs steadily`);
      assert.equal(Math.sign(offset.towardCameraRight), i % 2 === 0 ? -1 : 1);
      prevLift = offset.lift;
    }
  }

  assert.equal(layerAccent('draft', 0), '#0284c7');
  assert.equal(layerAccent('mask', 0), '#64748b');
  const normalAccents = new Set(Array.from({ length: 8 }, (_, i) => layerAccent('normal', i)));
  assert.equal(normalAccents.size, 8);
});

test('mask text and pieces above the mask stand on the fog, covered pieces stay below it', () => {
  const fog: Layer = {
    ...layer(0, ''),
    id: 'fog',
    kind: 'mask',
    cells: { '0,0': { text: '雾', badge: '2', bg: '#aaaaaa', fg: '#112233' } },
  };
  const layers = [layer(0, '箱', '', '#bbccaa'), fog, layer(2, '甲', '', '#ccddee')];

  const player = project(base, layers, false);
  const own = player.sheets[1]!.tiles.get(0)!;
  assert.equal(isCardPiece(own), true);
  assert.deepEqual(
    [own.text, own.parts?.text?.value.fg, own.parts?.badge?.value],
    ['雾', '#112233', '2'],
  );
  assert.equal(player.sheets[0]!.tiles.size, 0);
  const seen = stackSheets(player.sheets);
  assert.deepEqual(
    seen.placements.map((p) => p[0]?.level),
    [undefined, 1, 1],
  );
  assert.ok(seen.levelTops.get(0)![1]! > 0.86);

  const gm = stackSheets(project(base, layers, true).sheets);
  assert.deepEqual(
    gm.placements.map((p) => p[0]?.level),
    [0, 1, 1],
  );
  const [ground, top] = gm.levelTops.get(0)!;
  assert.ok(ground! < 0.1 && top! > ground! + 0.86);
});

const deg = Math.PI / 180;
const facing = (grid: 'square' | 'hex', azimuth: number, current: number | null = null) =>
  Math.round(cardFacing(grid, azimuth * deg, current == null ? null : current * deg) / deg);

test('cards face the nearest grid direction and hold it slightly past the midpoint', () => {
  assert.equal(facing('square', 25), 0);
  assert.equal(facing('square', 40), 45);
  assert.equal(facing('square', 80), 90);
  assert.equal(facing('square', 34, 0), 0);
  assert.equal(facing('square', 36, 0), 45);
  assert.equal(facing('square', 28, 45), 45);
  assert.equal(facing('square', -320), -315);
  assert.equal(facing('hex', 35), 60);
  assert.equal(facing('hex', -33, 0), 0);
  assert.equal(facing('hex', -35, 0), -60);
});

test('models with a front only face grid sides', () => {
  const side = (grid: 'square' | 'hex', azimuth: number, current: number | null = null) =>
    Math.round(sideFacing(grid, azimuth * deg, current == null ? null : current * deg) / deg);
  assert.equal(side('square', 40), 0);
  assert.equal(side('square', 50), 90);
  assert.equal(side('square', 48, 0), 0);
  assert.equal(side('square', 50, 0), 90);
  assert.equal(side('square', -320), -360);
  assert.equal(side('hex', 35), 60);
});

test('in the default view and its quarter turns cards line up whatever they faced before', () => {
  const defaultAzimuth = Math.atan2(DEFAULT_CAMERA_OFFSET.x, DEFAULT_CAMERA_OFFSET.z) / deg;
  for (const turn of [-90, 0, 90, 180]) {
    for (const before of [turn - 45, turn, turn + 45]) {
      assert.equal(facing('square', turn + defaultAzimuth, before), turn);
    }
  }
});

test('every grid gives tiles clockwise corners, so prisms face outwards', () => {
  for (const grid of ['square', 'hex', 'flat-hex'] as const) {
    const data = project({ ...base, grid }, [layer(0, '', '', '#aabbcc')], false);
    const { corners } = data.sheets[0]!.tiles.get(0)!;
    const area = corners.reduce((sum, a, i) => {
      const b = corners[(i + 1) % corners.length]!;
      return sum + a.x * b.y - b.x * a.y;
    }, 0);
    assert.ok(area > 0, grid);
  }
});

test('fog hides what lies below it from players only', () => {
  const fog: Layer = { ...layer(1, '', '', '#8796ae'), kind: 'mask' };
  const layers = [layer(0, 'A'), fog, layer(2, 'B')];
  const tile = project(base, [layer(0, 'A')], false).sheets[0]!.tiles.get(0)!;
  const hidden = (gm: boolean) =>
    layers.map((_, i) => isHiddenByFog(project(base, layers, gm), i, tile));
  assert.deepEqual(hidden(false), [true, false, false]);
  assert.deepEqual(hidden(true), [false, false, false]);
});

test('floor sides are culled only against a tile sharing that exact edge', () => {
  const floor = layer(0, '', '', '#abcdef');
  const cell = floor.cells['0,0']!;
  for (const grid of ['square', 'hex', 'flat-hex'] as const) {
    const data = project(
      { ...base, width: 3, height: 3, grid },
      [
        {
          ...floor,
          cells: { '0,0': cell, '1,0': cell, '1,1': cell, '2,1': cell, '0,2': cell },
        },
      ],
      false,
    );
    const tiles = [...data.sheets[0]!.tiles.values()];
    const shared = sharedEdges(tiles);
    tiles.forEach((tile, i) => {
      const { center, corners } = tile;
      const middles = edgeMiddles(corners);
      corners.forEach((a, j) => {
        const b = corners[(j + 1) % corners.length]!;
        // Reflect the center across the edge to find the neighboring center.
        const occupied = tiles.some(
          (t) =>
            Math.hypot(t.center.x - center.x - a.x - b.x, t.center.y - center.y - a.y - b.y) < 1e-6,
        );
        assert.equal(
          shared.has(endpointKey(tile, middles[j]!)),
          occupied,
          grid + ' tile ' + i + ' edge ' + j,
        );
      });
    });
  }
});
