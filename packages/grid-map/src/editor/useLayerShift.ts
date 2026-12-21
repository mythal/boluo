import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import type { LayerId } from '../model';
import { clamp } from '@boluo/utils/number';
import { nextRaisedLevel } from './layerLift';
import type { LayerShiftMode } from './state';

const LAYER_SWITCH_PULSE_MS = 650;
const LINGER_AFTER_EDIT_MS = 600;
const LEVEL_RISE_MS = 70;
const LEVEL_FALL_MS = 50;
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

function useEasedProgress(target: 0 | 1, riseMs: number, fallMs: number, onStep: () => void) {
  const instant = useSyncExternalStore(subscribeReducedMotion, getReducedMotion);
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
  return useEasedProgress(lit ? 1 : 0, SPOTLIGHT_IN_MS, SPOTLIGHT_OUT_MS, onStep);
}

/**
 * Sets the other layers apart from the active one. The layers above it rise level by level,
 * and those below it sink, which shows their order better than a glide would. Holds how many
 * levels they have passed, which is 0 while every layer is in place.
 */
export function useLayerShift(
  mode: LayerShiftMode,
  active: LayerId,
  editing: boolean,
  /** At a layer in the list. */
  pointing: boolean,
  /** The layers above or below the focused one, whichever are more. */
  levelCount: number,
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

  // Strokes often follow each other. Falling back between them would make the map flicker.
  const [lingering, setLingering] = useState(false);
  const [wasEditing, setWasEditing] = useState(editing);
  if (editing !== wasEditing) {
    setWasEditing(editing);
    setLingering(!editing && mode === 'editing');
  }
  useEffect(() => {
    if (!lingering) return;
    const timer = window.setTimeout(() => setLingering(false), LINGER_AFTER_EDIT_MS);
    return () => window.clearTimeout(timer);
  }, [lingering]);

  const held = editing || lingering || pointing || pulse;
  const apart = mode === 'always' || (mode === 'editing' && held);
  const instant = useSyncExternalStore(subscribeReducedMotion, getReducedMotion);
  const raised = useRef(0);
  const repaint = useEffectEvent(onStep);
  useEffect(() => {
    const goal = apart ? levelCount : 0;
    /** Returns whether the goal is reached. */
    const step = (levels: number) => {
      if (raised.current !== goal) {
        if (instant) raised.current = goal;
        for (let i = 0; i < levels && raised.current !== goal; i++) {
          raised.current = nextRaisedLevel(raised.current, goal);
        }
        repaint();
      }
      return raised.current === goal;
    };
    if (step(1)) return;
    const interval = goal === 0 ? LEVEL_FALL_MS : LEVEL_RISE_MS;
    let last = performance.now();
    const timer = window.setInterval(() => {
      // Painting a large map may take longer than a level. Then levels are passed over.
      const now = performance.now();
      const levels = Math.max(1, Math.round((now - last) / interval));
      last = now;
      if (step(levels)) window.clearInterval(timer);
    }, interval);
    return () => window.clearInterval(timer);
  }, [apart, levelCount, instant]);
  return raised;
}
