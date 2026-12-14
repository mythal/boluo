import { columnIndexFor, columnLabel, rowIndexFor, rowLabel } from '../coordinates';
import { type GridKind } from '../geometry';
import { type GridMap, type MapDimensions, type Point, parseCellKey } from '../model';
import { type Selection } from '../selection';
import { FONT_FAMILY, MIN_GRID_LINE_CELL_SIZE, type Size, layoutFor } from './layout';
import { NO_SAFE_INSETS, type SafeInsets, type View } from './state';

const SQRT3 = Math.sqrt(3);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const RULER_WIDTH = 30;
const RULER_HEIGHT = 22;
const STAGGERED_HEADER_HEIGHT = 32;
const STAGGERED_HEADER_WIDTH = 44;

const RULER_BG = '#f3f4f6';
const RULER_CORNER_BG = '#ebedf0';
const RULER_BORDER = '#d1d5db';
const RULER_TICK = '#e5e7eb';
const RULER_SCALE_TICK = '#9ca3af';
const RULER_TEXT = '#4b5563';
const RULER_SELECTED_BG = 'rgba(37, 99, 235, 0.1)';
const RULER_HOVER_BG = 'rgba(37, 99, 235, 0.16)';
const RULER_HOVER_TEXT = '#1d4ed8';
const RULER_HOVER_ACCENT = '#2563eb';
const HOVER_CHIP_BG = 'rgba(239, 246, 255, 0.94)';
const HOVER_CHIP_BORDER = '#93c5fd';
const HOVER_CHIP_RADIUS = 4;
const HOVER_CHIP_PADDING_X = 5;
const HOVER_CHIP_MIN_HEIGHT = 20;
const HOVER_CHIP_OVERLAP_ALPHA = 0.72;
const RULER_STUCK_SHADOW = 'rgba(17, 24, 39, 0.12)';
const SQUARE_SCALE_STEP = 5;
const DOUBLED_SCALE_STEP = 10;
const SCALE_TICK_LENGTH = 4;
const MIN_FIT_FONT_SIZE = 7;
const ROW_SCALE_CLEARANCE = 14;
const NARROW_COL_SCALE_CLEARANCE = 18;
const WIDE_COL_SCALE_CLEARANCE = 24;

type Axis = 'col' | 'row';

/**
 * `pitched` hex cells are 1.5 radii apart. `doubled` is the staggered hex axis, with indices half a
 * cell apart.
 */
export type AxisPattern = 'uniform' | 'pitched' | 'doubled';

/** Staggered doubled axes use two lanes so that labels do not collide. */
export type HeaderLayout = 'single' | 'staggered';

const axisPattern = (grid: GridKind, axis: Axis): AxisPattern => {
  switch (grid) {
    case 'square':
      return 'uniform';
    case 'hex':
      return axis === 'col' ? 'doubled' : 'pitched';
    case 'flat-hex':
      return axis === 'col' ? 'pitched' : 'doubled';
  }
};

const countAlong = (map: MapDimensions, axis: Axis) => (axis === 'col' ? map.width : map.height);
const countAcross = (map: MapDimensions, axis: Axis) => (axis === 'col' ? map.height : map.width);

const headerLayout = (map: GridMap, axis: Axis): HeaderLayout =>
  axisPattern(map.grid, axis) === 'doubled' && countAcross(map, axis) > 1 ? 'staggered' : 'single';

const maxAxisIndex = (map: GridMap, axis: Axis): number => {
  const count = countAlong(map, axis);
  if (axisPattern(map.grid, axis) !== 'doubled') return count - 1;
  return countAcross(map, axis) > 1 ? count * 2 - 1 : count * 2 - 2;
};

export const rulerHeaderSize = (map: GridMap): Size => ({
  width: headerLayout(map, 'row') === 'staggered' ? STAGGERED_HEADER_WIDTH : RULER_WIDTH,
  height: headerLayout(map, 'col') === 'staggered' ? STAGGERED_HEADER_HEIGHT : RULER_HEIGHT,
});

export interface AxisStrip {
  readonly start: number;
  readonly end: number;
  readonly first: number;
  readonly last: number;
  readonly stuck: boolean;
}

export interface RulerAnchor {
  readonly grid: GridKind;
  readonly rowX: number;
  readonly colY: number;
  /** The width of the row header. */
  readonly headerWidth: number;
  /** The height of the column header. */
  readonly headerHeight: number;
  readonly clipLeft: number;
  readonly clipTop: number;
}

