import type { ParsedStateCommand } from './state-command';
import type { PresetIssue } from './preset';
import type { Entities } from '@boluo/api';
import type { Modifier } from './message-parser';

export type AsTarget =
  | { type: 'TemporaryName'; name: string }
  | { type: 'DefaultCharacter' }
  | { type: 'CharacterReference'; identifier: string };

export interface PartialCall {
  /** Where the text entity that holds the call starts. */
  start: number;
  /** The rest of that text, around the call. */
  before: string;
  after: string;
  preset: string;
  /** `text` is null where a usable argument is missing. */
  params: Array<{ name: string; text: string | null }>;
}

export interface WhisperRecipients {
  usernames: string[];
  excludesMaster: boolean;
}

export interface ParseResult {
  text: string;
  entities: Entities;
  isAction: boolean;
  isRoll: boolean;
  inGame: boolean | null;
  /** @deprecated Use `asTarget`; this only contains temporary `.as` names. */
  characterName: string;
  asTarget: AsTarget | null;
  modifiers: Modifier[];
  whisper: WhisperRecipients | null;
  broadcast: boolean;
  stateCommand?: ParsedStateCommand;
  presetIssue?: PresetIssue;
  partialCalls?: PartialCall[];
}

export const emptyParseResult: ParseResult = {
  text: '',
  entities: [],
  isAction: false,
  isRoll: false,
  inGame: null,
  characterName: '',
  asTarget: null,
  modifiers: [],
  whisper: null,
  broadcast: false,
};

export const composeInitialParseResult: ParseResult = {
  text: '',
  entities: [],
  isAction: false,
  isRoll: false,
  inGame: null,
  characterName: '',
  asTarget: null,
  modifiers: [],
  whisper: null,
  broadcast: false,
};
