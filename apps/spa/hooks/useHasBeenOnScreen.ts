import { type RefCallback, useCallback, useState } from 'react';

export const useHasBeenOnScreen = (): [ref: RefCallback<Element>, hasBeenOnScreen: boolean] => {
  const [hasBeenOnScreen, setHasBeenOnScreen] = useState(false);
  const ref = useCallback((element: Element | null) => {
    if (element == null) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      setHasBeenOnScreen(true);
      observer.disconnect();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, hasBeenOnScreen];
};
