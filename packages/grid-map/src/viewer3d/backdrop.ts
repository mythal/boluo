const CENTER_COLOR = '#748990';
const EDGE_COLOR = '#31444e';
const EDGE_STOP = 0.85;
const CENTER_X = 0.5;
const CENTER_Y = 0.4;

export const BACKDROP_CSS = `radial-gradient(ellipse at ${CENTER_X * 100}% ${CENTER_Y * 100}%, ${CENTER_COLOR}, ${EDGE_COLOR} ${EDGE_STOP * 100}%)`;

/** Paints `BACKDROP_CSS`, whose default size reaches the farthest corner. */
export const paintBackdrop = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
  const radiusX = Math.max(CENTER_X, 1 - CENTER_X) * width * Math.SQRT2;
  const radiusY = Math.max(CENTER_Y, 1 - CENTER_Y) * height * Math.SQRT2;
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, CENTER_COLOR);
  gradient.addColorStop(EDGE_STOP, EDGE_COLOR);
  ctx.save();
  ctx.translate(CENTER_X * width, CENTER_Y * height);
  ctx.scale(radiusX, radiusY);
  ctx.fillStyle = gradient;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
};
