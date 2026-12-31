import { get } from '@boluo/api-browser';
import type { ScriptNode } from '@boluo/interpreter';
import type { ScriptOutcome } from '@boluo/interpreter/script';
import { PENDING, type ScriptState } from '@boluo/ui/entities/script-outcome';
import { unwrap } from '@boluo/utils/result';
import { atom, type Atom, type PrimitiveAtom } from 'jotai';
import { store } from '@boluo/store';
import { createScriptRunner, type ScriptRef } from './runner';

const loadEngine = async (): Promise<WebAssembly.Module> => {
  const response = await fetch(new URL('quickjs-wasi/quickjs.wasm', import.meta.url));
  if (!response.ok) throw new Error(`Failed to load the script engine: ${response.status}`);
  return WebAssembly.compile(await response.arrayBuffer());
};

export const scriptRunner = createScriptRunner({
  loadEngine,
  loadSource: ({ spaceId, scriptAssetId }) =>
    get('/assets/script', { spaceId, assetId: scriptAssetId }).then(unwrap),
  createWorker: () =>
    new Worker(new URL('./script.worker.ts', import.meta.url), { type: 'module' }),
});

interface Run {
  spaceId: string;
  node: ScriptNode;
  stateAtom: PrimitiveAtom<ScriptState>;
  /** Null until something needs the result. */
  outcome: Promise<ScriptOutcome> | null;
}

export const runKey = ({ apiVersion, scriptAssetId, args, states, seed }: ScriptNode): string =>
  JSON.stringify([apiVersion, scriptAssetId, args, states, seed]);

const scopedRunKey = (spaceId: string, node: ScriptNode): string =>
  JSON.stringify([spaceId, runKey(node)]);

export const MAX_KEPT_RUNS = 1000;

// The result of a script never changes, so everything that shows a roll shares one run.
// The least recently used comes first.
const runs = new Map<string, Run>();

const dropOldRuns = () => {
  for (const [key, { stateAtom }] of runs) {
    if (runs.size <= MAX_KEPT_RUNS) return;
    const { type } = store.get(stateAtom);
    // A retry has to find those that are unavailable.
    if (type !== 'Pending' && type !== 'Unavailable') runs.delete(key);
  }
};

const getRun = (spaceId: string, node: ScriptNode): Run => {
  const key = scopedRunKey(spaceId, node);
  const run = runs.get(key) ?? { spaceId, node, stateAtom: atom(PENDING), outcome: null };
  runs.delete(key);
  runs.set(key, run);
  return run;
};

const start = (run: Run): Promise<ScriptOutcome> => {
  const { spaceId, node, stateAtom } = run;
  store.set(stateAtom, PENDING);
  const script: ScriptRef = { spaceId, scriptAssetId: node.scriptAssetId };
  const outcome = scriptRunner.run(script, node).then((outcome) => {
    store.set(stateAtom, outcome);
    dropOldRuns();
    return outcome;
  });
  run.outcome = outcome;
  return outcome;
};

/** Can be read before the run starts. */
export const scriptStateAtom = (spaceId: string, node: ScriptNode): Atom<ScriptState> =>
  getRun(spaceId, node).stateAtom;

/** Unlike `scriptOutcome`, does not try again what has failed. */
export const startScript = (spaceId: string, node: ScriptNode): void => {
  const run = getRun(spaceId, node);
  if (run.outcome === null) void start(run);
};

/** Runs the script of a roll, or waits for the run that has started already. */
export const scriptOutcome = (spaceId: string, node: ScriptNode): Promise<ScriptOutcome> => {
  const run = getRun(spaceId, node);
  const isUnavailable = store.get(run.stateAtom).type === 'Unavailable';
  return run.outcome === null || isUnavailable ? start(run) : run.outcome;
};

export const retryScript = async (spaceId: string, node: ScriptNode): Promise<void> => {
  if ((await scriptOutcome(spaceId, node)).type === 'Unavailable') return;
  // What was missing has loaded, so the others can finish as well.
  for (const run of runs.values()) {
    const state = store.get(run.stateAtom);
    if (run.outcome !== null && state.type === 'Unavailable' && state.reason !== 'Unfinished') {
      void start(run);
    }
  }
};
