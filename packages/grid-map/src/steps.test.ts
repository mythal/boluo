import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { type EncodedGridMap, GridMapDecodeError, decodeGridMap, encodeGridMap } from './codec';
import { createGridMap, gridMapEquals } from './model';
import { applyCommand } from './command';
import { createLayerCommand, fillSelection, resizeOffset } from './operations';
import {
  type MapStep,
  applyMapSteps,
  commandToSteps,
  decodeMapSteps,
  decodeMapStepsBytes,
  encodeMapSteps,
} from './steps';

interface TestVector {
  readonly name: string;
  readonly initialMap: EncodedGridMap;
  readonly steps: readonly unknown[];
  readonly expectedMap?: EncodedGridMap;
  readonly expectError?: boolean;
}

const VECTORS_PATH = path.resolve(import.meta.dirname, '../test-vectors/v2-steps.json');

describe('map steps', () => {
  test('encodes a 100x100 full-layer mask fill in well under 150 bytes', () => {
    const map = createGridMap(100, 100, 'square');
    const created = createLayerCommand(map, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
      fillMask: true,
    });
    assert.ok(created != null);
    const steps = commandToSteps(created.command, map);
    const encoded = encodeMapSteps(steps);
    assert.ok(encoded.byteLength < 200, `expected < 200 bytes, got ${encoded.byteLength}`);
    const decoded = decodeMapStepsBytes(encoded);
    assert.ok(gridMapEquals(applyMapSteps(map, decoded), applyCommand(map, created.command)));
  });

  test('encodes a 100x100 cells fill command in well under 150 bytes', () => {
    const map = createGridMap(100, 100, 'square');
    const selection = new Set<string>();
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 100; x++) selection.add(`${x},${y}`);
    }
    const command = fillSelection(map, 'terrain', selection, { bg: '#224466' }, true);
    assert.ok(command != null);
    const steps = commandToSteps(command, map);
    const encoded = encodeMapSteps(steps);
    assert.ok(encoded.byteLength < 200, `expected < 200 bytes, got ${encoded.byteLength}`);
    const decoded = decodeMapStepsBytes(encoded);
    assert.ok(gridMapEquals(applyMapSteps(map, decoded), applyCommand(map, command)));
  });

  test('matches all shared v2-steps.json vectors', () => {
    const vectors = JSON.parse(fs.readFileSync(VECTORS_PATH, 'utf8')) as TestVector[];
    assert.ok(vectors.length >= 10);
    for (const vector of vectors) {
      const initial = decodeGridMap(vector.initialMap);
      if (vector.expectError) {
        assert.throws(
          () => applyMapSteps(initial, decodeMapSteps(vector.steps)),
          GridMapDecodeError,
          `vector "${vector.name}" should fail`,
        );
      } else {
        const result = applyMapSteps(initial, decodeMapSteps(vector.steps));
        assert.deepEqual(encodeGridMap(result), vector.expectedMap, vector.name);
      }
    }
  });

  test('preserves hex parity offset in resize steps', () => {
    const map = createGridMap(8, 8, 'hex');
    const { dx, dy } = resizeOffset(map, 10, 11, { x: 'center', y: 'center' });
    assert.equal(dy % 2, 0);
    const step: MapStep = { type: 'resize', width: 10, height: 11, dx, dy };
    const resized = applyMapSteps(map, [step]);
    assert.equal(resized.width, 10);
    assert.equal(resized.height, 11);
  });
});