export interface RulerLayout extends RulerAnchor {
  readonly colStrip: AxisStrip | null;
  readonly rowStrip: AxisStrip | null;
  readonly colLayout: HeaderLayout;
  readonly rowLayout: HeaderLayout;
  readonly mode: RulerMode;
}

export type RulerMode =
  | { readonly kind: 'cells'; readonly fontSize: number }
  | {
      readonly kind: 'scale';
      readonly fontSize: number;
      readonly colClearance: number;
      readonly rowClearance: number;
    };

export const rulerBottom = (anchor: RulerAnchor): number => anchor.colY + anchor.headerHeight;

export const rulerRight = (anchor: RulerAnchor): number => anchor.rowX + anchor.headerWidth;

export const rulerMode = (
  cellSize: number,
  maxColumnIndex: number,
  colLayout: HeaderLayout,
): RulerMode => {
  if (cellSize < MIN_GRID_LINE_CELL_SIZE) {
    return {
      kind: 'scale',
      fontSize: 9,
      colClearance: maxColumnIndex >= 26 ? WIDE_COL_SCALE_CLEARANCE : NARROW_COL_SCALE_CLEARANCE,
      rowClearance: ROW_SCALE_CLEARANCE,
    };
  }
  const fontSize =
    colLayout === 'staggered'
      ? cellSize >= 16
        ? 10
        : 9
      : cellSize >= 22
        ? 11
        : cellSize >= 16
          ? 10
          : 9;
  return { kind: 'cells', fontSize };
};

export const isMajorRulerTick = (index: number, step = SQUARE_SCALE_STEP): boolean =>
  index === 0 || (index + 1) % step === 0;

export interface ScaleMetrics {
  readonly index: number;
  readonly hoverIndex: number | null;
  readonly step: number;
  readonly spacing: number;
}

const hexRadius = (cellSize: number) => cellSize / SQRT3;
const hexPitch = (cellSize: number) => 1.5 * hexRadius(cellSize);

export const scaleMetrics = (
  pattern: AxisPattern,
  layout: HeaderLayout,
  cellSize: number,
  index: number,
  hoverIndex: number | null,
): ScaleMetrics => {
  switch (pattern) {
    case 'uniform':
      return { index, hoverIndex, step: SQUARE_SCALE_STEP, spacing: cellSize };
    case 'pitched':
      return { index, hoverIndex, step: SQUARE_SCALE_STEP, spacing: hexPitch(cellSize) };
    case 'doubled':
      // A single-lane doubled axis only has even indices, so ticks count cells.
      return layout === 'single'
        ? {
            index: index / 2,
            hoverIndex: hoverIndex == null ? null : hoverIndex / 2,
            step: SQUARE_SCALE_STEP,
            spacing: cellSize,
          }
        : { index, hoverIndex, step: DOUBLED_SCALE_STEP, spacing: cellSize / 2 };
  }
};

export const shouldShowScaleLabel = (
  index: number,
  spacing: number,
  hoverIndex: number | null,
  clearance: number,
  step = SQUARE_SCALE_STEP,
): boolean => {
  if (index === hoverIndex) return true;
  if (!isMajorRulerTick(index, step)) return false;
  return hoverIndex == null || Math.abs(index - hoverIndex) * spacing >= clearance;
};

interface Band {
  readonly start: number;
  readonly size: number;
  readonly center: number;
}

const bandSpan = (pattern: AxisPattern, cellSize: number): number =>
  pattern === 'pitched' ? hexPitch(cellSize) : cellSize;

/** Pitched end bands reach the edges, since the hexagon tips stick out. */
const axisBand = (
  pattern: AxisPattern,
  cellSize: number,
  origin: number,
  index: number,
  last: number,
  end: number,
): Band => {
  switch (pattern) {
    case 'uniform': {
      const start = origin + index * cellSize;
      return { start, size: cellSize, center: start + cellSize / 2 };
    }
    case 'doubled': {
      const center = origin + (index + 1) * (cellSize / 2);
      return { start: center - cellSize / 2, size: cellSize, center };
    }
    case 'pitched': {
      const radius = hexRadius(cellSize);
      const pitch = 1.5 * radius;
      const center = origin + radius + index * pitch;
      const start = index === 0 ? origin : center - pitch / 2;
      const stop = index === last ? end : center + pitch / 2;
      return { start, size: stop - start, center };
    }
  }
};

