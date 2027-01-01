import { mixHexColors } from '@boluo/color';
import { type BoxGlyph, type Side, SIDE_NEIGHBORS, boxGlyph, boxShapes } from '../boxDrawing';
import { type Facing } from '../facing';
import { type HexWallGlyph, hexWallGlyph } from '../hexWall';
import {
  type Cell,
  type Color,
  DEFAULT_MASK_COLOR,
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
  type VisibleCellParts,
  cellKey,
  getVisibleCellParts,
  highestMaskIndex,
  isMaskedAbove,
  parseCellKey,
  withoutMasks,
} from '../model';
import { noteLayerFinder } from '../notes';
import { type Selection } from '../selection';
import { isSingleEmoji, splitCellText } from '../text';
import { type NoteLeader } from './marginLayout';
import {
  selectionOutlinePath,
  spriteContext,
  traceCells,
  traceEdges,
  tracePolygon,
} from './canvas';
import { type CellCursor, drawCellCursor } from './cellCursor';
import { type TextStyle, drawTextBlock, textWidthEm } from './cellText';
import { drawFloors, drawFocus, levelHeight, levelsAround, liftOf } from './layerLift';
import {
  DEFAULT_TEXT,
  MAP_BACKGROUND,
  emojiHalo,
  facingColor,
  labelTextOn,
  readableOn,
} from './halo';
import { computeFacingBands } from './facingBands';
import {
  type CellBox,
  type CellOutline,
  FONT_FAMILY,
  type Layout,
  MIN_GRID_LINE_CELL_SIZE,
  type Pixel,
  type Size,
  layoutFor,
} from './layout';
import {
  type HoverMarker,
  type HoverMarkers,
  type RulerAnchor,
  type RulerLayout,
  drawHoverMarkers,
  drawRulers,
  rulerBottom,
  rulerRight,
} from './rulers';
import { type Area, type View } from './state';
import { type TwemojiCache } from './twemoji';

const GRID_LINE = '#e5e7eb';
const BOARD_EDGE = '#b0b7c3';
const BOARD_EDGE_WIDTH = 1;
const SELECTION_FILL = 'rgba(37, 99, 235, 0.16)';
const SELECTION_STROKE = '#2563eb';
const NOTE_HIGHLIGHT_FILL = 'rgba(245, 158, 11, 0.22)';
const NOTE_HIGHLIGHT_STROKE = '#d97706';
export const BADGE_BG = 'rgba(17, 24, 39, 0.88)';
export const BADGE_BORDER = 'rgba(255, 255, 255, 0.9)';
export const BADGE_TEXT = '#ffffff';
const MIN_BADGE_CELL_SIZE = 16;

const ERASE_COLOR = '#dc2626';
const ERASE_WEIGHT = 0.5;
const eraseTint = (color: string) => mixHexColors(ERASE_COLOR, color, ERASE_WEIGHT) ?? ERASE_COLOR;
const GLYPH_WITH_OWN_COLORS = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const DIMMED_OPACITY = 0.25;
const PEER_FONT_SIZE = 11;
const PEER_LABEL_PADDING = 3;
const PEER_LABEL_RADIUS = 3;
const PEER_TAIL_SIZE = 4;
const PEER_LABEL_GAP = 2;
const PEER_OUTLINE_GAP = 3;

const inset = (corners: readonly Pixel[], center: Pixel, amount: number): Pixel[] =>
  corners.map((corner) => {
    const dx = corner.x - center.x;
    const dy = corner.y - center.y;
    const length = Math.hypot(dx, dy) || 1;
    const scale = Math.max(0, length - amount) / length;
    return { x: center.x + dx * scale, y: center.y + dy * scale };
  });

interface CellFrame {
  readonly point: Point;
  readonly parts: VisibleCellParts;
  readonly focusCell: Cell | null;
  /** What shows below the focused layer once the upper layers have floated off the cell. */
  readonly ground: VisibleCellParts | null;
  readonly gmMaskOverlay: MaskCell | null;
  readonly truncatedLayer: LayerId | null;
}

interface MaskCell {
  readonly point: Point;
  readonly layerId: LayerId;
  readonly layerIndex: number;
  readonly cell: Cell;
}

interface ColoredCell {
  readonly point: Point;
  readonly layer: LayerId;
  readonly color: string;
}

export type LayerPresentation =
  | { kind: 'normal' }
  | { kind: 'dim'; focus: LayerId }
  /**
   * Upper layers rise one level at a time, each leaving the layer it reached behind, and
   * lower layers sink likewise. `raised` counts the levels passed so far, and at 0 every
   * layer is still in place.
   */
  | { kind: 'shift'; focus: LayerId; raised: number };

interface Appearance {
  /** Up the screen, and half as far to the left. Negative for the layers below the focus. */
  offset: number;
  /** Of the backgrounds. */
  opacity: number;
  /** Text and badges may stay clearer than the backgrounds. */
  contentOpacity: number;
}

const unchanged: Appearance = {
  offset: 0,
  opacity: 1,
  contentOpacity: 1,
};

const UPPER_LAYER_OPACITY = 0.35;
// Clearer than the backgrounds, to stay legible over what lies under them.
const UPPER_LAYER_CONTENT_OPACITY = 0.6;

/** The layers set apart around the focused one. */
interface LayerShift {
  readonly focusIndex: number;
  readonly focused: Layer;
  readonly raised: number;
  /** The height of one level of the upper layers. */
  readonly upperStep: number;
  /** How far the lower layers sink for one level. */
  readonly lowerStep: number;
}

const resolveShift = (
  layers: readonly Layer[],
  cellSize: number,
  presentation: LayerPresentation,
): LayerShift | null => {
  if (presentation.kind !== 'shift' || presentation.raised <= 0) return null;
  const focusIndex = layers.findIndex((layer) => layer.id === presentation.focus);
  const focused = layers[focusIndex];
  if (focused == null) return null;
  const { upper, lower } = levelsAround(layers.length, focusIndex);
  return {
    focusIndex,
    focused,
    raised: presentation.raised,
    upperStep: levelHeight(cellSize, upper),
    lowerStep: levelHeight(cellSize, lower),
  };
};

const shiftedAppearance = (shift: LayerShift, index: number): Appearance => {
  const distance = index - shift.focusIndex;
  if (distance < 0) {
    return { ...unchanged, offset: Math.max(distance, -shift.raised) * shift.lowerStep };
  }
  return {
    ...unchanged,
    offset: Math.min(distance, shift.raised) * shift.upperStep,
    opacity: UPPER_LAYER_OPACITY,
    contentOpacity: UPPER_LAYER_CONTENT_OPACITY,
  };
};

const dimmed: Appearance = {
  ...unchanged,
  opacity: DIMMED_OPACITY,
  contentOpacity: DIMMED_OPACITY,
};

export const layerAppearances = (
  layers: readonly Layer[],
  cellSize: number,
  presentation: LayerPresentation,
): ReadonlyMap<LayerId, Appearance> => {
  const appearances = new Map<LayerId, Appearance>();
  if (presentation.kind === 'normal' || layers.length < 2) return appearances;
  const shift = resolveShift(layers, cellSize, presentation);
  const isDim = presentation.kind === 'dim' && layers.some(({ id }) => id === presentation.focus);
  if (shift == null && !isDim) return appearances;
  layers.forEach(({ id }, index) => {
    if (id === presentation.focus) return;
    appearances.set(id, shift != null ? shiftedAppearance(shift, index) : dimmed);
  });
  return appearances;
};

/** How far the layers are drawn from their cells. */
export const layerReach = (appearances: ReadonlyMap<LayerId, Appearance>): number => {
  let reach = 0;
  for (const { offset } of appearances.values()) reach = Math.max(reach, Math.abs(offset));
  return reach;
};

export const offsetToLowestLayer = (
  layers: readonly Layer[],
  cellSize: number,
  presentation: LayerPresentation,
): Pixel | null => {
  const [lowest] = layers;
  const appearance = lowest && layerAppearances(layers, cellSize, presentation).get(lowest.id);
  return appearance != null && appearance.offset < 0 ? liftOf(appearance.offset) : null;
};

const translateBy = (ctx: CanvasRenderingContext2D, offset: number) => {
  const { x, y } = liftOf(offset);
  ctx.translate(x, y);
};

