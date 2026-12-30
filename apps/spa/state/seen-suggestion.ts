import { atom, type Atom, type WritableAtom } from 'jotai';
import type { ComposeState } from './compose.reducer';

/** What is suggested depends on both. */
export interface SuggestionContext {
  source: string;
  caret: number;
}

export type MarkSeenAtom = WritableAtom<null, [SuggestionContext], void>;

/** For text that may make sense as it is, which must not be replaced by surprise. */
export const createSeenSuggestionAtoms = (
  composeAtom: Atom<ComposeState>,
): {
  markSeenAtom: MarkSeenAtom;
  isSeenAtom: Atom<(context: SuggestionContext) => boolean>;
} => {
  const lastSeenAtom = atom<(SuggestionContext & { previewId: string }) | null>(null);
  return {
    markSeenAtom: atom(null, (get, set, { source, caret }: SuggestionContext) => {
      set(lastSeenAtom, { previewId: get(composeAtom).previewId, source, caret });
    }),
    isSeenAtom: atom((get) => {
      const seen = get(lastSeenAtom);
      const { previewId } = get(composeAtom);
      return ({ source, caret }: SuggestionContext) =>
        seen?.previewId === previewId && seen.source === source && seen.caret === caret;
    }),
  };
};
