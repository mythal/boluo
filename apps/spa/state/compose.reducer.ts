import { shallowEqual } from '@boluo/utils/equal';
import { makeId } from '@boluo/utils/id';
import {
  MAX_CHARACTER_IDENTIFIER_LENGTH,
  type Modifier,
  parse,
  parseModifiers,
  type WhisperRecipients,
} from '@boluo/interpreter';
import { type MediaError, validateMedia } from '../media';
import {
  type ComposeAction,
  type ComposeActionMap,
  type ComposeActionUnion,
} from './compose.actions';
import { type PreviewEdit } from '@boluo/api';
import type { CharacterPortraitSelection } from './characterPortraitSelection';
import { readMessage, separateMessage } from './separate-message';
import { resolveSpeakerMode } from '../characters/resolveSpeaker';
import { canStartPresetCommand } from '../presets/command';
import type { MessageItem } from './channel.types';
import {
  clampMessageIndent,
  computeInheritedDraftIndent,
  type DraftMode,
  type HeldDraftIndent,
  isHeldForMode,
  type ManualDraftIndent,
  resolveDraftIndent,
  type ResolvedDraftIndent,
} from './draft-indent';

export type ComposeError = { type: 'TEXT_EMPTY' } | { type: 'NO_NAME' } | { type: MediaError };

export type ComposeRange = [number, number];

export interface OriginalMessageAttribution {
  characterId: string | null;
  portraitId: string | null;
  name: string;
  color: string;
  inGame: boolean;
}

export interface ComposeState {
  previewId: string;
  source: string;
  media: File | string | null | undefined;
  whisperTo:
    // Represents whisper to the Game Master
    | null
    // Represents whisper to users (Game Master always can read all whisper messages)
    | string[]
    // Represents disabled whisper
    | undefined;
  focused: boolean;
  range: ComposeRange;
  composingAt: number | null;
  backup?: ComposeState;
  edit: PreviewEdit | null;
  selectedCharacterPortrait: CharacterPortraitSelection | null;
  originalMessageAttribution?: OriginalMessageAttribution;
  expansion?: { before: Pick<ComposeState, 'source' | 'isSpeakerChosenForDraft'>; after: string };
  isSpeakerChosenForDraft?: boolean;
  namePrompt?: 'Shown' | 'Dismissed';
  manualIndent?: ManualDraftIndent;
  heldIndent?: HeldDraftIndent;
}

const makeNewDraftFields = () =>
  ({
    previewId: makeId(),
    expansion: undefined,
    isSpeakerChosenForDraft: undefined,
    namePrompt: undefined,
  }) satisfies Partial<ComposeState>;

export const makeInitialComposeState = (): ComposeState => ({
  previewId: makeId(),
  source: '',
  media: null,
  range: [0, 0],
  focused: false,
  composingAt: null,
  whisperTo: undefined,
  edit: null,
  selectedCharacterPortrait: null,
});

export const hasRestorableDraftBackup = (state: Pick<ComposeState, 'backup' | 'edit'>): boolean => {
  if (state.edit != null) return false;
  let cursor = state.backup;
  while (cursor != null) {
    if (cursor.source.trim() !== '' || cursor.media != null || cursor.edit != null) {
      return true;
    }
    cursor = cursor.backup;
  }
  return false;
};

const restoreBackupState = (backup: ComposeState): ComposeState => ({
  ...backup,
  previewId: backup.edit != null ? backup.previewId : makeId(),
  composingAt: null,
});

const chooseWrittenSpeaker = (
  before: string,
  after: string,
): Pick<ComposeState, 'isSpeakerChosenForDraft'> | undefined => {
  const target = parseModifiers(after).asTarget;
  if (shallowEqual({ ...parseModifiers(before).asTarget }, { ...target })) return undefined;
  return { isSpeakerChosenForDraft: target != null };
};

const withSource = (state: ComposeState, source: string): ComposeState => {
  let { backup } = state;
  const isNewDraft = (source === '' || state.source === '') && state.edit == null;
  if (
    state.edit == null &&
    backup != null &&
    !hasRestorableDraftBackup(state) &&
    !parse(source).stateCommand
  ) {
    backup = undefined;
  }
  return {
    ...state,
    ...(isNewDraft && makeNewDraftFields()),
    ...chooseWrittenSpeaker(state.source, source),
    source,
    backup,
    expansion: undefined,
  };
};

