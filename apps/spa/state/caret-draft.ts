import { shallowEqual } from '@boluo/utils/equal';
import type { Atom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import type { ComposeState } from './compose.reducer';

export interface CaretDraft extends Pick<ComposeState, 'source' | 'originalMessageAttribution'> {
  caret: number | null;
}

export const createCaretDraftAtom = (composeAtom: Atom<ComposeState>): Atom<CaretDraft> =>
  selectAtom(
    composeAtom,
    ({ source, range, originalMessageAttribution }) => ({
      source,
      caret: range[0] === range[1] ? range[1] : null,
      originalMessageAttribution,
    }),
    shallowEqual,
  );
