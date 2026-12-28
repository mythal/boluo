import { type RefObject, useLayoutEffect, useState } from 'react';

/** Re-renders only when the width crosses the breakpoint, not on every resize. */
export const useIsWide = (ref: RefObject<HTMLElement | null>, breakpointPx: number): boolean => {
  const [isWide, setIsWide] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el == null) return;
    const measure = () => setIsWide(el.clientWidth >= breakpointPx);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [breakpointPx, ref]);
  return isWide;
};
