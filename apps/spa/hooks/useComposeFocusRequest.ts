import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import { atom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { type MouseEvent, useCallback, useEffect } from 'react';
import { usePaneSlotContext } from '../state/view.context';
import { type ComposeAtom } from './useComposeAtom';

const channelAwaitingFocusAtom = atom<string | null>(null);

const isTypingElsewhere = (): boolean =>
  document.activeElement?.closest(
    'input, textarea, select, [contenteditable], [aria-modal="true"]',
  ) != null;

export const useRequestComposeFocus = () => {
  const isTouch = useIsTouch();
  const setRequest = useSetAtom(channelAwaitingFocusAtom);
  return useCallback(
    (channelId: string, event: MouseEvent) => {
      // Keyboard activation has no click count. It keeps its place in the channel list.
      const isKeyboard = event.detail === 0;
      // On a touch screen focusing would bring up the keyboard.
      setRequest(isTouch || isKeyboard ? null : channelId);
    },
    [isTouch, setRequest],
  );
};

export const useConsumeComposeFocusRequest = (
  channelId: string,
  composeAtom: ComposeAtom,
  canCompose: boolean,
): void => {
  const { focused } = usePaneSlotContext();
  const store = useStore();
  const requested = useAtomValue(channelAwaitingFocusAtom) === channelId;

  useEffect(() => {
    if (!focused || !requested) return;
    store.set(channelAwaitingFocusAtom, null);
    if (canCompose && !isTypingElsewhere()) {
      store.set(composeAtom, { type: 'focus', payload: {} });
    }
  }, [canCompose, composeAtom, focused, requested, store]);
};
