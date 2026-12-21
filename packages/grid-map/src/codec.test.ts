import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { applyChanges, applyCommand, invertCommand } from './command';
import { GridMapDecodeError, decodeGridMap, decodeGridMapSize, encodeGridMap } from './codec';
import {
  type Cell,
  type GridMap,
  MAX_MAP_SIZE,
  createGridMap,
  defaultLayerOf,
  gridMapEquals,
} from './model';
import { removeLayerCommand } from './operations';

const cell = (partial: Partial<Cell>): Cell => ({
  text: '',
  badge: '',
  fg: null,
  bg: null,
  ...partial,
});

const sampleMap = (): GridMap => {
  const wall = cell({ text: '#', fg: '#112233', bg: '#445566' });
  const map = createGridMap(4, 3, 'hex');
  return applyChanges(map, [
    { layer: 'terrain', x: 0, y: 0, before: null, after: wall },
    { layer: 'terrain', x: 1, y: 0, before: null, after: wall },
    { layer: 'terrain', x: 3, y: 1, before: null, after: wall },
    { layer: 'object', x: 2, y: 2, before: null, after: cell({ text: '🚪', badge: 'A1' }) },
  ]);
};

const validPayload = {
  schemaVersion: 1,
  grid: 'hex',
  width: 2,
  height: 2,
  dict: [{ bg: '#448866' }],
  layers: [{ id: 'terrain', name: { kind: 'preset', preset: 'terrain' }, runs: [2, 0, 1, 1] }],
};

describe('codec', () => {
  test('round-trips a map', () => {
    const map = sampleMap();
    assert.deepEqual(decodeGridMap(JSON.parse(JSON.stringify(encodeGridMap(map)))), map);
  });

  test('round-trips a flat-hex map', () => {
    const map = createGridMap(3, 2, 'flat-hex');
    assert.deepEqual(decodeGridMap(JSON.parse(JSON.stringify(encodeGridMap(map)))), map);
  });

  test('shares dictionary entries, omits defaults and trailing empty cells', () => {
    const encoded = encodeGridMap(sampleMap());
    assert.deepEqual(encoded.dict, [
      { text: '#', fg: '#112233', bg: '#445566' },
      { text: '🚪', badge: 'A1' },
    ]);
    assert.deepEqual(encoded.layers[0]!.runs, [2, 1, 5, 0, 1, 1]);
    assert.deepEqual(encoded.layers[1]!.runs, [10, 0, 1, 2]);
    assert.deepEqual(encoded.layers[2]!.runs, []);
  });

  test('decodes a hand-written version 1 payload', () => {
    assert.deepEqual(decodeGridMap(validPayload), {
      grid: 'hex',
      width: 2,
      height: 2,
      layers: [
        {
          id: 'terrain',
          name: { kind: 'preset', preset: 'terrain' },
          kind: 'normal',
          icon: null,
          description: '',
          cells: { '0,1': cell({ bg: '#448866' }) },
        },
      ],
      defaultLayer: null,
      log: [],
    });
  });

  test('a map whose default layer was removed round-trips, so undoing the removal restores it', () => {
    const map = sampleMap();
    const removal = removeLayerCommand(map, 'creature')!;
    const removed = applyCommand(map, removal);
    const decoded = decodeGridMap(JSON.parse(JSON.stringify(encodeGridMap(removed))));
    assert.ok(gridMapEquals(decoded, removed));
    assert.equal(defaultLayerOf(decoded).id, 'terrain');
    assert.equal(defaultLayerOf(applyCommand(decoded, invertCommand(removal))).id, 'creature');
  });

  test('an invalid default layer is dropped', () => {
    const encoded = encodeGridMap(sampleMap());
    assert.equal(decodeGridMap({ ...encoded, defaultLayer: 7 }).defaultLayer, null);
    assert.equal(decodeGridMap({ ...encoded, defaultLayer: '' }).defaultLayer, null);
    assert.equal(decodeGridMap({ ...encoded, defaultLayer: 'x'.repeat(65) }).defaultLayer, null);
  });

  test('round-trips version 2 layer metadata and log entries', () => {
    const base = createGridMap(4, 3);
    const map: GridMap = {
      ...base,
      layers: [
        ...base.layers,
        {
          id: 'draft-1',
          name: { kind: 'custom', text: 'Ambush' },
          kind: 'draft',
          icon: 'paw',
          description: 'Second wave',
          cells: {},
        },
        {
          id: 'mask-1',
          name: { kind: 'custom', text: 'Fog' },
          kind: 'mask',
          icon: 'cloud',
          description: '',
          cells: { '1,1': cell({ bg: '#9ca3af' }) },
        },
      ],
      log: [
        { id: 'log-1', at: 1000, actorId: 'u1', actorName: 'GM', action: { kind: 'gm-mode' } },
        {
          id: 'log-2',
          at: 2000,
          actorId: 'u2',
          actorName: 'Alice',
          action: { kind: 'unmask', count: 3, bounds: { x0: 1, y0: 1, x1: 2, y1: 2 } },
        },
      ],
    };
    const encoded = encodeGridMap(map);
    assert.equal(encoded.schemaVersion, 2);
    assert.deepEqual(decodeGridMap(JSON.parse(JSON.stringify(encoded))), map);
  });

  test('normalizes cells', () => {
    const map = decodeGridMap({
      ...validPayload,
      dict: [{ text: ' 🚪 ', fg: '#AABBCC', bg: '#DDEEFF' }, {}],
      layers: [{ id: 'a', name: { kind: 'custom', text: ' A ' }, runs: [1, 1, 1, 2] }],
    });
    assert.deepEqual(map.layers, [
      {
        id: 'a',
        name: { kind: 'custom', text: 'A' },
        kind: 'normal',
        icon: null,
        description: '',
        cells: { '0,0': cell({ text: '🚪', bg: '#ddeeff' }) },
      },
    ]);
  });

  test('rejects invalid data', () => {
    const layer = validPayload.layers[0]!;
    const cases = {
      'unsupported schema version': { schemaVersion: 3 },
      'zero width': { width: 0 },
      'unknown grid kind': { grid: 'triangle' },
      'no layers': { layers: [] },
      'all draft layers': { layers: [{ ...layer, kind: 'draft' }] },
      'invalid layer kind': { layers: [{ ...layer, kind: 'secret' }] },
      'invalid layer icon': { layers: [{ ...layer, icon: 'dragon' }] },
      'invalid color': { dict: [{ bg: 'red' }] },
      'duplicate layer ID': { layers: [layer, { ...layer, runs: [] }] },
      'unknown preset name': { layers: [{ ...layer, name: { kind: 'preset', preset: 'x' } }] },
      'run extending past the map': { layers: [{ ...layer, runs: [5, 1] }] },
      'unknown dictionary index': { layers: [{ ...layer, runs: [2, 0, 1, 2] }] },
      'run without a dictionary index': { layers: [{ ...layer, runs: [2, 0, 1] }] },
      'zero-length run': { layers: [{ ...layer, runs: [2, 0, 0, 1] }] },
      'invalid log entry': {
        log: [{ id: 'x', at: -1, actorId: 'a', actorName: 'A', kind: 'gm-mode' }],
      },
    };
    for (const [name, override] of Object.entries(cases)) {
      assert.throws(
        () => decodeGridMap({ ...validPayload, ...override }),
        GridMapDecodeError,
        name,
      );
    }
  });
});

