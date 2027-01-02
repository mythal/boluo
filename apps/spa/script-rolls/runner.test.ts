import assert from 'node:assert/strict';
import test from 'node:test';
import type { ScriptOutcome } from '@boluo/interpreter/script';
import {
  createScriptRunner,
  DOWNLOAD_TIMEOUT_MS,
  RUN_TIMEOUT_MS,
  type ScriptRunnerOptions,
  SLOW_RUN_MS,
  WORKER_LOAD_TIMEOUT_MS,
} from './runner';
import type { ScriptWorkerRequest } from './script.worker';

const request = { apiVersion: 1, args: [], states: [], seed: [1, 2, 3, 4] };
const script = { spaceId: 'space', scriptAssetId: 'asset' };
const done = (value: number): ScriptOutcome => ({
  type: 'Done',
  value,
  summary: [],
  detail: [],
  changes: [],
});
const unavailable = (reason: string) => ({ type: 'Unavailable', reason });

/** Runs the source `loop` forever. Others return their length. */
class FakeWorker extends EventTarget {
  terminated = false;
  /** `ready` is null for one that never answers. */
  constructor(ready: boolean | null = true) {
    super();
    if (ready) this.respond('Ready');
    else if (ready === false) queueMicrotask(() => this.dispatchEvent(new Event('error')));
  }
  private respond(data: unknown) {
    queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data })));
  }
  postMessage({ source }: ScriptWorkerRequest) {
    if (source !== 'loop') this.respond(done(source.length));
  }
  terminate() {
    this.terminated = true;
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

const setup = (options: Partial<ScriptRunnerOptions> = {}) => {
  const workers: FakeWorker[] = [];
  const loads = { engine: 0, source: 0 };
  const runner = createScriptRunner({
    loadEngine: () => {
      loads.engine += 1;
      return Promise.resolve({} as WebAssembly.Module);
    },
    loadSource: () => {
      loads.source += 1;
      return Promise.resolve('source');
    },
    createWorker: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    },
    ...options,
  });
  return { runner, workers, loads };
};

test('nothing loads before the first use, and everything loads once', async () => {
  const { runner, workers, loads } = setup();
  assert.deepEqual([loads, workers.length], [{ engine: 0, source: 0 }, 0]);
  assert.equal(await runner.prepare(script), null);
  const outcomes = await Promise.all([runner.run(script, request), runner.run(script, request)]);
  assert.deepEqual(outcomes, [done(6), done(6)]);
  assert.deepEqual([loads, workers.length], [{ engine: 1, source: 1 }, 1]);
});

test('a run that takes too long is stopped without holding up the others', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { runner, workers } = setup();
  assert.equal(await runner.prepare(script), null);
  const stuck = runner.runSource('loop', request);
  const next = runner.runSource('ok', request);
  await settle();
  assert.equal(workers.length, 1, 'runs one at a time');
  t.mock.timers.tick(SLOW_RUN_MS);
  assert.deepEqual(await next, done(2));
  assert.equal(await runner.prepare(script), null);
  t.mock.timers.tick(RUN_TIMEOUT_MS - SLOW_RUN_MS);
  assert.deepEqual(await stuck, unavailable('Unfinished'));
  assert.deepEqual(
    workers.map(({ terminated }) => terminated),
    [true, false],
  );
});

test('what failed to load is named, and loads again on the next try', async () => {
  for (const [part, reason] of [
    ['loadEngine', 'Engine'],
    ['loadSource', 'Script'],
    ['createWorker', 'Engine'],
  ] as const) {
    let failed = false;
    const { runner } = setup({
      loadEngine: () => {
        if (part !== 'loadEngine' || failed) return Promise.resolve({} as WebAssembly.Module);
        failed = true;
        return Promise.reject(new Error('offline'));
      },
      loadSource: () => {
        if (part !== 'loadSource' || failed) return Promise.resolve('source');
        failed = true;
        return Promise.reject(new Error('offline'));
      },
      createWorker: () => {
        const ready = part !== 'createWorker' || failed;
        failed = true;
        return new FakeWorker(ready) as unknown as Worker;
      },
    });
    assert.deepEqual(await runner.run(script, request), unavailable(reason), part);
    assert.deepEqual(await runner.run(script, request), done(6), part);
  }
});

