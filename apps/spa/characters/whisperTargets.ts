import type { Character, MemberWithUser } from '@boluo/api';
import { parseModifiers } from '@boluo/interpreter';
import { isSpelledOut, shortestSelectingText } from '../names/match';
import { completeBefore, type TextCompletion } from '../state/text-completion';
import { isFirstCharacterMatch, matchCharacters } from './match';
import { resolveMemberCharacter } from './memberCharacter';
import type { ReadName } from '../names/nameUnits';

export interface WhisperCandidate {
  user: MemberWithUser['user'];
  character?: Character;
  name: string;
  key: string;
  aliases: string[];
  created: string;
}

/** The masters can read every whisper anyway, so they are the least likely choice. */
export const sortMastersLast = (members: readonly MemberWithUser[]): MemberWithUser[] =>
  [...members].sort((a, b) => Number(a.channel.isMaster) - Number(b.channel.isMaster));

export const listWhisperCandidates = (
  members: readonly MemberWithUser[],
  characterById: ReadonlyMap<string, Character>,
  inGame: boolean,
): WhisperCandidate[] =>
  sortMastersLast(members).map(({ user, channel }) => {
    const base = {
      user,
      key: user.username,
      created: channel.joinDate,
    };
    const played = resolveMemberCharacter(channel, characterById);
    if (!inGame || played.type === 'None') {
      return { ...base, name: user.username, aliases: [] };
    }
    const character = played.type === 'Character' ? played.character : undefined;
    return {
      ...base,
      name: played.name,
      character,
      aliases: character == null ? [] : [character.key, ...character.aliases],
    };
  });

export type WhisperTargetIssue =
  | { type: 'WhisperToNobody' }
  | { type: 'UnknownWhisperTarget'; target: string }
  /** Mentioned before the message, but without the semicolon that would make them a target. */
  | { type: 'MentionedOutsideWhisper'; target: string };

// Only on the line of the command, since a newline ends the list.
const TEXT_AFTER_MENTIONS = /^[^\S\n]*((?:[@＠]\w+(?!\w)(?:[^\S\n]|[,，])*)+)(?:\n|[^\s@＠,，])/;

export const findWhisperTargetIssue = (
  source: string,
  members: readonly MemberWithUser[] | null,
): WhisperTargetIssue | null => {
  const { whisper } = parseModifiers(source);
  if (!whisper) return null;
  if (whisper.excludesMaster && whisper.usernames.length === 0) return { type: 'WhisperToNobody' };
  if (members == null) return null;
  const isMember = (username: string) => members.some(({ user }) => user.username === username);
  if (whisper.hasList) {
    const stranger = whisper.usernames.find((username) => !isMember(username));
    return stranger == null ? null : { type: 'UnknownWhisperTarget', target: `@${stranger}` };
  }
  const text = source.slice(whisper.start + whisper.len);
  const [, mentions = ''] = TEXT_AFTER_MENTIONS.exec(text) ?? [];
  // The masters can read it anyway.
  const isLeftOut = (username: string) =>
    members.some(({ user, channel }) => user.username === username && !channel.isMaster);
  const mentioned = mentions.match(/\w+/g)?.find(isLeftOut);
  return mentioned == null ? null : { type: 'MentionedOutsideWhisper', target: `@${mentioned}` };
};

interface WhisperInput {
  /** The source up to the target that is being written. */
  beforeTarget: string;
  query: string;
  hasAt: boolean;
  /** Whether a word without `@` is something else, such as dice after `.rh`. */
  needsAt: boolean;
  isAfterCommand: boolean;
  excludesMaster: boolean;
  listed: string[];
}

export const findWhisperInput = (source: string): WhisperInput | null => {
  const { whisper } = parseModifiers(source);
  if (!whisper) return null;
  const { usernames: listed, hasList, excludesMaster } = whisper;
  const listEnd = whisper.start + whisper.len;
  const isListClosed = hasList && /[)）\n]/.test(source.slice(whisper.start, listEnd));
  if (isListClosed) return null;
  const match = /^[^\S\n]*([@＠]?)((?![.。{【｛])[^\s@＠;；,，()（）]*)$/.exec(
    source.slice(listEnd),
  );
  if (match == null) return null;
  const [text, at = '', query = ''] = match;
  const hasAt = at !== '';
  const needsAt = whisper.roll === true;
  const isMessage = !hasAt && (hasList || (needsAt && query !== ''));
  if (isMessage) return null;
  return {
    beforeTarget: `${source.slice(0, listEnd).trimEnd()} `,
    query,
    hasAt,
    needsAt,
    isAfterCommand: text === '',
    excludesMaster,
    listed,
  };
};

export interface WhisperMatch extends Pick<
  WhisperInput,
  'hasAt' | 'needsAt' | 'isAfterCommand' | 'excludesMaster'
