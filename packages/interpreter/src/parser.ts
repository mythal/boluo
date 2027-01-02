import type { Entity, EntityOf, ExprNode } from '@boluo/api';
import { childNodes } from './child-nodes';
import type { ParseResult, PartialCall } from './parse-result';
import type { State } from './parser-combinator';
import {
  BARE_NAME,
  defaultMessageParseEnv,
  parseMessageContent,
  parseModifiers,
  type LoggingParseEnv,
  type MessageParseEnv,
  type Modifier,
  type PresetCall,
  type PresetCalls,
} from './message-parser';
import type { LoggedName, NameLog, StateNamePlace } from './name-log';
import { mayChangeStates, type PresetIssue } from './preset';
import { parseStateCommandSyntax } from './state-command';
import { lookupVariable, normalizeVariableLookupKey } from './variables';

export {
  parseModifiers,
  MAX_CHARACTER_IDENTIFIER_LENGTH,
  type MessageParseEnv,
  type Modifier,
} from './message-parser';

type PresetProblem = Pick<PresetCall, 'partial'> & { issue: PresetIssue };

const BRACE_START = /^[{【｛]/;

const partialCall = (
  source: string,
  { start, len }: Entity,
  { issue, partial }: PresetProblem,
): PartialCall | null => {
  if (!partial) return null;
  const inBraces = BRACE_START.test(source.slice(start));
  return {
    start,
    before: source.slice(start + (inBraces ? 1 : 0), source.length - partial.restLengthAtStart),
    after: source.slice(source.length - partial.restLengthAtEnd, start + len - (inBraces ? 1 : 0)),
    preset: issue.preset,
    params: partial.params,
  };
};

const settlePresetCalls = (
  source: string,
  entities: Entity[],
  calls: PresetCalls,
): Pick<ParseResult, 'entities' | 'presetIssue' | 'partialCalls'> => {
  const { nodes } = calls;
  const [first] = nodes.values();
  if (first === undefined) return { entities };
  let presetIssue: PresetIssue | undefined;
  let hasCall = false;
  let hasStateRoll = false;
  const partialCalls: PartialCall[] = [];
  const findProblem = (node: ExprNode, isAlone = false): PresetProblem | null => {
    const call = nodes.get(node);
    if (call) hasCall = true;
    if (call?.issue) return { issue: call.issue, partial: call.partial };
    if (node.type === 'ScriptRoll' && mayChangeStates(node)) {
      // The changes of a message are applied once, from the states before it.
      if (!isAlone || hasStateRoll) {
        return { issue: { type: 'PresetNotAlone', preset: node.name } };
      }
      hasStateRoll = true;
    }
    for (const child of childNodes(node)) {
      const problem = findProblem(child);
      if (problem) return problem;
    }
    return null;
  };
  const settled = entities.map((entity): Entity => {
    if (entity.type !== 'Expr') return entity;
    const problem = findProblem(entity.node, true);
    if (problem === null) return entity;
    presetIssue ??= problem.issue;
    const partial = partialCall(source, entity, problem);
    if (partial) partialCalls.push(partial);
    return { type: 'Text', start: entity.start, len: entity.len };
  });
  // Such as a call inside a bracket that is never closed.
  if (!hasCall) presetIssue = { type: 'UnreadableCall', preset: first.preset };
  return {
    entities: settled,
    ...(presetIssue && { presetIssue }),
    ...(partialCalls.length > 0 && { partialCalls }),
  };
};

const presetCommand = (
  { text, rest }: State,
  { presets = {} }: MessageParseEnv,
  calls: PresetCalls,
): { modifier: Modifier; next: State } | null => {
  const prefix = rest.match(/^\s*[.。]/)?.[0];
  const name = prefix && rest.slice(prefix.length).match(BARE_NAME)?.[0];
  if (!prefix || !name) return null;
  calls.names.add(name);
  if (lookupVariable(presets, name) === undefined) return null;
  return {
    modifier: { type: 'Roll', start: text.length + prefix.length - 1, len: 1 },
    next: { text: text + prefix, rest: rest.slice(prefix.length) },
  };
};

const parseWithEnv = (
  source: string,
  env: LoggingParseEnv,
  variableMode: 'resolve' | 'probe' = 'resolve',
  calls: PresetCalls = { names: new Set(), nodes: new Map() },
): ParseResult => {
  const modifiersParseResult = parseModifiers(source, env);
  const { action, mute, whisper, inGame, characterName, asTarget } = modifiersParseResult;
  let { isRoll, modifiers } = modifiersParseResult;
  let state: State = { text: modifiersParseResult.text, rest: modifiersParseResult.rest };

  const stateCommand = parseStateCommandSyntax(state.rest, state.text.length, env.nameLog);
  const command = isRoll || stateCommand ? null : presetCommand(state, env, calls);
  if (command) {
    isRoll = true;
    modifiers = [...modifiers, command.modifier];
    state = command.next;
  }
  let result: [Entity[], State] | null;
  if (stateCommand) {
    result = [
      [{ type: 'Text', start: state.text.length, len: state.rest.length }],
      { text: source, rest: '' },
    ];
  } else {
    const { isCheck, isPool } = modifiersParseResult;
    const mode = isCheck
      ? 'check'
      : isPool
        ? 'pool'
        : command
          ? 'preset'
          : isRoll
            ? 'roll'
            : 'message';
    result = parseMessageContent(state, mode, env, variableMode, calls);
  }

  if (!result) {
    throw Error('Failed to parse the source: ' + source);
  }
  const [entities, nextState] = result;
  return {
    text: nextState.text,
    ...settlePresetCalls(source, entities, calls),
    modifiers,
    isRoll,
    inGame: inGame ? inGame.inGame : null,
    characterName,
    asTarget,
    isAction: Boolean(action),
    whisper: whisper
      ? { usernames: whisper.usernames, excludesMaster: whisper.excludesMaster }
      : null,
    broadcast: !mute,
    ...(stateCommand ? { stateCommand } : {}),
  };
};

export const parse = (source: string, env: MessageParseEnv = defaultMessageParseEnv): ParseResult =>
  parseWithEnv(source, env);

export const readDotWord = (
  word: string,
  known: Pick<MessageParseEnv, 'variables' | 'presets'>,
): 'NotCommand' | 'Command' | 'CommandRunIntoText' => {
  const source = `.${word}`;
  const { rest } = parseModifiers(source);
  if (rest === source) {
    const isStateCommand = parseStateCommandSyntax(source, 0)?.command != null;
    return isStateCommand ? 'Command' : 'NotCommand';
  }
  if (!/^[a-z]\w*$/i.test(rest)) return 'Command';
  const calls: PresetCalls = { names: new Set(), nodes: new Map() };
  const env = { ...defaultMessageParseEnv, ...known };
  const { entities } = parseWithEnv(source, env, 'resolve', calls);
  return entities[0]?.type === 'Text' && calls.nodes.size === 0 ? 'CommandRunIntoText' : 'Command';
};

export const isPresetCommand = (source: string, name: string): boolean => {
  const presets = { [normalizeVariableLookupKey(name)]: { name, data: null } };
  return parse(source, { ...defaultMessageParseEnv, presets }).presetIssue !== undefined;
};

const containsVariable = (node: ExprNode): boolean =>
  node.type === 'Variable' || childNodes(node).some(containsVariable);

export const isTextWithoutNames = (source: string): boolean => {
  const { isRoll, stateCommand, entities, text } = parseWithEnv(
    source,
    defaultMessageParseEnv,
    'probe',
  );
  const mayBeText = (entity: EntityOf<'Expr'>) =>
    entity.node.type === 'Variable'
      ? !text.slice(entity.start, entity.start + entity.len).includes('$[')
      : !containsVariable(entity.node);
  return (
    !isRoll &&
    !stateCommand &&
    entities.every((entity) => entity.type !== 'Expr' || mayBeText(entity))
  );
};

export const needsVariableEnvironment = (source: string): boolean => {
  const calls: PresetCalls = { names: new Set(), nodes: new Map() };
  const parsed = parseWithEnv(source, defaultMessageParseEnv, 'probe', calls);
  if (parsed.stateCommand) return parsed.stateCommand.command != null;
  // A call inside brackets, such as `(skill 3 7)`, reads as text without the preset.
  return (
    calls.names.size > 0 ||
    parsed.entities.some((entity) => entity.type === 'Expr' && containsVariable(entity.node))
  );
};

/**
 * Names in a message that would call a preset, if one has that name.
 * What follows a call in brackets, as in `(skill 3) + other 5`, can only be read with that preset.
 */
export const presetCallNames = (
  source: string,
  known: Pick<MessageParseEnv, 'variables' | 'presets'> = {},
): string[] => {
  const calls: PresetCalls = { names: new Set(), nodes: new Map() };
  const env = { ...defaultMessageParseEnv, ...known };
  parseWithEnv(source, env, 'probe', calls);
  parseWithEnv(source, env, 'resolve', calls);
  return [...calls.names];
};

export interface StateNameInput {
  start: number;
  place: StateNamePlace;
  /** Whether nothing but the name of a state is likely to come here, even before it is typed. */
  expectsState: boolean;
  canBePreset: boolean;
  /** Set in braces, whether they are closed yet or not. */
  closingBrace: string | null;
}

const CLOSING_BRACES: Record<string, string> = { '{': '}', '【': '】', '｛': '｝' };

const openBraceBefore = (before: string): { start: number; closing: string } | null => {
  const opening = /[{【｛](?=[^{【｛\n]*$)/.exec(before);
  if (opening == null) return null;
  const closing = CLOSING_BRACES[opening[0]]!;
  const isClosed = before.slice(opening.index).includes(closing);
  return isClosed ? null : { start: opening.index, closing };
};

const isInOpenCode = (before: string): boolean => {
  const withoutBlocks = before.replace(/```[^]*?```/g, '');
  const line = withoutBlocks.slice(withoutBlocks.lastIndexOf('\n') + 1);
  return withoutBlocks.includes('```') || line.replace(/`[^`]+`/g, '').includes('`');
};

/**
 * Where the name of a state that ends at the caret may start, from the longest name on.
 * There can be several, since `hp2m` in `.st hp2m` is one name or follows a value.
 */
export const findStateNames = (
  source: string,
  caret: number,
  known: Pick<MessageParseEnv, 'variables' | 'presets'> = {},
): StateNameInput[] => {
  const before = source.slice(0, caret);
  const after = source.slice(caret);
  if (/^[\p{L}\p{N}\p{M}_]/u.test(after) || isInOpenCode(before)) return [];
  const { text: modifiers, isCheck } = parseModifiers(before);

  const readNames = (written: string, closing: string, following: string) => {
    const nameLog: NameLog = [];
    const text = written + closing + following;
    parseWithEnv(text, { ...defaultMessageParseEnv, ...known, nameLog }, 'probe');
    const starts = new Map<number, LoggedName>();
    for (const name of nameLog) {
      const start = text.length - name.restLengthAtStart;
      const isAtCaret = text.length - name.restLengthAtEnd === written.length;
      const isRunIntoWord =
        /[a-z]$/i.test(written.slice(0, start)) && /^[a-z\d]/i.test(written.slice(start));
      const isRunIntoNumber = name.place === 'Value' && /\d$/.test(written.slice(0, start));
      if (isAtCaret && !isRunIntoWord && !isRunIntoNumber && !starts.has(start)) {
        starts.set(start, name);
      }
    }
    return starts;
  };

  const readInputs = (
    closing: string,
    following: string,
    expectsState: (start: number, place: StateNamePlace) => boolean,
  ): StateNameInput[] => {
    const toInputs = (starts: Map<number, LoggedName>) =>
      [...starts]
        .sort(([a], [b]) => a - b)
        .map(([start, { place, canBePreset }]) => ({
          start,
          place,
          canBePreset,
          expectsState: expectsState(start, place),
          closingBrace: closing === '' ? null : closing,
        }));
    const written = toInputs(readNames(before, closing, following));
    if (written.length > 0) return written;
    return toInputs(readNames(`${before}x`, closing, following)).filter(
      ({ start }) => start === caret,
    );
  };

  const brace = openBraceBefore(before);
  if (brace != null) {
    const inBraces = readInputs(brace.closing, after, (start) => start === brace.start + 1);
    if (inBraces.length > 0) return inBraces;
  }
  return readInputs('', '', (start, place) => {
    const command = before.slice(modifiers.length, start);
    if (place === 'Update') return /(?:^|\n)[^\S\n]*[.。]st\s*$/i.test(command);
    if (place === 'Existing') return /^\s*[.。]st\s*(?:show|list|del|rm)\s+$/i.test(command);
    return isCheck && command.trim() === '';
  });
};