const MASK_GM_ALPHA = 0.38;
const MASK_GM_CONTENT_ALPHA = 0.85;
const MASK_HATCH_SPACING = 8;

const maskHatchColor = (bg: string): string =>
  readableOn(bg) === '#ffffff' ? 'rgba(255, 255, 255, 0.24)' : 'rgba(15, 23, 42, 0.22)';

const drawHatch = (
  ctx: CanvasRenderingContext2D,
  view: View,
  width: number,
  height: number,
  path: Path2D,
  offset: number,
  alpha: number,
  spacing = 6,
  strokeStyle = 'rgba(30, 41, 59, 0.45)',
) => {
  const above = offset > 0;
  // Must not depend on the canvas size, or the lines would break between tiles.
  const phase = (above ? view.x + view.y - height : view.x - view.y) % spacing;
  ctx.save();
  translateBy(ctx, offset);
  ctx.clip(path);
  ctx.beginPath();
  // Extend both ends beyond the translated clip, including tile boundaries.
  const bleed = Math.abs(offset) + 2;
  for (
    let x = phase - Math.ceil((height + 2 * bleed) / spacing + 1) * spacing;
    x < width + 2 * bleed;
    x += spacing
  ) {
    ctx.moveTo(x - bleed, above ? height + bleed : -bleed);
    ctx.lineTo(x + height + bleed, above ? -bleed : height + bleed);
  }
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
};

export interface PendingErasure {
  readonly layer: LayerId;
  readonly cells: ReadonlySet<string>;
}

export interface LayerSheet {
  readonly layer: LayerId;
  readonly hasGround: boolean;
}

export interface ContentScene extends Size {
  readonly layout: Layout;
  readonly map: Pick<GridMap, 'grid' | 'width' | 'height'>;
  readonly view: View;
  readonly emoji: TwemojiCache;
  readonly layers: readonly Layer[];
  readonly presentation: LayerPresentation;
  readonly gmMode: boolean;
  readonly erasing?: PendingErasure | null;
  readonly sheet?: LayerSheet;
  /** Limits drawing to the cells that can reach this area. The caller clips. */
  readonly region?: Area;
  readonly minTextCellSize?: number;
}

