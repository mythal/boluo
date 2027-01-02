import { COUNTER_COMPONENT_TYPE, readCounterPayload } from '@boluo/components/counter';
import {
  findByVariableName,
  findStateNames,
  formatStIdentifier,
  formatVariableReference,
  isPlainName,
  isStateCommandWord,
  lookupVariable,
  parse,
  sameName,
  type StateNameInput,
} from '@boluo/interpreter';
import { entryLabel, sortEntries } from '../entries/metadata';
import type { ScopeEntry } from '../entries/scope-entries';
import { matchNamed, shortestHiddenText } from '../names/match';
import type { ReadName } from '../names/nameUnits';
import type { CallablePresets } from '../presets/lookup';
import type { TextCompletion } from '../state/text-completion';
import { sortByRecentUse } from '../state/recent-ids';

export interface StateSuggestion {
  key: string;
  name: string;
  aliases: readonly string[];
  value: number;
  max: number | null;
}

export interface StateMatch {
  source: string;
  input: StateNameInput;
  query: string;
  states: StateSuggestion[];
  selected: StateSuggestion | null;
  isNameComplete: boolean;
}

export interface StateContext {
  isEditing: boolean;
  states: readonly StateSuggestion[];
  recentStateKeys: readonly string[];
  presets: Pick<CallablePresets, 'byName' | 'variables' | 'isIncomplete'>;
  readName: ReadName;
}

export const readStates = (entries: readonly ScopeEntry[]): StateSuggestion[] =>
  sortEntries(entries).flatMap((entry) => {
    const counter = readCounterPayload(entry.components[COUNTER_COMPONENT_TYPE]);
    if (counter == null) return [];
    const { key, aliases } = entry;
    return [{ key, name: entryLabel(entry), aliases, value: counter.value, max: counter.max }];
  });

export const findStateInputs = (
  source: string,
  caret: number,
  { isEditing, presets }: Pick<StateContext, 'isEditing' | 'presets'>,
): StateNameInput[] =>
  findStateNames(source, caret, { variables: presets.variables, presets: presets.byName }).filter(
    // Commands that change states cannot be sent as an edit.
    ({ place }) => !isEditing || place === 'Value',
  );

/** Such as `hp5`, which sets hp to 5. */
const isAssignment = (text: string): boolean =>
  parse(`.st ${text}`).stateCommand?.command?.type === 'Update';

const hasOtherMeaning = (
  query: string,
  { place, canBePreset }: StateNameInput,
  presets: StateContext['presets'],
): boolean => {
  if (place === 'Update') return isStateCommandWord(query) || isAssignment(query);
  if (place === 'Existing') return isStateCommandWord(query);
  return !isPlainName(query) || (canBePreset && presets.isIncomplete);
};

const matchQuery = (
  query: string,
  input: StateNameInput,
  { states, presets, readName }: Pick<StateContext, 'states' | 'presets' | 'readName'>,
): Pick<StateMatch, 'states' | 'selected' | 'isNameComplete'> => {
  const matched = matchNamed(query, states, readName);
  const written = findByVariableName(states, query);
  if (written != null) {
    const others = matched.filter((state) => state !== written);
    return { states: [written, ...others], selected: written, isNameComplete: true };
  }
  const selected = hasOtherMeaning(query, input, presets) ? null : (matched[0] ?? null);
  return { states: matched, selected, isNameComplete: false };
};

/**
 * Names such as `spot-hidden`, which have to be quoted where they would be read as something else.
 * They are found by their spelling, at a place where the interpreter reads the name of a state.
 */
const matchUnreadableName = (
  source: string,
  caret: number,
  context: StateContext,
): StateMatch | null => {
  const isInsideWord = /^[\p{L}\p{N}\p{M}_]/u.test(source.slice(caret));
  if (isInsideWord) return null;
  const before = source.slice(0, caret);
  const spelledLength = (name: string): number => {
    const firstMark = name.search(/[^\p{L}\p{N}\p{M}_]/u);
    if (firstMark <= 0) return 0;
    for (let length = Math.min(name.length, caret); length > firstMark + 1; length--) {
      if (sameName(name.slice(0, length), before.slice(-length))) return length;
    }
    return 0;
  };
  const spelled = context.states.map((state) => ({
    state,
    length: Math.max(...[state.key, ...state.aliases].map(spelledLength)),
  }));
  const longest = Math.max(...spelled.map(({ length }) => length));
  if (longest === 0) return null;
  const start = caret - longest;
  const query = before.slice(start);
  const isReadable = findStateInputs(source, caret, context).some((input) => input.start === start);
  const input = findStateInputs(before.slice(0, start), start, context).find(
    (input) => input.start === start,
  );
  // `hp-1`, or `hp-cur` if both are states, may just as well be a change or a calculation.
  const isCalculation = query
    .split(/[^\p{L}\p{N}\p{M}_]/u)
    .every((name) => /^\d/.test(name) || findByVariableName(context.states, name) != null);
  if (isReadable || isCalculation || input == null) return null;
  const matched = spelled.filter(({ length }) => length === longest).map(({ state }) => state);
  const selected = findByVariableName(matched, query) ?? matched[0]!;
  const states = [selected, ...matched.filter((state) => state !== selected)];
  return { source, input, query, states, selected, isNameComplete: false };
};

