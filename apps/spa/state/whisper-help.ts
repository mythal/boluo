import type { Character, MemberWithUser } from '@boluo/api';
import { atom, type Atom, type Getter, type WritableAtom } from 'jotai';
import { resolveDraftSpeaker, type SpeakerOptions } from '../characters/resolveSpeaker';
import {
  confirmWhisperTarget,
  findWhisperInputAt,
  listWhisperCandidates,
  matchWhisperTargets,
  pickWhisperTarget,
  type WhisperCandidate,
  type WhisperMatch,
} from '../characters/whisperTargets';
import { needsReadings } from '../names/nameUnits';
import { createCaretDraftAtom } from './caret-draft';
import { nameReaderAtom } from './name-reader';
import { createSeenSuggestionAtoms, type MarkSeenAtom } from './seen-suggestion';
import type { ComposeActionUnion } from './compose.actions';
import type { ComposeState } from './compose.reducer';

export interface WhisperMembers {
  /** Null until they are loaded. */
  members: readonly MemberWithUser[] | null;
  /** Null until they are loaded. */
  characterById: ReadonlyMap<string, Character> | null;
}

export const UNLOADED_WHISPER_MEMBERS: WhisperMembers = { members: null, characterById: null };

export interface WhisperHelpAtoms {
  whisperHelpAtom: Atom<WhisperMatch | null>;
  whisperNeedsReadingsAtom: Atom<boolean>;
  markWhisperTargetsSeenAtom: MarkSeenAtom;
  addWhisperTargetAtom: WritableAtom<null, [WhisperCandidate], void>;
  tryConfirmWhisperTargetAtom: WritableAtom<null, [written: string, caret: number], boolean>;
}

interface Sources {
  composeAtom: WritableAtom<ComposeState, [ComposeActionUnion], void>;
  composeFocusedAtom: Atom<boolean>;
  whisperMembersAtom: Atom<WhisperMembers>;
}

export const createWhisperHelpAtoms = (
  { composeAtom, composeFocusedAtom, whisperMembersAtom }: Sources,
  speakerOptions: SpeakerOptions,
): WhisperHelpAtoms => {
  const draftAtom = createCaretDraftAtom(composeAtom);
  const { markSeenAtom, isSeenAtom } = createSeenSuggestionAtoms(composeAtom);
  const createCandidatesAtom = (inGame: boolean) =>
    atom((get) => {
      const { members, characterById } = get(whisperMembersAtom);
      // Without the names of all characters, an abbreviation could select somebody else.
      if (members == null || (inGame && characterById == null)) return [];
      return listWhisperCandidates(members, characterById ?? new Map(), inGame);
    });
  const inGameCandidatesAtom = createCandidatesAtom(true);
  const outOfGameCandidatesAtom = createCandidatesAtom(false);
  const getCandidates = (
    get: Getter,
    draft: Pick<ComposeState, 'source' | 'originalMessageAttribution'>,
  ) => {
    const { inGame } = resolveDraftSpeaker(draft, speakerOptions).speaker;
    return get(inGame ? inGameCandidatesAtom : outOfGameCandidatesAtom);
  };
  // The recipients of a message cannot be edited.
  const isEditingAtom = atom((get) => get(composeAtom).edit != null);
  const offerAtom = atom((get) => {
    if (!get(composeFocusedAtom) || get(isEditingAtom)) return null;
    const draft = get(draftAtom);
    if (draft.caret == null) return null;
    const input = findWhisperInputAt(draft.source, draft.caret);
    if (input == null) return null;
    return { input, candidates: getCandidates(get, draft) };
  });

  return {
    whisperNeedsReadingsAtom: atom(
      (get) => get(offerAtom)?.candidates.some(needsReadings) ?? false,
    ),
    whisperHelpAtom: atom((get) => {
      const offer = get(offerAtom);
      if (offer == null) return null;
      const { input, candidates } = offer;
      const match = matchWhisperTargets(input, candidates, get(nameReaderAtom).readName);
      return match.candidates.length === 0 ? null : match;
    }),
    markWhisperTargetsSeenAtom: markSeenAtom,
    addWhisperTargetAtom: atom(null, (get, set, { user }: WhisperCandidate) => {
      const draft = get(draftAtom);
      const { source, caret } = draft;
      if (caret == null) return;
      const candidates = getCandidates(get, draft);
      const completion = pickWhisperTarget(source, caret, user.username, candidates);
      if (completion == null) return;
      set(composeAtom, { type: 'completeText', payload: { ...completion, written: source } });
    }),
    tryConfirmWhisperTargetAtom: atom(null, (get, set, written: string, caret: number) => {
      if (get(isEditingAtom)) return false;
      const confirmed = confirmWhisperTarget(
        written,
        caret,
        getCandidates(get, { ...get(draftAtom), source: written }),
        get(nameReaderAtom).readName,
      );
      if (confirmed == null) return false;
      const { completion, source, hasAt } = confirmed;
      if (!hasAt && !get(isSeenAtom)({ source, caret: caret - 1 })) return false;
      set(composeAtom, { type: 'completeText', payload: { ...completion, written } });
      return true;
    }),
  };
};
