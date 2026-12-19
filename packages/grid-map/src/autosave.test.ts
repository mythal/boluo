import assert from 'node:assert/strict';
import test, { beforeEach, describe, mock } from 'node:test';
import { type SaveOutcome, GridMapAutosave } from './autosave';
import { type Command, applyCommand } from './command';
import { appendGmModeLog, appendUnmaskLog } from './log';
import { type Cell, createGridMap, getCell } from './model';
import { type SaveRequest } from './sync';

const text = (value: string): Cell => ({ text: value, badge: '', fg: null, bg: null });

const paint = (x: number, value: string): Command => ({
  kind: 'paint',
  changes: [{ layer: 'terrain', x, y: 0, before: null, after: text(value) }],
});

const base = createGridMap(4, 1);
const timing = { saveDelay: 100, retryDelay: 1000 };

/** Settles the promises a save is waiting on. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Answers saves with the queued outcomes, then with new versions. */
const server = (...outcomes: SaveOutcome[]) => {
  const requests: SaveRequest[] = [];
  let version = 1;
  const save = (request: SaveRequest): Promise<SaveOutcome> => {
    requests.push(request);
    return Promise.resolve(outcomes.shift() ?? { kind: 'saved', version: `v${++version}` });
  };
  return { requests, save };
};

describe('GridMapAutosave', () => {
  beforeEach(() => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['setTimeout'] });
  });

  test('saves once edits pause', async () => {
    const { requests, save } = server();
    const autosave = new GridMapAutosave({ version: 'v1', map: base }, save, timing);
    autosave.attach();
    autosave.apply(paint(0, 'A'));
    mock.timers.tick(50);
    autosave.apply(paint(1, 'B'));
    mock.timers.tick(99);
    assert.equal(requests.length, 0);
    assert.equal(autosave.getSnapshot().status, 'saving');
    mock.timers.tick(1);
    await settle();
    assert.equal(requests.length, 1);
    assert.equal(getCell(requests[0]!.map, 'terrain', 1, 0)?.text, 'B');
    assert.equal(autosave.getSnapshot().status, 'saved');
  });

  test('merges the latest map after a conflict and saves again at once', async () => {
    const remote = applyCommand(base, paint(1, 'R'));
    const { requests, save } = server({
      kind: 'conflict',
      latest: { version: 'v5', map: remote },
    });
    const autosave = new GridMapAutosave({ version: 'v1', map: base }, save, timing);
    autosave.attach();
    autosave.apply(paint(0, 'A'));
    mock.timers.tick(100);
    await settle();
    assert.equal(getCell(autosave.getSnapshot().map, 'terrain', 1, 0)?.text, 'R');
    mock.timers.tick(0);
    await settle();
    assert.equal(requests.length, 2);
    assert.equal(requests[1]!.expectedVersion, 'v5');
    assert.equal(autosave.getSnapshot().status, 'saved');
  });

  test('waits before retrying a conflict without a newer map', async () => {
    const { requests, save } = server({ kind: 'conflict', latest: null });
    const autosave = new GridMapAutosave({ version: 'v1', map: base }, save, timing);
    autosave.attach();
    autosave.apply(paint(0, 'A'));
    mock.timers.tick(100);
    await settle();
    assert.equal(autosave.getSnapshot().status, 'retrying');
    mock.timers.tick(999);
    await settle();
    assert.equal(requests.length, 1);
    mock.timers.tick(1);
    await settle();
    assert.equal(requests.length, 2);
    assert.equal(autosave.getSnapshot().status, 'saved');
  });

  test('stops after a failure that would repeat, until the next edit', async () => {
    const { requests, save } = server({ kind: 'rejected' });
    const autosave = new GridMapAutosave({ version: 'v1', map: base }, save, timing);
    autosave.attach();
    autosave.apply(paint(0, 'A'));
    mock.timers.tick(100);
    await settle();
    assert.equal(autosave.getSnapshot().status, 'stopped');
    mock.timers.tick(10_000);
    await settle();
    assert.equal(requests.length, 1);
    autosave.apply(paint(1, 'B'));
    mock.timers.tick(100);
    await settle();
    assert.equal(requests.length, 2);
    assert.equal(autosave.getSnapshot().status, 'saved');
  });

  test('saves on detach but does not retry afterwards', async () => {
    const { requests, save } = server({ kind: 'unknown' });
    const autosave = new GridMapAutosave({ version: 'v1', map: base }, save, timing);
    const detach = autosave.attach();
    autosave.apply(paint(0, 'A'));
    detach();
    await settle();
    assert.equal(requests.length, 1);
    mock.timers.tick(10_000);
    await settle();
    assert.equal(requests.length, 1);
    assert.equal(autosave.getSnapshot().status, 'stopped');
  });

  test('keeps saving after detach while saves succeed', async () => {
    let finishFirst!: (outcome: SaveOutcome) => void;
    const requests: SaveRequest[] = [];
    const save = (request: SaveRequest) => {
      requests.push(request);
      if (requests.length > 1)
        return Promise.resolve<SaveOutcome>({ kind: 'saved', version: 'v3' });
      return new Promise<SaveOutcome>((resolve) => (finishFirst = resolve));
    };
    const autosave = new GridMapAutosave({ version: 'v1', map: base }, save, timing);
    const detach = autosave.attach();
    autosave.apply(paint(0, 'A'));
    mock.timers.tick(100);
    autosave.apply(paint(1, 'B'));
    detach();
    finishFirst({ kind: 'saved', version: 'v2' });
    await settle();
    mock.timers.tick(0);
    await settle();
    assert.equal(requests.length, 2);
    assert.equal(requests[1]!.expectedVersion, 'v2');
    assert.equal(autosave.getSnapshot().status, 'saved');
  });

  test('keeps saving after detach when the conflict version was already received', async () => {
    let finishFirst!: (outcome: SaveOutcome) => void;
    const { requests, save } = server({ kind: 'saved', version: 'v3' });
    const autosave = new GridMapAutosave(
      { version: 'v1', map: base },
      (request) => {
        if (finishFirst != null) return save(request);
        return new Promise<SaveOutcome>((resolve) => (finishFirst = resolve));
      },
      timing,
    );
    const detach = autosave.attach();
    autosave.apply(paint(0, 'A'));
    mock.timers.tick(100);
    const latest = { version: 'v2', map: applyCommand(base, paint(1, 'R')) };
    autosave.receive(latest);
    detach();
    finishFirst({ kind: 'conflict', latest });
    await settle();
    mock.timers.tick(0);
    await settle();

    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.expectedVersion, 'v2');
    assert.equal(getCell(requests[0]!.map, 'terrain', 0, 0)?.text, 'A');
    assert.equal(getCell(requests[0]!.map, 'terrain', 1, 0)?.text, 'R');
    assert.equal(autosave.getSnapshot().status, 'saved');
  });

  test('keeps the snapshot while nothing visible changes', () => {
    const { save } = server();
    const autosave = new GridMapAutosave({ version: 'v1', map: base }, save, timing);
    const snapshot = autosave.getSnapshot();
    autosave.receive({ version: 'v1', map: base });
    assert.equal(autosave.getSnapshot(), snapshot);
  });

  test('saves immediate log entries right away and debounces non-immediate ones', async () => {
    const { requests, save } = server();
    const autosave = new GridMapAutosave({ version: 'v1', map: base }, save, timing);
    autosave.attach();

    const gmLog = appendGmModeLog([], { id: 'gm', name: 'GM' }, 1000).entry;
    autosave.recordLog(gmLog, true);
    mock.timers.tick(0);
    await settle();
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.map.log[0]!.id, gmLog.id);

    const unmaskLog = appendUnmaskLog(
      [],
      { id: 'p1', name: 'Alice' },
      [{ x: 0, y: 0 }],
      2000,
    )!.entry;
    autosave.recordLog(unmaskLog, false);
    mock.timers.tick(99);
    await settle();
    assert.equal(requests.length, 1);
    mock.timers.tick(1);
    await settle();
    assert.equal(requests.length, 2);
    assert.equal(requests[1]!.map.log.at(-1)!.id, unmaskLog.id);
    assert.equal(autosave.getSnapshot().status, 'saved');
  });
});
