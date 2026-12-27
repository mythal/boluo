let query: MediaQueryList | undefined;
// Shared, because the snapshot is read on every render of the canvas.
const reducedMotion = () => (query ??= window.matchMedia('(prefers-reduced-motion: reduce)'));

export const prefersReducedMotion = () => reducedMotion().matches;

export const subscribeReducedMotion = (listener: () => void) => {
  const query = reducedMotion();
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};
