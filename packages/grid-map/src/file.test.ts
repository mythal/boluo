import assert from 'node:assert/strict';
import test from 'node:test';
import { ChangeSet, applyCommand } from './command';
import { createGridMap } from './model';
import {
  GridMapFileError,
  type GridMapFileProblem,
  gridMapFileName,
  gridMapImageFileName,
  mapNameFromFileName,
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
  assert.deepEqual(await readGridMapFile(file), { name: 'Lair', map: base, repairs: [] });
});

test('exports include a format hint before the map and older files need no hint', async () => {
  const original = { name: 'Lair', map: sampleMap() };
  const file = writeGridMapFile(original);
  const value = JSON.parse(await file.text()) as Record<string, unknown>;
  const keys = Object.keys(value);
  assert.ok(typeof value.hint === 'string' && value.hint.includes('─E,SW'));
  assert.match(value.hint, /GM-only: keep them from players/);
  assert.ok(keys.indexOf('hint') < keys.indexOf('map'));
  delete value.hint;
  assert.deepEqual(await readGridMapFile(json(value)), { ...original, repairs: [] });
});

test('the hint cannot push a file past the import limit', async () => {
  const map = sampleMap();
  const base = writeGridMapFile({ name: '', map });
  const name = 'a'.repeat(1024 * 1024 - base.size + 1);
  const file = writeGridMapFile({ name, map });
  assert.equal((await readGridMapFile(file)).name, name);
});

test('files that are not maps or come from a newer version are rejected', async () => {
  await rejectsWith(new Blob(['not json']), 'not-a-map');
  await rejectsWith(json({ format: 'other', version: 1 }), 'not-a-map');
  await rejectsWith(json({ format: 'boluo.grid-map', version: 2, map: {} }), 'newer-version');
  await rejectsWith(json({ format: 'boluo.grid-map', version: 1, map: {} }), 'invalid-map');
});

test('a bare map without a schema version reads as a file, with what was fixed', async () => {
  const read = await readGridMapFile(
    json({
      grid: 'square',
      width: 2,
      height: 1,
      dict: [{ text: '🐉', bg: 'red' }],
      layers: [
        { id: 'creature', name: { kind: 'preset', preset: 'creature' }, runs: [1, 0, 1, 1] },
      ],
    }),
  );
  assert.equal(read.name, '');
  assert.deepEqual(read.repairs, ['colors']);
  assert.equal(read.map.layers[0]!.cells['1,0']?.text, '🐉');
});

test('a file past the size limit is rejected', async () => {
  await rejectsWith(new Blob([new Uint8Array(2 * 1024 * 1024)]), 'too-large');
});

test('file names carry the local date and drop characters that file systems reject', () => {
  const justAfterMidnight = new Date(2026, 0, 5, 0, 1);
  assert.equal(
    gridMapFileName('B1: Lair/Crypt?', justAfterMidnight),
    'B1_ Lair_Crypt_ 2026-01-05.boluo.map.json',
  );
  assert.equal(gridMapFileName('  ', justAfterMidnight), 'map 2026-01-05.boluo.map.json');
});

test('image file names carry the local date and time to the minute', () => {
  assert.equal(
    gridMapImageFileName('Lair?', new Date(2026, 0, 5, 9, 7)),
    'Lair_ 2026-01-05 09-07.png',
  );
});

test('the map name in a file name leaves out the export date and the download number', () => {
  assert.equal(mapNameFromFileName(gridMapFileName('Lair', new Date())), 'Lair');
  assert.equal(mapNameFromFileName('Lair 2026-01-05.boluo.map (1).json'), 'Lair');
  assert.equal(mapNameFromFileName('Lair 2026-01-05.boluo.map(4).json'), 'Lair');
  assert.equal(mapNameFromFileName('Lair.boluo.map.json'), 'Lair');
  assert.equal(mapNameFromFileName('Session 2026-01-05.json'), 'Session 2026-01-05');
});