export const drawContent = (
  ctx: CanvasRenderingContext2D,
  {
    layout,
    map,
    view,
    width,
    height,
    emoji,
    layers,
    presentation,
    gmMode,
    erasing,
    sheet,
    region,
    minTextCellSize = 0,
  }: ContentScene,
) => {
  const isErasing = (layer: LayerId, { x, y }: Point) =>
    erasing != null && erasing.layer === layer && erasing.cells.has(cellKey(x, y));
  const colorIn = (layer: LayerId, point: Point, color: string) =>
    isErasing(layer, point) ? eraseTint(color) : color;
  ctx.clearRect(0, 0, width, height);
  const appearances = layerAppearances(layers, view.cellSize, presentation);
  // Include shifted neighbors crossing the clip and the outer viewport.
  const offset = layerReach(appearances);
  const padding = offset + (region != null || offset > 0 ? view.cellSize : 0);
  const area = region ?? { x: 0, y: 0, width, height };
  const range = layout.visibleRange(
    map,
    {
      ...view,
      x: view.x - area.x + padding,
      y: view.y - area.y + padding,
    },
    area.width + padding * 2,
    area.height + padding * 2,
  );
  if (range.x0 > range.x1 || range.y0 > range.y1) return;

  const shift = resolveShift(layers, view.cellSize, presentation);
  // The cells of a mask are not content.
  const focusLayer = shift != null && shift.focused.kind !== 'mask' ? shift.focused : null;
  const appearance = (id: LayerId) => appearances.get(id) ?? unchanged;
  const isOnSheet = (id: LayerId) => sheet == null || sheet.layer === id;
  const paint = (id: LayerId, draw: () => void, alphaScale = 1) => {
    if (!isOnSheet(id)) return;
    const style = appearance(id);
    const alpha = style.contentOpacity * alphaScale;
    if (alpha === 1 && style.offset === 0) {
      draw();
      return;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    if (style.offset !== 0) translateBy(ctx, style.offset);
    draw();
    ctx.restore();
  };

  const isSquare = layout.lineBox(view, { x: range.x0, y: range.y0 }) != null;
  const showGrid = view.cellSize >= MIN_GRID_LINE_CELL_SIZE;
  const hasMaskLayer = layers.some((layer) => layer.kind === 'mask');
  const gmMaskOverlay = gmMode && hasMaskLayer;
  const layerIndexById = new Map<LayerId, number>(layers.map((layer, index) => [layer.id, index]));
  const frames: CellFrame[] = [];
  /** Every cell with something in it, the cells that only a mask covers too. */
  const occupied: Point[] = [];
  const gmMasks: MaskCell[] = [];
  const contentLayers = gmMaskOverlay ? withoutMasks(layers) : layers;
  const visibility = { stopAtMask: !gmMode, grid: map.grid };
  const noteLayerAt =
    view.cellSize < MIN_BADGE_CELL_SIZE
      ? () => null
      : noteLayerFinder(contentLayers, visibility.stopAtMask, map.grid);
  const hasGround = sheet == null || sheet.hasGround;
  const hexPath = isSquare || !hasGround ? null : new Path2D();
  const sheetLayer = sheet == null ? null : layers.find(({ id }) => id === sheet.layer);
  const isUpper = (part: { readonly layer: LayerId } | null | undefined) =>
    shift != null && part != null && layerIndexById.get(part.layer)! > shift.focusIndex;
  const lowerLayers =
    shift == null
      ? []
      : contentLayers.filter(({ id }) => layerIndexById.get(id)! < shift.focusIndex);
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const point = { x, y };
      if (hexPath != null) traceCells(hexPath, layout, view, [point]);
      if (sheetLayer != null && sheetLayer.cells[cellKey(x, y)] == null) continue;
      let maskOverlay: MaskCell | null = null;
      const layerIndex = gmMaskOverlay ? highestMaskIndex(layers, x, y) : -1;
      if (layerIndex >= 0) {
        const { id, cells } = layers[layerIndex]!;
        maskOverlay = { point, layerId: id, layerIndex, cell: cells[cellKey(x, y)]! };
        gmMasks.push(maskOverlay);
      }
      const parts = getVisibleCellParts(contentLayers, x, y, visibility);
      if (parts != null || maskOverlay != null) occupied.push(point);
      if (parts != null) {
        // Players may not see under a mask, the focused one included. The visible parts can be
        // complete before a mask is reached, so they do not tell whether there is one.
        const maskIndex = visibility.stopAtMask ? highestMaskIndex(layers, x, y) : -1;
        const focusHidden = shift != null && maskIndex > shift.focusIndex;
        const groundHidden = shift != null && maskIndex >= shift.focusIndex;
        const focusCell =
          focusLayer != null && !focusHidden ? (focusLayer.cells[cellKey(x, y)] ?? null) : null;
        const truncatedLayer = noteLayerAt(x, y);
        const floatedOff =
          isUpper(parts.bg) || isUpper(parts.text) || isUpper(parts.facing) || isUpper(parts.badge);
        const ground =
          floatedOff && lowerLayers.length > 0 && !groundHidden
            ? getVisibleCellParts(lowerLayers, x, y, visibility)
            : null;
        frames.push({
          point,
          parts,
          focusCell,
          ground,
          gmMaskOverlay: maskOverlay,
          truncatedLayer,
        });
      }
    }
  }

  // Backgrounds and grid lines first: a neighbor's grid line drawn later would cut through lines
  // that reach the cell edges.
  ctx.fillStyle = MAP_BACKGROUND;
  // The fill covers the inner half of the stroke, which leaves only the edge of the board.
  ctx.strokeStyle = BOARD_EDGE;
  ctx.lineWidth = BOARD_EDGE_WIDTH * 2;
  ctx.lineJoin = 'miter';
  if (hasGround && isSquare) {
    const board = [
      view.x + range.x0 * view.cellSize,
      view.y + range.y0 * view.cellSize,
      (range.x1 - range.x0 + 1) * view.cellSize,
      (range.y1 - range.y0 + 1) * view.cellSize,
    ] as const;
    ctx.strokeRect(...board);
    ctx.fillRect(...board);
  } else if (hexPath != null) {
    ctx.stroke(hexPath);
    ctx.fill(hexPath);
  }

  const traceRowOrderedCells = (
    path: CanvasRenderingContext2D | Path2D,
    points: readonly Point[],
  ) => {
    if (!isSquare) {
      traceCells(path, layout, view, points);
      return;
    }
    const size = view.cellSize;
    let start = 0;
    while (start < points.length) {
      const { x, y } = points[start]!;
      let end = start + 1;
      while (points[end]?.y === y && points[end]?.x === x + end - start) end++;
      path.rect(view.x + x * size, view.y + y * size, (end - start) * size, size);
      start = end;
    }
  };

  const fillBatch = (cells: readonly ColoredCell[], alphaScale: number) => {
    const groups = new Map<string, { color: string; style: Appearance; points: Point[] }>();
    for (const { point, layer, color: base } of cells) {
      if (!isOnSheet(layer)) continue;
      const color = colorIn(layer, point, base);
      const style = appearance(layer);
      const key = `${color}\0${style.opacity}`;
      let group = groups.get(key);
      if (group == null) {
        group = { color, style, points: [] };
        groups.set(key, group);
      }
      group.points.push(point);
    }
    for (const { color, style, points } of groups.values()) {
      const { offset, opacity } = style;
      if (offset !== 0) {
        ctx.save();
        translateBy(ctx, offset);
      }
      ctx.beginPath();
      traceRowOrderedCells(ctx, points);
      ctx.fillStyle = color;
      ctx.globalAlpha = opacity * alphaScale;
      ctx.fill();
      if (offset !== 0) ctx.restore();
    }
    ctx.globalAlpha = 1;
  };

  // Different offsets can overlap. Keep the original drawing order across
  // changes in depth, including maps with multiple mask layers.
  const fillCells = (cells: readonly ColoredCell[], alphaScale = 1) => {
    const offsetOf = ({ layer }: ColoredCell) => appearance(layer).offset;
    let start = 0;
    cells.forEach((cell, i) => {
      const next = cells[i + 1];
      if (next != null && offsetOf(next) === offsetOf(cell)) return;
      fillBatch(cells.slice(start, i + 1), alphaScale);
      start = i + 1;
    });
  };

  const hatchCells = (cells: readonly ColoredCell[], alpha: number) => {
    const strokes = new Map<string, string>();
    const groups = new Map<
      string,
      { stroke: string; offset: number; opacity: number; points: Point[] }
    >();
    for (const { point, layer, color: base } of cells) {
      if (!isOnSheet(layer)) continue;
      const color = colorIn(layer, point, base);
      let stroke = strokes.get(color);
      if (stroke == null) {
        stroke = maskHatchColor(color);
        strokes.set(color, stroke);
      }
      const { offset, opacity } = appearance(layer);
      const key = `${stroke}\0${offset}\0${opacity}`;
      let group = groups.get(key);
      if (group == null) {
        group = { stroke, offset, opacity, points: [] };
        groups.set(key, group);
      }
      group.points.push(point);
    }
    for (const { stroke, offset, opacity, points } of groups.values()) {
      const path = new Path2D();
      traceRowOrderedCells(path, points);
      drawHatch(
        ctx,
        view,
        width,
        height,
        path,
        offset,
        alpha * opacity,
        MASK_HATCH_SPACING,
        stroke,
      );
    }
  };

  const isAboveMask = ({ gmMaskOverlay }: CellFrame, id: LayerId) =>
    gmMaskOverlay != null && layerIndexById.get(id)! > gmMaskOverlay.layerIndex;

  const drawBackgrounds = (aboveMask: boolean): Point[] => {
    const cells: ColoredCell[] = [];
    const points: Point[] = [];
    for (const frame of frames) {
      const {
        point,
        parts: { bg },
        focusCell,
        ground,
      } = frame;
      let drawn = false;
      if (ground?.bg != null && isUpper(bg) && isAboveMask(frame, ground.bg.layer) === aboveMask) {
        cells.push({ point, layer: ground.bg.layer, color: ground.bg.value });
        drawn = true;
      }
      if (
        focusLayer != null &&
        focusCell?.bg != null &&
        bg?.layer !== focusLayer.id &&
        isAboveMask(frame, focusLayer.id) === aboveMask
      ) {
        cells.push({ point, layer: focusLayer.id, color: focusCell.bg });
        drawn = true;
      }
      if (bg != null && isAboveMask(frame, bg.layer) === aboveMask) {
        cells.push({ point, layer: bg.layer, color: bg.value });
        drawn = true;
      }
      if (aboveMask && drawn) points.push(point);
    }
    fillCells(cells);
    return points;
  };

  const drawCellGrid = (points: readonly Point[]) => {
    if (!showGrid || points.length === 0) return;
    ctx.lineWidth = 1;
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = GRID_LINE;
    ctx.beginPath();
    if (isSquare) {
      const size = view.cellSize;
      for (const { x, y } of points) ctx.rect(view.x + x * size, view.y + y * size, size, size);
    } else {
      traceCells(ctx, layout, view, points);
    }
    ctx.stroke();
  };

  const drawSheetBackgrounds = ({ layer: id }: LayerSheet): Point[] => {
    const layer = contentLayers.find((candidate) => candidate.id === id);
    if (layer == null) return [];
    const cells = frames.flatMap(({ point }): ColoredCell[] => {
      const { x, y } = point;
      const bg = getVisibleCellParts([layer], x, y, visibility)?.bg;
      if (bg == null || isMaskedAbove(layers, id, x, y, gmMode)) return [];
      return [{ point, layer: id, color: bg.value }];
    });
    fillCells(cells);
    return cells.map(({ point }) => point);
  };

  const backgroundPoints = sheet == null ? drawBackgrounds(false) : drawSheetBackgrounds(sheet);

  if (!hasGround) {
    drawCellGrid(backgroundPoints);
  } else if (showGrid) {
    ctx.lineWidth = 1;
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = GRID_LINE;
    if (isSquare) {
      const xStart = view.x + range.x0 * view.cellSize;
      const xEnd = view.x + (range.x1 + 1) * view.cellSize;
      const yStart = view.y + range.y0 * view.cellSize;
      const yEnd = view.y + (range.y1 + 1) * view.cellSize;
      ctx.beginPath();
      for (let x = range.x0; x <= range.x1 + 1; x++) {
        const px = view.x + x * view.cellSize;
        ctx.moveTo(px, yStart);
        ctx.lineTo(px, yEnd);
      }
      for (let y = range.y0; y <= range.y1 + 1; y++) {
        const py = view.y + y * view.cellSize;
        ctx.moveTo(xStart, py);
        ctx.lineTo(xEnd, py);
      }
      ctx.stroke();
    } else if (hexPath != null) {
      ctx.stroke(hexPath);
    }
  }

  // Player-view opaque mask diagonal hatch (drawn before text/badges so mask labels stay legible).
  if (!gmMode && hasMaskLayer) {
    const masked: ColoredCell[] = [];
    for (const { point, parts } of frames) {
      if (parts.mask != null && parts.bg?.layer === parts.mask) {
        masked.push({ point, layer: parts.mask, color: parts.bg.value });
      }
    }
    hatchCells(masked, 1);
  }

  const textArea = layout.textArea(view.cellSize);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const drawTextPart = (
    layerId: LayerId,
    text: string,
    style: TextStyle,
    point: Point,
    alphaScale = 1,
    joinLayers: readonly Layer[] = contentLayers,
  ) => {
    const center = layout.center(view, point);
    const box = layout.lineBox(view, point);
    const erased = isErasing(layerId, point);
    const fg = erased ? ERASE_COLOR : style.fg;
    paint(
      layerId,
      () => {
        const glyph = box == null ? null : boxGlyph(text);
        if (glyph != null && box != null) {
          const singleJoins = singleLineJoins(glyph, joinLayers, layerId, point, !gmMode);
          drawBoxGlyph(ctx, glyph, box, fg ?? DEFAULT_TEXT, singleJoins);
          return;
        }
        if (box == null) {
          const hexGlyph = hexWallGlyph(map.grid, text);
          if (hexGlyph != null) {
            drawHexWall(
              ctx,
              hexGlyph,
              center,
              layout.corners(view, point),
              view.cellSize,
              fg ?? DEFAULT_TEXT,
            );
            return;
          }
        }
        if (view.cellSize < minTextCellSize) return;
        drawCellText(ctx, text, map.grid, { ...style, fg }, center, textArea, emoji, erased);
      },
      alphaScale,
    );
  };
  const drawFacingPart = (
    layerId: LayerId,
    facing: Facing,
    fg: Color | null,
    bg: Color | null,
    point: Point,
    alphaScale = 1,
  ) => {
    if (view.cellSize < MIN_BADGE_CELL_SIZE) return;
    const center = layout.center(view, point);
    const corners = layout.corners(view, point);
    paint(
      layerId,
      () => {
        const color = isErasing(layerId, point) ? ERASE_COLOR : fg;
        drawCellFacing(ctx, map.grid, facing, color, bg, corners, center, view.cellSize);
      },
      alphaScale,
    );
  };
  const drawBadgePart = (layerId: LayerId, badge: string, point: Point, alphaScale = 1) => {
    paint(
      layerId,
      () => {
        drawCellBadge(
          ctx,
          badge,
          layout.badgeAnchor(view, point),
          view.cellSize,
          layout.maxBadgeWidth(view.cellSize),
          emoji,
          isErasing(layerId, point),
        );
      },
      alphaScale,
    );
  };
  const drawTruncatedMarkPart = (
    layerId: LayerId,
    background: string | null,
    point: Point,
    alphaScale = 1,
  ) => {
    if (view.cellSize < MIN_BADGE_CELL_SIZE) return;
    paint(
      layerId,
      () => {
        drawTruncatedMark(ctx, layout, view, map.grid, point, background, isSquare);
      },
      alphaScale,
    );
  };

  const drawContents = (aboveMask: boolean) => {
    for (const frame of frames) {
      const { point, parts, focusCell, ground, truncatedLayer } = frame;
      const { text, facing, badge, bg } = parts;
      // A background above the mask would cover content below it, so all content moves above.
      const overMask =
        (bg != null && isAboveMask(frame, bg.layer)) ||
        (focusLayer != null && focusCell?.bg != null && isAboveMask(frame, focusLayer.id));
      const hasBadge = badge != null;
      const inPass = (id: LayerId) => (overMask || isAboveMask(frame, id)) === aboveMask;
      const opacity = bg == null ? 1 : appearance(bg.layer).opacity;
      const background =
        bg != null && opacity < 1
          ? mixHexColors(bg.value, MAP_BACKGROUND, opacity)
          : (bg?.value ?? null);
      // What is under a background that floats away is what the content left in the cell is on.
      const floated = shift != null && isUpper(bg);
      const resting = floated ? (ground?.bg?.value ?? null) : background;
      const focusParsed =
        focusCell != null && focusCell.text !== '' ? splitCellText(focusCell.text, map.grid) : null;
      const focusHasInline = focusParsed != null && focusParsed.inline !== '';
      const groundFacing = ground?.facing;
      if (
        groundFacing != null &&
        (isUpper(facing) || (facing == null && isUpper(text))) &&
        focusParsed?.facing == null &&
        !focusHasInline &&
        inPass(groundFacing.layer)
      ) {
        drawFacingPart(
          groundFacing.layer,
          groundFacing.value.facing,
          groundFacing.value.fg,
          ground?.bg?.value ?? null,
          point,
        );
      }
      const groundBadge = ground?.badge;
      // Text of an upper layer hides the badges below it, with no badge of its own to float off.
      const showsGroundBadge =
        groundBadge != null &&
        (isUpper(badge) || (badge == null && isUpper(text))) &&
        (focusCell == null || focusCell.badge === '') &&
        !focusHasInline &&
        inPass(groundBadge.layer);
      const groundText = ground?.text;
      if (groundText != null && isUpper(text) && !focusHasInline && inPass(groundText.layer)) {
        drawTextPart(
          groundText.layer,
          groundText.value.text,
          { fg: groundText.value.fg, bg: ground?.bg?.value ?? null, hasBadge: showsGroundBadge },
          point,
        );
      }
      if (showsGroundBadge) drawBadgePart(groundBadge.layer, groundBadge.value, point);
      if (focusLayer != null && focusCell != null && inPass(focusLayer.id)) {
        const { id } = focusLayer;
        if (focusParsed?.facing != null && facing?.layer !== id) {
          drawFacingPart(id, focusParsed.facing, focusCell.fg, focusCell.bg ?? resting, point);
        }
        if (focusParsed != null && focusParsed.inline !== '' && text?.layer !== id) {
          drawTextPart(
            id,
            focusCell.text,
            { fg: focusCell.fg, bg: focusCell.bg ?? resting, hasBadge },
            point,
          );
        }
        if (focusCell.badge !== '' && badge?.layer !== id) {
          drawBadgePart(id, focusCell.badge, point);
        }
      }
      if (facing != null && inPass(facing.layer)) {
        drawFacingPart(
          facing.layer,
          facing.value.facing,
          facing.value.fg,
          isUpper(facing) ? background : (focusCell?.bg ?? resting),
          point,
        );
      }
      if (text != null && inPass(text.layer)) {
        drawTextPart(
          text.layer,
          text.value.text,
          {
            fg: text.value.fg,
            bg: isUpper(text) ? background : (focusCell?.bg ?? resting),
            hasBadge,
          },
          point,
        );
      }
      if (badge != null && inPass(badge.layer)) drawBadgePart(badge.layer, badge.value, point);
      if (truncatedLayer != null && inPass(truncatedLayer)) {
        drawTruncatedMarkPart(truncatedLayer, background, point);
      }
    }
  };

  if (shift != null) {
    const { focused, focusIndex, raised, upperStep, lowerStep } = shift;
    const scene = { layout, view, grid: map.grid, gmMode };
    drawFloors(ctx, scene, layers.slice(focusIndex + 1), raised, upperStep, occupied);
    const inFocus = ({ x, y }: Point) =>
      focused.cells[cellKey(x, y)] != null && !isMaskedAbove(layers, focused.id, x, y, gmMode);
    drawFocus(ctx, scene, layers.slice(0, focusIndex), raised, lowerStep, occupied, inFocus);
  }
  drawContents(false);

  if (gmMasks.length > 0) {
    const masked = gmMasks.map(({ point, layerId, cell }): ColoredCell => ({
      point,
      layer: layerId,
      color: cell.bg ?? DEFAULT_MASK_COLOR,
    }));
    fillCells(masked, MASK_GM_ALPHA);
    hatchCells(masked, 0.75);
    for (const { point, layerId, cell } of gmMasks) {
      const bg = cell.bg ?? DEFAULT_MASK_COLOR;
      const parsed = cell.text !== '' ? splitCellText(cell.text, map.grid) : null;
      if (parsed?.facing != null) {
        drawFacingPart(layerId, parsed.facing, cell.fg, bg, point, MASK_GM_CONTENT_ALPHA);
      }
      if (parsed != null && parsed.inline !== '') {
        drawTextPart(
          layerId,
          cell.text,
          { fg: cell.fg, bg, hasBadge: cell.badge !== '' },
          point,
          MASK_GM_CONTENT_ALPHA,
          layers,
        );
      }
      if (cell.badge !== '') {
        drawBadgePart(layerId, cell.badge, point, MASK_GM_CONTENT_ALPHA);
      }
      if (parsed?.truncated) {
        drawTruncatedMarkPart(layerId, bg, point, MASK_GM_CONTENT_ALPHA);
      }
    }
    if (sheet == null) drawCellGrid(drawBackgrounds(true));
    drawContents(true);
  }
};