test('filled cells are capped at twenty full layers of the largest map', () => {
  const full = (count: number) => ({
    ...validPayload,
    width: MAX_MAP_SIZE,
    height: MAX_MAP_SIZE,
    dict: [{ text: 'x' }],
    layers: Array.from({ length: count }, (_, i) => ({
      id: String(i),
      name: { kind: 'preset', preset: 'terrain' },
      runs: [MAX_MAP_SIZE * MAX_MAP_SIZE, 1],
    })),
  });
  assert.equal(decodeGridMap(full(20)).layers.length, 20);
  assert.throws(() => decodeGridMap(full(21)), GridMapDecodeError);
});

test('previously valid v1 maps with more than 20 sparse layers stay readable and round-trip', () => {
  const sparse = {
    ...validPayload,
    layers: Array.from({ length: 24 }, (_, i) => ({
      id: `layer-${i}`,
      name: { kind: 'custom', text: `Layer ${i + 1}` },
      runs: [],
    })),
  };
  const decoded = decodeGridMap(sparse);
  assert.equal(decoded.layers.length, 24);
  assert.equal(decodeGridMap(encodeGridMap(decoded)).layers.length, 24);
});

test('reads the size alone', () => {
  const encoded = { ...validPayload, width: 7, height: 5 };
  assert.deepEqual(decodeGridMapSize(encoded), { width: 7, height: 5 });
  assert.deepEqual(decodeGridMapSize({ ...encoded, schemaVersion: 2 }), { width: 7, height: 5 });
  assert.equal(decodeGridMapSize({ ...encoded, width: 0 }), null);
  assert.equal(decodeGridMapSize({ ...encoded, schemaVersion: 3 }), null);
});
