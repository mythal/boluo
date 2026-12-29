import { type RefObject, useEffect, useRef } from 'react';

const MAX_FRAMES_UNTIL_OPEN = 20;

export const canDetectListClose = typeof CSS !== 'undefined' && CSS.supports('selector(:open)');

// Browsers have no event for a closing list, and `change` is not fired when the same option is picked
// again.
export const useSelectListClose = (
  ref: RefObject<HTMLSelectElement | null>,
  onClose: () => void,
) => {
  const frame = useRef<number | undefined>(undefined);
  const stop = () => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
  };
  useEffect(() => stop, []);

  const watchOpeningList = () => {
    if (!canDetectListClose) return;
    stop();
    let hasOpened = false;
    let framesUntilGivingUp = MAX_FRAMES_UNTIL_OPEN;
    const check = () => {
      const isOpen = ref.current?.matches(':open') ?? false;
      if (hasOpened && !isOpen) {
        onClose();
        return;
      }
      hasOpened ||= isOpen;
      framesUntilGivingUp -= 1;
      if (hasOpened || framesUntilGivingUp > 0) frame.current = requestAnimationFrame(check);
    };
    frame.current = requestAnimationFrame(check);
  };
  return watchOpeningList;
};
