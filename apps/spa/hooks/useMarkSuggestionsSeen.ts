import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import type { MarkSeenAtom } from '../state/seen-suggestion';
import { useChannelAtoms } from './useChannelAtoms';

export const useMarkSuggestionsSeen = (markSeenAtom: MarkSeenAtom, isShown: boolean): void => {
  const { composeAtom } = useChannelAtoms();
  const {
    source,
    range: [, caret],
  } = useAtomValue(composeAtom);
  const markSeen = useSetAtom(markSeenAtom);
  useEffect(() => {
    if (isShown) markSeen({ source, caret });
  }, [caret, isShown, markSeen, source]);
};
