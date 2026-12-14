import { type Size } from './layout';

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
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
};
