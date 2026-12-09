import { type GridMap, type Point, cellKey, getVisibleCell, parseCellKey } from '../model';
import { type Selection } from '../selection';
import { isSingleEmoji } from '../text';
import { DEFAULT_TEXT, MAP_BACKGROUND, emojiHalo, textHalo } from './halo';
import { type Layout, type Pixel } from './layout';
import { type View } from './state';
import { type TwemojiCache } from './twemoji';

const GRID_LINE = '#e5e7eb';
const SELECTION_FILL = 'rgba(37, 99, 235, 0.16)';
const SELECTION_STROKE = '#2563eb';
const HOVER_STROKE = 'rgba(17, 24, 39, 0.6)';
const FONT_FAMILY = 'system-ui, sans-serif';

const tracePolygon = (ctx: CanvasRenderingContext2D, corners: readonly Pixel[]) => {
  const [first, ...rest] = corners;
  if (first == null) return;
  ctx.moveTo(first.x, first.y);
  for (const corner of rest) ctx.lineTo(corner.x, corner.y);
  ctx.closePath();
};

/** Corners moved towards the center by `amount` pixels, to keep strokes inside the cell. */
const inset = (corners: readonly Pixel[], center: Pixel, amount: number): Pixel[] =>
  corners.map((corner) => {
    const dx = corner.x - center.x;
    const dy = corner.y - center.y;
    const length = Math.hypot(dx, dy) || 1;
    const scale = Math.max(0, length - amount) / length;
    return { x: center.x + dx * scale, y: center.y + dy * scale };
  });

export const drawContent = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  map: GridMap,
  view: View,
  width: number,
  height: number,
  emoji: TwemojiCache,
) => {
  ctx.clearRect(0, 0, width, height);
  const range = layout.visibleRange(map, view, width, height);
  const contentSize = layout.contentSize(view.cellSize);
  const showGrid = view.cellSize >= 12;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const point = { x, y };
      const corners = layout.corners(view, point);
      const cell = getVisibleCell(map, x, y);
      ctx.beginPath();
      tracePolygon(ctx, corners);
      ctx.fillStyle = cell?.bg ?? MAP_BACKGROUND;
      ctx.fill();
      if (showGrid) {
        ctx.strokeStyle = GRID_LINE;
        ctx.stroke();
      }
      if (cell != null && cell.text !== '') {
        const center = layout.center(view, point);
        drawCellText(ctx, cell.text, cell.fg, cell.bg, center, contentSize, emoji);
      }
    }
  }
};

const OUTLINE_STEPS = 16;
const SILHOUETTE_SIZE = 128;
const silhouettes = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();

/** The emoji's shape filled with one color, cached per image and color. */
const silhouette = (image: HTMLImageElement, color: string): HTMLCanvasElement => {
  let byColor = silhouettes.get(image);
  if (byColor == null) {
    byColor = new Map();
    silhouettes.set(image, byColor);
  }
  const cached = byColor.get(color);
  if (cached != null) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = SILHOUETTE_SIZE;
  canvas.height = SILHOUETTE_SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx != null) {
    ctx.drawImage(image, 0, 0, SILHOUETTE_SIZE, SILHOUETTE_SIZE);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, SILHOUETTE_SIZE, SILHOUETTE_SIZE);
  }
  byColor.set(color, canvas);
  return canvas;
};

const drawCellText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  fg: string | null,
  bg: string | null,
  center: Pixel,
  size: number,
  emoji: TwemojiCache,
) => {
  if (isSingleEmoji(text)) {
    const image = emoji.get(text);
    if (image != null) {
      const left = center.x - size / 2;
      const top = center.y - size / 2;
      const halo = emojiHalo(bg);
      if (halo != null) {
        // A solid outline: the emoji's silhouette stamped around it in a ring.
        const shape = silhouette(image, halo);
        const radius = Math.max(1, size * 0.06);
        for (let i = 0; i < OUTLINE_STEPS; i++) {
          const angle = (2 * Math.PI * i) / OUTLINE_STEPS;
          const dx = radius * Math.cos(angle);
          const dy = radius * Math.sin(angle);
          ctx.drawImage(shape, left + dx, top + dy, size, size);
        }
      }
      ctx.drawImage(image, left, top, size, size);
      return;
    }
  }
  let fontSize = size;
  ctx.font = `${fontSize}px ${FONT_FAMILY}`;
  const measured = ctx.measureText(text).width;
  if (measured > size) {
    fontSize = Math.max(6, (fontSize * size) / measured);
    ctx.font = `${fontSize}px ${FONT_FAMILY}`;
  }
  const y = center.y + fontSize * 0.05;
  const halo = textHalo(fg, bg);
  if (halo != null) {
    ctx.strokeStyle = halo;
    ctx.lineWidth = Math.max(2, fontSize * 0.16);
    ctx.lineJoin = 'round';
    ctx.strokeText(text, center.x, y);
    ctx.lineWidth = 1;
  }
  ctx.fillStyle = fg ?? DEFAULT_TEXT;
  ctx.fillText(text, center.x, y);
};

export interface Overlay {
  /** The selection, already moved while it is being dragged. */
  readonly selection: Selection;
  /** Cells under the pointer that the current tool would affect. */
  readonly hover: readonly Point[];
  /** The cells covered by the rectangle being dragged with the select tool. */
  readonly rect: Selection | null;
}

export const drawOverlay = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  width: number,
  height: number,
  overlay: Overlay,
) => {
  ctx.clearRect(0, 0, width, height);

  if (overlay.selection.size > 0) {
    ctx.fillStyle = SELECTION_FILL;
    ctx.beginPath();
    for (const key of overlay.selection) {
      tracePolygon(ctx, layout.corners(view, parseCellKey(key)));
    }
    ctx.fill();
    ctx.strokeStyle = SELECTION_STROKE;
    ctx.lineWidth = 2;
    strokeOutline(ctx, layout, view, overlay.selection);
  }

  if (overlay.rect != null && overlay.rect.size > 0) {
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = SELECTION_STROKE;
    ctx.lineWidth = 1.5;
    strokeOutline(ctx, layout, view, overlay.rect);
    ctx.setLineDash([]);
  }

  if (overlay.hover.length > 0) {
    ctx.strokeStyle = HOVER_STROKE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const point of overlay.hover) {
      tracePolygon(ctx, inset(layout.corners(view, point), layout.center(view, point), 1));
    }
    ctx.stroke();
  }
};

/** Stroke only the edges of a set of cells that face cells outside the set. */
const strokeOutline = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  cells: Selection,
) => {
  ctx.beginPath();
  for (const key of cells) {
    const point = parseCellKey(key);
    const corners = layout.corners(view, point);
    layout.edgeNeighbors(point).forEach((neighbor, i) => {
      if (cells.has(cellKey(neighbor.x, neighbor.y))) return;
      const from = corners[i]!;
      const to = corners[(i + 1) % corners.length]!;
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    });
  }
  ctx.stroke();
};
