export interface FrameThrottled<Args extends unknown[]> {
  (...args: Args): void;
  cancel: () => void;
}

/**
 * Coalesce calls into at most one per animation frame. The frame callback
 * receives the arguments of the latest call.
 */
export const throttleToFrame = <Args extends unknown[]>(
  fn: (...args: Args) => void,
): FrameThrottled<Args> => {
  let rafId: number | null = null;
  let latestArgs: Args | null = null;
  const throttled = (...args: Args) => {
    latestArgs = args;
    if (rafId != null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      if (latestArgs) fn(...latestArgs);
    });
  };
  throttled.cancel = () => {
    if (rafId != null) cancelAnimationFrame(rafId);
    rafId = null;
  };
  return throttled;
};