test('a stalled download fails after a while, and loads again on the next try', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [part, reason] of [
    ['loadEngine', 'Engine'],
    ['loadSource', 'Script'],
  ] as const) {
    let loads = 0;
    const load = <T>(value: T) => {
      loads += 1;
      return loads === 1 ? new Promise<T>(() => {}) : Promise.resolve(value);
    };
    const { runner } = setup(
      part === 'loadEngine' ? { loadEngine: () => load({}) } : { loadSource: () => load('source') },
    );
    const stalled = runner.run(script, request);
    await settle();
    t.mock.timers.tick(DOWNLOAD_TIMEOUT_MS);
    assert.deepEqual(await stalled, unavailable(reason));
    assert.deepEqual(await runner.run(script, request), done(6));
  }
});

test('a worker that cannot be created or used does not hold up later runs', async () => {
  const failures = ['create', 'post'];
  const { runner } = setup({
    createWorker: () => {
      const failure = failures.shift();
      if (failure === 'create') throw new DOMException('blocked', 'SecurityError');
      const worker = new FakeWorker();
      if (failure === 'post') {
        worker.postMessage = () => {
          throw new DOMException('cannot be cloned', 'DataCloneError');
        };
      }
      return worker as unknown as Worker;
    },
  });
  assert.equal(await runner.prepare(script), 'Engine');
  assert.deepEqual(await Promise.all([runner.run(script, request), runner.run(script, request)]), [
    unavailable('Unfinished'),
    done(6),
  ]);
});

test('all runs that wait for a stalled worker fail together, and the next one tries again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let created = 0;
  const { runner } = setup({
    createWorker: () => {
      created += 1;
      return (created === 1 ? new FakeWorker(null) : new FakeWorker()) as unknown as Worker;
    },
  });
  const waiting = [runner.prepare(script), runner.run(script, request)];
  await settle();
  assert.equal(created, 1);
  t.mock.timers.tick(WORKER_LOAD_TIMEOUT_MS / 2);
  waiting.push(runner.run(script, request));
  await settle();
  t.mock.timers.tick(WORKER_LOAD_TIMEOUT_MS / 2);
  assert.deepEqual(await Promise.all(waiting), [
    'Engine',
    unavailable('Engine'),
    unavailable('Engine'),
  ]);
  assert.equal(created, 1);
  assert.deepEqual(await runner.run(script, request), done(6));
  assert.equal(created, 2);
});

test('the worker loads alongside the engine and the script', async () => {
  let finishEngine = (_: WebAssembly.Module) => {};
  const { runner, workers } = setup({
    loadEngine: () =>
      new Promise((resolve) => {
        finishEngine = resolve;
      }),
  });
  const run = runner.run(script, request);
  await settle();
  assert.equal(workers.length, 1);
  finishEngine({});
  assert.deepEqual(await run, done(6));
});

test('cached script sources are scoped by space', async () => {
  const seen: string[] = [];
  const { runner } = setup({
    loadSource: ({ spaceId, scriptAssetId }) => {
      seen.push(`${spaceId}:${scriptAssetId}`);
      if (spaceId === 'space-a') return Promise.resolve('source');
      return Promise.reject(new Error('not found'));
    },
  });
  assert.deepEqual(
    await runner.run({ spaceId: 'space-a', scriptAssetId: 'asset' }, request),
    done(6),
  );
  assert.deepEqual(
    await runner.run({ spaceId: 'space-b', scriptAssetId: 'asset' }, request),
    unavailable('Script'),
  );
  assert.deepEqual(seen, ['space-a:asset', 'space-b:asset']);
});
