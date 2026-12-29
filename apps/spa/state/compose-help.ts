import { atom, type Atom, type WritableAtom } from 'jotai';
import type { WhisperMatch } from '../characters/whisperTargets';
import type { CommandMatch } from '../interpreter/commandCompletion';
import type { CommandHelpAtoms } from './command-help';
import type { StateMatch } from '../counters/stateCompletion';
import type { StateHelpAtoms } from './state-help';
import type { NameHelp, NameHelpAtoms } from './name-help';
import type { WhisperHelpAtoms } from './whisper-help';

export type ComposeHelp =
  | { type: 'Whisper'; match: WhisperMatch }
  | { type: 'Command'; match: CommandMatch }
  | { type: 'State'; match: StateMatch }
  | NameHelp;

export interface ComposeHelpAtoms {
  composeHelpAtom: Atom<ComposeHelp | null>;
  composeHelpTypeAtom: Atom<ComposeHelp['type'] | null>;
  tryConfirmCompletionAtom: WritableAtom<null, [written: string, caret: number], boolean>;
}

export const createComposeHelpAtoms = (
  { whisperHelpAtom, tryConfirmWhisperTargetAtom }: WhisperHelpAtoms,
  { commandHelpAtom, tryConfirmCommandAtom }: CommandHelpAtoms,
  { stateHelpAtom, tryConfirmStateAtom }: StateHelpAtoms,
  { nameHelpAtom, tryConfirmQuickSwitchAtom }: NameHelpAtoms,
): ComposeHelpAtoms => {
  const composeHelpAtom = atom((get): ComposeHelp | null => {
    const whisper = get(whisperHelpAtom);
    if (whisper != null) return { type: 'Whisper', match: whisper };
    const command = get(commandHelpAtom);
    if (command != null) return { type: 'Command', match: command };
    const state = get(stateHelpAtom);
    if (state != null) return { type: 'State', match: state };
    return get(nameHelpAtom);
  });
  return {
    composeHelpAtom,
    composeHelpTypeAtom: atom((get) => get(composeHelpAtom)?.type ?? null),
    tryConfirmCompletionAtom: atom(
      null,
      (_, set, written: string, caret: number) =>
        (caret === written.length && set(tryConfirmQuickSwitchAtom, written)) ||
        set(tryConfirmWhisperTargetAtom, written, caret) ||
        set(tryConfirmCommandAtom, written, caret) ||
        set(tryConfirmStateAtom, written, caret),
    ),
  };
};