> {
  query: string;
  candidates: WhisperCandidate[];
  listed: WhisperCandidate[];
  selected: WhisperCandidate | null;
}

const unlessListed = (
  query: string,
  unlisted: readonly WhisperCandidate[],
  listed: readonly WhisperCandidate[],
): WhisperCandidate[] => [
  ...listed.filter((candidate) => isSpelledOut(candidate, query)),
  ...unlisted,
];

export const matchWhisperTargets = (
  { hasAt, needsAt, isAfterCommand, excludesMaster, query, listed: listedUsernames }: WhisperInput,
  candidates: readonly WhisperCandidate[],
  readName: ReadName,
): WhisperMatch => {
  const isListed = ({ user }: WhisperCandidate) => listedUsernames.includes(user.username);
  const listed = candidates.filter(isListed);
  const unlisted = candidates.filter((candidate) => !isListed(candidate));
  const matches =
    query === ''
      ? unlisted
      : matchCharacters(query, unlessListed(query, unlisted, listed), readName);
  const selected = query === '' ? null : (matches[0] ?? null);
  return {
    hasAt,
    needsAt,
    isAfterCommand,
    excludesMaster,
    query,
    candidates: matches,
    listed,
    selected,
  };
};

const canBeTyped = (text: string): boolean => !/[\s@＠;；,，()（）]/.test(text);

export const whisperTargetHints = (
  { hasAt, needsAt, isAfterCommand, query, candidates, listed }: WhisperMatch,
  limit: number,
  readName: ReadName,
): Array<{ candidate: WhisperCandidate; typed: string | null }> => {
  const unlisted = candidates.filter((candidate) => !listed.includes(candidate));
  return candidates.slice(0, limit).map((candidate) => {
    const abbreviation = shortestSelectingText(
      candidate,
      query,
      readName,
      (text) =>
        canBeTyped(text) &&
        isFirstCharacterMatch(candidate, text, unlessListed(text, unlisted, listed), readName),
    );
    // Right after `.h`, a letter would make it another word.
    const isAtMissing = (needsAt || isAfterCommand) && !hasAt;
    return {
      candidate,
      typed: abbreviation != null && isAtMissing ? `@${abbreviation}` : abbreviation,
    };
  });
};

const TARGET_END = /^[^\S\n]*[;；]/;

/** What is written after the caret is only replaced if it surely belongs to the target. */
const restOfTarget = (
  after: string,
  { query, hasAt }: WhisperInput,
  candidates: readonly WhisperCandidate[],
): string => {
  const [restOfWord = ''] = /^[^\s@＠;；,，()（）]*/.exec(after) ?? [];
  const word = query + restOfWord;
  const isName = query !== '' && candidates.some((candidate) => isSpelledOut(candidate, word));
  const isTarget = hasAt && /^\w+$/.test(word) && TARGET_END.test(after.slice(restOfWord.length));
  return isName || isTarget ? restOfWord : '';
};

const completeWhisperTarget = (
  textAfterCaret: string,
  input: WhisperInput,
  username: string,
  candidates: readonly WhisperCandidate[],
): TextCompletion => {
  const after = textAfterCaret.slice(restOfTarget(textAfterCaret, input, candidates).length);
  return completeBefore(`${input.beforeTarget}@${username}; `, after.replace(TARGET_END, ''));
};

export const findWhisperInputAt = (source: string, caret: number): WhisperInput | null => {
  const input = findWhisperInput(source.slice(0, caret));
  const isTouchingNextText = /^[^\s@＠;；,，]/.test(source.slice(caret));
  // Anything after `.h` would otherwise turn into something else, as in `.h|r 1d100`.
  return input?.isAfterCommand && isTouchingNextText ? null : input;
};

export const pickWhisperTarget = (
  source: string,
  caret: number,
  username: string,
  candidates: readonly WhisperCandidate[],
): TextCompletion | null => {
  const input = findWhisperInputAt(source, caret);
  if (input == null) return null;
  return completeWhisperTarget(source.slice(caret), input, username, candidates);
};

export interface ConfirmedWhisperTarget {
  completion: TextCompletion;
  /** The source before the confirming key. */
  source: string;
  hasAt: boolean;
}

export const confirmWhisperTarget = (
  written: string,
  caret: number,
  candidates: readonly WhisperCandidate[],
  readName: ReadName,
): ConfirmedWhisperTarget | null => {
  if (!/^[;；]$/.test(written.slice(caret - 1, caret))) return null;
  const before = written.slice(0, caret - 1);
  const after = written.slice(caret);
  const input = findWhisperInput(before);
  if (input == null) return null;
  const { selected } = matchWhisperTargets(input, candidates, readName);
  if (selected == null) return null;
  const { username } = selected.user;
  return {
    completion: completeWhisperTarget(after, input, username, candidates),
    source: before + after,
    hasAt: input.hasAt,
  };
};
