import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import type { LayerId } from '../model';
import { clamp } from '@boluo/utils/number';
import type { LayerShiftMode } from './state';

const LAYER_SWITCH_PULSE_MS = 650;
const SHIFT_MS = 220;
const SETTLE_MS = 280;
const SPOTLIGHT_MS = 1500;
const SPOTLIGHT_IN_MS = 120;
const SPOTLIGHT_OUT_MS = 450;
let reducedMotionQuery: MediaQueryList | undefined;
// Shared, because the snapshot is read on every render of the canvas.
const reducedMotion = () =>
  (reducedMotionQuery ??= window.matchMedia('(prefers-reduced-motion: reduce)'));
const subscribeReducedMotion = (listener: () => void) => {
  const query = reducedMotion();
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};
const getReducedMotion = () => reducedMotion().matches;

const easeOutQuart = (t: number) => 1 - (1 - t) ** 4;

function useEasedProgress(
  target: 0 | 1,
  animated: boolean,
  riseMs: number,
  fallMs: number,
  onStep: () => void,
) {
  const instant = useSyncExternalStore(subscribeReducedMotion, getReducedMotion) || !animated;
  const progress = useRef(0);
  const repaint = useEffectEvent(onStep);
  useEffect(() => {
    const start = progress.current;
    if (start === target) return;
    if (instant) {
      progress.current = target;
      repaint();
      return;
    }
    const duration = target === 1 ? riseMs : fallMs;
    const started = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const t = clamp((now - started) / duration, 0, 1);
      // In this form the last step lands on `target` exactly.
      progress.current = target + (start - target) * (1 - easeOutQuart(t));
      repaint();
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, instant, riseMs, fallMs]);
  return progress;
}

/**
 * Other layers fade for a moment after picking up a tool that writes, to show which layer it
 * writes to before the first stroke.
 */
export function useLayerSpotlight(writing: boolean, interrupted: boolean, onStep: () => void) {
  const [lit, setLit] = useState(false);
  const [wasWriting, setWasWriting] = useState(writing);
  if (writing !== wasWriting) {
    setWasWriting(writing);
    setLit(writing && !interrupted);
  } else if (lit && interrupted) {
    setLit(false);
  }
  useEffect(() => {
    if (!lit) return;
    const timer = window.setTimeout(() => setLit(false), SPOTLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [lit]);
  return useEasedProgress(lit ? 1 : 0, true, SPOTLIGHT_IN_MS, SPOTLIGHT_OUT_MS, onStep);
}

export function useLayerShift(
  mode: LayerShiftMode,
  active: LayerId,
  held: boolean,
  onStep: () => void,
) {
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
  return useEasedProgress(target, mode !== 'off', SHIFT_MS, SETTLE_MS, onStep);
}
