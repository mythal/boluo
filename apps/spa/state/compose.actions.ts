import type { WhisperRecipients } from '@boluo/interpreter';
import { type Message } from '@boluo/api';
import { type Empty } from '@boluo/types';
import { type MakeAction } from './actions';
import type { ComposeState } from './compose.reducer';
import type { CharacterPortraitSelection } from './characterPortraitSelection';
import type { TextCompletion } from './text-completion';

export type ComposeActionMap = {
  setSource: { channelId: string; source: string };
  setAsTargetText: { text: string; setInGame?: boolean };
  /** `rest` is the draft without the text that chose the target. */
  quickSwitch: { target: string; rest: string; written: string };
  completeText: TextCompletion & { written: string };
  undoExpansion: Empty;
  showNamePrompt: Empty;
  dismissNamePrompt: Empty;
  stageStateCommand: { source: string; stashDraft: boolean; ensureEmptyRestore: boolean };
  selectCharacterPortrait: CharacterPortraitSelection | null;
  toggleInGame: { defaultInGame: boolean };
  setInGame: { inGame: boolean };
  toggleBroadcast: Empty;
  addDice: { command: string; commandAtStart?: string; alwaysInBraces?: boolean };
  link: { text: string; href: string };
  bold: { text: string };
  recoverState: ComposeState;
  restoreFailedEdit: ComposeState;
  media: { media: File | null };
  setIndent: { indent: number; inGame: boolean; now?: number };
  clearIndentLock: Empty;
  editMessage: { message: Message };
  sent: { edit?: boolean; collapseCharacterReference?: boolean };
  reset: { restore?: boolean };
  focus: Empty;
  blur: Empty;
  setRange: { range: [number, number] | null };
  toggleAction: Empty;
  toggleWhisper: WhisperRecipients;
  /** A change instead of the new recipients, as the parsed draft shown in the UI may be outdated. */
  changeWhisperRecipients: { add?: string; remove?: string; excludesMaster?: boolean };
  collided: { previewId: string; newPreviewId: string };
  compositionStart: Empty;
  compositionEnd: Empty;
};

export type ComposeActionUnion = MakeAction<ComposeActionMap, keyof ComposeActionMap>;
export type ComposeAction<T extends keyof ComposeActionMap> = MakeAction<ComposeActionMap, T>;
