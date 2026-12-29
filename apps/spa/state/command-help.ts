import { atom, type Atom, type Getter, type WritableAtom } from 'jotai';
import { resolveDraftSpeaker, type SpeakerOptions } from '../characters/resolveSpeaker';
import {
  type CommandContext,
  type CommandMatch,
  completeCommand,
  confirmCommand,
  findCommandInput,
  matchCommands,
  presetHints,
} from '../interpreter/commandCompletion';
import { needsReadings } from '../names/nameUnits';
import type { CallablePresets } from '../presets/lookup';
import { type CaretDraft, createCaretDraftAtom } from './caret-draft';
import { nameReaderAtom } from './name-reader';
import type { ComposeActionUnion } from './compose.actions';
import type { ComposeState } from './compose.reducer';

export interface CommandHelpAtoms {
  commandHelpAtom: Atom<CommandMatch | null>;
  commandNeedsReadingsAtom: Atom<boolean>;
  presetHintsAtom: Atom<ReadonlyMap<string, string>>;
  completeCommandAtom: WritableAtom<null, [command: string], void>;
  tryConfirmCommandAtom: WritableAtom<null, [written: string, caret: number], boolean>;
}

interface Sources {
  composeAtom: WritableAtom<ComposeState, [ComposeActionUnion], void>;
  composeFocusedAtom: Atom<boolean>;
  callablePresetsAtom: Atom<CallablePresets>;
  recentPresetKeysAtom: Atom<readonly string[]>;
}

export const createCommandHelpAtoms = (
  { composeAtom, composeFocusedAtom, callablePresetsAtom, recentPresetKeysAtom }: Sources,
  speakerOptions: SpeakerOptions,
): CommandHelpAtoms => {
  const draftAtom = createCaretDraftAtom(composeAtom);
  const isEditingAtom = atom((get) => get(composeAtom).edit != null);
  const commandContext = (get: Getter, draft: CaretDraft): CommandContext => ({
    isDraftInGame: resolveDraftSpeaker(draft, speakerOptions).speaker.inGame,
    isEditing: get(isEditingAtom),
    presets: get(callablePresetsAtom),
    recentPresetKeys: get(recentPresetKeysAtom),
    readName: get(nameReaderAtom).readName,
  });
  const matchAtom = atom((get) => {
    const draft = get(draftAtom);
    if (draft.caret == null) return null;
    return matchCommands(draft.source, draft.caret, commandContext(get, draft));
  });
  return {
    commandHelpAtom: atom((get) => (get(composeFocusedAtom) ? get(matchAtom) : null)),
    commandNeedsReadingsAtom: atom((get) => {
      if (!get(composeFocusedAtom)) return false;
      const { source, caret } = get(draftAtom);
      if (caret == null || findCommandInput(source, caret) == null) return false;
      return get(callablePresetsAtom).suggestions.some(needsReadings);
    }),
    presetHintsAtom: atom((get): ReadonlyMap<string, string> => {
      const draft = get(draftAtom);
      const match = get(matchAtom);
      return match == null
        ? new Map()
        : presetHints(draft.source, match, commandContext(get, draft));
    }),
    completeCommandAtom: atom(null, (get, set, command: string) => {
      const { source, caret } = get(draftAtom);
      const match = get(matchAtom);
      if (match == null || caret == null) return;
      const completion = completeCommand(source, caret, match, command);
      set(composeAtom, { type: 'completeText', payload: { ...completion, written: source } });
    }),
    tryConfirmCommandAtom: atom(null, (get, set, written: string, caret: number) => {
      const context = commandContext(get, { ...get(draftAtom), source: written });
      const completion = confirmCommand(written, caret, context);
      if (completion == null) return false;
      set(composeAtom, { type: 'completeText', payload: { ...completion, written } });
      return true;
    }),
  };
};
