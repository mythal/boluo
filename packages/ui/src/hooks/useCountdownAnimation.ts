import { type RefObject, useLayoutEffect } from 'react';

export interface Countdown {
  readonly durationMs: number;
  readonly expiresAt?: number;
}

/** Remount the animated element with this key to restart its CSS animation. */
export const countdownKey = ({ durationMs, expiresAt }: Countdown): string =>
  `${durationMs}:${expiresAt ?? ''}`;

/** Times the element's CSS animation to finish at `expiresAt`, even when mounted partway through. */
export const useCountdownAnimation = (
  ref: RefObject<HTMLElement | SVGElement | null>,
  { durationMs, expiresAt }: Countdown,
): void => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (el == null) return;
    const remaining =
      expiresAt != null ? Math.max(0, Math.min(durationMs, expiresAt - Date.now())) : durationMs;
    el.style.animationDuration = `${durationMs}ms`;
    el.style.animationDelay = `-${durationMs - remaining}ms`;
  }, [durationMs, expiresAt, ref]);
};