const handleSetComposeSource = (
  state: ComposeState,
  { payload: { source } }: ComposeAction<'setSource'>,
): ComposeState => withSource(state, source);

const handleStageStateCommand = (
  state: ComposeState,
  { payload: { source, stashDraft, ensureEmptyRestore } }: ComposeAction<'stageStateCommand'>,
): ComposeState => {
  if (source === '') {
    if (state.backup != null) {
      return restoreBackupState(state.backup);
    }
    const commandStart = parse(state.source).stateCommand?.prefix.start ?? 0;
    const typedModifiers = state.source.slice(0, commandStart);
    return {
      ...makeInitialComposeState(),
      source: typedModifiers,
      range: [typedModifiers.length, typedModifiers.length],
      selectedCharacterPortrait: state.selectedCharacterPortrait,
      isSpeakerChosenForDraft: state.isSpeakerChosenForDraft,
      namePrompt: state.namePrompt,
    };
  }

  let nextBackup: ComposeState | undefined;
  if (state.edit != null || stashDraft) {
    nextBackup = { ...state, focused: false, composingAt: null };
  } else if (state.backup != null) {
    nextBackup = state.backup;
  } else if (ensureEmptyRestore) {
    nextBackup = {
      ...makeInitialComposeState(),
      selectedCharacterPortrait: state.selectedCharacterPortrait,
    };
  }

  const isNewDraft = state.edit != null || state.source === '';
  return {
    ...state,
    ...(isNewDraft && makeNewDraftFields()),
    source,
    media: null,
    edit: null,
    originalMessageAttribution: undefined,
    composingAt: null,
    range: [source.length, source.length],
    backup: nextBackup,
  };
};

const handleToggleInGame = (
  state: ComposeState,
  { payload }: ComposeAction<'toggleInGame'>,
): ComposeState => {
  const { source } = state;
  const { inGame: modifier } = parseModifiers(source);
  let nextSource;
  if (!modifier) {
    const startsWithSpace = source.startsWith(' ');
    const command = payload.defaultInGame ? '.out' : '.in';
    nextSource = (startsWithSpace ? command : `${command} `) + source;
  } else {
    const before = source.substring(0, modifier.start);
    const after = source.substring(modifier.start + modifier.len);
    const command = modifier.inGame ? '.out ' : '.in ';
    nextSource = command + (before + after).trimStart();
  }
  return {
    ...state,
    ...chooseWrittenSpeaker(source, nextSource),
    source: nextSource,
    range: [nextSource.length, nextSource.length],
  };
};

const handleSetInGame = (
  state: ComposeState,
  { payload }: ComposeAction<'setInGame'>,
): ComposeState => {
  const { source } = state;
  const { inGame: modifier } = parseModifiers(source);
  if (modifier !== false && modifier.inGame === payload.inGame) {
    return state;
  }
  let nextSource;
  if (!modifier) {
    const startsWithSpace = source.startsWith(' ');
    const command = payload.inGame ? '.in' : '.out';
    nextSource = (startsWithSpace ? command : `${command} `) + source;
  } else {
    const before = source.substring(0, modifier.start);
    const after = source.substring(modifier.start + modifier.len);
    const command = payload.inGame ? '.in ' : '.out ';
    nextSource = command + (before + after).trimStart();
  }
  return {
    ...state,
    ...chooseWrittenSpeaker(source, nextSource),
    source: nextSource,
    range: [nextSource.length, nextSource.length],
  };
};

const handleRecoverState = (
  state: ComposeState,
  action: ComposeAction<'recoverState'>,
): ComposeState => {
  return { ...action.payload, previewId: makeId(), media: null, composingAt: null };
};

const handleRestoreFailedEdit = (
  _state: ComposeState,
  action: ComposeAction<'restoreFailedEdit'>,
): ComposeState => ({ ...action.payload, composingAt: null });

/** A position inside `{…}` moves behind it. */
const outsideBraces = (source: string, position: number): number => {
  const before = source.slice(0, position);
  if (before.lastIndexOf('{') <= before.lastIndexOf('}')) return position;
  const [inside] = source.slice(position).match(/^[^{}]*}/) ?? [''];
  return position + inside.length;
};

const endsWithRollCommand = (text: string): boolean => {
  const { isRoll, isCheck, rest } = parseModifiers(text);
  return isRoll && !isCheck && rest.trim() === '';
};