export const singleLineJoins = (
  glyph: BoxGlyph,
  layers: readonly Layer[],
  layer: LayerId,
  point: Point,
  stopAtMask = false,
): readonly Side[] => {
  if (glyph.kind !== 'arms' || glyph.weight !== 'double') return [];
  return glyph.arms.filter((side) => {
    const { opposite, x, y } = SIDE_NEIGHBORS[side];
    const text = getVisibleCellParts(layers, point.x + x, point.y + y, {
      stopAtMask,
      grid: 'square',
    })?.text;
    if (text?.layer !== layer) return false;
    const neighbor = boxGlyph(text.value.text);
    return (
      neighbor != null &&
      neighbor.kind !== 'diagonal' &&
      !(neighbor.kind === 'arms' && neighbor.weight === 'double') &&
      neighbor.arms.includes(opposite)
    );
  });
};

const drawHexWall = (
  ctx: CanvasRenderingContext2D,
  glyph: HexWallGlyph,
  center: Pixel,
  corners: readonly Pixel[],
  cellSize: number,
  color: string,
) => {
  const lightWidth = Math.max(1.5, Math.round(cellSize * 0.08));
  const heavyWidth = Math.max(3, Math.round(cellSize * 0.18));
  const arms = glyph.edges
    .map((edge) => {
      const a = corners[edge]!;
      const b = corners[(edge + 1) % 6]!;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dx = mid.x - center.x;
      const dy = mid.y - center.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      return { edge, mid, ux, uy, nx: -uy, ny: ux, angle: Math.atan2(uy, ux) };
    })
    .sort((a, b) => a.angle - b.angle);
  if (arms.length === 0) return;

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  if (glyph.style === 'double') {
    const gap = Math.max(2, Math.round(cellSize * 0.14));
    const offset = (gap + lightWidth) / 2;
    ctx.lineWidth = lightWidth;
    ctx.beginPath();
    if (arms.length === 1) {
      const arm = arms[0]!;
      for (const sign of [-1, 1] as const) {
        const ox = sign * offset * arm.nx;
        const oy = sign * offset * arm.ny;
        ctx.moveTo(center.x + ox, center.y + oy);
        ctx.lineTo(arm.mid.x + ox, arm.mid.y + oy);
      }
    } else {
      for (let i = 0; i < arms.length; i++) {
        const a = arms[i]!;
        const b = arms[(i + 1) % arms.length]!;
        const p1x = center.x + offset * a.nx;
        const p1y = center.y + offset * a.ny;
        const p2x = center.x - offset * b.nx;
        const p2y = center.y - offset * b.ny;
        const cross = a.ux * b.uy - a.uy * b.ux;
        let jx = p1x;
        let jy = p1y;
        if (Math.abs(cross) > 1e-6) {
          const t = ((p2x - p1x) * b.uy - (p2y - p1y) * b.ux) / cross;
          jx = p1x + t * a.ux;
          jy = p1y + t * a.uy;
        }
        ctx.moveTo(a.mid.x + offset * a.nx, a.mid.y + offset * a.ny);
        ctx.lineTo(jx, jy);
        ctx.lineTo(b.mid.x - offset * b.nx, b.mid.y - offset * b.ny);
      }
    }
    ctx.stroke();
    return;
  }

  if (glyph.style === 'rounded' && arms.length === 2 && (arms[0]!.edge + 3) % 6 !== arms[1]!.edge) {
    ctx.lineWidth = lightWidth;
    ctx.beginPath();
    ctx.moveTo(arms[0]!.mid.x, arms[0]!.mid.y);
    ctx.quadraticCurveTo(center.x, center.y, arms[1]!.mid.x, arms[1]!.mid.y);
    ctx.stroke();
    return;
  }

  const width = glyph.style === 'heavy' ? heavyWidth : lightWidth;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const arm of arms) {
    ctx.moveTo(center.x, center.y);
    ctx.lineTo(arm.mid.x, arm.mid.y);
  }
  ctx.stroke();
  if (arms.length > 1) {
    ctx.beginPath();
    ctx.arc(center.x, center.y, width / 2, 0, Math.PI * 2);
    ctx.fill();
  }
};

