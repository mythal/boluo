import { atom, type Atom, type WritableAtom } from 'jotai';
import type { WhisperMatch } from '../characters/whisperTargets';
import type { NameHelp, NameHelpAtoms } from './name-help';
import type { WhisperHelpAtoms } from './whisper-help';

export type ComposeHelp = { type: 'Whisper'; match: WhisperMatch } | NameHelp;

export interface ComposeHelpAtoms {
  composeHelpAtom: Atom<ComposeHelp | null>;
  composeHelpTypeAtom: Atom<ComposeHelp['type'] | null>;
  tryConfirmCompletionAtom: WritableAtom<null, [written: string, caret: number], boolean>;
}

export const createComposeHelpAtoms = (
  { whisperHelpAtom, tryConfirmWhisperTargetAtom }: WhisperHelpAtoms,
  { nameHelpAtom, tryConfirmQuickSwitchAtom }: NameHelpAtoms,
): ComposeHelpAtoms => {
  const composeHelpAtom = atom((get): ComposeHelp | null => {
    const match = get(whisperHelpAtom);
    return match != null ? { type: 'Whisper', match } : get(nameHelpAtom);
  });
  return {
    composeHelpAtom,
    composeHelpTypeAtom: atom((get) => get(composeHelpAtom)?.type ?? null),
    tryConfirmCompletionAtom: atom(
      null,
      (_, set, written: string, caret: number) =>
        (caret === written.length && set(tryConfirmQuickSwitchAtom, written)) ||
        set(tryConfirmWhisperTargetAtom, written, caret),
    ),
  };
};