const handleAddDice = (
  state: ComposeState,
  { payload: { command, commandAtStart, alwaysInBraces } }: ComposeAction<'addDice'>,
): ComposeState => {
  const { source } = state;
  if (commandAtStart !== undefined && canStartPresetCommand(source)) {
    const prefix = source.trim() === '' ? '' : /\S$/.test(source) ? `${source} ` : source;
    const next = `${prefix}${commandAtStart}`;
    return { ...state, source: next, range: [next.length, next.length], focused: true };
  }
  const position = outsideBraces(source, state.range[1]);
  const left = source.trim() === '' ? '' : source.slice(0, position);
  const right = source.trim() === '' ? '' : source.slice(position);
  const [open, close] = !alwaysInBraces && endsWithRollCommand(left) ? ['', ''] : ['{', '}'];
  const head = `${left}${/\S$/.test(left) ? ' ' : ''}${open}${command}`;
  const isSeparated = /^\s/.test(right) || (close === '' && right === '');
  const tail = `${close}${isSeparated ? '' : ' '}${right}`;
  // The cursor goes before the closing brace, to complete the roll.
  return { ...state, source: head + tail, range: [head.length, head.length], focused: true };
};

const handleLink = (state: ComposeState, _: ComposeAction<'link'>): ComposeState => {
  let { source, range } = state;
  if (!range) {
    range = [source.length, source.length];
  }
  const [a, b] = range;

  const insertText = `[${source.substring(a, b)}]()`;
  const head = source.substring(0, a);
  const tail = source.substring(b);
  source = `${head}${insertText}${tail}`;
  return { ...state, source, range: [head.length + 1, head.length + insertText.length - 3] };
};

const handleBold = (state: ComposeState, _: ComposeAction<'bold'>): ComposeState => {
  let { source, range } = state;
  if (!range) {
    range = [source.length, source.length];
  }
  const [a, b] = range;

  const insertText = `**${source.substring(a, b)}**`;
  const head = source.substring(0, a);
  const tail = source.substring(b);
  source = `${head}${insertText}${tail}`;
  return { ...state, source, range: [head.length + 2, head.length + insertText.length - 2] };
};

const handleSetRange = (
  state: ComposeState,
  { payload: { range } }: ComposeAction<'setRange'>,
): ComposeState => {
  if (!range) {
    const end = state.source.length - 1;
    return { ...state, range: [end, end] };
  }
  if (range[0] > range[1]) {
    range = [range[1], range[0]];
  }
  const [a, b] = range;
  if (!state.range) {
    return { ...state, range };
  }
  if (state.range[0] === a && state.range[1] === b) {
    return state;
  }
  return { ...state, range };
};

const handleEditMessage = (
  state: ComposeState,
  { payload: { message } }: ComposeAction<'editMessage'>,
): ComposeState => {
  const { id: previewId, modified, text: source, mediaId, posP, posQ } = message;

  const range: ComposeState['range'] = [source.length, source.length];

  return {
    ...makeInitialComposeState(),
    previewId,
    edit: { time: modified, p: posP, q: posQ },
    originalMessageAttribution: {
      characterId: message.characterId ?? null,
      portraitId: message.portraitId ?? null,
      name: message.name,
      color: message.color,
      inGame: message.inGame ?? false,
    },
    media: mediaId,
    source,
    range,
    backup: state.edit != null ? state.backup : { ...state, focused: false, composingAt: null },
  };
};

const modifyModifier = (
  state: ComposeState,
  modifier: Modifier | false,
  command: string,
): ComposeState => {
  const { source } = state;
  const nextSource = !modifier
    ? (source.startsWith(' ') ? command : `${command} `) + source
    : command +
      (
        source.substring(0, modifier.start) + source.substring(modifier.start + modifier.len)
      ).trimStart();
  return { ...state, source: nextSource, range: [nextSource.length, nextSource.length] };
};

