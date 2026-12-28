import type { Entity, EntityOf, ExprNode } from '@boluo/api';
import { childNodes } from './child-nodes';
import type { ParseResult, PartialCall } from './parse-result';
import type { State } from './parser-combinator';
import {
  BARE_NAME,
  defaultMessageParseEnv,
  parseMessageContent,
  parseModifiers,
  type MessageParseEnv,
  type Modifier,
  type PresetCall,
  type PresetCalls,
} from './message-parser';
import { mayChangeStates, type PresetIssue } from './preset';
import { parseStateCommandSyntax } from './state-command';
import { lookupVariable, normalizeVariableLookupKey, sameName } from './variables';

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

const leadingCall = (
  node: ExprNode,
  calls: PresetCalls,
): { node: ExprNode; preset: string } | null => {
  const call = calls.nodes.get(node);
  if (call) return { node, preset: call.preset };
  if (node.type === 'Binary') return leadingCall(node.l, calls);
  return node.type === 'SubExpr' ? leadingCall(node.node, calls) : null;
};

const carriesName = (node: ExprNode, name: string): boolean =>
  ((node.type === 'CountRoll' || node.type === 'ScriptRoll') && node.name === name) ||
  childNodes(node).some((child) => carriesName(child, name));

/** Most expressions have no place for the name of their preset, so it stays as text before them. */
const splitPresetName = (
  source: string,
  entity: EntityOf<'Expr'>,
  calls: PresetCalls,
): Entity[] => {
  const call = leadingCall(entity.node, calls);
  if (call === null || carriesName(call.node, call.preset)) return [entity];
  const end = entity.start + entity.len;
  const opening = source.slice(entity.start, end).match(/^[{【｛]?\s*/)![0];
  const start = entity.start + opening.length;
  const name = source.slice(start, end).match(BARE_NAME)?.[0];
  if (name === undefined || !sameName(name, call.preset)) return [entity];
  const space = source.slice(start + name.length, end).match(/^\s*/)![0];
  const len = name.length + space.length;
  return [
    { type: 'Text', start, len },
    { ...entity, start: start + len, len: end - start - len },
  ];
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
  const settled = entities.flatMap((entity): Entity[] => {
    if (entity.type !== 'Expr') return [entity];
    const problem = findProblem(entity.node, true);
    if (problem === null) return splitPresetName(source, entity, calls);
    presetIssue ??= problem.issue;
    const partial = partialCall(source, entity, problem);
    if (partial) partialCalls.push(partial);
    return [{ type: 'Text', start: entity.start, len: entity.len }];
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
  env: MessageParseEnv,
  variableMode: 'resolve' | 'probe' = 'resolve',
  calls: PresetCalls = { names: new Set(), nodes: new Map() },
): ParseResult => {
  const modifiersParseResult = parseModifiers(source, env);
  const { action, mute, whisper, inGame, characterName, asTarget } = modifiersParseResult;
  let { isRoll, modifiers } = modifiersParseResult;
  let state: State = { text: modifiersParseResult.text, rest: modifiersParseResult.rest };

  const stateCommand = parseStateCommandSyntax(state.rest, state.text.length);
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
    const mode = isCheck ? 'check' : isPool ? 'pool' : isRoll ? 'roll' : 'message';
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
    whisperToUsernames: whisper ? whisper.usernames : null,
    broadcast: !mute,
    ...(stateCommand ? { stateCommand } : {}),
  };
};

export const parse = (source: string, env: MessageParseEnv = defaultMessageParseEnv): ParseResult =>
  parseWithEnv(source, env);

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
  parseWithEnv(source, defaultMessageParseEnv, 'probe', calls);
  parseWithEnv(source, { ...defaultMessageParseEnv, ...known }, 'resolve', calls);
  return [...calls.names];
};