interface MapBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const visibleMapBounds = (
  map: GridMap,
  view: View,
  viewportWidth: number,
  viewportHeight: number,
  safe: SafeInsets,
): MapBounds | null => {
  const left = view.x;
  const top = view.y;
  const size = layoutFor(map).mapSize(map, view.cellSize);
  const right = left + size.width;
  const bottom = top + size.height;
  if (right <= safe.left || left >= viewportWidth || bottom <= safe.top || top >= viewportHeight) {
    return null;
  }
  return { left, top, right, bottom };
};

const anchorForBounds = (
  grid: GridKind,
  bounds: MapBounds,
  header: Size,
  safe: SafeInsets,
): RulerAnchor => ({
  grid,
  rowX: Math.max(bounds.left - header.width, Math.min(safe.left, bounds.right - header.width)),
  colY: Math.max(bounds.top - header.height, Math.min(safe.top, bounds.bottom - header.height)),
  headerWidth: header.width,
  headerHeight: header.height,
  clipLeft: safe.left,
  clipTop: safe.top,
});

interface ResolvedAnchor {
  readonly bounds: MapBounds;
  readonly anchor: RulerAnchor;
  readonly colStart: number;
  readonly colEnd: number;
  readonly rowStart: number;
  readonly rowEnd: number;
}

const resolveAnchor = (
  map: GridMap,
  view: View,
  viewportWidth: number,
  viewportHeight: number,
  safe: SafeInsets,
): ResolvedAnchor | null => {
  const bounds = visibleMapBounds(map, view, viewportWidth, viewportHeight, safe);
  if (bounds == null) return null;
  const anchor = anchorForBounds(map.grid, bounds, rulerHeaderSize(map), safe);
  const colStart = Math.max(bounds.left, rulerRight(anchor));
  const colEnd = Math.min(bounds.right, viewportWidth);
  const rowStart = Math.max(bounds.top, rulerBottom(anchor));
  const rowEnd = Math.min(bounds.bottom, viewportHeight);
  if (colStart >= colEnd && rowStart >= rowEnd) return null;
  return { bounds, anchor, colStart, colEnd, rowStart, rowEnd };
};

export const computeRulerAnchor = (
  map: GridMap,
  view: View,
  viewportWidth: number,
  viewportHeight: number,
  safe: SafeInsets = NO_SAFE_INSETS,
): RulerAnchor | null =>
  resolveAnchor(map, view, viewportWidth, viewportHeight, safe)?.anchor ?? null;

const computeStrip = (
  map: GridMap,
  view: View,
  axis: Axis,
  start: number,
  end: number,
  stuck: boolean,
): AxisStrip | null => {
  if (start >= end) return null;
  const origin = axis === 'col' ? view.x : view.y;
  const max = maxAxisIndex(map, axis);
  const { cellSize } = view;
  let first: number;
  let last: number;
  switch (axisPattern(map.grid, axis)) {
    case 'uniform':
      first = Math.max(0, Math.floor((start - origin) / cellSize));
      last = Math.min(max, Math.ceil((end - origin) / cellSize) - 1);
      break;
    case 'doubled':
      first = Math.max(0, Math.floor((start - origin) / (cellSize / 2)) - 1);
      last = Math.min(max, Math.ceil((end - origin) / (cellSize / 2)) - 1);
      break;
    case 'pitched': {
      const radius = hexRadius(cellSize);
      const pitch = 1.5 * radius;
      // Each band starts a quarter radius past the tip of its hexagon.
      const tip = origin + 0.25 * radius;
      first = clamp(Math.floor((start - tip) / pitch), 0, max);
      last = clamp(Math.ceil((end - tip) / pitch) - 1, 0, max);
      break;
    }
  }
  if (first > last) return null;
  return { start, end, first, last, stuck };
};

export const computeRulerLayout = (
  map: GridMap,
  view: View,
  viewportWidth: number,
  viewportHeight: number,
  safe: SafeInsets = NO_SAFE_INSETS,
): RulerLayout | null => {
  const resolved = resolveAnchor(map, view, viewportWidth, viewportHeight, safe);
  if (resolved == null) return null;
  const { bounds, anchor, colStart, colEnd, rowStart, rowEnd } = resolved;

  const colStrip = computeStrip(
    map,
    view,
    'col',
    colStart,
    colEnd,
    anchor.colY > bounds.top - anchor.headerHeight,
  );
  const rowStrip = computeStrip(
    map,
    view,
    'row',
    rowStart,
    rowEnd,
    anchor.rowX > bounds.left - anchor.headerWidth,
  );

  if (colStrip == null && rowStrip == null) return null;

  const colLayout = headerLayout(map, 'col');
  return {
    ...anchor,
    colStrip,
    rowStrip,
    colLayout,
    rowLayout: headerLayout(map, 'row'),
    mode: rulerMode(view.cellSize, maxAxisIndex(map, 'col'), colLayout),
  };
};