const drawBoxGlyph = (
  ctx: CanvasRenderingContext2D,
  glyph: BoxGlyph,
  { left, top, size }: CellBox,
  color: string,
  singleJoins: readonly Side[],
) => {
  const { fill, cut, arc, segments, lineWidth } = boxShapes(glyph, size, singleJoins);
  const needsClip = cut.length > 0 || arc != null || segments.length > 0;
  ctx.save();
  ctx.translate(left, top);
  if (needsClip) {
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
    if (cut.length > 0) {
      for (const rect of cut) ctx.rect(rect.x, rect.y, rect.width, rect.height);
      ctx.clip('evenodd');
    } else {
      ctx.clip();
    }
  }
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.beginPath();
  for (const rect of fill) ctx.rect(rect.x, rect.y, rect.width, rect.height);
  ctx.fill();
  ctx.lineWidth = lineWidth;
  if (arc != null) {
    ctx.beginPath();
    ctx.arc(arc.cx, arc.cy, arc.r, 0, 2 * Math.PI);
    ctx.stroke();
  }
  if (segments.length > 0) {
    ctx.beginPath();
    for (const { x1, y1, x2, y2 } of segments) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }
  ctx.restore();
};

const OUTLINE_STEPS = 16;
const SILHOUETTE_SIZE = 128;
const OUTLINE_RADIUS = SILHOUETTE_SIZE * 0.06;
const OUTLINE_PAD = Math.ceil(OUTLINE_RADIUS) + 2;
const OUTLINED_SIZE = SILHOUETTE_SIZE + OUTLINE_PAD * 2;
const outlinedEmojis = new WeakMap<CanvasImageSource, Map<string, HTMLCanvasElement>>();

const outlinedEmoji = (image: CanvasImageSource, color: string): HTMLCanvasElement => {
  let byColor = outlinedEmojis.get(image);
  if (byColor == null) {
    byColor = new Map();
    outlinedEmojis.set(image, byColor);
  }
  const cached = byColor.get(color);
  if (cached != null) return cached;

  const mask = document.createElement('canvas');
  mask.width = SILHOUETTE_SIZE;
  mask.height = SILHOUETTE_SIZE;
  const maskCtx = spriteContext(mask);
  if (maskCtx != null) {
    maskCtx.drawImage(image, 0, 0, SILHOUETTE_SIZE, SILHOUETTE_SIZE);
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.fillStyle = color;
    maskCtx.fillRect(0, 0, SILHOUETTE_SIZE, SILHOUETTE_SIZE);
  }

  const canvas = document.createElement('canvas');
  canvas.width = OUTLINED_SIZE;
  canvas.height = OUTLINED_SIZE;
  const ctx = spriteContext(canvas);
  if (ctx != null) {
    for (let i = 0; i < OUTLINE_STEPS; i++) {
      const angle = (2 * Math.PI * i) / OUTLINE_STEPS;
      const dx = OUTLINE_RADIUS * Math.cos(angle);
      const dy = OUTLINE_RADIUS * Math.sin(angle);
      ctx.drawImage(mask, OUTLINE_PAD + dx, OUTLINE_PAD + dy, SILHOUETTE_SIZE, SILHOUETTE_SIZE);
    }
    ctx.drawImage(image, OUTLINE_PAD, OUTLINE_PAD, SILHOUETTE_SIZE, SILHOUETTE_SIZE);
  }
  byColor.set(color, canvas);
  return canvas;
};

const tintedEmojis = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

const erasedEmoji = (sprite: HTMLCanvasElement): HTMLCanvasElement => {
  const cached = tintedEmojis.get(sprite);
  if (cached != null) return cached;
  const canvas = document.createElement('canvas');
  const { width, height } = sprite;
  canvas.width = width;
  canvas.height = height;
  const ctx = spriteContext(canvas);
  if (ctx != null) {
    ctx.drawImage(sprite, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = ERASE_WEIGHT;
    ctx.fillStyle = ERASE_COLOR;
    ctx.fillRect(0, 0, width, height);
  }
  tintedEmojis.set(sprite, canvas);
  return canvas;
};

const drawTruncatedMark = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  grid: GridMap['grid'],
  point: Point,
  bg: string | null,
  isSquare: boolean,
) => {
  const effectiveBg = bg ?? MAP_BACKGROUND;
  ctx.fillStyle =
    readableOn(effectiveBg) === '#ffffff' ? 'rgba(255, 255, 255, 0.75)' : 'rgba(15, 23, 42, 0.45)';
  if (isSquare) {
    const size = view.cellSize;
    const insetPx = 1;
    const leg = Math.max(4, Math.min(8, size * 0.2));
    const right = view.x + (point.x + 1) * size - insetPx;
    const top = view.y + point.y * size + insetPx;
    ctx.beginPath();
    ctx.moveTo(right - leg, top);
    ctx.lineTo(right, top);
    ctx.lineTo(right, top + leg);
    ctx.closePath();
    ctx.fill();
    return;
  }
  const center = layout.center(view, point);
  // As far right as the cell allows, to stay clear of two-line text.
  const dx = view.cellSize * (grid === 'flat-hex' ? 0.41 : 0.39);
  const dy = -view.cellSize * (grid === 'flat-hex' ? 0.12 : 0.22);
  const radius = Math.max(2, Math.min(3.5, view.cellSize * 0.085));
  ctx.beginPath();
  ctx.arc(center.x + dx, center.y + dy, radius, 0, Math.PI * 2);
  ctx.fill();
};