const setAsTargetText = (source: string, text: string): string => {
  const removeSegments = (text: string, segments: Array<{ start: number; len: number }>) => {
    const sorted = [...segments].sort((a, b) => b.start - a.start);
    let result = text;
    for (const { start, len } of sorted) {
      result = result.slice(0, start) + result.slice(start + len);
    }
    return result;
  };

  let baseSource = source;
  const parsed = parseModifiers(source);
  const segments: Array<{ start: number; len: number }> = [];
  if (parsed.as) {
    segments.push({ start: parsed.as.start, len: parsed.as.len });
  }
  const inOut = parsed.modifiers.find((modifier) => modifier.type === 'InGame');
  if (inOut) {
    segments.push({ start: inOut.start, len: inOut.len });
  }
  if (segments.length > 0) {
    baseSource = removeSegments(source, segments).trimStart();
  }
  const trimmed = text.trim();
  const trimmedName = trimmed.slice(
    0,
    trimmed.startsWith('@') ? MAX_CHARACTER_IDENTIFIER_LENGTH + 1 : 32,
  );
  if (trimmedName === '') {
    const suffix = baseSource.trimStart();
    return `.as${suffix ? ` ${suffix}` : ' '}`;
  }
  const command = `.as ${trimmedName}; `;
  return command + baseSource.trimStart();
};

const handleSetAsTargetText = (
  state: ComposeState,
  { payload }: ComposeAction<'setAsTargetText'>,
): ComposeState => {
  const nextSource = setAsTargetText(state.source, payload.text);
  const nextRange: ComposeRange = [nextSource.length, nextSource.length];
  const nextState: ComposeState = {
    ...state,
    source: nextSource,
    range: nextRange,
    isSpeakerChosenForDraft: true,
  };
  if (payload.setInGame) {
    return handleSetInGame(nextState, { type: 'setInGame', payload: { inGame: true } });
  }
  return nextState;
};

const expandDraft = (
  state: ComposeState,
  written: string,
  source: string,
  caret = source.length,
): ComposeState => {
  const writtenState = withSource(state, written);
  const canBeUndone = source !== written && caret === source.length;
  const before = { source: written, isSpeakerChosenForDraft: writtenState.isSpeakerChosenForDraft };
  return {
    ...writtenState,
    source,
    range: [caret, caret],
    expansion: canBeUndone ? { before, after: source } : undefined,
  };
};

const handleQuickSwitch = (
  state: ComposeState,
  { payload: { target, rest, written } }: ComposeAction<'quickSwitch'>,
): ComposeState => ({
  ...expandDraft(state, written, setAsTargetText(rest, target)),
  isSpeakerChosenForDraft: true,
});

const handleCompleteText = (
  state: ComposeState,
  { payload: { source, caret, written } }: ComposeAction<'completeText'>,
): ComposeState => expandDraft(state, written, source, caret);

type ExpandedState = ComposeState & Required<Pick<ComposeState, 'expansion'>>;

export const canUndoExpansion = (state: ComposeState): state is ExpandedState =>
  state.expansion != null && state.expansion.after === state.source;

const handleUndoExpansion = (
  state: ComposeState,
  _: ComposeAction<'undoExpansion'>,
): ComposeState => {
  if (!canUndoExpansion(state)) return state;
  const { before } = state.expansion;
  return {
    ...state,
    ...before,
    range: [before.source.length, before.source.length],
    expansion: undefined,
  };
};

const handleDismissNamePrompt = (
  state: ComposeState,
  _: ComposeAction<'dismissNamePrompt'>,
): ComposeState => ({ ...state, namePrompt: 'Dismissed' });

const handleShowNamePrompt = (
  state: ComposeState,
  _: ComposeAction<'showNamePrompt'>,
): ComposeState => ({ ...state, namePrompt: 'Shown' });

const handleSelectCharacterPortrait = (
  state: ComposeState,
  { payload }: ComposeAction<'selectCharacterPortrait'>,
): ComposeState => ({ ...state, selectedCharacterPortrait: payload });

const toggleModifier = (
  state: ComposeState,
  modifier: Modifier | false,
  command: string,
): ComposeState => {
  const { source } = state;
  const nextSource = !modifier
    ? (source.startsWith(' ') ? command : `${command} `) + source
    : (
        source.substring(0, modifier.start) + source.substring(modifier.start + modifier.len)
      ).trimStart();
  return { ...state, source: nextSource, range: [nextSource.length, nextSource.length] };
};

const handleToggleBroadcast = (
  state: ComposeState,
  _: ComposeAction<'toggleBroadcast'>,
): ComposeState => {
  const { mute } = parseModifiers(state.source);
  return toggleModifier(state, mute, '.mute');
};

