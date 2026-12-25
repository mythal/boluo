import type { DiceExprNode, EvaluatedExprNode, EvaluatedExprOf } from '@boluo/api';
import { SCRIPT_API_VERSION } from '@boluo/components/roll';
import {
  type HostFunction,
  HostFunctionError,
  type ScriptEngine,
  type ScriptLimits,
} from '@boluo/script-engine/engine';
import { evaluate } from './evaluate';
import type { Rng } from './rng';
import { describeExpr } from './describe-value';
import type { ScriptDie, ScriptOutcome } from './script';
import { readScriptResult } from './script-result';

// Everything here decides the results of old messages, so version 1 must never change.
// A new behavior needs a new version of the interface.

const LIMITS_V1: ScriptLimits = {
  steps: 2_000_000,
  hostCalls: 20_000,
  memoryBytes: 16 * 1024 * 1024,
  // In Safari, workers have a small stack of their own, which must not overflow first.
  stackBytes: 16 * 1024,
  resultLength: 128 * 1024,
};
const MAX_DICE_PER_CALL = 256;
const MAX_DICE_PER_RUN = 1024;
const MAX_FACES = 1_000_000;

export type ScriptRequest = Pick<
  EvaluatedExprOf<'ScriptRoll'>,
  'apiVersion' | 'args' | 'states' | 'seed'
>;

/** The sfc32 generator. */
export const makeScriptRng = (seed: readonly number[]): Rng => {
  const state = new Uint32Array(4);
  state.set(seed.slice(0, 4));
  const next = (): number => {
    const [a, b, c, d] = state as unknown as [number, number, number, number];
    const result = (a + b + d) >>> 0;
    state[0] = b ^ (b >>> 9);
    state[1] = c + (c << 3);
    state[2] = ((c << 21) | (c >>> 11)) + result;
    state[3] = d + 1;
    return result;
  };
  for (let i = 0; i < 16; i += 1) next();
  return {
    nextInt: (min, max) => {
      const range = max - min + 1;
      const limit = 2 ** 32 - (2 ** 32 % range);
      for (;;) {
        const value = next();
        // Reject the uneven tail, so every face is equally likely.
        if (value < limit) return min + (value % range);
      }
    },
  };
};

/** For values without dice, which never ask for one. */
const NO_DICE: Rng = { nextInt: () => NaN };

type Bounds = [min: number, max: number];

const divide = (l: number, r: number): number => (r === 0 ? 0 : Math.floor(l / r));

/** Both ends are results that the dice can really give. */
const bounds = (node: DiceExprNode): Bounds => {
  switch (node.type) {
    case 'Num':
    case 'Variable':
      return [node.value, node.value];
    case 'SubExpr':
      return bounds(node.node);
    case 'FateRoll':
      return [-4, 4];
    case 'Roll': {
      const kept = Math.min(node.counter, node.filter?.[1] ?? node.counter);
      return [kept, kept * node.face];
    }
    case 'Binary': {
      const [lMin, lMax] = bounds(node.l);
      const [rMin, rMax] = bounds(node.r);
      if (node.op === '+') return [lMin + rMin, lMax + rMax];
      if (node.op === '-') return [lMin - rMax, lMax - rMin];
      // A quotient is largest or smallest next to zero, which the dice may never give.
      if (node.op === '÷' && rMin < rMax && rMin <= 0 && rMax >= 0) {
        throw new HostFunctionError('No maximum is known for a division by dice that may be zero');
      }
      const results = [lMin, lMax].flatMap((l) =>
        [rMin, rMax].map((r) => (node.op === '×' ? l * r : divide(l, r))),
      );
      return [Math.min(...results), Math.max(...results)];
    }
  }
};

const rolledDice = (node: EvaluatedExprNode): Array<{ value: number; faces: number }> => {
  switch (node.type) {
    case 'Roll':
      return node.values.map((value) => ({ value, faces: node.face }));
    case 'FateRoll':
      return node.values.map((value) => ({ value, faces: 3 }));
    case 'SubExpr':
      return rolledDice(node.evaluatedNode);
    case 'Binary':
      return [...rolledDice(node.l), ...rolledDice(node.r)];
    default:
      return [];
  }
};

const readInteger = (value: unknown, min: number, max: number, name: string): number => {
  if (Number.isInteger(value) && (value as number) >= min && (value as number) <= max) {
    return value as number;
  }
  throw new HostFunctionError(`${name} must be an integer from ${min} to ${max}`);
};

const hostFunctions = (
  { args, seed }: ScriptRequest,
  rolled: ScriptDie[],
): Record<string, HostFunction> => {
  const rng = makeScriptRng(seed);
  const record = (dice: Array<{ value: number; faces: number }>) => {
    if (rolled.length + dice.length > MAX_DICE_PER_RUN) {
      throw new HostFunctionError(`A script may roll at most ${MAX_DICE_PER_RUN} dice`);
    }
    rolled.push(...dice.map((die): ScriptDie => ({ type: 'die', ...die })));
  };
  const readArg = (value: unknown): DiceExprNode => {
    const name = typeof value === 'object' && value !== null && 'name' in value ? value.name : null;
    const arg = args.find((arg) => arg.type === 'dice' && arg.name === name);
    if (arg?.type === 'dice') return arg.value;
    throw new HostFunctionError('Expected a dice argument, such as args.damage');
  };
  return {
    rollDice: (count, faces) => {
      const length = readInteger(count, 0, MAX_DICE_PER_CALL, 'The number of dice');
      const max = readInteger(faces, 1, MAX_FACES, 'The number of faces');
      const values = Array.from({ length }, () => rng.nextInt(1, max));
      record(values.map((value) => ({ value, faces: max })));
      return values;
    },
    rollArg: (arg) => {
      const result = evaluate(readArg(arg), rng);
      const dice = rolledDice(result);
      record(dice);
      return { total: result.value, dice };
    },
    maxArg: (arg) => bounds(readArg(arg))[1],
  };
};

/** Runs a script for a message. Everyone gets the same outcome, unless it is `Unavailable`. */
export const runScript = async (
  engine: ScriptEngine,
  source: string,
  request: ScriptRequest,
): Promise<ScriptOutcome> => {
  const { apiVersion, args, states } = request;
  if (apiVersion !== SCRIPT_API_VERSION) return { type: 'Unsupported' };
  const rolled: ScriptDie[] = [];
  const result = await engine.run({
    source,
    entry: 'roll',
    input: {
      args: Object.fromEntries(
        args.map(({ name, type, value }) => [
          name,
          type === 'dice' ? { name, text: describeExpr(value) } : evaluate(value, NO_DICE).value,
        ]),
      ),
      states: Object.fromEntries(states.map(({ name, value }) => [name, value])),
    },
    hostFunctions: hostFunctions(request, rolled),
    limits: LIMITS_V1,
  });
  switch (result.type) {
    case 'Returned': {
      const display = readScriptResult(result.json, states, rolled);
      return display.isOk
        ? { type: 'Done', ...display.some }
        : { type: 'Failed', failure: { type: 'InvalidResult', message: display.err } };
    }
    case 'Threw': {
      const { name, message, line } = result.error;
      return { type: 'Failed', failure: { type: 'Error', message: `${name}: ${message}`, line } };
    }
    case 'OutOfSteps':
    case 'OutOfMemory':
      return { type: 'Failed', failure: { type: result.type } };
    case 'EngineFailed':
      console.error('The script engine failed:', result.message);
      return { type: 'Unavailable', reason: 'Unfinished' };
  }
};
