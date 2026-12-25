import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  createQuickJsEngine,
  type HostFunction,
  HostFunctionError,
  type ScriptLimits,
  type ScriptResult,
} from './index';

const wasm = await readFile(createRequire(import.meta.url).resolve('quickjs-wasi/quickjs.wasm'));
const engine = createQuickJsEngine(await WebAssembly.compile(wasm));

const limits: ScriptLimits = {
  steps: 2_000_000,
  hostCalls: 1000,
  memoryBytes: 16 * 1024 * 1024,
  stackBytes: 16 * 1024,
  resultLength: 10_000,
};

const run = (
  source: string,
  input: unknown = {},
  hostFunctions: Record<string, HostFunction> = {},
): Promise<ScriptResult> => engine.run({ source, entry: 'main', input, hostFunctions, limits });

const returned = async (...args: Parameters<typeof run>): Promise<unknown> => {
  const result = await run(...args);
  assert.ok(result.type === 'Returned', JSON.stringify(result));
  return result.json === undefined ? undefined : JSON.parse(result.json);
};

const threw = async (...args: Parameters<typeof run>) => {
  const result = await run(...args);
  assert.ok(result.type === 'Threw', JSON.stringify(result));
  return result.error;
};

test('passes data in and out as JSON', async () => {
  const input = { 骰池: 3, list: [1, 'two', null] };
  assert.deepEqual(await returned('function main(x) { return x; }', input), input);
  assert.equal(await returned('const main = () => {};'), undefined);
});

test('every run starts fresh', async () => {
  const source = 'globalThis.n = (globalThis.n ?? 0) + 1; Math.max = null; const main = () => n;';
  assert.equal(await returned(source), 1);
  assert.equal(await returned(source), 1);
});

test('has no clock, random numbers or access to the host', async () => {
  const names = ['Date', 'performance', 'fetch', 'self', 'process', 'setTimeout', 'hostCall'];
  const source = `const main = (names) => [
    ...names.filter((name) => name in globalThis || Function('return typeof ' + name)() !== 'undefined'),
    typeof Math.random,
  ]`;
  assert.deepEqual(await returned(source, names), ['undefined']);
});

test('reports errors with the line in the script', async () => {
  assert.deepEqual(
    await threw('function main() {\n  const x = 1;\n  throw new TypeError("骰子数量不对");\n}'),
    { name: 'TypeError', message: '骰子数量不对', line: 3 },
  );
  assert.equal((await threw('function main() {\n  let = = 1\n}')).line, 2);
  assert.equal((await threw('\nmissing();')).line, 2);
  assert.match((await threw('const roll = 1;')).message, /must define function main/);
  assert.match((await threw('const main = 1;')).message, /must define function main/);
  assert.match((await threw('function main() { undeclared = 1; }')).name, /ReferenceError/);
  await threw('function main() { throw null; }');
  await threw('function main() { const a = []; a.push(a); return a; }');
});

test('stops endless loops, even if the script catches everything', async () => {
  for (const source of [
    'function main() { for (;;); }',
    'function main() { for (;;) { try { for (;;); } catch {} finally {} } }',
    'for (;;);',
    'function main() { return { toJSON() { for (;;); } }; }',
    'function main() { const f = () => {}; for (;;) f(); }',
    'function main() { throw { get message() { for (;;); } }; }',
  ]) {
    assert.deepEqual(await run(source), { type: 'OutOfSteps' }, source);
  }
});

test('an error that looks like a stopped script is still an error', async () => {
  const error = await threw('function main() { throw new InternalError("interrupted"); }');
  assert.equal(error.message, 'interrupted');
});

test('stops scripts that use too much memory or stack', async () => {
  assert.deepEqual(
    await run('function main() { const a = []; for (;;) a.push("x".repeat(1000) + a.length); }'),
    { type: 'OutOfMemory' },
  );
  assert.deepEqual(
    await run('function main() { try { new Array(1e9).fill(0) } catch {} return 1; }'),
    { type: 'OutOfMemory' },
  );
  assert.equal((await threw('function main() { return main(); }')).name, 'RangeError');
  assert.equal(
    (await threw('function main() { return eval("(".repeat(100000)); }')).name,
    'RangeError',
  );
});

// Old messages rely on these limits, so an engine upgrade must not move them noticeably.
test('the limits allow the same amount of work as before', async () => {
  const loop = (n: number) => run(`function main() { for (let i = 0; i < ${n}; i++); return 1; }`);
  assert.equal((await loop(990_000)).type, 'Returned');
  assert.equal((await loop(1_010_000)).type, 'OutOfSteps');
  const fill = (n: number) =>
    run(`function main() {
      const a = [];
      for (let i = 0; i < ${n}; i++) a.push('x'.repeat(1000) + i);
      return 1;
    }`);
  assert.equal((await fill(15_000)).type, 'Returned');
  assert.equal((await fill(16_000)).type, 'OutOfMemory');
  const recurse = (n: number) =>
    run(`function main() { const f = (n) => (n > 0 ? f(n - 1) + 1 : 0); return f(${n}); }`);
  assert.equal((await recurse(50)).type, 'Returned');
  assert.equal((await recurse(70)).type, 'Threw');
});

test('refuses results that are too large', async () => {
  assert.equal(
    (await threw('function main() { return "x".repeat(20000); }')).message,
    'The result is too large',
  );
});

test('host functions exchange JSON and report misuse without host details', async () => {
  const hostFunctions: Record<string, HostFunction> = {
    add: (a, b) => (a as number) + (b as number),
    refuse: () => {
      throw new HostFunctionError('Not like this');
    },
    broken: () => {
      throw new Error('secret');
    },
  };
  assert.equal(await returned('const main = () => add(1, 2);', {}, hostFunctions), 3);
  assert.deepEqual(await threw('function main() {\n  refuse();\n}', {}, hostFunctions), {
    name: 'Error',
    message: 'Not like this',
    line: 2,
  });
  assert.doesNotMatch(
    (await returned(
      'function main() { try { refuse(); } catch (error) { return error.stack; } }',
      {},
      hostFunctions,
    )) as string,
    /quickjs\.(test\.)?ts|node:/,
  );
  const result = await run(
    'function main() { try { broken(); } catch {} return 1; }',
    {},
    hostFunctions,
  );
  assert.equal(result.type, 'EngineFailed');
});

test('limits the number of host calls', async () => {
  const hostFunctions = { one: () => 1 };
  assert.equal(
    await returned(
      'function main() { let n = 0; while (n < 1000) n += one(); return n; }',
      {},
      hostFunctions,
    ),
    1000,
  );
  for (const body of [
    'for (;;) one();',
    'for (let i = 0; i < 1001; i++) try { one(); } catch {}',
  ]) {
    assert.deepEqual(await run(`function main() { ${body} }`, {}, hostFunctions), {
      type: 'OutOfSteps',
    });
  }
});

test('runs many scripts in a row', async () => {
  for (let i = 0; i < 200; i += 1) assert.equal(await returned('const main = (n) => n;', i), i);
});
