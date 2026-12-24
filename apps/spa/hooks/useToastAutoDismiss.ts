import { type FocusEvent, useEffect, useState } from 'react';

const AUTO_DISMISS_MS = 6000;

/** Dismisses the active toast after a delay, paused while it is hovered or focused. */
export const useToastAutoDismiss = (activeId: string | null, onDismiss: (id: string) => void) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const isPaused = activeId != null && (hoveredId === activeId || focusedId === activeId);

  useEffect(() => {
    if (activeId == null || isPaused) return;
    const timer = window.setTimeout(() => onDismiss(activeId), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [activeId, isPaused, onDismiss]);

  return {
    onMouseEnter: () => setHoveredId(activeId),
    onMouseLeave: () => setHoveredId(null),
    onFocus: () => setFocusedId(activeId),
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        setFocusedId(null);
      }
    },
  };
};