const drawCellFacing = (
  ctx: CanvasRenderingContext2D,
  grid: GridMap['grid'],
  facing: Facing,
  fg: Color | null,
  bg: Color | null,
  corners: readonly Pixel[],
  center: Pixel,
  cellSize: number,
) => {
  const bands = computeFacingBands(grid, facing, corners, center, cellSize);
  if (bands == null) return;
  const color = facingColor(fg, bg);
  const baseAlpha = ctx.globalAlpha;

  ctx.save();
  ctx.beginPath();
  tracePolygon(ctx, inset(corners, center, 0.5));
  ctx.clip();
  ctx.strokeStyle = color;

  for (const stroke of [bands.edge, ...bands.bands]) {
    ctx.globalAlpha = baseAlpha * stroke.alpha;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = stroke.cap;
    ctx.lineJoin = stroke.join;
    ctx.beginPath();
    traceEdges(ctx, stroke.points);
    ctx.stroke();
  }
  ctx.restore();
};

const drawCellText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  grid: GridMap['grid'],
  style: TextStyle,
  center: Pixel,
  area: Size,
  emoji: TwemojiCache,
  erased = false,
) => {
  const display = splitCellText(text, grid).inline;
  if (display === '') return;
  if (isSingleEmoji(display)) {
    const image = emoji.get(display);
    if (image != null) {
      const size = area.height;
      const left = center.x - size / 2;
      const top = center.y - size / 2;
      const halo = emojiHalo(style.bg);
      if (halo != null) {
        const pad = (size * OUTLINE_PAD) / SILHOUETTE_SIZE;
        const sprite = outlinedEmoji(image, halo);
        ctx.drawImage(
          erased ? erasedEmoji(sprite) : sprite,
          left - pad,
          top - pad,
          size + pad * 2,
          size + pad * 2,
        );
      } else {
        ctx.drawImage(erased ? erasedEmoji(image) : image, left, top, size, size);
      }
      return;
    }
  }
  if (erased && GLYPH_WITH_OWN_COLORS.test(display)) {
    ctx.save();
    ctx.shadowColor = ERASE_COLOR;
    ctx.shadowBlur = area.height * 0.2;
    drawTextBlock(ctx, display, center, area, style);
    ctx.restore();
    return;
  }
  drawTextBlock(ctx, display, center, area, style);
};

export const drawNoteSwatch = (
  ctx: CanvasRenderingContext2D,
  grid: GridMap['grid'],
  cell: Cell,
  x: number,
  y: number,
  size: number,
  emoji: TwemojiCache,
) => {
  ctx.save();
  const center = { x: x + size / 2, y: y + size / 2 };
  ctx.fillStyle = cell.bg ?? MAP_BACKGROUND;
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 1;
  let corners: readonly Pixel[];
  if (grid === 'square') {
    corners = [
      { x, y },
      { x: x + size, y },
      { x: x + size, y: y + size },
      { x, y: y + size },
    ];
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 4);
    ctx.fill();
    ctx.stroke();
  } else {
    const radius = size / 2;
    const angleOffset = grid === 'flat-hex' ? 0 : -30;
    corners = Array.from({ length: 6 }, (_, i) => {
      const angle = (Math.PI / 180) * (60 * i + angleOffset);
      return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
    });
    ctx.beginPath();
    tracePolygon(ctx, corners);
    ctx.fill();
    ctx.stroke();
  }
  const parsed = cell.text !== '' ? splitCellText(cell.text, grid) : null;
  if (parsed?.facing != null) {
    ctx.save();
    if (grid === 'square') {
      ctx.beginPath();
      ctx.roundRect(x + 0.5, y + 0.5, size - 1, size - 1, 3.5);
      ctx.clip();
    }
    drawCellFacing(ctx, grid, parsed.facing, cell.fg, cell.bg, corners, center, size);
    ctx.restore();
  }
  if (parsed != null && parsed.inline !== '') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawCellText(
      ctx,
      cell.text,
      grid,
      { fg: cell.fg, bg: cell.bg, hasBadge: cell.badge !== '' },
      center,
      layoutFor({ grid }).textArea(size),
      emoji,
    );
  }
  if (cell.badge !== '') {
    const insetPx = Math.max(1.5, size * 0.05);
    drawCellBadge(
      ctx,
      cell.badge,
      { x: x + size - insetPx, y: y + size - insetPx },
      size,
      size * 0.72,
      emoji,
    );
  }
  ctx.restore();
};

const tracePill = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

const drawCellBadge = (
  ctx: CanvasRenderingContext2D,
  badge: string,
  anchor: Pixel,
  cellSize: number,
  maxWidth: number,
  emoji: TwemojiCache,
  erased = false,
) => {
  if (cellSize < MIN_BADGE_CELL_SIZE) return;
  const background = erased ? ERASE_COLOR : BADGE_BG;
  let fontSize = Math.max(8, Math.round(cellSize * 0.28));
  const padX = Math.max(2.5, fontSize * 0.32);
  const padY = Math.max(1, fontSize * 0.14);
  const image = isSingleEmoji(badge) ? emoji.get(badge) : null;
  if (image != null) {
    const diameter = Math.round(fontSize + padY * 2);
    const left = anchor.x - diameter;
    const top = anchor.y - diameter;
    tracePill(ctx, left, top, diameter, diameter, diameter / 2);
    ctx.fillStyle = BADGE_TEXT;
    ctx.fill();
    ctx.strokeStyle = background;
    ctx.lineWidth = 1;
    ctx.stroke();
    const size = diameter * 0.72;
    ctx.drawImage(
      erased ? erasedEmoji(image) : image,
      left + (diameter - size) / 2,
      top + (diameter - size) / 2,
      size,
      size,
    );
    return;
  }
  const widthEm = textWidthEm(badge, 600);
  const maxTextWidth = Math.max(4, maxWidth - padX * 2);
  if (widthEm * fontSize > maxTextWidth) fontSize = Math.max(6, maxTextWidth / widthEm);
  const height = Math.round(fontSize + padY * 2);
  const width = Math.max(height, Math.round(widthEm * fontSize + padX * 2));
  const left = anchor.x - width;
  const top = anchor.y - height;
  tracePill(ctx, left, top, width, height, height / 2);
  ctx.fillStyle = background;
  ctx.fill();
  ctx.strokeStyle = BADGE_BORDER;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = BADGE_TEXT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, left + width / 2, top + height / 2 + fontSize * 0.04);
};

export interface PeerCursor {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly color: string;
  readonly label: string;
}

export type OverlayRulers =
  | { readonly kind: 'axes'; readonly layout: RulerLayout; readonly hover: Point | null }
  | { readonly kind: 'hover'; readonly anchor: RulerAnchor; readonly hover: Point };

export interface PickPop {
  readonly point: Point;
  readonly cell: Cell;
  readonly startedAt: number;
  readonly reducedMotion: boolean;
}

export interface PickPopPose {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly rotation: number;
  readonly opacity: number;
  readonly ringOpacity: number;
}

export const PICK_POP_DURATION_MS = 540;
const PICK_POP_IN_END = 0.22;
const PICK_POP_RING_END = 0.4;
const PICK_POP_FADE_START = 0.48;
const PICK_POP_MAX_ROTATION = (-7 * Math.PI) / 180;
const PICK_POP_MIN_CELL_SIZE = 40;
const PICK_POP_MAX_CELL_SIZE = 56;

const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

