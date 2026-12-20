import { stopPropagation } from '@boluo/utils/browser';
import { type Pixel, type Size } from './layout';

export const tracePolygon = (
  path: CanvasRenderingContext2D | Path2D,
  corners: readonly Pixel[],
) => {
  const first = corners[0];
  if (first == null) return;
  path.moveTo(first.x, first.y);
  for (let i = 1; i < corners.length; i++) {
    const corner = corners[i]!;
    path.lineTo(corner.x, corner.y);
  }
  path.closePath();
};

/** Keeps pointer input on an overlay from reaching the canvas gestures below it. */
export const canvasEventShield = {
  onPointerDown: stopPropagation,
  onPointerMove: stopPropagation,
  onPointerUp: stopPropagation,
  onClick: stopPropagation,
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

export const canvasToPng = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob == null ? reject(new Error('Could not encode the image')) : resolve(blob)),
      'image/png',
    ),
  );