export const isInsideRulers = (rulers: RulerLayout | null, px: number, py: number): boolean => {
  if (rulers == null) return false;
  const minX = Math.max(rulers.rowX, rulers.clipLeft);
  const minY = Math.max(rulers.colY, rulers.clipTop);
  const right = rulerRight(rulers);
  const bottom = rulerBottom(rulers);
  const inCorner = px >= minX && px < right && py >= minY && py < bottom;
  const inCol =
    rulers.colStrip != null &&
    px >= rulers.colStrip.start &&
    px < rulers.colStrip.end &&
    py >= minY &&
    py < bottom;
  const inRow =
    rulers.rowStrip != null &&
    px >= minX &&
    px < right &&
    py >= rulers.rowStrip.start &&
    py < rulers.rowStrip.end;
  return inCorner || inCol || inRow;
};

interface SelectionAxes {
  readonly cols: ReadonlySet<number>;
  readonly rows: ReadonlySet<number>;
}

/** A selection belongs to one map, so its grid never changes. */
const selectionAxesCache = new WeakMap<Selection, SelectionAxes>();

const selectionAxes = (selection: Selection, grid: GridKind): SelectionAxes | null => {
  if (selection.size === 0) return null;
  const cached = selectionAxesCache.get(selection);
  if (cached != null) return cached;
  const cols = new Set<number>();
  const rows = new Set<number>();
  for (const key of selection) {
    const point = parseCellKey(key);
    cols.add(columnIndexFor(grid, point));
    rows.add(rowIndexFor(grid, point));
  }
  const axes: SelectionAxes = { cols, rows };
  selectionAxesCache.set(selection, axes);
  return axes;
};

export interface DrawRulersOptions {
  readonly hover: Point | null;
  readonly selection: Selection;
}

const crisp = (value: number) => Math.round(value) + 0.5;

const drawFittedLabel = (
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  baseFontSize: number,
  bold: boolean,
  maxWidth: number,
) => {
  const weight = bold ? '600 ' : '';
  let fontSize = baseFontSize;
  ctx.font = `${weight}${fontSize}px ${FONT_FAMILY}`;
  if (label.length > 1) {
    const measured = ctx.measureText(label).width;
    if (measured > maxWidth) {
      fontSize = Math.max(MIN_FIT_FONT_SIZE, (fontSize * maxWidth) / measured);
      ctx.font = `${weight}${fontSize}px ${FONT_FAMILY}`;
    }
  }
  ctx.fillText(label, x, y);
};