export const pickPopPose = (elapsedMs: number, reducedMotion = false): PickPopPose | null => {
  if (elapsedMs < 0 || elapsedMs >= PICK_POP_DURATION_MS) return null;
  const t = elapsedMs / PICK_POP_DURATION_MS;
  const ringOpacity = t < PICK_POP_RING_END ? (1 - t / PICK_POP_RING_END) ** 2 : 0;
  if (reducedMotion) {
    const opacity =
      t < PICK_POP_FADE_START ? 1 : 1 - (t - PICK_POP_FADE_START) / (1 - PICK_POP_FADE_START);
    return { scale: 1, offsetX: 0, offsetY: 0, rotation: 0, opacity, ringOpacity };
  }
  const inv = 1 - t;
  const offsetX = t === 0 ? 0 : -(t ** 1.65);
  const offsetY = inv * inv * 0.65 + 2 * inv * t * 2.05 + t * t * 0.85;
  const rotation = t === 0 ? 0 : t ** 1.4 * PICK_POP_MAX_ROTATION;
  const fadeU = t < PICK_POP_FADE_START ? 0 : (t - PICK_POP_FADE_START) / (1 - PICK_POP_FADE_START);
  const scale =
    t < PICK_POP_IN_END ? 0.6 + 0.4 * easeOutBack(t / PICK_POP_IN_END) : 1 - 0.28 * fadeU * fadeU;
  const opacity = t < 0.12 ? t / 0.12 : 1 - fadeU ** 1.7;
  return { scale, offsetX, offsetY, rotation, opacity, ringOpacity };
};

export interface Overlay {
  readonly selection: Selection;
  readonly highlightSelection: boolean;
  readonly highlightCells?: readonly Point[];
  readonly noteLeaders?: readonly NoteLeader[];
  readonly cursor: CellCursor | null;
  readonly blockedBrush: {
    readonly cells: readonly Point[];
    readonly pressed: boolean;
    readonly multiCell: boolean;
  } | null;
  readonly rect: Selection | null;
  readonly peers: readonly PeerCursor[];
  readonly rulers: OverlayRulers | null;
}

interface CellRegionStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly lineWidth: number;
  readonly halo: { readonly stroke: string; readonly lineWidth: number } | null;
}

const drawCellRegion = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  width: number,
  height: number,
  cells: Selection,
  { fill, stroke, lineWidth, halo }: CellRegionStyle,
) => {
  const visible = visibleCellsInSelection(layout, view, width, height, cells);
  if (visible.length === 0) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  traceCells(ctx, layout, view, visible);
  ctx.fill();
  const outline = selectionOutlinePath(layout, view, cells, visible);
  if (halo != null) {
    ctx.strokeStyle = halo.stroke;
    ctx.lineWidth = halo.lineWidth;
    ctx.stroke(outline);
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke(outline);
};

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
    const highlight = overlay.highlightSelection;
    drawCellRegion(ctx, layout, view, width, height, overlay.selection, {
      fill: highlight ? 'rgba(37, 99, 235, 0.36)' : SELECTION_FILL,
      stroke: SELECTION_STROKE,
      lineWidth: highlight ? 3 : 2,
      halo: highlight ? { stroke: '#fff', lineWidth: 6 } : null,
    });
  }

  if (overlay.rect != null && overlay.rect.size > 0) {
    const visible = visibleCellsInSelection(layout, view, width, height, overlay.rect);
    if (visible.length > 0) {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = SELECTION_STROKE;
      ctx.lineWidth = 1.5;
      ctx.stroke(selectionOutlinePath(layout, view, overlay.rect, visible));
      ctx.setLineDash([]);
    }
  }

  if (overlay.blockedBrush != null) {
    const { cells, pressed, multiCell } = overlay.blockedBrush;
    const path = new Path2D();
    traceCells(path, layout, view, cells);
    const opacity = pressed ? 0.8 : 0.45;
    drawHatch(
      ctx,
      view,
      width,
      height,
      path,
      0,
      multiCell ? opacity * 0.7 : opacity,
      multiCell ? 9 : 6,
    );
  }

  if (overlay.highlightCells != null && overlay.highlightCells.length > 0) {
    const highlighted = new Set(overlay.highlightCells.map(({ x, y }) => cellKey(x, y)));
    drawCellRegion(ctx, layout, view, width, height, highlighted, {
      fill: NOTE_HIGHLIGHT_FILL,
      stroke: NOTE_HIGHLIGHT_STROKE,
      lineWidth: 2.5,
      halo: { stroke: 'rgba(255, 255, 255, 0.9)', lineWidth: 5 },
    });
  }

  if (overlay.cursor != null) drawCellCursor(ctx, layout, view, overlay.cursor);

  const peerGroups = visiblePeerGroups(
    (cell) => ({ corners: layout.corners(view, cell), center: layout.center(view, cell) }),
    width,
    height,
    overlay.peers,
  );
  drawPeerOutlines(ctx, peerGroups);

  let hoverMarkers: HoverMarkers | null = null;
  if (overlay.rulers != null) {
    if (overlay.rulers.kind === 'axes') {
      drawRulers(ctx, view, width, height, overlay.rulers.layout, {
        hover: overlay.rulers.hover,
        selection: overlay.selection,
      });
    } else {
      hoverMarkers = drawHoverMarkers(
        ctx,
        view,
        width,
        height,
        overlay.rulers.anchor,
        overlay.rulers.hover,
      );
    }
  }

  const labelBounds: PeerLabelBounds =
    overlay.rulers?.kind === 'axes'
      ? {
          left: rulerRight(overlay.rulers.layout),
          top: rulerBottom(overlay.rulers.layout),
        }
      : { left: 0, top: 0 };
  drawPeerCallouts(ctx, width, height, labelBounds, hoverMarkers?.col ?? null, peerGroups);

  if (overlay.noteLeaders != null) {
    for (const leader of overlay.noteLeaders) {
      drawNoteLeader(ctx, leader);
    }
  }
};

