import { type ColorVision } from '@boluo/color';
import { type FC, useEffect, useMemo, useRef } from 'react';
import { type GridMap, clipCellRange, viewableLayers } from '../model';
import { selectionBounds } from '../selection';
import { createMapDisplay } from '../vision';
import { boundsOfPoints, layoutFor } from './layout';
import { drawContent } from './render';
import { type Area } from './state';
import { TwemojiCache } from './twemoji';

export interface GridMapPreviewProps {
  readonly map: GridMap;
  readonly twemojiBaseUrl: string;
  readonly vision?: ColorVision;
  readonly gmMode?: boolean;
}

const PADDING_PX = 8;
const MAX_CELL_SIZE_PX = 24;
const MIN_TEXT_CELL_SIZE_PX = 8;
const MAX_PREVIEW_DPR = 2;

const twemojiCaches = new Map<string, TwemojiCache>();
const sharedTwemojiCache = (baseUrl: string): TwemojiCache => {
  let cache = twemojiCaches.get(baseUrl);
  if (cache == null) {
    cache = new TwemojiCache(baseUrl);
    twemojiCaches.set(baseUrl, cache);
  }
  return cache;
};

const occupiedAreaInCells = (map: GridMap, gmMode: boolean): Area => {
  const occupied = new Set(
    viewableLayers(map, gmMode)
      .filter(({ kind }) => kind !== 'mask')
      .flatMap(({ cells }) => Object.keys(cells)),
  );
  const wholeMap = { x0: 0, y0: 0, x1: map.width - 1, y1: map.height - 1 };
  const { x0, y0, x1, y1 } = clipCellRange(map, selectionBounds(occupied) ?? wholeMap);
  const layout = layoutFor(map);
  const view = { cellSize: 1, x: 0, y: 0 };
  return boundsOfPoints([
    ...layout.corners(view, { x: x0, y: y0 }),
    ...layout.corners(view, { x: x1, y: y1 }),
  ]);
};

export const GridMapPreview: FC<GridMapPreviewProps> = ({
  map,
  twemojiBaseUrl,
  vision,
  gmMode = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const emoji = sharedTwemojiCache(twemojiBaseUrl);
  const area = useMemo(() => occupiedAreaInCells(map, gmMode), [map, gmMode]);
  const layers = useMemo(
    () => createMapDisplay(vision).layers(viewableLayers(map, gmMode)),
    [map, vision, gmMode],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas == null || ctx == null) return;

    const paint = () => {
      const { clientWidth: width, clientHeight: height } = canvas;
      if (width === 0 || height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_PREVIEW_DPR);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cellSize = Math.min(
        (width - PADDING_PX * 2) / area.width,
        (height - PADDING_PX * 2) / area.height,
        MAX_CELL_SIZE_PX,
      );
      if (cellSize <= 0) return;
      drawContent(ctx, {
        layout: layoutFor(map),
        map,
        view: {
          cellSize,
          x: width / 2 - (area.x + area.width / 2) * cellSize,
          y: height / 2 - (area.y + area.height / 2) * cellSize,
        },
        width,
        height,
        emoji,
        layers,
        presentation: { kind: 'normal' },
        gmMode,
        minTextCellSize: MIN_TEXT_CELL_SIZE_PX,
      });
    };
    // Browsers also report the initial size, which does the first paint.
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    const unsubscribe = emoji.subscribe(paint);
    return () => {
      observer.disconnect();
      unsubscribe();
    };
  }, [area, emoji, gmMode, layers, map]);

  return <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />;
};