const drawStuckShadows = (ctx: CanvasRenderingContext2D, rulers: RulerLayout) => {
  if (rulers.colStrip?.stuck) {
    const shadowY = rulerBottom(rulers);
    const gradient = ctx.createLinearGradient(0, shadowY, 0, shadowY + 4);
    gradient.addColorStop(0, RULER_STUCK_SHADOW);
    gradient.addColorStop(1, 'rgba(17, 24, 39, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(rulers.colStrip.start, shadowY, rulers.colStrip.end - rulers.colStrip.start, 4);
  }
  if (rulers.rowStrip?.stuck) {
    const shadowX = rulerRight(rulers);
    const gradient = ctx.createLinearGradient(shadowX, 0, shadowX + 4, 0);
    gradient.addColorStop(0, RULER_STUCK_SHADOW);
    gradient.addColorStop(1, 'rgba(17, 24, 39, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(shadowX, rulers.rowStrip.start, 4, rulers.rowStrip.end - rulers.rowStrip.start);
  }
};

/** Converts a position along and across an axis to canvas coordinates. */
const axisPoint = (axis: Axis, along: number, across: number): Point =>
  axis === 'col' ? { x: along, y: across } : { x: across, y: along };

const axisRect = (
  axis: Axis,
  along: number,
  across: number,
  alongSize: number,
  acrossSize: number,
): [number, number, number, number] =>
  axis === 'col' ? [along, across, alongSize, acrossSize] : [across, along, acrossSize, alongSize];

const traceAxisLine = (
  ctx: CanvasRenderingContext2D,
  axis: Axis,
  along0: number,
  across0: number,
  along1: number,
  across1: number,
) => {
  const from = axisPoint(axis, along0, across0);
  const to = axisPoint(axis, along1, across1);
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
};

const drawAxisHeader = (
  ctx: CanvasRenderingContext2D,
  view: View,
  rulers: RulerLayout,
  axis: Axis,
  strip: AxisStrip,
  hoverIndex: number | null,
  selected: ReadonlySet<number> | null,
) => {
  const { grid, mode } = rulers;
  const pattern = axisPattern(grid, axis);
  const layout = axis === 'col' ? rulers.colLayout : rulers.rowLayout;
  const across = axis === 'col' ? rulers.colY : rulers.rowX;
  const thickness = axis === 'col' ? rulers.headerHeight : rulers.headerWidth;
  const origin = axis === 'col' ? view.x : view.y;
  const label = axis === 'col' ? columnLabel : rowLabel;
  const stripSize = strip.end - strip.start;
  const staggered = layout === 'staggered' && mode.kind === 'cells';
  const laneSize = staggered ? thickness / 2 : thickness;
  ctx.save();
  ctx.beginPath();
  ctx.rect(...axisRect(axis, strip.start, across, stripSize, thickness));
  ctx.clip();

  ctx.fillStyle = RULER_BG;
  ctx.fillRect(...axisRect(axis, strip.start, across, stripSize, thickness));

  ctx.strokeStyle = RULER_TICK;
  ctx.lineWidth = 1;
  if (staggered) {
    const mid = crisp(across + laneSize);
    ctx.beginPath();
    traceAxisLine(ctx, axis, strip.start, mid, strip.end, mid);
    ctx.stroke();
  }

  const skipOdd = pattern === 'doubled' && layout === 'single';
  const compactScaleHighlight = layout === 'staggered' && mode.kind === 'scale';
  const highlightPitch = view.cellSize / 2;

  for (let index = strip.first; index <= strip.last; index++) {
    if (skipOdd && (index & 1) === 1) continue;
    const band = axisBand(pattern, view.cellSize, origin, index, strip.last, strip.end);
    const isHovered = index === hoverIndex;
    const isSelected = selected?.has(index) ?? false;
    const lane = staggered ? across + (index & 1) * laneSize : across;
    const highlightStart = compactScaleHighlight ? band.center - highlightPitch / 2 : band.start;
    const highlightSize = compactScaleHighlight ? highlightPitch : band.size;

    if (isHovered || isSelected) {
      ctx.fillStyle = isHovered ? RULER_HOVER_BG : RULER_SELECTED_BG;
      ctx.fillRect(...axisRect(axis, highlightStart, lane, highlightSize, laneSize));
    }
    if (isHovered) {
      ctx.fillStyle = RULER_HOVER_ACCENT;
      ctx.fillRect(...axisRect(axis, highlightStart, lane + laneSize - 2, highlightSize, 2));
    }

    if (mode.kind === 'cells') {
      ctx.strokeStyle = RULER_TICK;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (index > 0) {
        const at = crisp(band.start);
        traceAxisLine(ctx, axis, at, lane, at, lane + laneSize);
      }
      // Close the last cell of the even lane, which has no following cell to draw its edge.
      if (
        staggered &&
        (index & 1) === 0 &&
        index + 2 > strip.last &&
        band.start + band.size < strip.end - 1
      ) {
        const at = crisp(band.start + band.size);
        traceAxisLine(ctx, axis, at, lane, at, lane + laneSize);
      }
      ctx.stroke();
      ctx.fillStyle = isHovered ? RULER_HOVER_TEXT : RULER_TEXT;
      const { x, y } = axisPoint(axis, band.center, lane + laneSize / 2);
      drawFittedLabel(
        ctx,
        label(index),
        x,
        y + 0.5,
        mode.fontSize,
        isHovered,
        axis === 'col' ? Math.max(8, band.size - 2) : laneSize - 4,
      );
    } else {
      const scale = scaleMetrics(pattern, layout, view.cellSize, index, hoverIndex);
      if (isMajorRulerTick(scale.index, scale.step)) {
        ctx.strokeStyle = RULER_SCALE_TICK;
        ctx.lineWidth = 1;
        const at = crisp(band.center);
        ctx.beginPath();
        traceAxisLine(
          ctx,
          axis,
          at,
          across + thickness - SCALE_TICK_LENGTH,
          at,
          across + thickness,
        );
        ctx.stroke();
      }
      const clearance = axis === 'col' ? mode.colClearance : mode.rowClearance;
      if (
        shouldShowScaleLabel(scale.index, scale.spacing, scale.hoverIndex, clearance, scale.step)
      ) {
        ctx.font = `${isHovered ? '600 ' : ''}${mode.fontSize}px ${FONT_FAMILY}`;
        ctx.fillStyle = isHovered ? RULER_HOVER_TEXT : RULER_TEXT;
        const { x, y } = axisPoint(axis, band.center, across + (thickness - SCALE_TICK_LENGTH) / 2);
        ctx.fillText(label(index), x, y + 0.5);
      }
    }
  }

  ctx.restore();

  ctx.strokeStyle = RULER_BORDER;
  ctx.lineWidth = 1;
  ctx.beginPath();
  traceAxisLine(ctx, axis, strip.start, crisp(across), strip.end, crisp(across));
  const inner = crisp(across + thickness - 1);
  traceAxisLine(ctx, axis, strip.start, inner, strip.end, inner);
  const end = crisp(strip.end - 1);
  traceAxisLine(ctx, axis, end, across, end, across + thickness);
  ctx.stroke();
};

const drawCorner = (ctx: CanvasRenderingContext2D, rulers: RulerLayout) => {
  ctx.fillStyle = RULER_CORNER_BG;
  ctx.fillRect(rulers.rowX, rulers.colY, rulers.headerWidth, rulers.headerHeight);
  ctx.strokeStyle = RULER_BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(
    crisp(rulers.rowX),
    crisp(rulers.colY),
    rulers.headerWidth - 1,
    rulers.headerHeight - 1,
  );
};

export const drawRulers = (
  ctx: CanvasRenderingContext2D,
  view: View,
  viewportWidth: number,
  viewportHeight: number,
  rulers: RulerLayout,
  { hover, selection }: DrawRulersOptions,
): void => {
  const axes = selectionAxes(selection, rulers.grid);

  ctx.save();
  ctx.beginPath();
  ctx.rect(
    rulers.clipLeft,
    rulers.clipTop,
    Math.max(0, viewportWidth - rulers.clipLeft),
    Math.max(0, viewportHeight - rulers.clipTop),
  );
  ctx.clip();

  drawStuckShadows(ctx, rulers);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (rulers.colStrip != null) {
    const hoverCol = hover == null ? null : columnIndexFor(rulers.grid, hover);
    drawAxisHeader(ctx, view, rulers, 'col', rulers.colStrip, hoverCol, axes?.cols ?? null);
  }
  if (rulers.rowStrip != null) {
    const hoverRow = hover == null ? null : rowIndexFor(rulers.grid, hover);
    drawAxisHeader(ctx, view, rulers, 'row', rulers.rowStrip, hoverRow, axes?.rows ?? null);
  }
  drawCorner(ctx, rulers);

  ctx.restore();
};

export interface HoverMarker {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly text: string;
  readonly overlapsCell: boolean;
}

export interface HoverMarkers {
  readonly col: HoverMarker | null;
  readonly row: HoverMarker | null;
}

const rectsOverlap = (
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean => ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

export const computeHoverMarkers = (
  view: View,
  viewportWidth: number,
  viewportHeight: number,
  anchor: RulerAnchor,
  hover: Point,
  colTextWidth: number,
): HoverMarkers => {
  const colText = columnLabel(columnIndexFor(anchor.grid, hover));
  const rowText = rowLabel(rowIndexFor(anchor.grid, hover));
  const layout = layoutFor(anchor);
  const { x: centerX, y: centerY } = layout.center(view, hover);
  const corners = layout.corners(view, hover);
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  const cellLeft = Math.min(...xs);
  const cellTop = Math.min(...ys);
  const cellW = Math.max(...xs) - cellLeft;
  const cellH = Math.max(...ys) - cellTop;
  const colSpan = bandSpan(axisPattern(anchor.grid, 'col'), view.cellSize);
  const rowSpan = bandSpan(axisPattern(anchor.grid, 'row'), view.cellSize);

  const colVisible = cellLeft + cellW > anchor.clipLeft && cellLeft < viewportWidth;
  const rowVisible = cellTop + cellH > anchor.clipTop && cellTop < viewportHeight;

  const rowX = Math.max(anchor.rowX, anchor.clipLeft);
  const colY = Math.max(anchor.colY, anchor.clipTop);

  const minColX = rowX + anchor.headerWidth;
  const minRowY = colY + anchor.headerHeight;

  const minColWidth = Math.ceil(colTextWidth) + HOVER_CHIP_PADDING_X * 2;
  const colWidth = Math.max(minColWidth, Math.min(colSpan, Math.max(0, viewportWidth - minColX)));
  const rowHeight = Math.max(
    HOVER_CHIP_MIN_HEIGHT,
    Math.min(rowSpan, Math.max(0, viewportHeight - minRowY)),
  );

  // Chips sit on the inner edge of staggered headers, next to the map.
  const colChipHeight = RULER_HEIGHT;
  const colChipY = clamp(view.y - colChipHeight, colY, colY + anchor.headerHeight - colChipHeight);
  const rowChipWidth = RULER_WIDTH;
  const rowChipX = clamp(view.x - rowChipWidth, rowX, rowX + anchor.headerWidth - rowChipWidth);

  const maxColX = Math.max(anchor.clipLeft, viewportWidth - colWidth);
  const colX = clamp(centerX - colWidth / 2, Math.min(minColX, maxColX), maxColX);
  const maxRowY = Math.max(anchor.clipTop, viewportHeight - rowHeight);
  const rowY = clamp(centerY - rowHeight / 2, Math.min(minRowY, maxRowY), maxRowY);

  return {
    col: colVisible
      ? {
          x: colX,
          y: colChipY,
          width: colWidth,
          height: colChipHeight,
          text: colText,
          overlapsCell: rectsOverlap(
            colX,
            colChipY,
            colWidth,
            colChipHeight,
            cellLeft,
            cellTop,
            cellW,
            cellH,
          ),
        }
      : null,
    row: rowVisible
      ? {
          x: rowChipX,
          y: rowY,
          width: rowChipWidth,
          height: rowHeight,
          text: rowText,
          overlapsCell: rectsOverlap(
            rowChipX,
            rowY,
            rowChipWidth,
            rowHeight,
            cellLeft,
            cellTop,
            cellW,
            cellH,
          ),
        }
      : null,
  };
};

const drawChip = (
  ctx: CanvasRenderingContext2D,
  marker: HoverMarker,
  accent: 'bottom' | 'right',
) => {
  const { x, y, width, height, text, overlapsCell } = marker;
  ctx.save();
  if (overlapsCell) ctx.globalAlpha = HOVER_CHIP_OVERLAP_ALPHA;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, HOVER_CHIP_RADIUS);
  ctx.fillStyle = HOVER_CHIP_BG;
  ctx.fill();
  ctx.strokeStyle = HOVER_CHIP_BORDER;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(x, y, width, height, HOVER_CHIP_RADIUS);
  ctx.clip();
  ctx.fillStyle = RULER_HOVER_ACCENT;
  if (accent === 'bottom') {
    ctx.fillRect(x, y + height - 2, width, 2);
  } else {
    ctx.fillRect(x + width - 2, y, 2, height);
  }

  ctx.fillStyle = RULER_HOVER_TEXT;
  ctx.fillText(text, x + width / 2, y + height / 2 + 0.5);
  ctx.restore();
};

export const drawHoverMarkers = (
  ctx: CanvasRenderingContext2D,
  view: View,
  viewportWidth: number,
  viewportHeight: number,
  anchor: RulerAnchor,
  hover: Point,
): HoverMarkers => {
  const fontSize = 11;

  ctx.save();
  ctx.beginPath();
  ctx.rect(
    anchor.clipLeft,
    anchor.clipTop,
    Math.max(0, viewportWidth - anchor.clipLeft),
    Math.max(0, viewportHeight - anchor.clipTop),
  );
  ctx.clip();

  ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const col = columnIndexFor(anchor.grid, hover);
  const markers = computeHoverMarkers(
    view,
    viewportWidth,
    viewportHeight,
    anchor,
    hover,
    ctx.measureText(columnLabel(col)).width,
  );
  if (markers.col != null) drawChip(ctx, markers.col, 'bottom');
  if (markers.row != null) drawChip(ctx, markers.row, 'right');

  ctx.restore();
  return markers;
};
