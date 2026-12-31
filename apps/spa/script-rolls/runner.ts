import type { ScriptOutcome } from '@boluo/interpreter/script';
import type { ScriptRequest } from '@boluo/interpreter/script-runtime';
import type { ScriptWorkerRequest, ScriptWorkerResponse } from './script.worker';

// Some built-ins are not counted as steps, so only the time can stop them.
export const RUN_TIMEOUT_MS = 5000;
// After this time, the next run starts in another worker.
export const SLOW_RUN_MS = 500;
export const WORKER_LOAD_TIMEOUT_MS = 60_000;
export const DOWNLOAD_TIMEOUT_MS = 60_000;

export interface ScriptRef {
  spaceId: string;
  scriptAssetId: string;
}

type UnavailableReason = Extract<ScriptOutcome, { type: 'Unavailable' }>['reason'];
export type MissingPart = Exclude<UnavailableReason, 'Unfinished'>;

export interface ScriptRunnerOptions {
  loadEngine: () => Promise<WebAssembly.Module>;
  loadSource: (script: ScriptRef) => Promise<string>;
  createWorker: () => Worker;
}

export interface ScriptRunner {
  prepare: (script: ScriptRef) => Promise<MissingPart | null>;
  loadSource: (script: ScriptRef) => Promise<string>;
  run: (script: ScriptRef, request: ScriptRequest) => Promise<ScriptOutcome>;
  runSource: (source: string, request: ScriptRequest) => Promise<ScriptOutcome>;
}

const rememberSuccess = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let loading: Promise<T> | null = null;
  return () => {
    if (loading) return loading;
    const current = load();
    loading = current;
    current.catch(() => {
      if (loading === current) loading = null;
    });
    return current;
  };
};

/** A stalled download must fail at some point, or nothing could try it again. */
const withDownloadTimeout = async <T>(download: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The download timed out')), DOWNLOAD_TIMEOUT_MS);
  });
  try {
    return await Promise.race([download, timeout]);
  } finally {
    clearTimeout(timer);
  }
};

const unavailable = (reason: UnavailableReason): ScriptOutcome => ({ type: 'Unavailable', reason });

/** Null after a timeout, or if sending or the worker fails. */
const nextMessage = (
  worker: Worker,
  timeoutMs: number,
  send: () => void = () => undefined,
): Promise<ScriptWorkerResponse | null> =>
  new Promise((resolve) => {
    const finish = (response: ScriptWorkerResponse | null) => {
      clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(response);
    };
    const onMessage = ({ data }: MessageEvent<ScriptWorkerResponse>) => finish(data);
    const onError = () => finish(null);
    const timer = setTimeout(onError, timeoutMs);
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    try {
      send();
    } catch {
      finish(null);
    }
  });

export const createScriptRunner = ({
  loadEngine,
  loadSource,
  createWorker,
}: ScriptRunnerOptions): ScriptRunner => {
  const getEngine = rememberSuccess(() => withDownloadTimeout(loadEngine()));
  const sources = new Map<string, () => Promise<string>>();
  const getSource = (script: ScriptRef): Promise<string> => {
    const key = JSON.stringify([script.spaceId, script.scriptAssetId]);
    const load = sources.get(key) ?? rememberSuccess(() => withDownloadTimeout(loadSource(script)));
    sources.set(key, load);
    return load();
  };

  let idle: Worker | null = null;
  let failedLoads = 0;
  const loadWorker = async (): Promise<Worker | null> => {
    let worker: Worker | null = null;
    try {
      worker = createWorker();
      if ((await nextMessage(worker, WORKER_LOAD_TIMEOUT_MS)) === 'Ready') return worker;
    } catch {
      // Handled like a worker that does not load.
    }
    worker?.terminate();
    failedLoads += 1;
    return null;
  };
  /** A failure since `failedBefore` was counted also holds for the caller. */
  const takeWorker = async (failedBefore: number): Promise<Worker | null> => {
    const worker = idle;
    idle = null;
    if (worker) return worker;
    return failedLoads > failedBefore ? null : loadWorker();
  };
  const returnWorker = (worker: Worker) => {
    if (idle) worker.terminate();
    else idle = worker;
  };

  let lastTurn: Promise<void> = Promise.resolve();
  /** Waits for the runs before. The next one starts when the returned function is called. */
  const takeTurn = async (): Promise<() => void> => {
    const previous = lastTurn;
    let endTurn = () => {};
    lastTurn = new Promise((resolve) => {
      endTurn = resolve;
    });
    await previous;
    return endTurn;
  };

  const runInWorker = async (
    message: ScriptWorkerRequest,
    failedBefore: number,
  ): Promise<ScriptOutcome> => {
    const endTurn = await takeTurn();
    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const worker = await takeWorker(failedBefore);
      if (!worker) return unavailable('Engine');
      slowTimer = setTimeout(endTurn, SLOW_RUN_MS);
      const response = await nextMessage(worker, RUN_TIMEOUT_MS, () => worker.postMessage(message));
      if (response === null || response === 'Ready') {
        worker.terminate();
        return unavailable('Unfinished');
      }
      returnWorker(worker);
      return response;
    } finally {
      clearTimeout(slowTimer);
      endTurn();
    }
  };

  const prepareWorker = async (failedBefore: number): Promise<boolean> => {
    const endTurn = await takeTurn();
    try {
      const worker = await takeWorker(failedBefore);
      if (worker) returnWorker(worker);
      return worker !== null;
    } finally {
      endTurn();
    }
  };

  const load = async (
    source: Promise<string>,
  ): Promise<{ engine: WebAssembly.Module; source: string } | MissingPart> => {
    const [engine, text] = await Promise.allSettled([getEngine(), source]);
    if (engine.status === 'rejected') return 'Engine';
    if (text.status === 'rejected') return 'Script';
    return { engine: engine.value, source: text.value };
  };

  const runWith = async (
    source: Promise<string>,
    request: ScriptRequest,
  ): Promise<ScriptOutcome> => {
    const failedBefore = failedLoads;
    void prepareWorker(failedBefore);
    const loaded = await load(source);
    if (typeof loaded === 'string') return unavailable(loaded);
    return runInWorker({ ...loaded, request }, failedBefore);
  };

  return {
    prepare: async (script) => {
      const hasWorker = prepareWorker(failedLoads);
      const loaded = await load(getSource(script));
      if (typeof loaded === 'string') return loaded;
      return (await hasWorker) ? null : 'Engine';
    },
    loadSource: getSource,
    run: (script, request) => runWith(getSource(script), request),
    runSource: (source, request) => runWith(Promise.resolve(source), request),
  };
};
