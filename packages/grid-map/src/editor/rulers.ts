import { columnIndexFor, columnLabel, rowLabel } from '../coordinates';
import { type GridKind } from '../geometry';
import { type GridMap, type Point, parseCellKey } from '../model';
import { type Selection } from '../selection';
import { MIN_GRID_LINE_CELL_SIZE, type Size, layoutFor } from './layout';
import { NO_SAFE_INSETS, type SafeInsets, type View } from './state';

const SQRT3 = Math.sqrt(3);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const RULER_WIDTH = 30;
const RULER_HEIGHT = 22;
const HEX_AXES_HEIGHT = 32;
const HEX_SUBROW_HEIGHT = HEX_AXES_HEIGHT / 2;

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
const FONT_FAMILY = 'system-ui, sans-serif';
const SQUARE_SCALE_STEP = 5;
const HEX_COL_SCALE_STEP = 10;
const SCALE_TICK_LENGTH = 4;
const MIN_FIT_FONT_SIZE = 7;
const ROW_SCALE_CLEARANCE = 14;
const NARROW_COL_SCALE_CLEARANCE = 18;
const WIDE_COL_SCALE_CLEARANCE = 24;

export type ColumnHeaderLayout = 'single' | 'staggered';

const columnHeaderLayout = (map: GridMap): ColumnHeaderLayout =>
  map.grid === 'hex' && map.height > 1 ? 'staggered' : 'single';