const handleToggleWhisper = (
  state: ComposeState,
  { payload: { usernames, excludesMaster } }: ComposeAction<'toggleWhisper'>,
): ComposeState => {
  const { whisper } = parseModifiers(state.source);
  const targets = usernames.filter((name) => name.trim() !== '');
  return toggleModifier(
    state,
    whisper,
    whisperCommand({ usernames: targets, excludesMaster }).trimEnd(),
  );
};

const handleToggleAction = (
  state: ComposeState,
  _: ComposeAction<'toggleAction'>,
): ComposeState => {
  const { source } = state;
  const { action } = parseModifiers(source);
  return toggleModifier(state, action, '.me');
};

const handleSent = (
  state: ComposeState,
  { payload: { edit = false, collapseCharacterReference = false } }: ComposeAction<'sent'>,
  now: number,
): ComposeState => {
  if (edit && state.backup) {
    return state.backup;
  }
  if (state.backup) {
    return restoreBackupState(state.backup);
  }
  const modifiers = parseModifiers(state.source);
  let source = '';
  if (modifiers.as) {
    const target = modifiers.as.target;
    const text =
      target?.type === 'CharacterReference' && !collapseCharacterReference
        ? `@${target.identifier}`
        : target?.type === 'TemporaryName'
          ? target.name.trim()
          : undefined;
    source += text ? `.as ${text}; ` : '.in ';
  } else if (modifiers.inGame) {
    source += modifiers.inGame.inGame ? '.in ' : '.out ';
  }
  if (modifiers.mute) {
    source += '.mute ';
  }
  if (modifiers.action) {
    source += '.me ';
  }
  return {
    ...state,
    ...makeNewDraftFields(),
    edit: null,
    range: [source.length, source.length],
    media: null,
    source,
    composingAt: null,
    ...(state.heldIndent?.kind === 'MANUAL' && {
      manualIndent: {
        indent: state.heldIndent.indent,
        inGame: state.heldIndent.inGame,
        updatedAt: now,
      },
    }),
  };
};

const handleMedia = (
  state: ComposeState,
  { payload: { media } }: ComposeAction<'media'>,
): ComposeState => ({
  ...state,
  media,
});

const hasContentBeyondCommands = ({ source, media }: ComposeState): boolean =>
  media != null || parseModifiers(source).rest.trim() !== '';

const handleSetIndent = (
  state: ComposeState,
  { payload: { indent: nextIndent, inGame, now = Date.now() } }: ComposeAction<'setIndent'>,
): ComposeState => {
  if (state.edit != null) return state;
  const indent = clampMessageIndent(nextIndent);
  return {
    ...state,
    manualIndent: { indent, inGame, updatedAt: now },
    heldIndent: hasContentBeyondCommands(state) ? { kind: 'MANUAL', indent, inGame } : undefined,
  };
};

const handleClearIndentLock = (
  state: ComposeState,
  _: ComposeAction<'clearIndentLock'>,
): ComposeState =>
  state.manualIndent == null && state.heldIndent == null
    ? state
    : { ...state, manualIndent: undefined, heldIndent: undefined };

const handleFocus = (state: ComposeState, _: ComposeAction<'focus'>): ComposeState => ({
  ...state,
  focused: true,
});

const handleBlur = (state: ComposeState, _: ComposeAction<'blur'>): ComposeState => ({
  ...state,
  focused: false,
  composingAt: null,
});

const handleCompositionStart = (
  state: ComposeState,
  _: ComposeAction<'compositionStart'>,
): ComposeState => ({
  ...state,
  composingAt: Date.now(),
});

const handleCompositionEnd = (
  state: ComposeState,
  _: ComposeAction<'compositionEnd'>,
): ComposeState => ({
  ...state,
  composingAt: null,
});

const handleReset = (
  state: ComposeState,
  { payload: { restore } }: ComposeAction<'reset'>,
): ComposeState => {
  if (restore === false) {
    return makeInitialComposeState();
  }
  if (restore === true && state.backup != null) {
    return { ...state.backup, composingAt: null };
  }
  if (state.edit != null && state.backup != null) {
    return { ...state.backup, composingAt: null };
  }
  return makeInitialComposeState();
};

const whisperCommand = ({ usernames, excludesMaster }: WhisperRecipients, roll = false): string => {
  const name = (roll ? '.rh' : '.h') + (excludesMaster ? '!' : '');
  return [name, ...usernames.map((username) => `@${username};`), ''].join(' ');
};

