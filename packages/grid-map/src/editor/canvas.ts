import { stopPropagation } from '@boluo/utils/browser';
import { type Point, cellKey } from '../model';
import { type Selection } from '../selection';
import { type Layout, type Pixel, type Size } from './layout';
import { type View } from './state';

type PolygonPath = CanvasRenderingContext2D | Path2D;

export const traceEdges = (path: PolygonPath, corners: readonly Pixel[]) => {
  corners.forEach(({ x, y }, i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
};

export const tracePolygon = (path: PolygonPath, corners: readonly Pixel[]) => {
  if (corners.length === 0) return;
  traceEdges(path, corners);
  path.closePath();
};

/**
 * Adds many cells to one path. Repeated closePath calls on a growing path can be quadratic in
 * Chromium, so each outline returns to its start instead, without a join there when stroked.
 */
export const traceCells = (
  path: PolygonPath,
  layout: Layout,
  view: View,
  cells: readonly Point[],
) => {
  for (const cell of cells) {
    const corners = layout.corners(view, cell);
    traceEdges(path, corners);
    path.lineTo(corners[0]!.x, corners[0]!.y);
  }
};

/** Calls back with the ends of every edge of the cell that has nothing of its kind across it. */
export const forEachOuterEdge = (
  corners: readonly Pixel[],
  neighbors: readonly Point[],
  isInside: (neighbor: Point) => boolean,
  visit: (from: Pixel, to: Pixel, edge: number) => void,
) => {
  corners.forEach((corner, edge) => {
    if (!isInside(neighbors[edge]!)) visit(corner, corners[(edge + 1) % corners.length]!, edge);
  });
};

/** Keeps pointer input on an overlay from reaching the canvas gestures below it. */
export const canvasEventShield = {
  onPointerDown: stopPropagation,
  onPointerMove: stopPropagation,
  onPointerUp: stopPropagation,
};

export const selectionOutlinePath = (
  layout: Layout,
  view: View,
  cells: Selection,
  visible: readonly Point[],
): Path2D => {
  const path = new Path2D();
  for (const point of visible) {
    forEachOuterEdge(
      layout.corners(view, point),
      layout.edgeNeighbors(point),
      ({ x, y }) => cells.has(cellKey(x, y)),
      (from, to) => {
        path.moveTo(from.x, from.y);
        path.lineTo(to.x, to.y);
      },
    );
  }
  return path;
};

export const localPosition = (
  event: { readonly clientX: number; readonly clientY: number },
  element: Element | null,
): Pixel => {
  const rect = element?.getBoundingClientRect();
  return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
};

/** Sizes the canvas for the device pixel ratio and returns a context drawing in CSS pixels. */
export const prepareCanvas = (
  canvas: HTMLCanvasElement | null,
  size: Size | null,
): CanvasRenderingContext2D | null => {
  const ctx = canvas?.getContext('2d');
  if (canvas == null || ctx == null || size == null) return null;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(size.width * ratio);
  const height = Math.round(size.height * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const cssWidth = `${size.width}px`;
  const cssHeight = `${size.height}px`;
  if (canvas.style.width !== cssWidth) canvas.style.width = cssWidth;
  if (canvas.style.height !== cssHeight) canvas.style.height = cssHeight;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
};

export const discardCanvas = (canvas: HTMLCanvasElement) => {
  canvas.remove();
  // Frees the pixels without waiting for garbage collection.
  canvas.width = 0;
};

const HALO = 'rgba(255, 255, 255, 0.9)';
const HALO_WIDTH_PER_SIDE = 0.75;

export const strokeWithHalo = (
  ctx: CanvasRenderingContext2D,
  path: Path2D,
  color: string,
  lineWidth: number,
) => {
  ctx.strokeStyle = HALO;
  ctx.lineWidth = lineWidth + HALO_WIDTH_PER_SIDE * 2;
  ctx.stroke(path);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke(path);
};

/** In main memory, because a GPU reset would empty a canvas that is painted only once. */
export const spriteContext = (canvas: HTMLCanvasElement): CanvasRenderingContext2D | null =>
  canvas.getContext('2d', { willReadFrequently: true });

export const canvasToPng = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob == null ? reject(new Error('Could not encode the image')) : resolve(blob)),
      'image/png',
    ),
  );
