import { clamp } from '@boluo/utils/number';
import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react';
import { type Layer, isMaskedAbove, parseCellKey, withoutMasks } from '../model';
import { discardCanvas, prepareCanvas } from './canvas';
import { liftOf } from './layerLift';
import { type Size, cssTranslate } from './layout';
import { prefersReducedMotion } from './reducedMotion';
import { type ContentScene, drawContent } from './render';

const EMOJI_WAIT_MS = 500;
const APPEAR_MS = 140;
const ALL_LAYERS_SETTLE_MS = 600;
const ONE_LAYER_SETTLE_MS = 380;
const HAND_OVER_MS = 120;
const SPREAD_FRACTION = 0.14;
const MIN_SPREAD_PX = 48;
const MAX_SPREAD_PX = 130;
const SETTLE_EASING = 'cubic-bezier(0.5, 0, 0.1, 1)';

export const layersWithVisibleCells = (layers: readonly Layer[], gmMode: boolean): Layer[] =>
  layers.filter(({ id, cells }) =>
    Object.keys(cells).some((key) => {
      const { x, y } = parseCellKey(key);
      return !isMaskedAbove(layers, id, x, y, gmMode);
    }),
  );

export interface LayerFall {
  readonly heightPx: number;
  readonly delayMs: number;
}

export const layerFalls = (
  layers: readonly Pick<Layer, 'kind'>[],
  { width, height }: Size,
): LayerFall[] => {
  const spread = clamp(Math.min(width, height) * SPREAD_FRACTION, MIN_SPREAD_PX, MAX_SPREAD_PX);
  const falling = layers.filter(({ kind }) => kind !== 'mask').length - 1;
  const stagger = falling > 1 ? (ALL_LAYERS_SETTLE_MS - ONE_LAYER_SETTLE_MS) / (falling - 1) : 0;
  let level = -1;
  return layers.map(({ kind }) => {
    if (kind !== 'mask') level += 1;
    return kind === 'mask' || level === 0
      ? { heightPx: 0, delayMs: 0 }
      : { heightPx: (spread * level) / falling, delayMs: stagger * (level - 1) };
  });
};

const paintSheets = (scene: ContentScene, layers: readonly Layer[]): HTMLDivElement => {
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:clip;pointer-events:none';
  layers.forEach(({ id: layer }, level) => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;left:0;top:0;max-width:none;will-change:transform';
    const ctx = prepareCanvas(canvas, scene);
    if (ctx != null) drawContent(ctx, { ...scene, sheet: { layer, hasGround: level === 0 } });
    root.append(canvas);
  });
  return root;
};

const settleSheets = async (root: HTMLDivElement, falls: readonly LayerFall[]) => {
  await Promise.all(
    falls.map(({ heightPx, delayMs }, level) => {
      const sheet = root.children[level]!;
      const { x, y } = liftOf(heightPx);
      sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: APPEAR_MS });
      return sheet.animate([{ transform: cssTranslate(x, y) }, { transform: cssTranslate(0, 0) }], {
        duration: ONE_LAYER_SETTLE_MS,
        delay: APPEAR_MS + delayMs,
        easing: SETTLE_EASING,
        fill: 'both',
      }).finished;
    }),
  );
};

const playEntrance = (
  content: HTMLElement,
  scene: ContentScene,
  layers: readonly Layer[],
): (() => void) => {
  let root: HTMLDivElement | null = null;
  const stopped = new AbortController();
  const stop = () => {
    stopped.abort();
    content.style.visibility = '';
    for (const sheet of root?.querySelectorAll('canvas') ?? []) discardCanvas(sheet);
    root?.remove();
    root = null;
  };
  const play = async () => {
    const isEmojiLoaded = await scene.emoji.settlesWithin(EMOJI_WAIT_MS);
    if (stopped.signal.aborted || !isEmojiLoaded) return;
    root = paintSheets(scene, layers);
    content.after(root);
    await settleSheets(root, layerFalls(layers, scene));
    if (stopped.signal.aborted) return;
    content.style.visibility = '';
    await root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: HAND_OVER_MS }).finished;
  };
  content.style.visibility = 'hidden';
  for (const type of ['pointerdown', 'wheel', 'keydown'] as const) {
    window.addEventListener(type, stop, { capture: true, passive: true, signal: stopped.signal });
  }
  void play().finally(stop);
  return stop;
};

export function useLayerEntrance(
  contentRef: RefObject<HTMLElement | null>,
  scene: ContentScene | null,
) {
  const stopRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => stopRef.current?.(), [scene]);
  const start = useEffectEvent(() => {
    const content = contentRef.current;
    if (scene == null || content == null || prefersReducedMotion()) return;
    const layers = layersWithVisibleCells(scene.layers, scene.gmMode);
    if (withoutMasks(layers).length < 2) return;
    stopRef.current = playEntrance(content, scene, layers);
  });
  const hasScene = scene != null;
  useLayoutEffect(() => {
    if (hasScene) start();
  }, [hasScene]);
}
