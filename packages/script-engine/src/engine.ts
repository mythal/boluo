export interface ScriptLimits {
  /** Loop iterations and calls. Checked once every 10,000 steps. */
  steps: number;
  hostCalls: number;
  memoryBytes: number;
  stackBytes: number;
  /** In UTF-16 code units of JSON text. */
  resultLength: number;
}

/** Arguments and results cross as JSON. Throw a `HostFunctionError` to report misuse. */
export type HostFunction = (...args: unknown[]) => unknown;

/** Its message is shown to the script. Any other error stops the script instead. */
export class HostFunctionError extends Error {}

export interface ScriptRun {
  source: string;
  /** The global function that the script must define. */
  entry: string;
  /** Passed to the entry function as JSON. */
  input: unknown;
  hostFunctions: Readonly<Record<string, HostFunction>>;
  limits: ScriptLimits;
}

export interface ScriptError {
  name: string;
  message: string;
  line: number | null;
}

export type ScriptResult =
  /** `json` is undefined if the entry function returned nothing that JSON can hold. */
  | { type: 'Returned'; json: string | undefined }
  | { type: 'Threw'; error: ScriptError }
  | { type: 'OutOfSteps' }
  | { type: 'OutOfMemory' }
  /** The engine itself failed. Unlike the others, this may differ between devices and attempts. */
  | { type: 'EngineFailed'; message: string };

export interface ScriptEngine {
  /** Runs a script in a new virtual machine. Uncounted built-ins may run for a long time. */
  run: (run: ScriptRun) => Promise<ScriptResult>;
}
