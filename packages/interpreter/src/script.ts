import type { IntlShape } from 'react-intl';
import type { EvaluatedExprOf } from '@boluo/api';
import { describeExpr } from './describe-value';
import type { Rng } from './rng';

// What a script returned, and its plain text. The scripts themselves run elsewhere.

export type ScriptNode = EvaluatedExprOf<'ScriptRoll'>;

/** Tones always come with a symbol, so they never depend on color. */
export type ScriptTone = 'positive' | 'negative' | 'special' | 'muted';

export interface ScriptDie {
  type: 'die';
  value: number;
  faces: number;
  tone?: ScriptTone;
}

export type ScriptInline =
  | { type: 'text'; text: string; bold?: boolean; muted?: boolean }
  | ScriptDie
  | { type: 'tag'; text: string; tone?: ScriptTone };

export type ScriptBlock =
  | { type: 'line'; content: ScriptInline[] }
  | { type: 'group'; title: string; lines: ScriptInline[][] }
  | { type: 'table'; rows: ScriptInline[][][] };

export type ScriptChange = { state: string } & (
  { type: 'Adjust'; delta: number } | { type: 'Set'; value: number }
);

export interface ScriptDisplay {
  value: number;
  summary: ScriptInline[];
  detail: ScriptBlock[];
  /** Only the changes that make a difference. */
  changes: ScriptChange[];
}

/** An error of the script itself, which is the same on every device. */
export type ScriptFailure =
  | { type: 'Error'; message: string; line: number | null }
  | { type: 'InvalidResult'; message: string }
  | { type: 'OutOfSteps' | 'OutOfMemory' };

export type ScriptOutcome =
  | ({ type: 'Done' } & ScriptDisplay)
  | { type: 'Failed'; failure: ScriptFailure }
  /** Trying again may help. */
  | { type: 'Unavailable'; reason: 'Engine' | 'Script' | 'Unfinished' }
  | { type: 'Unsupported' };

// Every version of every client must take the same number of values for a script,
// or the other dice in the message would differ.
const SCRIPT_SEED_LENGTH = 4;

export const drawScriptSeed = (rng: Rng): number[] =>
  Array.from({ length: SCRIPT_SEED_LENGTH }, () => rng.nextInt(0, 0xffff));

export const toneSymbol = (tone: ScriptTone | undefined): string => {
  switch (tone) {
    case 'positive':
      return '✓';
    case 'negative':
      return '✗';
    case 'special':
      return '★';
    case 'muted':
    case undefined:
      return '';
  }
};

const inlineToText = (inline: ScriptInline): string => {
  switch (inline.type) {
    case 'text':
      return inline.text;
    case 'die': {
      const text = `${inline.value}${toneSymbol(inline.tone)}`;
      return inline.tone === 'muted' ? `(${text})` : text;
    }
    case 'tag':
      return `[${toneSymbol(inline.tone)}${inline.text}]`;
  }
};

const lineToText = (content: ScriptInline[]): string => content.map(inlineToText).join(' ');

const blockToText = (block: ScriptBlock): string => {
  switch (block.type) {
    case 'line':
      return lineToText(block.content);
    case 'group':
      return `${block.title}: ${block.lines.map(lineToText).join('; ')}`;
    case 'table':
      return block.rows.map((cells) => cells.map(lineToText).join(' | ')).join('; ');
  }
};

/** Shows `??` for a total that depends on a script without a result. */
export const formatTotal = (value: number): string => (Number.isNaN(value) ? '??' : String(value));

type ScriptCall = Pick<ScriptNode, 'name' | 'args'>;

export const scriptArgsText = ({ args }: Pick<ScriptCall, 'args'>): string =>
  args.map(({ name, value }) => `${name} ${describeExpr(value)}`).join(', ');

/** Such as `理智检定(成功 1, 失败 1d6)`. */
export const scriptCallText = (node: ScriptCall): string =>
  node.args.length === 0 ? node.name : `${node.name}(${scriptArgsText(node)})`;

const scriptFailureText = (intl: IntlShape, failure: ScriptFailure): string => {
  switch (failure.type) {
    case 'Error':
      return failure.line === null
        ? intl.formatMessage(
            { defaultMessage: 'Script error: {message}' },
            { message: failure.message },
          )
        : intl.formatMessage(
            { defaultMessage: 'Script error on line {line}: {message}' },
            { line: failure.line, message: failure.message },
          );
    case 'InvalidResult':
      return intl.formatMessage(
        { defaultMessage: 'The script returned an invalid result: {message}' },
        { message: failure.message },
      );
    case 'OutOfSteps':
      return intl.formatMessage({
        defaultMessage: 'The script was stopped because it ran for too long',
      });
    case 'OutOfMemory':
      return intl.formatMessage({
        defaultMessage: 'The script was stopped because it used too much memory',
      });
  }
};

/** Why there is no result, or null if there is one. */
export const scriptProblemText = (intl: IntlShape, outcome: ScriptOutcome): string | null => {
  switch (outcome.type) {
    case 'Done':
      return null;
    case 'Failed':
      return scriptFailureText(intl, outcome.failure);
    case 'Unsupported':
      return intl.formatMessage({ defaultMessage: 'Refresh the page to see this roll' });
    case 'Unavailable':
      switch (outcome.reason) {
        case 'Engine':
          return intl.formatMessage({ defaultMessage: 'Failed to load the script engine' });
        case 'Script':
          return intl.formatMessage({ defaultMessage: 'Failed to load the script' });
        case 'Unfinished':
          return intl.formatMessage({ defaultMessage: 'The script could not finish' });
      }
  }
};

export const scriptRollToText = (
  intl: IntlShape,
  node: ScriptCall,
  outcome: ScriptOutcome,
): string => {
  const call = scriptCallText(node);
  if (outcome.type !== 'Done') return `${call}: ${scriptProblemText(intl, outcome)}`;
  const parts = [lineToText(outcome.summary), ...outcome.detail.map(blockToText)];
  const text = parts.filter((part) => part !== '').join('; ');
  return `${call}${text === '' ? '' : `: ${text}`} ⇒ ${outcome.value}`;
};
