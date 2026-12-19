import { prepareCanvas } from '../editor/canvas';
import {
  drawLasers,
  hasVisibleLasers,
  type LaserMeasurements,
  type LaserProjection,
  type LaserTracker,
} from '../editor/laser';

export function createLaserLayer(
  canvas: HTMLCanvasElement,
  tracker: LaserTracker,
  getProjection: () => LaserProjection | null,
) {
  let measurements: LaserMeasurements | null = null;
  let frame = 0;
  let hasContent = false;

  function draw() {
    cancelAnimationFrame(frame);
    const projection = getProjection();
    if (!projection || !measurements) return;
    const lasers = tracker.snapshot(Date.now());
    const visible = hasVisibleLasers(lasers);
    if (!visible && !hasContent) return;
    const { width, height } = canvas.parentElement!.getBoundingClientRect();
    const ctx = prepareCanvas(canvas, { width, height });
    if (!ctx) return;
    drawLasers(ctx, projection, width, height, lasers, [], measurements);
    hasContent = visible;
    if (visible) frame = requestAnimationFrame(draw);
  }

  const unsubscribe = tracker.subscribe(draw);
  return {
    draw,
    setMeasurements(next: LaserMeasurements) {
      measurements = next;
      draw();
    },
    dispose() {
      unsubscribe();
      cancelAnimationFrame(frame);
    },
  };
}
