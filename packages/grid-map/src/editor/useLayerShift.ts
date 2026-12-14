import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import type { LayerId } from '../model';
import type { LayerShiftMode } from './state';

const LAYER_SWITCH_PULSE_MS = 650;
const SHIFT_MS = 220;
const SETTLE_MS = 280;
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const subscribeReducedMotion = (listener: () => void) => {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};
const getReducedMotion = () => window.matchMedia(reducedMotionQuery).matches;

export function useLayerShift(
  mode: LayerShiftMode,
  active: LayerId,
  held: boolean,
  draw: (progress: number) => void,
) {
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotion);
  const previous = useRef(active);
  const [pulse, setPulse] = useState(false);
  useEffect(() => {
    const changed = previous.current !== active;
    previous.current = active;
    if (mode !== 'editing' || !changed) {
      setPulse(false);
      return;
    }
    setPulse(true);
    const timer = window.setTimeout(() => setPulse(false), LAYER_SWITCH_PULSE_MS);
    return () => window.clearTimeout(timer);
  }, [active, mode]);

  const target = mode === 'always' || (mode === 'editing' && (held || pulse)) ? 1 : 0;
  const progress = useRef(0);
  const repaint = useEffectEvent(draw);
  const instant = reducedMotion || mode === 'off';
  useEffect(() => {
    const start = progress.current;
    if (start === target) return;
    if (instant) {
      progress.current = target;
      repaint(progress.current);
      return;
    }
    const duration = target === 1 ? SHIFT_MS : SETTLE_MS;
    const started = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - started) / duration));
      progress.current = target + (start - target) * (1 - t) ** 4;
      repaint(progress.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, instant]);
  return progress;
}
