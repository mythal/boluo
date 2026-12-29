import { BARE_NAME, lookupVariable, parseModifiers, readDotWord } from '@boluo/interpreter';
import { matchNamed, shortestHiddenText } from '../names/match';
import type { ReadName } from '../names/nameUnits';
import type { CallablePresets, PresetSuggestion } from '../presets/lookup';
import { sortByRecentUse } from '../state/recent-ids';
import { readMessage, separateMessage } from '../state/separate-message';
import { completeBefore, type TextCompletion } from '../state/text-completion';

const COMMANDS = ['r', 'rh', 'h', 'st', 'as', 'me', 'mute', 'out'] as const;
export type CommandName = (typeof COMMANDS)[number];

export interface CommandMatch {
  start: number;
  query: string;
  builtIns: CommandName[];
  presets: PresetSuggestion[];
  selected: string | null;
  isNameComplete: boolean;
}

export interface CommandContext {
  isDraftInGame: boolean;
  isEditing: boolean;
  presets: CallablePresets;
  recentPresetKeys: readonly string[];
  readName: ReadName;
}

interface CommandInput {
  start: number;
  written: string;
  modifiers: ReturnType<typeof parseModifiers>;
}

export const findCommandInput = (source: string, caret: number): CommandInput | null => {
  const isTouchingNextText = /^\S/.test(source.slice(caret));
  const [, before, written] = /^(|[^]*\s)[.。](\S*)$/.exec(source.slice(0, caret)) ?? [];
  if (isTouchingNextText || before == null || written == null) return null;
  const isName = BARE_NAME.exec(written)?.[0] === written;
  if (written !== '' && !isName) return null;

  const modifiers = parseModifiers(before);
  const { rest, isRoll, as } = modifiers;
  const isNamingTemporaryCharacter = as && as.target == null;
  if (rest.trim() !== '' || isRoll || isNamingTemporaryCharacter) return null;
  return { start: before.length, written, modifiers };
};

export const matchCommands = (
  source: string,
  caret: number,
  { isDraftInGame, isEditing, presets, recentPresetKeys, readName }: CommandContext,
): CommandMatch | null => {
  const input = findCommandInput(source, caret);
  if (input == null) return null;
  const { start, written } = input;
  const query = written.toLowerCase();
  const { as, action, mute, isWhisper, inGame } = input.modifiers;
  const isUseful: Partial<Record<CommandName, boolean>> = {
    as: !as,
    me: !action,
    mute: !mute,
    // An edit cannot change the states or the recipients.
    st: !isEditing,
    h: !isWhisper && !isEditing,
    rh: !isWhisper && !isEditing,
    out: isDraftInGame && !inGame,
  };

  const builtIns = COMMANDS.filter((name) => name.startsWith(query) && isUseful[name] !== false);
  if (query === '') {
    return {
      start,
      query,
      builtIns,
      presets: sortByRecentUse(presets.suggestions, recentPresetKeys),
      selected: '.r',
      isNameComplete: false,
    };
  }

  const matchedPresets = matchNamed(query, presets.suggestions, readName);
  const [firstPreset] = matchedPresets;
  if (builtIns.length === 0 && firstPreset == null) return null;
  const match = { start, query, builtIns, presets: matchedPresets };
  const isOnlyMatch = builtIns.length + matchedPresets.length === 1;
  const typed = `.${query}`;
  if (builtIns.some((name) => name === query)) {
    return isOnlyMatch ? null : { ...match, selected: typed, isNameComplete: true };
  }

  const calledPreset = lookupVariable(presets.byName, query);
  const writtenPreset = matchedPresets.find(({ key }) => key === calledPreset?.name);
  // Not in lower case, since `dF` is a die but `df` is not.
  const reading = readDotWord(written, {
    variables: presets.variables,
    presets: presets.byName,
  });
  if (writtenPreset != null && reading === 'NotCommand') {
    const isNothingLeftToTell = isOnlyMatch && writtenPreset.data.params.length === 0;
    return isNothingLeftToTell
      ? null
      : { ...match, selected: writtenPreset.command, isNameComplete: true };
  }

  const isUnreadablePreset = calledPreset != null && writtenPreset == null;
  const isLeftAlone = presets.isIncomplete || isUnreadablePreset || reading === 'Command';
  const [firstBuiltIn] = builtIns;
  const first = firstBuiltIn == null ? (writtenPreset ?? firstPreset)?.command : `.${firstBuiltIn}`;
  return { ...match, selected: isLeftAlone ? null : (first ?? null), isNameComplete: false };
};

const MAX_UNFILTERED_PRESETS = 4;
const MAX_MATCHED_PRESETS = 6;

export const shownPresets = ({ query, presets }: CommandMatch): PresetSuggestion[] =>
  presets.slice(0, query === '' ? MAX_UNFILTERED_PRESETS : MAX_MATCHED_PRESETS);

export const presetHints = (
  source: string,
  match: CommandMatch,
  context: CommandContext,
): ReadonlyMap<string, string> => {
  const before = source.slice(0, match.start);
  const hints = new Map<string, string>();
  // Longer text cannot match presets that the query does not.
  const presets = { ...context.presets, suggestions: match.presets };
  const narrowed = { ...context, presets };
  for (const preset of shownPresets(match)) {
    const selects = (text: string) => {
      const written = `${before}.${text}`;
      return matchCommands(written, written.length, narrowed)?.selected === preset.command;
    };
    const hint = shortestHiddenText(preset, match.query, context.readName, selects);
    if (hint != null) hints.set(preset.command, hint);
  }
  return hints;
};

export const completeCommand = (
  source: string,
  caret: number,
  { start }: Pick<CommandMatch, 'start'>,
  command: string,
): TextCompletion => {
  const after = source.slice(caret);
  const completion = completeBefore(`${source.slice(0, start)}${command} `, after);
  return { ...completion, source: separateMessage(completion.source, readMessage(after)) };
};

export const confirmCommand = (
  written: string,
  caret: number,
  context: CommandContext,
): TextCompletion | null => {
  const isSpace = /^[ \u3000]$/.test(written.slice(caret - 1, caret));
  if (!isSpace) return null;
  const source = written.slice(0, caret - 1) + written.slice(caret);
  const match = matchCommands(source, caret - 1, context);
  if (match?.selected == null || match.isNameComplete) return null;
  return completeCommand(source, caret - 1, match, match.selected);
};
