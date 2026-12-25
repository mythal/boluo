import type { ScriptState } from '@boluo/api';
import { isRecord } from '@boluo/utils/object';
import { Err, Ok, type Result } from '@boluo/utils/result';
import type {
  ScriptBlock,
  ScriptChange,
  ScriptDie,
  ScriptDisplay,
  ScriptInline,
  ScriptTone,
} from './script';

// Old scripts keep running, so accept what was once accepted. Elements may only be added.

const MAX_ELEMENTS = 1024;
const MAX_TEXT_LENGTH = 200;
const MAX_TOTAL_TEXT_LENGTH = 4000;
const MAX_ROWS = 256;
const MAX_COLUMNS = 12;
/** Without a summary, more dice than this are left out. */
const MAX_DEFAULT_DICE = 64;

const TONES: ReadonlySet<unknown> = new Set<ScriptTone>([
  'positive',
  'negative',
  'special',
  'muted',
]);

class InvalidResult extends Error {}

type Fields = Record<string, unknown>;

const fail = (path: string, expected: string): never => {
  throw new InvalidResult(`${path} must be ${expected}`);
};

const readFields = (value: unknown, path: string): Fields =>
  isRecord(value) ? value : fail(path, 'an object');

const readList = (value: unknown, path: string, max: number): unknown[] => {
  if (!Array.isArray(value)) return fail(path, 'an array');
  return value.length > max ? fail(path, `an array of at most ${max} items`) : value;
};

const readInteger = (value: unknown, path: string): number =>
  Number.isSafeInteger(value) ? (value as number) : fail(path, 'an integer');

const readTone = (value: unknown): { tone?: ScriptTone } =>
  TONES.has(value) ? { tone: value as ScriptTone } : {};

class DisplayReader {
  private elements = 0;
  private textLength = 0;

  text(value: unknown, path: string): string {
    if (typeof value !== 'string') return fail(path, 'a string');
    if (value.length > MAX_TEXT_LENGTH) {
      return fail(path, `at most ${MAX_TEXT_LENGTH} characters`);
    }
    this.textLength += value.length;
    if (this.textLength > MAX_TOTAL_TEXT_LENGTH) {
      throw new InvalidResult(`More than ${MAX_TOTAL_TEXT_LENGTH} characters in total`);
    }
    return value;
  }

  inline(value: unknown, path: string): ScriptInline {
    this.elements += 1;
    if (this.elements > MAX_ELEMENTS) {
      throw new InvalidResult(`More than ${MAX_ELEMENTS} elements in total`);
    }
    if (typeof value === 'string') return { type: 'text', text: this.text(value, path) };
    const fields = readFields(value, path);
    switch (fields.type) {
      case 'die':
        return {
          type: 'die',
          value: readInteger(fields.value, `${path}.value`),
          faces: readInteger(fields.faces, `${path}.faces`),
          ...readTone(fields.tone),
        };
      case 'tag':
        return {
          type: 'tag',
          text: this.text(fields.text, `${path}.text`),
          ...readTone(fields.tone),
        };
      case 'text':
        return {
          type: 'text',
          text: this.text(fields.text, `${path}.text`),
          ...(fields.bold === true ? { bold: true } : {}),
          ...(fields.muted === true ? { muted: true } : {}),
        };
      default:
        return this.unknown(fields, path);
    }
  }

  /** An element that only newer versions know. */
  private unknown({ type, text }: Fields, path: string): ScriptInline {
    if (typeof type !== 'string') return fail(`${path}.type`, 'a string');
    return {
      type: 'text',
      text: typeof text === 'string' ? this.text(text, `${path}.text`) : `[${type.slice(0, 32)}]`,
    };
  }

  line(value: unknown, path: string): ScriptInline[] {
    return readList(value, path, MAX_ELEMENTS).map((item, index) =>
      this.inline(item, `${path}[${index}]`),
    );
  }

  block(value: unknown, path: string): ScriptBlock {
    const fields = readFields(value, path);
    switch (fields.type) {
      case 'line':
        return { type: 'line', content: this.line(fields.content, `${path}.content`) };
      case 'group':
        return {
          type: 'group',
          title: this.text(fields.title, `${path}.title`),
          lines: readList(fields.lines, `${path}.lines`, MAX_ROWS).map((line, index) =>
            this.line(line, `${path}.lines[${index}]`),
          ),
        };
      case 'table':
        return {
          type: 'table',
          rows: readList(fields.rows, `${path}.rows`, MAX_ROWS).map((row, rowIndex) =>
            readList(row, `${path}.rows[${rowIndex}]`, MAX_COLUMNS).map((cell, index) =>
              this.line(cell, `${path}.rows[${rowIndex}][${index}]`),
            ),
          ),
        };
      default:
        return { type: 'line', content: [this.unknown(fields, path)] };
    }
  }
}

const readChange = (
  value: unknown,
  path: string,
  states: readonly ScriptState[],
): ScriptChange | null => {
  const { state: name, delta, set } = readFields(value, path);
  const state = states.find((state) => state.name === name);
  if (state === undefined) return fail(`${path}.state`, 'one of the declared states');
  if ((delta === undefined) === (set === undefined)) {
    throw new InvalidResult(`${path} must have either delta or set`);
  }
  if (delta !== undefined) {
    const amount = readInteger(delta, `${path}.delta`);
    return amount === 0 ? null : { state: state.name, type: 'Adjust', delta: amount };
  }
  const next = readInteger(set, `${path}.set`);
  return next === state.value ? null : { state: state.name, type: 'Set', value: next };
};

const readChanges = (value: unknown, states: readonly ScriptState[]): ScriptChange[] => {
  if (value === undefined) return [];
  const changes = readList(value, 'changes', states.length).map((change, index) =>
    readChange(change, `changes[${index}]`, states),
  );
  const made = changes.filter((change) => change !== null);
  if (new Set(made.map(({ state }) => state)).size < made.length) {
    throw new InvalidResult('changes must name each state once');
  }
  return made;
};

const defaultSummary = (rolled: readonly ScriptDie[]): ScriptInline[] =>
  rolled.length > MAX_DEFAULT_DICE
    ? [...rolled.slice(0, MAX_DEFAULT_DICE), { type: 'text', text: '…' }]
    : [...rolled];

const read = (
  result: unknown,
  states: readonly ScriptState[],
  rolled: readonly ScriptDie[],
): ScriptDisplay => {
  const { value, summary, detail, changes } = readFields(result, 'The result');
  if (typeof value !== 'number' || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
    return fail('value', 'a number');
  }
  const reader = new DisplayReader();
  const readSummary = (): ScriptInline[] => {
    if (summary !== undefined) return reader.line(summary, 'summary');
    return detail === undefined ? defaultSummary(rolled) : [];
  };
  return {
    value,
    summary: readSummary(),
    detail:
      detail === undefined
        ? []
        : readList(detail, 'detail', MAX_ROWS).map((block, index) =>
            reader.block(block, `detail[${index}]`),
          ),
    changes: readChanges(changes, states),
  };
};

/** Checks the JSON text that a script returned. The error is shown to users. */
export const readScriptResult = (
  json: string | undefined,
  states: readonly ScriptState[],
  rolled: readonly ScriptDie[],
): Result<ScriptDisplay, string> => {
  try {
    return new Ok(read(json === undefined ? undefined : JSON.parse(json), states, rolled));
  } catch (error) {
    if (error instanceof InvalidResult) return new Err(error.message);
    throw error;
  }
};