const handleChangeWhisperRecipients = (
  state: ComposeState,
  { payload: { add, remove, excludesMaster } }: ComposeAction<'changeWhisperRecipients'>,
): ComposeState => {
  const { whisper } = parseModifiers(state.source);
  if (!whisper) return state;
  const others = whisper.usernames.filter((username) => username !== add && username !== remove);
  const recipients = {
    usernames: add == null ? others : [add, ...others],
    excludesMaster: excludesMaster ?? whisper.excludesMaster,
  };
  return modifyModifier(state, whisper, whisperCommand(recipients, whisper.roll));
};

export const handleCollided = (
  state: ComposeState,
  { payload: { previewId, newPreviewId } }: ComposeAction<'collided'>,
) => {
  if (previewId === state.previewId) {
    return { ...state, previewId: newPreviewId };
  } else {
    return state;
  }
};

const reduce = (state: ComposeState, action: ComposeActionUnion, now: number): ComposeState => {
  switch (action.type) {
    case 'setSource':
      return handleSetComposeSource(state, action);
    case 'setAsTargetText':
      return handleSetAsTargetText(state, action);
    case 'quickSwitch':
      return handleQuickSwitch(state, action);
    case 'completeText':
      return handleCompleteText(state, action);
    case 'undoExpansion':
      return handleUndoExpansion(state, action);
    case 'showNamePrompt':
      return handleShowNamePrompt(state, action);
    case 'dismissNamePrompt':
      return handleDismissNamePrompt(state, action);
    case 'stageStateCommand':
      return handleStageStateCommand(state, action);
    case 'selectCharacterPortrait':
      return handleSelectCharacterPortrait(state, action);
    case 'toggleInGame':
      return handleToggleInGame(state, action);
    case 'setInGame':
      return handleSetInGame(state, action);
    case 'recoverState':
      return handleRecoverState(state, action);
    case 'restoreFailedEdit':
      return handleRestoreFailedEdit(state, action);
    case 'collided':
      return handleCollided(state, action);
    case 'addDice':
      return handleAddDice(state, action);
    case 'link':
      return handleLink(state, action);
    case 'bold':
      return handleBold(state, action);
    case 'setRange':
      return handleSetRange(state, action);
    case 'editMessage':
      return handleEditMessage(state, action);
    case 'reset':
      return handleReset(state, action);
    case 'sent':
      return handleSent(state, action, now);
    case 'toggleAction':
      return handleToggleAction(state, action);
    case 'focus':
      return handleFocus(state, action);
    case 'media':
      return handleMedia(state, action);
    case 'setIndent':
      return handleSetIndent(state, action);
    case 'clearIndentLock':
      return handleClearIndentLock(state, action);
    case 'blur':
      return handleBlur(state, action);
    case 'toggleWhisper':
      return handleToggleWhisper(state, action);
    case 'toggleBroadcast':
      return handleToggleBroadcast(state, action);
    case 'changeWhisperRecipients':
      return handleChangeWhisperRecipients(state, action);
    case 'compositionStart':
      return handleCompositionStart(state, action);
    case 'compositionEnd':
      return handleCompositionEnd(state, action);
  }
};

/** Whether an action changes only the commands in front of the message. */
const IS_ONLY_FOR_COMMANDS: Record<keyof ComposeActionMap, boolean> = {
  setSource: false,
  setAsTargetText: true,
  quickSwitch: false,
  completeText: false,
  undoExpansion: false,
  showNamePrompt: false,
  dismissNamePrompt: false,
  stageStateCommand: false,
  selectCharacterPortrait: false,
  toggleInGame: true,
  setInGame: true,
  toggleBroadcast: true,
  addDice: false,
  link: false,
  bold: false,
  recoverState: false,
  restoreFailedEdit: false,
  media: false,
  setIndent: false,
  clearIndentLock: false,
  editMessage: false,
  sent: false,
  reset: false,
  focus: false,
  blur: false,
  setRange: false,
  toggleAction: true,
  toggleWhisper: true,
  changeWhisperRecipients: true,
  collided: false,
  compositionStart: false,
  compositionEnd: false,
};

export interface ComposeReducerContext {
  lastVisibleMessage: MessageItem | null;
  defaultInGame: boolean;
  myUserId: string | undefined;
  iAmMaster: boolean;
  now: number;
}

