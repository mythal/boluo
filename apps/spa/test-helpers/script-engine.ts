import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { ScriptArg } from '@boluo/api';
import type { ScriptRollSpec } from '@boluo/components/roll';
import {
  isPure,
  lookupVariable,
  normalizeVariableLookupKey,
  parseDiceArgument,
} from '@boluo/interpreter';
import { runScript, type ScriptRequest } from '@boluo/interpreter/script-runtime';
import { createQuickJsEngine } from '@boluo/script-engine';

const wasm = await readFile(createRequire(import.meta.url).resolve('quickjs-wasi/quickjs.wasm'));
const engine = createQuickJsEngine(await WebAssembly.compile(wasm));

export const runSource = (source: string, request: ScriptRequest) =>
  runScript(engine, source, request);

/** Arguments are written as in a message. */
export const makeRequest = (
  { apiVersion, params, states }: ScriptRollSpec,
  args: readonly string[],
  values: Record<string, number>,
  seed: number[],
): ScriptRequest => {
  const variables = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [normalizeVariableLookupKey(name), value]),
  );
  return {
    apiVersion,
    seed,
    args: params.map(({ name, type }, index): ScriptArg => {
      const value = parseDiceArgument(args[index] ?? '');
      assert.ok(value, `argument ${name}`);
      if (type === 'dice') return { type, name, value };
      assert.ok(isPure(value), `argument ${name} contains dice`);
      return { type, name, value };
    }),
    states: states.map((name) => ({ name, value: lookupVariable(variables, name) ?? NaN })),
  };
};