export const drawNoteLeader = (ctx: CanvasRenderingContext2D, leader: NoteLeader) => {
  if (leader.starts.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const joint = leader.elbow ?? leader.end;
  ctx.beginPath();
  for (const start of leader.starts) {
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(joint.x, joint.y);
  }
  if (leader.elbow != null) {
    ctx.moveTo(leader.elbow.x, leader.elbow.y);
    ctx.lineTo(leader.end.x, leader.end.y);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.78)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  for (const start of leader.starts) {
    ctx.beginPath();
    ctx.arc(start.x, start.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(start.x, start.y, 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(51, 65, 85, 0.88)';
    ctx.fill();
  }
  ctx.restore();
};

export const drawPickPops = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  width: number,
  height: number,
  grid: GridMap['grid'],
  emoji: TwemojiCache,
  items: readonly PickPop[],
  now: number,
) => {
  ctx.clearRect(0, 0, width, height);
  for (const pop of items) {
    drawPickPop(ctx, layout, view, grid, emoji, pop, now);
  }
};

const drawPickPop = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  grid: GridMap['grid'],
  emoji: TwemojiCache,
  pop: PickPop,
  now: number,
) => {
  const pose = pickPopPose(now - pop.startedAt, pop.reducedMotion);
  if (pose == null) return;
  const origin = layout.center(view, pop.point);
  const { cell } = pop;

  if (pose.ringOpacity > 0) {
    ctx.save();
    ctx.globalAlpha = pose.ringOpacity;
    ctx.strokeStyle = SELECTION_STROKE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    tracePolygon(ctx, inset(layout.corners(view, pop.point), origin, 1));
    ctx.stroke();
    ctx.restore();
  }

  const baseSize = pop.reducedMotion
    ? view.cellSize
    : clamp(view.cellSize, PICK_POP_MIN_CELL_SIZE, PICK_POP_MAX_CELL_SIZE);
  const poppedCellSize = baseSize * pose.scale;
  const baseLift = Math.max(24, Math.min(42, view.cellSize * 0.85));
  const arcWidth = Math.max(52, Math.min(88, view.cellSize * 1.7));
  const dx = pose.offsetX * arcWidth;
  const dy = -pose.offsetY * baseLift;
  const rawCenter = layout.center({ cellSize: poppedCellSize, x: 0, y: 0 }, pop.point);
  const popView: View = {
    cellSize: poppedCellSize,
    x: origin.x + dx - rawCenter.x,
    y: origin.y + dy - rawCenter.y,
  };
  const corners = layout.corners(popView, pop.point);
  const center = layout.center(popView, pop.point);

  ctx.save();
  ctx.globalAlpha = pose.opacity;
  if (pose.rotation !== 0) {
    ctx.translate(center.x, center.y);
    ctx.rotate(pose.rotation);
    ctx.translate(-center.x, -center.y);
  }

  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = cell.bg ?? 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  tracePolygon(ctx, corners);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  if (cell.bg != null) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    tracePolygon(ctx, corners);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(17, 24, 39, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    tracePolygon(ctx, corners);
    ctx.stroke();
  } else {
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = 'rgba(17, 24, 39, 0.45)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    tracePolygon(ctx, corners);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const parsed = cell.text !== '' ? splitCellText(cell.text, grid) : null;
  if (parsed?.facing != null) {
    drawCellFacing(ctx, grid, parsed.facing, cell.fg, cell.bg, corners, center, poppedCellSize);
  }
  if (parsed != null && parsed.inline !== '') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const box = layout.lineBox(popView, pop.point);
    const glyph = box == null ? null : boxGlyph(cell.text);
    if (glyph != null && box != null) {
      drawBoxGlyph(ctx, glyph, box, cell.fg ?? DEFAULT_TEXT, []);
    } else {
      const hexGlyph = box == null ? hexWallGlyph(grid, cell.text) : null;
      if (hexGlyph != null) {
        drawHexWall(ctx, hexGlyph, center, corners, poppedCellSize, cell.fg ?? DEFAULT_TEXT);
      } else {
        drawCellText(
          ctx,
          cell.text,
          grid,
          { fg: cell.fg, bg: cell.bg, hasBadge: cell.badge !== '' },
          center,
          layout.textArea(poppedCellSize),
          emoji,
        );
      }
    }
  }

  if (cell.badge !== '') {
    drawCellBadge(
      ctx,
      cell.badge,
      layout.badgeAnchor(popView, pop.point),
      poppedCellSize,
      layout.maxBadgeWidth(poppedCellSize),
      emoji,
    );
  }

  ctx.restore();
};

const edgeMidpoint = (corners: readonly Pixel[], edge: 'top' | 'bottom'): Pixel => {
  const ys = corners.map(({ y }) => y);
  const y = edge === 'top' ? Math.min(...ys) : Math.max(...ys);
  const onEdge = corners.filter((corner) => Math.abs(corner.y - y) < 0.5);
  return { x: onEdge.reduce((sum, corner) => sum + corner.x, 0) / onEdge.length, y };
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

interface PeerGroup extends CellOutline {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly peers: readonly PeerCursor[];
}

interface PeerLabelBounds {
  readonly left: number;
  readonly top: number;
}

const visiblePeerGroups = (
  outlineOf: (cell: Point) => CellOutline | null,
  width: number,
  height: number,
  peers: readonly PeerCursor[],
): PeerGroup[] => {
  const byCell = new Map<string, PeerCursor[]>();
  for (const peer of peers) {
    const key = cellKey(peer.x, peer.y);
    byCell.set(key, [...(byCell.get(key) ?? []), peer]);
  }
  const groups: PeerGroup[] = [];
  for (const group of byCell.values()) {
    const outline = outlineOf(group[0]!);
    if (outline == null) continue;
    const { corners, center } = outline;
    const xs = corners.map(({ x }) => x);
    const ys = corners.map(({ y }) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    if (maxX < 0 || minX > width || maxY < 0 || minY > height) continue;
    groups.push({
      corners,
      center,
      minX,
      maxX,
      minY,
      maxY,
      peers: group,
    });
  }
  return groups;
};

const drawPeerOutlines = (ctx: CanvasRenderingContext2D, groups: readonly PeerGroup[]) => {
  ctx.lineWidth = 2;
  for (const { corners, center, peers } of groups) {
    peers.forEach((peer, index) => {
      ctx.strokeStyle = peer.color;
      ctx.beginPath();
      tracePolygon(ctx, inset(corners, center, 1 + index * PEER_OUTLINE_GAP));
      ctx.stroke();
    });
  }
};

const drawPeerCallouts = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bounds: PeerLabelBounds,
  hoverCol: HoverMarker | null,
  groups: readonly PeerGroup[],
) => {
  for (const group of groups) {
    if (group.maxX <= bounds.left || group.maxY <= bounds.top) continue;
    drawPeerLabels(
      ctx,
      group.corners,
      width,
      height,
      bounds,
      hoverCol,
      group.peers.filter(({ label }) => label !== ''),
    );
  }
};

/** Outlines and name tags for cursors on a map drawn by something other than the 2D overlay. */
export const drawPeerCursors = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  peers: readonly PeerCursor[],
  outlineOf: (cell: Point) => CellOutline | null,
) => {
  const groups = visiblePeerGroups(outlineOf, width, height, peers);
  drawPeerOutlines(ctx, groups);
  drawPeerCallouts(ctx, width, height, { left: 0, top: 0 }, null, groups);
};

const peerCalloutX = (tipX: number, labelWidth: number, boundsLeft: number, width: number) => {
  const maxX = Math.max(0, width - labelWidth);
  return clamp(tipX - labelWidth / 2, Math.min(boundsLeft, maxX), maxX);
};

const drawPeerLabels = (
  ctx: CanvasRenderingContext2D,
  corners: readonly Pixel[],
  width: number,
  height: number,
  bounds: PeerLabelBounds,
  hoverCol: HoverMarker | null,
  peers: readonly PeerCursor[],
) => {
  if (peers.length === 0) return;
  ctx.font = `${PEER_FONT_SIZE}px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const labelHeight = PEER_FONT_SIZE + PEER_LABEL_PADDING * 2;
  const step = labelHeight + PEER_LABEL_GAP;
  const stackHeight = PEER_TAIL_SIZE + peers.length * step - PEER_LABEL_GAP;
  const labelWidths = peers.map(
    (peer) => ctx.measureText(peer.label).width + PEER_LABEL_PADDING * 2,
  );
  const top = edgeMidpoint(corners, 'top');
  const overlapsHoverCol =
    hoverCol != null &&
    top.y - stackHeight < hoverCol.y + hoverCol.height &&
    top.y > hoverCol.y &&
    labelWidths.some((labelWidth) => {
      const x = peerCalloutX(top.x, labelWidth, bounds.left, width);
      return x < hoverCol.x + hoverCol.width && x + labelWidth > hoverCol.x;
    });
  const above = top.y - stackHeight >= bounds.top && !overlapsHoverCol;
  const tip = above ? top : edgeMidpoint(corners, 'bottom');

  peers.forEach((peer, index) => {
    const labelWidth = labelWidths[index]!;
    const x = peerCalloutX(tip.x, labelWidth, bounds.left, width);
    const y = above
      ? tip.y - PEER_TAIL_SIZE - labelHeight - index * step
      : Math.min(tip.y + PEER_TAIL_SIZE + index * step, height - labelHeight);
    ctx.fillStyle = peer.color;
    ctx.beginPath();
    ctx.roundRect(x, y, labelWidth, labelHeight, PEER_LABEL_RADIUS);
    if (index === 0) {
      const tailX = clamp(
        tip.x,
        x + PEER_LABEL_RADIUS + PEER_TAIL_SIZE,
        x + labelWidth - PEER_LABEL_RADIUS - PEER_TAIL_SIZE,
      );
      const base = above ? y + labelHeight : y;
      ctx.moveTo(tailX - PEER_TAIL_SIZE, base);
      ctx.lineTo(tailX, tip.y);
      ctx.lineTo(tailX + PEER_TAIL_SIZE, base);
      ctx.closePath();
    }
    ctx.fill();
    ctx.fillStyle = labelTextOn(peer.color);
    ctx.fillText(peer.label, x + PEER_LABEL_PADDING, y + labelHeight / 2);
  });
};

const visibleCellsInSelection = (
  layout: Layout,
  view: View,
  width: number,
  height: number,
  cells: Selection,
): Point[] => {
  const tl = layout.cellAt(view, 0, 0);
  const br = layout.cellAt(view, width, height);
  const x0 = Math.min(tl.x, br.x) - 2;
  const x1 = Math.max(tl.x, br.x) + 2;
  const y0 = Math.min(tl.y, br.y) - 2;
  const y1 = Math.max(tl.y, br.y) + 2;
  const visible: Point[] = [];
  for (const key of cells) {
    const point = parseCellKey(key);
    if (point.x >= x0 && point.x <= x1 && point.y >= y0 && point.y <= y1) {
      visible.push(point);
    }
  }
  return visible;
};