const resolveDraftMode = (source: string, defaultInGame: boolean): DraftMode => {
  const { inGame, asTarget, whisper } = parseModifiers(source);
  const speakerMode = resolveSpeakerMode({
    defaultInGame,
    parsedInGame: inGame === false ? null : inGame.inGame,
    asTarget,
    originalMessageAttribution: undefined,
  });
  return { inGame: speakerMode.inGame, isWhisper: whisper !== false };
};

export const resolveComposeIndent = (
  { source, heldIndent, manualIndent }: ComposeState,
  { lastVisibleMessage, defaultInGame, myUserId, iAmMaster, now }: ComposeReducerContext,
): ResolvedDraftIndent => {
  const mode = resolveDraftMode(source, defaultInGame);
  return resolveDraftIndent({
    held: heldIndent,
    manual: manualIndent,
    inheritedIndent: computeInheritedDraftIndent({
      lastVisibleMessage,
      draftInGame: mode.inGame,
      draftIsWhisper: mode.isWhisper,
      myUserId,
      iAmMaster,
      now,
    }),
    mode,
    now,
  });
};

const settleDraftIndent = (
  state: ComposeState,
  mode: DraftMode,
  context: ComposeReducerContext,
): HeldDraftIndent => {
  const { indent, isManuallyLocked } = resolveComposeIndent(
    { ...state, heldIndent: undefined },
    context,
  );
  return isManuallyLocked
    ? { kind: 'MANUAL', indent, inGame: mode.inGame }
    : { kind: 'INHERITED', indent, ...mode };
};

const holdDraftIndent = (
  state: ComposeState,
  next: ComposeState,
  context: ComposeReducerContext | undefined,
): ComposeState => {
  if (next.source === state.source && next.media === state.media && next.edit === state.edit) {
    return next;
  }
  if (next.edit != null) return next;
  if (!hasContentBeyondCommands(next)) {
    return next.heldIndent == null ? next : { ...next, heldIndent: undefined };
  }
  if (context == null) return next;
  const mode = resolveDraftMode(next.source, context.defaultInGame);
  const isContinued = state.edit == null && hasContentBeyondCommands(state);
  const isSettled = next.heldIndent == null ? isContinued : isHeldForMode(next.heldIndent, mode);
  if (isSettled) return next;
  return { ...next, heldIndent: settleDraftIndent(next, mode, context) };
};

const separateCommands = (
  state: ComposeState,
  next: ComposeState,
  action: ComposeActionUnion,
): ComposeState => {
  if (!IS_ONLY_FOR_COMMANDS[action.type] || next.source === state.source) return next;
  const source = separateMessage(next.source, readMessage(state.source));
  return source === next.source ? next : { ...next, source, range: [source.length, source.length] };
};

export const composeReducer = (
  state: ComposeState,
  action: ComposeActionUnion,
  context?: ComposeReducerContext,
): ComposeState =>
  holdDraftIndent(
    state,
    separateCommands(state, reduce(state, action, context?.now ?? Date.now()), action),
    context,
  );

type ComposeValidationInput = Pick<ComposeState, 'source' | 'media' | 'originalMessageAttribution'>;

export const checkCompose =
  (defaultCharacterName: string, defaultInGame: boolean) =>
  ({ source, media, originalMessageAttribution }: ComposeValidationInput): ComposeError | null => {
    const { inGame: inGameModifier, rest, asTarget } = parseModifiers(source);
    const { inGame, usesOriginalMessageAttribution } = resolveSpeakerMode({
      defaultInGame,
      parsedInGame: inGameModifier === false ? null : inGameModifier.inGame,
      asTarget,
      originalMessageAttribution,
    });
    const characterName =
      usesOriginalMessageAttribution && originalMessageAttribution != null
        ? originalMessageAttribution.name
        : defaultCharacterName;
    const needsDefaultName = asTarget == null || asTarget.type === 'DefaultCharacter';
    if (inGame && needsDefaultName && characterName === '') {
      return { type: 'NO_NAME' };
    }
    const mediaResult = validateMedia(media);
    if (mediaResult.isErr) {
      return { type: mediaResult.err };
    }
    if (rest.trim() === '') {
      return { type: 'TEXT_EMPTY' };
    }
    return null;
  };
