import assert from 'node:assert/strict';
import test from 'node:test';
import { ChangeSet, applyCommand } from './command';
import { createGridMap } from './model';
import {
  GridMapFileError,
  type GridMapFileProblem,
  gridMapFileName,
  readGridMapFile,
  writeGridMapFile,
} from './file';

const sampleMap = () => {
  const map = createGridMap(3, 2, 'hex');
  const changes = new ChangeSet(map);
  changes.set('creature', 1, 1, { text: '🐉', badge: '1', fg: null, bg: '#86efac' });
  return applyCommand(map, changes.toCommand('text')!);
};

const json = (value: unknown) => new Blob([JSON.stringify(value)]);

const rejectsWith = (blob: Blob, kind: GridMapFileProblem['kind']) =>
  assert.rejects(
    readGridMapFile(blob),
    (error) => error instanceof GridMapFileError && error.problem.kind === kind,
  );

test('a written file reads back as the same map and name, stripping session logs', async () => {
  const base = sampleMap();
  const withLog = {
    ...base,
    log: [
      {
        id: 'log-1',
        at: 1000,
        actorId: 'u1',
        actorName: 'GM',
        action: { kind: 'gm-mode' as const },
      },
    ],
  };
  const file = writeGridMapFile({ name: 'Lair', map: withLog });
  assert.deepEqual(await readGridMapFile(file), { name: 'Lair', map: base });
});

test('files that are not maps or come from a newer version are rejected', async () => {
  await rejectsWith(new Blob(['not json']), 'not-a-map');
  await rejectsWith(json({ format: 'other', version: 1 }), 'not-a-map');
  await rejectsWith(json({ format: 'boluo.grid-map', version: 2, map: {} }), 'newer-version');
  await rejectsWith(json({ format: 'boluo.grid-map', version: 1, map: {} }), 'invalid-map');
});

test('a file past the size limit is rejected', async () => {
  await rejectsWith(new Blob([new Uint8Array(2 * 1024 * 1024)]), 'too-large');
});

test('file names drop characters that file systems reject', () => {
  assert.equal(gridMapFileName('B1: Lair/Crypt?'), 'B1_ Lair_Crypt_.boluo.map.json');
  assert.equal(gridMapFileName('  '), 'map.boluo.map.json');
  assert.equal(gridMapFileName('Lair', '.png'), 'Lair.png');
});