export const matchStates = (
  source: string,
  caret: number,
  context: StateContext,
): StateMatch | null => {
  if (context.states.length === 0) return null;
  const unreadable = matchUnreadableName(source, caret, context);
  if (unreadable != null) return unreadable;
  for (const input of findStateInputs(source, caret, context)) {
    const query = source.slice(input.start, caret);
    if (query === '') {
      if (!input.expectsState) continue;
      const states = sortByRecentUse(context.states, context.recentStateKeys);
      return { source, input, query, states, selected: null, isNameComplete: false };
    }
    const match = matchQuery(query, input, context);
    if (match.states.length > 0) return { source, input, query, ...match };
  }
  return null;
};

export const isWorthShowing = ({ states, isNameComplete }: StateMatch): boolean =>
  !(isNameComplete && states.length === 1);

const MAX_UNFILTERED_STATES = 8;
const MAX_MATCHED_STATES = 6;

export const shownStates = ({ query, states }: StateMatch): StateSuggestion[] =>
  states.slice(0, query === '' ? MAX_UNFILTERED_STATES : MAX_MATCHED_STATES);

export const stateHints = (
  match: StateMatch,
  context: Pick<StateContext, 'presets' | 'readName'>,
): ReadonlyMap<string, string> => {
  const hints = new Map<string, string>();
  if (match.query === '') return hints;
  // Longer text cannot match states that the query does not.
  const narrowed = { ...context, states: match.states };
  for (const state of shownStates(match)) {
    const selects = (text: string) => matchQuery(text, match.input, narrowed).selected === state;
    const hint = shortestHiddenText(state, match.query, context.readName, selects);
    if (hint != null) hints.set(state.key, hint);
  }
  return hints;
};

/** `.st hp2` sets hp to 2, and `dF` and `d%` are dice. */
const isReadAsValue = (key: string): boolean => /\p{N}|^(?:dF|[dD]%)$/u.test(key);

const formatStateName = (
  key: string,
  { place, canBePreset }: StateNameInput,
  presets: StateContext['presets'],
): string => {
  if (place !== 'Value') return isReadAsValue(key) ? `$[${key}]` : formatStIdentifier(key);
  const preset = lookupVariable(presets.byName, key);
  const callsPreset = canBePreset && preset !== undefined && !preset.yieldsToState;
  return callsPreset ? `$[${key}]` : formatVariableReference(key);
};

const separateFrom = (
  before: string,
  { place, expectsState }: StateNameInput,
  reference: string,
): string => {
  if (place === 'Value') return /[a-z]$/i.test(before) ? `${before} ` : before;
  // `.st hp5 $[mp2] 7` would set a state named hp5 to the value of mp2.
  const mayBecomeValue = place === 'Update' && !expectsState && reference.startsWith('$');
  const item = before.trimEnd();
  if (mayBecomeValue && !/[,，;；|]$/.test(item)) {
    return `${item},${before.slice(item.length) || ' '}`;
  }
  // `.st 力量60敏捷 70` would set a state named 力量60敏捷.
  return /[^\s,，;；|]$/.test(before) ? `${before} ` : before;
};

export const completeState = (
  source: string,
  caret: number,
  input: StateNameInput,
  key: string,
  {
    presets,
    closesBrace,
    isSpaceTyped = false,
  }: Pick<StateContext, 'presets'> & { closesBrace: boolean; isSpaceTyped?: boolean },
): TextCompletion => {
  const after = source.slice(caret);
  const reference = formatStateName(key, input, presets);
  const completed = separateFrom(source.slice(0, input.start), input, reference) + reference;
  const { closingBrace } = input;
  const next = closingBrace != null && closesBrace ? closingBrace : ' ';
  const isAlreadyWritten = next === ' ' ? /^[^\S\n]/.test(after) : after.startsWith(next);
  // Adding a space in `(力量)+5` or `力量+5` could change how an argument is read.
  const isBeforeClosing = closingBrace != null && after.startsWith(closingBrace);
  const isRunIntoNext = next === ' ' && !isSpaceTyped && /^\S/.test(after) && !isBeforeClosing;
  const written = completed + (isAlreadyWritten || isRunIntoNext ? '' : next);
  return {
    source: written + after,
    caret: written.length + (isAlreadyWritten ? next.length : 0),
  };
};

export const pickState = (
  source: string,
  caret: number,
  { input }: Pick<StateMatch, 'input'>,
  key: string,
  { presets }: Pick<StateContext, 'presets'>,
): TextCompletion => {
  const { closingBrace } = input;
  const [upToNextBrace] = /^[^{【｛\n]*/.exec(source.slice(caret))!;
  const isClosedLater =
    closingBrace != null &&
    upToNextBrace.includes(closingBrace) &&
    !upToNextBrace.startsWith(closingBrace);
  return completeState(source, caret, input, key, { presets, closesBrace: !isClosedLater });
};

export const confirmState = (
  written: string,
  caret: number,
  context: StateContext,
): { completion: TextCompletion; match: StateMatch } | null => {
  const key = written.slice(caret - 1, caret);
  const isSpace = /^[ \u3000]$/.test(key);
  if (!isSpace && !/^[}】｝]$/.test(key)) return null;
  const source = written.slice(0, caret - 1) + written.slice(caret);
  const match = matchStates(source, caret - 1, context);
  if (match?.selected == null || match.isNameComplete) return null;
  if (!isSpace && key !== match.input.closingBrace) return null;
  const completion = completeState(source, caret - 1, match.input, match.selected.key, {
    presets: context.presets,
    closesBrace: !isSpace,
    isSpaceTyped: isSpace,
  });
  return { completion, match };
};
