import type { ScriptOutcome } from '@boluo/interpreter/script';
import { runScript, type ScriptRequest } from '@boluo/interpreter/script-runtime';
import { createQuickJsEngine } from '@boluo/script-engine';

export interface ScriptWorkerRequest {
  engine: WebAssembly.Module;
  source: string;
  request: ScriptRequest;
}

/** The first message says that the worker has loaded. The others answer requests in order. */
export type ScriptWorkerResponse = 'Ready' | ScriptOutcome;

const respond = (response: ScriptWorkerResponse) => {
  self.postMessage(response);
};

self.addEventListener('message', ({ data }: MessageEvent<ScriptWorkerRequest>) => {
  void runScript(createQuickJsEngine(data.engine), data.source, data.request).then(respond, () =>
    respond({ type: 'Unavailable', reason: 'Unfinished' }),
  );
});

respond('Ready');
