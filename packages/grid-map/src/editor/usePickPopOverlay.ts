import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from 'react';
import { type Cell, type GridMap, type Point } from '../model';
import { prepareCanvas } from './canvas';
import { type Layout, type Size } from './layout';
import { prefersReducedMotion } from './reducedMotion';
import { PICK_POP_DURATION_MS, type PickPop, drawPickPops } from './render';
import { type View } from './state';
import { type TwemojiCache } from './twemoji';

interface UsePickPopOverlayOptions {
  readonly pickRef: RefObject<HTMLCanvasElement | null>;
  readonly layout: Layout;
  readonly view: View;
  readonly viewRef: RefObject<View>;
  readonly size: Size | null;
  readonly sizeRef: RefObject<Size | null>;
  readonly grid: GridMap['grid'];
  readonly emoji: TwemojiCache;
  readonly emojiVersion: number;
}

export const usePickPopOverlay = ({
  pickRef,
  layout,
  view,
  viewRef,
  size,
  sizeRef,
  grid,
  emoji,
  emojiVersion,
}: UsePickPopOverlayOptions) => {
  const pickPopsRef = useRef<PickPop[]>([]);
  const pickPopRafRef = useRef<number | null>(null);
  const pickHasContentRef = useRef(false);
  const pickContextRef = useRef({ layout, grid, emoji });

  const activePickPops = (now: number): PickPop[] => {
    const active = pickPopsRef.current.filter((pop) => now - pop.startedAt < PICK_POP_DURATION_MS);
    pickPopsRef.current = active;
    return active;
  };

  const drawPickFrame = useCallback(
    (now: number): boolean => {
      const currentSize = sizeRef.current;
      if (currentSize == null) return false;
      const items = activePickPops(now);
      if (items.length === 0 && !pickHasContentRef.current) return false;
      const ctx = prepareCanvas(pickRef.current, currentSize);
      if (ctx == null) return false;
      const { layout: pickLayout, grid: pickGrid, emoji: pickEmoji } = pickContextRef.current;
      drawPickPops(
        ctx,
        pickLayout,
        viewRef.current,
        currentSize.width,
        currentSize.height,
        pickGrid,
        pickEmoji,
        items,
        now,
      );
      pickHasContentRef.current = items.length > 0;
      return items.length > 0;
    },
    [pickRef, sizeRef, viewRef],
  );

  const schedulePickPop = useCallback(() => {
    const step = () => {
      pickPopRafRef.current = drawPickFrame(performance.now())
        ? window.requestAnimationFrame(step)
        : null;
    };
    pickPopRafRef.current = window.requestAnimationFrame(step);
  }, [drawPickFrame]);

  const triggerPickPop = useCallback(
    (point: Point, cell: Cell) => {
      const now = performance.now();
      const reducedMotion = prefersReducedMotion();
      pickPopsRef.current = [
        ...activePickPops(now).filter((pop) => pop.point.x !== point.x || pop.point.y !== point.y),
        { point, cell, startedAt: now, reducedMotion },
      ];
      if (pickPopRafRef.current == null && drawPickFrame(now)) {
        schedulePickPop();
      }
    },
    [drawPickFrame, schedulePickPop],
  );

  const syncPickCanvas = useEffectEvent(
    (nextLayout: Layout, nextGrid: GridMap['grid'], nextEmoji: TwemojiCache) => {
      pickContextRef.current = { layout: nextLayout, grid: nextGrid, emoji: nextEmoji };
      if (drawPickFrame(performance.now()) && pickPopRafRef.current == null) {
        schedulePickPop();
      }
    },
  );

  useLayoutEffect(() => {
    syncPickCanvas(layout, grid, emoji);
  }, [layout, view, size, grid, emoji, emojiVersion]);

  useEffect(
    () => () => {
      if (pickPopRafRef.current != null) window.cancelAnimationFrame(pickPopRafRef.current);
    },
    [],
  );

  return { drawPickFrame, triggerPickPop } as const;
};
