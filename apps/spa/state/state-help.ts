import { atom, type Atom, type Getter, type WritableAtom } from 'jotai';
import {
  confirmState,
  findStateInputs,
  isWorthShowing,
  matchStates,
  pickState,
  readStates,
  type StateContext,
  stateHints,
  type StateMatch,
} from '../counters/stateCompletion';
import type { SpeakerCountersState } from '../counters/types';
import { needsReadings } from '../names/nameUnits';
import type { CallablePresets } from '../presets/lookup';
import { createCaretDraftAtom } from './caret-draft';
import type { ComposeActionUnion } from './compose.actions';
import type { ComposeState } from './compose.reducer';
import { nameReaderAtom } from './name-reader';
import { createSeenSuggestionAtoms, type MarkSeenAtom } from './seen-suggestion';

export interface StateHelpAtoms {
  stateHelpAtom: Atom<StateMatch | null>;
  stateNeedsReadingsAtom: Atom<boolean>;
  stateHintsAtom: Atom<ReadonlyMap<string, string>>;
  markStatesSeenAtom: MarkSeenAtom;
  completeStateAtom: WritableAtom<null, [key: string], void>;
  tryConfirmStateAtom: WritableAtom<null, [written: string, caret: number], boolean>;
}

interface Sources {
  composeAtom: WritableAtom<ComposeState, [ComposeActionUnion], void>;
  composeFocusedAtom: Atom<boolean>;
  speakerCountersAtom: Atom<SpeakerCountersState>;
  callablePresetsAtom: Atom<CallablePresets>;
  recentStateKeysAtom: Atom<readonly string[]>;
}

export const createStateHelpAtoms = ({
  composeAtom,
  composeFocusedAtom,
  speakerCountersAtom,
  callablePresetsAtom,
  recentStateKeysAtom,
}: Sources): StateHelpAtoms => {
  const draftAtom = createCaretDraftAtom(composeAtom);
  const isEditingAtom = atom((get) => get(composeAtom).edit != null);
  const { markSeenAtom, isSeenAtom } = createSeenSuggestionAtoms(composeAtom);
  const statesAtom = atom((get) => {
    const counters = get(speakerCountersAtom);
    return counters.type === 'Ready' ? readStates(counters.entries) : [];
  });
  const stateContext = (get: Getter): StateContext => ({
    isEditing: get(isEditingAtom),
    states: get(statesAtom),
    recentStateKeys: get(recentStateKeysAtom),
    presets: get(callablePresetsAtom),
    readName: get(nameReaderAtom).readName,
  });
  const matchAtom = atom((get) => {
    const { source, caret } = get(draftAtom);
    return caret == null ? null : matchStates(source, caret, stateContext(get));
  });
  return {
    stateHelpAtom: atom((get) => {
      const match = get(composeFocusedAtom) ? get(matchAtom) : null;
      return match != null && isWorthShowing(match) ? match : null;
    }),
    stateNeedsReadingsAtom: atom((get) => {
      if (!get(composeFocusedAtom) || !get(statesAtom).some(needsReadings)) return false;
      const { source, caret } = get(draftAtom);
      return caret != null && findStateInputs(source, caret, stateContext(get)).length > 0;
    }),
    stateHintsAtom: atom((get) => {
      const match = get(matchAtom);
      return match == null ? new Map<string, string>() : stateHints(match, stateContext(get));
    }),
    markStatesSeenAtom: markSeenAtom,
    completeStateAtom: atom(null, (get, set, key: string) => {
      const { source, caret } = get(draftAtom);
      const match = get(matchAtom);
      if (match == null || caret == null) return;
      const completion = pickState(source, caret, match, key, stateContext(get));
      set(composeAtom, { type: 'completeText', payload: { ...completion, written: source } });
    }),
    tryConfirmStateAtom: atom(null, (get, set, written: string, caret: number) => {
      const confirmed = confirmState(written, caret, stateContext(get));
      if (confirmed == null) return false;
      const { completion, match } = confirmed;
      if (!get(isSeenAtom)({ source: match.source, caret: caret - 1 })) return false;
      set(composeAtom, { type: 'completeText', payload: { ...completion, written } });
      return true;
    }),
  };
};