export const rulerHeaderSize = (map: GridMap): Size => ({
  width: RULER_WIDTH,
  height: columnHeaderLayout(map) === 'staggered' ? HEX_AXES_HEIGHT : RULER_HEIGHT,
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
  readonly headerHeight: number;
  readonly clipLeft: number;
  readonly clipTop: number;
}

export interface RulerLayout extends RulerAnchor {
  readonly colStrip: AxisStrip | null;
  readonly rowStrip: AxisStrip | null;
  readonly colLayout: ColumnHeaderLayout;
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

export const rulerRight = (anchor: RulerAnchor): number => anchor.rowX + RULER_WIDTH;

export const rulerMode = (
  cellSize: number,
  maxColumnIndex: number,
  colLayout: ColumnHeaderLayout = 'single',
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

export interface ColumnScaleMetrics {
  readonly index: number;
  readonly hoverIndex: number | null;
  readonly step: number;
  readonly spacing: number;
}

export const columnScaleMetrics = (
  grid: GridKind,
  colLayout: ColumnHeaderLayout,
  cellSize: number,
  col: number,
  hoverCol: number | null,
): ColumnScaleMetrics => {
  if (grid === 'hex' && colLayout === 'single') {
    return {
      index: col / 2,
      hoverIndex: hoverCol == null ? null : hoverCol / 2,
      step: SQUARE_SCALE_STEP,
      spacing: cellSize,
    };
  }
  return {
    index: col,
    hoverIndex: hoverCol,
    step: grid === 'hex' ? HEX_COL_SCALE_STEP : SQUARE_SCALE_STEP,
    spacing: grid === 'hex' ? cellSize / 2 : cellSize,
  };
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

const hexRadius = (cellSize: number) => cellSize / SQRT3;
const hexRowPitch = (cellSize: number) => 1.5 * hexRadius(cellSize);

const maxColumnIndex = (map: GridMap): number => {
  if (map.grid === 'square') return map.width - 1;
  return map.height > 1 ? map.width * 2 - 1 : map.width * 2 - 2;
};

const colBand = (grid: GridKind, view: View, col: number): { left: number; center: number } => {
  if (grid === 'square') {
    const left = view.x + col * view.cellSize;
    return { left, center: left + view.cellSize / 2 };
  }
  const center = view.x + (col + 1) * (view.cellSize / 2);
  return { left: center - view.cellSize / 2, center };
};

const rowBand = (
  grid: GridKind,
  view: View,
  y: number,
  lastRow: number,
  mapBottom: number,
): { top: number; height: number; center: number } => {
  if (grid === 'square') {
    const top = view.y + y * view.cellSize;
    return { top, height: view.cellSize, center: top + view.cellSize / 2 };
  }
  const radius = hexRadius(view.cellSize);
  const pitch = 1.5 * radius;
  const center = view.y + radius + y * pitch;
  const top = y === 0 ? view.y : center - pitch / 2;
  const bottom = y === lastRow ? mapBottom : center + pitch / 2;
  return { top, height: bottom - top, center };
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
  headerHeight: number,
  safe: SafeInsets,
): RulerAnchor => ({
  grid,
  rowX: Math.max(bounds.left - RULER_WIDTH, Math.min(safe.left, bounds.right - RULER_WIDTH)),
  colY: Math.max(bounds.top - headerHeight, Math.min(safe.top, bounds.bottom - headerHeight)),
  headerHeight,
  clipLeft: safe.left,
  clipTop: safe.top,
});

interface ResolvedAnchor {
  readonly bounds: MapBounds;
  readonly colLayout: ColumnHeaderLayout;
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
  const colLayout = columnHeaderLayout(map);
  const headerHeight = rulerHeaderSize(map).height;
  const anchor = anchorForBounds(map.grid, bounds, headerHeight, safe);
  const colStart = Math.max(bounds.left, anchor.rowX + RULER_WIDTH);
  const colEnd = Math.min(bounds.right, viewportWidth);
  const rowStart = Math.max(bounds.top, anchor.colY + headerHeight);
  const rowEnd = Math.min(bounds.bottom, viewportHeight);
  if (colStart >= colEnd && rowStart >= rowEnd) return null;
  return { bounds, colLayout, anchor, colStart, colEnd, rowStart, rowEnd };
};

export const computeRulerAnchor = (
  map: GridMap,
  view: View,
  viewportWidth: number,
  viewportHeight: number,
  safe: SafeInsets = NO_SAFE_INSETS,
): RulerAnchor | null =>
  resolveAnchor(map, view, viewportWidth, viewportHeight, safe)?.anchor ?? null;

const computeColStrip = (
  map: GridMap,
  view: View,
  start: number,
  end: number,
  stuck: boolean,
): AxisStrip | null => {
  if (start >= end) return null;
  const maxCol = maxColumnIndex(map);
  const first =
    map.grid === 'square'
      ? Math.max(0, Math.floor((start - view.x) / view.cellSize))
      : Math.max(0, Math.floor((start - view.x) / (view.cellSize / 2)) - 1);
  const last =
    map.grid === 'square'
      ? Math.min(maxCol, Math.ceil((end - view.x) / view.cellSize) - 1)
      : Math.min(maxCol, Math.ceil((end - view.x) / (view.cellSize / 2)) - 1);
  if (first > last) return null;
  return { start, end, first, last, stuck };
};

const computeRowStrip = (
  map: GridMap,
  view: View,
  start: number,
  end: number,
  stuck: boolean,
): AxisStrip | null => {
  if (start >= end) return null;
  let first: number;
  let last: number;
  if (map.grid === 'square') {
    first = Math.max(0, Math.floor((start - view.y) / view.cellSize));
    last = Math.min(map.height - 1, Math.ceil((end - view.y) / view.cellSize) - 1);
  } else {
    const radius = hexRadius(view.cellSize);
    const pitch = 1.5 * radius;
    const origin = view.y + 0.25 * radius;
    first = clamp(Math.floor((start - origin) / pitch), 0, map.height - 1);
    last = clamp(Math.ceil((end - origin) / pitch) - 1, 0, map.height - 1);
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
  const { bounds, colLayout, anchor, colStart, colEnd, rowStart, rowEnd } = resolved;

  const colStrip = computeColStrip(
    map,
    view,
    colStart,
    colEnd,
    anchor.colY > bounds.top - anchor.headerHeight,
  );
  const rowStrip = computeRowStrip(
    map,
    view,
    rowStart,
    rowEnd,
    anchor.rowX > bounds.left - RULER_WIDTH,
  );

  if (colStrip == null && rowStrip == null) return null;

  return {
    ...anchor,
    colStrip,
    rowStrip,
    colLayout,
    mode: rulerMode(view.cellSize, maxColumnIndex(map), colLayout),
  };
};

export const isInsideRulers = (rulers: RulerLayout | null, px: number, py: number): boolean => {
  if (rulers == null) return false;
  const minX = Math.max(rulers.rowX, rulers.clipLeft);
  const minY = Math.max(rulers.colY, rulers.clipTop);
  const bottom = rulers.colY + rulers.headerHeight;
  const inCorner = px >= minX && px < rulers.rowX + RULER_WIDTH && py >= minY && py < bottom;
  const inCol =
    rulers.colStrip != null &&
    px >= rulers.colStrip.start &&
    px < rulers.colStrip.end &&
    py >= minY &&
    py < bottom;
  const inRow =
    rulers.rowStrip != null &&
    px >= minX &&
    px < rulers.rowX + RULER_WIDTH &&
    py >= rulers.rowStrip.start &&
    py < rulers.rowStrip.end;
  return inCorner || inCol || inRow;
};

interface SelectionAxes {
  readonly cols: ReadonlySet<number>;
  readonly rows: ReadonlySet<number>;
}

const selectionAxesCache = new WeakMap<Selection, Partial<Record<GridKind, SelectionAxes>>>();

const selectionAxes = (selection: Selection, grid: GridKind): SelectionAxes | null => {
  if (selection.size === 0) return null;
  let byGrid = selectionAxesCache.get(selection);
  const cached = byGrid?.[grid];
  if (cached != null) return cached;
  const cols = new Set<number>();
  const rows = new Set<number>();
  for (const key of selection) {
    const point = parseCellKey(key);
    cols.add(columnIndexFor(grid, point));
    rows.add(point.y);
  }
  const axes: SelectionAxes = { cols, rows };
  if (byGrid == null) {
    byGrid = {};
    selectionAxesCache.set(selection, byGrid);
  }
  byGrid[grid] = axes;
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
    const shadowY = rulers.colY + rulers.headerHeight;
    const gradient = ctx.createLinearGradient(0, shadowY, 0, shadowY + 4);
    gradient.addColorStop(0, RULER_STUCK_SHADOW);
    gradient.addColorStop(1, 'rgba(17, 24, 39, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(rulers.colStrip.start, shadowY, rulers.colStrip.end - rulers.colStrip.start, 4);
  }
  if (rulers.rowStrip?.stuck) {
    const shadowX = rulers.rowX + RULER_WIDTH;
    const gradient = ctx.createLinearGradient(shadowX, 0, shadowX + 4, 0);
    gradient.addColorStop(0, RULER_STUCK_SHADOW);
    gradient.addColorStop(1, 'rgba(17, 24, 39, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(shadowX, rulers.rowStrip.start, 4, rulers.rowStrip.end - rulers.rowStrip.start);
  }
};

const drawColumnHeader = (
  ctx: CanvasRenderingContext2D,
  view: View,
  rulers: RulerLayout,
  strip: AxisStrip,
  hoverCol: number | null,
  selectedCols: ReadonlySet<number> | null,
) => {
  const { colY, headerHeight, grid, colLayout, mode } = rulers;
  const stripWidth = strip.end - strip.start;
  const staggered = colLayout === 'staggered' && mode.kind === 'cells';
  ctx.save();
  ctx.beginPath();
  ctx.rect(strip.start, colY, stripWidth, headerHeight);
  ctx.clip();

  ctx.fillStyle = RULER_BG;
  ctx.fillRect(strip.start, colY, stripWidth, headerHeight);

  if (staggered) {
    ctx.strokeStyle = RULER_TICK;
    ctx.lineWidth = 1;
    const midY = crisp(colY + HEX_SUBROW_HEIGHT);
    ctx.beginPath();
    ctx.moveTo(strip.start, midY);
    ctx.lineTo(strip.end, midY);
    ctx.stroke();
  }

  const skipOdd = grid === 'hex' && colLayout === 'single';
  const compactScaleHighlight = colLayout === 'staggered' && mode.kind === 'scale';
  const highlightPitch = view.cellSize / 2;

  for (let col = strip.first; col <= strip.last; col++) {
    if (skipOdd && (col & 1) === 1) continue;
    const { left, center } = colBand(grid, view, col);
    const isHovered = col === hoverCol;
    const isSelected = selectedCols?.has(col) ?? false;
    const bandY = staggered ? colY + (col & 1) * HEX_SUBROW_HEIGHT : colY;
    const bandH = staggered ? HEX_SUBROW_HEIGHT : headerHeight;
    const highlightLeft = compactScaleHighlight ? center - highlightPitch / 2 : left;
    const highlightWidth = compactScaleHighlight ? highlightPitch : view.cellSize;

    if (isHovered || isSelected) {
      ctx.fillStyle = isHovered ? RULER_HOVER_BG : RULER_SELECTED_BG;
      ctx.fillRect(highlightLeft, bandY, highlightWidth, bandH);
    }
    if (isHovered) {
      ctx.fillStyle = RULER_HOVER_ACCENT;
      ctx.fillRect(highlightLeft, bandY + bandH - 2, highlightWidth, 2);
    }

    if (mode.kind === 'cells') {
      if (col > 0) {
        ctx.strokeStyle = RULER_TICK;
        ctx.lineWidth = 1;
        const lineX = crisp(left);
        ctx.beginPath();
        ctx.moveTo(lineX, bandY);
        ctx.lineTo(lineX, bandY + bandH);
        ctx.stroke();
      }
      if (
        staggered &&
        (col & 1) === 0 &&
        col + 2 > strip.last &&
        left + view.cellSize < strip.end - 1
      ) {
        ctx.strokeStyle = RULER_TICK;
        ctx.lineWidth = 1;
        const lineX = crisp(left + view.cellSize);
        ctx.beginPath();
        ctx.moveTo(lineX, bandY);
        ctx.lineTo(lineX, bandY + bandH);
        ctx.stroke();
      }
      ctx.fillStyle = isHovered ? RULER_HOVER_TEXT : RULER_TEXT;
      drawFittedLabel(
        ctx,
        columnLabel(col),
        center,
        bandY + bandH / 2 + 0.5,
        mode.fontSize,
        isHovered,
        Math.max(8, view.cellSize - 2),
      );
    } else {
      const scale = columnScaleMetrics(grid, colLayout, view.cellSize, col, hoverCol);
      if (isMajorRulerTick(scale.index, scale.step)) {
        ctx.strokeStyle = RULER_SCALE_TICK;
        ctx.lineWidth = 1;
        const tickX = crisp(center);
        ctx.beginPath();
        ctx.moveTo(tickX, colY + headerHeight - SCALE_TICK_LENGTH);
        ctx.lineTo(tickX, colY + headerHeight);
        ctx.stroke();
      }
      if (
        shouldShowScaleLabel(
          scale.index,
          scale.spacing,
          scale.hoverIndex,
          mode.colClearance,
          scale.step,
        )
      ) {
        ctx.font = `${isHovered ? '600 ' : ''}${mode.fontSize}px ${FONT_FAMILY}`;
        ctx.fillStyle = isHovered ? RULER_HOVER_TEXT : RULER_TEXT;
        ctx.fillText(columnLabel(col), center, colY + (headerHeight - SCALE_TICK_LENGTH) / 2 + 0.5);
      }
    }
  }

  ctx.restore();

  ctx.strokeStyle = RULER_BORDER;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(strip.start, crisp(colY));
  ctx.lineTo(strip.end, crisp(colY));
  ctx.moveTo(strip.start, crisp(colY + headerHeight - 1));
  ctx.lineTo(strip.end, crisp(colY + headerHeight - 1));
  ctx.moveTo(crisp(strip.end - 1), colY);
  ctx.lineTo(crisp(strip.end - 1), colY + headerHeight);
  ctx.stroke();
};

const drawRowHeader = (
  ctx: CanvasRenderingContext2D,
  view: View,
  rulers: RulerLayout,
  strip: AxisStrip,
  hoverY: number | null,
  selectedRows: ReadonlySet<number> | null,
) => {
  const { rowX, grid, mode } = rulers;
  const stripHeight = strip.end - strip.start;
  const rowSpacing = grid === 'hex' ? hexRowPitch(view.cellSize) : view.cellSize;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rowX, strip.start, RULER_WIDTH, stripHeight);
  ctx.clip();

  ctx.fillStyle = RULER_BG;
  ctx.fillRect(rowX, strip.start, RULER_WIDTH, stripHeight);

  for (let y = strip.first; y <= strip.last; y++) {
    const { top, height, center } = rowBand(grid, view, y, strip.last, strip.end);
    const isHovered = y === hoverY;
    const isSelected = selectedRows?.has(y) ?? false;
    if (isHovered || isSelected) {
      ctx.fillStyle = isHovered ? RULER_HOVER_BG : RULER_SELECTED_BG;
      ctx.fillRect(rowX, top, RULER_WIDTH, height);
    }
    if (isHovered) {
      ctx.fillStyle = RULER_HOVER_ACCENT;
      ctx.fillRect(rowX + RULER_WIDTH - 2, top, 2, height);
    }
    if (mode.kind === 'cells') {
      if (y > 0) {
        ctx.strokeStyle = RULER_TICK;
        ctx.lineWidth = 1;
        const lineY = crisp(top);
        ctx.beginPath();
        ctx.moveTo(rowX, lineY);
        ctx.lineTo(rowX + RULER_WIDTH, lineY);
        ctx.stroke();
      }
      ctx.fillStyle = isHovered ? RULER_HOVER_TEXT : RULER_TEXT;
      drawFittedLabel(
        ctx,
        rowLabel(y),
        rowX + RULER_WIDTH / 2,
        center + 0.5,
        mode.fontSize,
        isHovered,
        RULER_WIDTH - 4,
      );
    } else {
      if (isMajorRulerTick(y)) {
        ctx.strokeStyle = RULER_SCALE_TICK;
        ctx.lineWidth = 1;
        const tickY = crisp(center);
        ctx.beginPath();
        ctx.moveTo(rowX + RULER_WIDTH - SCALE_TICK_LENGTH, tickY);
        ctx.lineTo(rowX + RULER_WIDTH, tickY);
        ctx.stroke();
      }
      if (shouldShowScaleLabel(y, rowSpacing, hoverY, mode.rowClearance)) {
        ctx.font = `${isHovered ? '600 ' : ''}${mode.fontSize}px ${FONT_FAMILY}`;
        ctx.fillStyle = isHovered ? RULER_HOVER_TEXT : RULER_TEXT;
        ctx.fillText(rowLabel(y), rowX + (RULER_WIDTH - SCALE_TICK_LENGTH) / 2, center + 0.5);
      }
    }
  }

  ctx.restore();

  ctx.strokeStyle = RULER_BORDER;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(crisp(rowX), strip.start);
  ctx.lineTo(crisp(rowX), strip.end);
  ctx.moveTo(crisp(rowX + RULER_WIDTH - 1), strip.start);
  ctx.lineTo(crisp(rowX + RULER_WIDTH - 1), strip.end);
  ctx.moveTo(rowX, crisp(strip.end - 1));
  ctx.lineTo(rowX + RULER_WIDTH, crisp(strip.end - 1));
  ctx.stroke();
};

const drawCorner = (ctx: CanvasRenderingContext2D, rulers: RulerLayout) => {
  ctx.fillStyle = RULER_CORNER_BG;
  ctx.fillRect(rulers.rowX, rulers.colY, RULER_WIDTH, rulers.headerHeight);
  ctx.strokeStyle = RULER_BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(crisp(rulers.rowX), crisp(rulers.colY), RULER_WIDTH - 1, rulers.headerHeight - 1);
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
  const hoverCol = hover == null ? null : columnIndexFor(rulers.grid, hover);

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
    drawColumnHeader(ctx, view, rulers, rulers.colStrip, hoverCol, axes?.cols ?? null);
  }
  if (rulers.rowStrip != null) {
    drawRowHeader(ctx, view, rulers, rulers.rowStrip, hover?.y ?? null, axes?.rows ?? null);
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
  const col = columnIndexFor(anchor.grid, hover);
  const colText = columnLabel(col);
  const rowText = rowLabel(hover.y);
  const { left: cellLeft, center: centerX } = colBand(anchor.grid, view, col);
  const cellW = view.cellSize;
  const cellH = anchor.grid === 'hex' ? 2 * hexRadius(view.cellSize) : view.cellSize;
  const rowPitch = anchor.grid === 'hex' ? hexRowPitch(view.cellSize) : view.cellSize;
  const centerY =
    anchor.grid === 'hex'
      ? view.y + hexRadius(view.cellSize) + hover.y * rowPitch
      : view.y + (hover.y + 0.5) * view.cellSize;
  const cellTop = centerY - cellH / 2;

  const colVisible = cellLeft + cellW > anchor.clipLeft && cellLeft < viewportWidth;
  const rowVisible = cellTop + cellH > anchor.clipTop && cellTop < viewportHeight;

  const rowX = Math.max(anchor.rowX, anchor.clipLeft);
  const colY = Math.max(anchor.colY, anchor.clipTop);

  const minColX = rowX + RULER_WIDTH;
  const minRowY = colY + anchor.headerHeight;

  const minColWidth = Math.ceil(colTextWidth) + HOVER_CHIP_PADDING_X * 2;
  const colWidth = Math.max(minColWidth, Math.min(cellW, Math.max(0, viewportWidth - minColX)));
  const rowHeight = Math.max(
    HOVER_CHIP_MIN_HEIGHT,
    Math.min(rowPitch, Math.max(0, viewportHeight - minRowY)),
  );

  const colChipHeight = RULER_HEIGHT;
  const colChipY = clamp(view.y - colChipHeight, colY, colY + anchor.headerHeight - colChipHeight);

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
          x: rowX,
          y: rowY,
          width: RULER_WIDTH,
          height: rowHeight,
          text: rowText,
          overlapsCell: rectsOverlap(
            rowX,
            rowY,
            RULER_WIDTH,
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
