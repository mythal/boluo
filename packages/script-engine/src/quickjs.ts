import './symbol-dispose';
import { EvalFlags, Intrinsics, type JSException, QuickJS } from 'quickjs-wasi';
import {
  HostFunctionError,
  type ScriptEngine,
  type ScriptError,
  type ScriptResult,
  type ScriptRun,
} from './engine';

// The interrupt handler is called once per this many loop iterations and calls,
// not once per instruction as the README of quickjs-wasi says.
const STEPS_PER_POLL = 10_000;

const SCRIPT_FILE = 'script.js';
const MAX_ERROR_LENGTH = 300;

const { ALL, DATE, PERFORMANCE, WEAK_REF } = Intrinsics;
const INTRINSICS = ALL & ~DATE & ~PERFORMANCE & ~WEAK_REF;

// Results cross as JSON text, since `vm.dump()` hides errors and escapes the step limit.
const PRELUDE = `(hostCall, names, maxLength) => {
  const { parse, stringify } = JSON;
  const HostError = Error;
  const TooLarge = RangeError;
  delete Math.random;
  for (const name of parse(names)) {
    const call = {
      [name]: (...args) => {
        const result = parse(hostCall(name, stringify(args)));
        if (result.error !== undefined) throw new HostError(result.error);
        return result.value;
      },
    };
    Object.defineProperty(globalThis, name, {
      value: call[name],
      configurable: true,
      writable: true,
    });
  }
  return (entry, input) => {
    const json = stringify(entry(parse(input)));
    if (json !== undefined && json.length > maxLength) throw new TooLarge('The result is too large');
    return json;
  };
}`;

const isGuestError = (error: unknown): error is JSException =>
  error instanceof Error && 'handle' in error;

const describeError = (error: JSException): ScriptError => {
  const stack = error.stack ?? '';
  const line = new RegExp(`${SCRIPT_FILE}:(\\d+)`).exec(stack)?.[1];
  return {
    name: String(error.name).slice(0, MAX_ERROR_LENGTH),
    message: String(error.message).slice(0, MAX_ERROR_LENGTH),
    line: line === undefined ? null : Number(line),
  };
};

const runInNewVm = async (
  module: WebAssembly.Module,
  { source, entry, input, hostFunctions, limits }: ScriptRun,
): Promise<ScriptResult> => {
  let polls = 0;
  let hostCalls = 0;
  let outOfSteps = false;
  let hostFailure: string | null = null;
  const vm = await QuickJS.create({
    wasm: module,
    memoryLimit: limits.memoryBytes,
    maxStackSize: limits.stackBytes,
    intrinsics: INTRINSICS,
    timezoneOffset: 0,
    interruptHandler: () => {
      polls += 1;
      if (hostFailure !== null) return true;
      if (polls * STEPS_PER_POLL <= limits.steps && hostCalls <= limits.hostCalls) return false;
      outOfSteps = true;
      return true;
    },
  });

  const callHost = (name: string, args: string): string => {
    hostCalls += 1;
    if (hostFailure !== null || hostCalls > limits.hostCalls) {
      return JSON.stringify({ error: 'Too many calls' });
    }
    try {
      const value = hostFunctions[name]!(...(JSON.parse(args) as unknown[]));
      return JSON.stringify({ value });
    } catch (error) {
      if (error instanceof HostFunctionError) return JSON.stringify({ error: error.message });
      hostFailure = String(error);
      return JSON.stringify({ error: 'Internal error' });
    }
  };

  const evaluate = (): string | undefined =>
    vm.withScope(() => {
      const prelude = vm.evalCode(PRELUDE, 'prelude.js', EvalFlags.STRICT);
      const invoke = vm.callFunction(
        prelude,
        vm.undefined,
        vm.newFunction('hostCall', (name, args) =>
          vm.newString(callHost(name.toString(), args.toString())),
        ),
        vm.newString(JSON.stringify(Object.keys(hostFunctions))),
        vm.newNumber(limits.resultLength),
      );
      vm.evalCode(source, SCRIPT_FILE, EvalFlags.STRICT);
      const entryFunction = vm.evalCode(
        `if (typeof ${entry} !== 'function') throw new TypeError('The script must define function ${entry}');
        ${entry}`,
        'entry.js',
      );
      const json = vm.callFunction(
        invoke,
        vm.undefined,
        entryFunction,
        vm.newString(JSON.stringify(input)),
      );
      return json.isUndefined ? undefined : json.toString();
    });

  let result: ScriptResult;
  try {
    result = { type: 'Returned', json: evaluate() };
  } catch (error) {
    // A WebAssembly trap or a host stack overflow leaves the virtual machine unusable.
    if (!isGuestError(error)) return { type: 'EngineFailed', message: String(error) };
    // Scripts can throw errors with the same text, so only our own flag tells.
    if (outOfSteps) result = { type: 'OutOfSteps' };
    else if (error.name === 'InternalError' && error.message === 'out of memory')
      result = { type: 'OutOfMemory' };
    else result = { type: 'Threw', error: describeError(error) };
  }
  vm.dispose();
  if (hostFailure !== null) return { type: 'EngineFailed', message: hostFailure };
  // The script may have caught the errors of the calls above the limit.
  if (hostCalls > limits.hostCalls) return { type: 'OutOfSteps' };
  return result;
};

export const createQuickJsEngine = (module: WebAssembly.Module): ScriptEngine => ({
  run: async (run) => {
    try {
      return await runInNewVm(module, run);
    } catch (error) {
      return { type: 'EngineFailed', message: String(error) };
    }
  },
});
