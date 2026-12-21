import { clamp } from '@boluo/utils/number';
import { type GridMap } from '../model';
import { type Pixel, type Size, cssTranslate } from './layout';
import { type Area, fitView } from './state';

export type MarginRailMode = 'dual' | 'none';
export type RailSide = 'left' | 'right';

export interface NoteLeader {
  readonly starts: readonly Pixel[];
  readonly elbow?: Pixel;
  readonly end: Pixel;
}

export interface CellLeaderTarget {
  readonly cellRect: Area;
  readonly corners: readonly Pixel[];
}

export interface MarginRailEntryInput {
  readonly key: string;
  readonly mapX: number;
  readonly mapY: number;
  readonly onActiveLayer: boolean;
}

export interface MarginRailItem {
  readonly key: string;
  readonly onActiveLayer: boolean;
  readonly top: number;
}

interface MarginRailBase {
  readonly side: RailSide;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly hudBounds: Area;
  readonly items: readonly MarginRailItem[];
}

export interface NoteMarginRail extends MarginRailBase {
  readonly kind: 'notes';
}

export interface PillMarginRail extends MarginRailBase {
  readonly kind: 'pills';
  readonly overflow: {
    readonly keys: readonly string[];
    readonly top: number;
  } | null;
}

export type MarginRail = NoteMarginRail | PillMarginRail;

export interface MarginRailsLayoutInput {
  readonly mapWidth: number;
  readonly mapRect: Area;
  readonly canvasBounds: Area;
  readonly hudBounds: Area;
  /** Sorted by `compareMarginRailEntries`. */
  readonly entries: readonly MarginRailEntryInput[];
  readonly isInView: (key: string) => boolean;
}

export const VIEWPORT_PAD = 8;
const MARGIN_GAP = 20;
const NOTE_CARD_PADDING_X = 8;
export const NOTE_SWATCH_SIZE = 18;
export const RAIL_WIDTH = 220;
export const PILL_WIDTH = 72;
export const NOTE_SWATCH_VISIBLE_WIDTH = NOTE_CARD_PADDING_X + NOTE_SWATCH_SIZE + 2;
export const NOTE_SLOT_HEIGHT = 72;
export const NOTE_SLOT_GAP = 8;
/** A note showing less than this of itself counts as out of view. */
export const NOTE_VISIBLE_HEIGHT = 16;
export const PILL_SLOT_HEIGHT = 28;
export const PILL_SLOT_GAP = 6;
const LANDING_LEG = 12;
const EDGE_ANCHOR_INSET = 16;
const HEADER_ANCHOR_OFFSET = 16;
const RAIL_RESERVE = RAIL_WIDTH + MARGIN_GAP + VIEWPORT_PAD;
const MARGIN_RAIL_MIN_WIDTH = 420;
const BOTTOM_CARD_RESERVE = 120;
const EDITING_CARD_EST_HEIGHT = 168;
const EXPANDED_CARD_EST_HEIGHT = 96;

const cellBoundaryPoint = (cellRect: Area, corners: readonly Pixel[], towards: Pixel): Pixel => {
  const cx = cellRect.x + cellRect.width / 2;
  const cy = cellRect.y + cellRect.height / 2;
  const dx = towards.x - cx;
  const dy = towards.y - cy;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return { x: cx, y: cy };

  let bestT = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const denom = dx * ey - dy * ex;
    if (Math.abs(denom) < 1e-6) continue;
    const ox = a.x - cx;
    const oy = a.y - cy;
    const t = (ox * ey - oy * ex) / denom;
    const u = (ox * dy - oy * dx) / denom;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < bestT) bestT = t;
  }
  return Number.isFinite(bestT) ? { x: cx + dx * bestT, y: cy + dy * bestT } : { x: cx, y: cy };
};

const filterClearTargets = (
  cardRect: Area,
  targets: readonly CellLeaderTarget[],
): readonly CellLeaderTarget[] =>
  targets.filter(({ cellRect }) => {
    const overlapsX =
      cellRect.x < cardRect.x + cardRect.width + 4 && cellRect.x + cellRect.width > cardRect.x - 4;
    const overlapsY =
      cellRect.y < cardRect.y + cardRect.height + 4 &&
      cellRect.y + cellRect.height > cardRect.y - 4;
    return !(overlapsX && overlapsY);
  });

const buildAngledLeader = (
  targets: readonly CellLeaderTarget[],
  end: Pixel,
  side: RailSide,
): NoteLeader | null => {
  if (targets.length === 0) return null;
  const elbow: Pixel = {
    x: side === 'right' ? end.x - LANDING_LEG : end.x + LANDING_LEG,
    y: end.y,
  };
  const starts = targets.map(({ cellRect, corners }) =>
    cellBoundaryPoint(cellRect, corners, elbow),
  );
  if (starts.length === 1 && Math.abs(starts[0]!.y - elbow.y) < 1) {
    return { starts, end };
  }
  return { starts, elbow, end };
};

const horizontalAnchorX = (cellCenterX: number, x: number, width: number): number => {
  const cardCenter = x + width / 2;
  const nudge = cellCenterX <= cardCenter ? 22 : -22;
  return clamp(cellCenterX + nudge, x + EDGE_ANCHOR_INSET, x + width - EDGE_ANCHOR_INSET);
};

export const computeMarginLeader = (
  cardRect: Area,
  side: RailSide,
  targets: readonly CellLeaderTarget[],
): NoteLeader | null => {
  const clearTargets = filterClearTargets(cardRect, targets);
  if (clearTargets.length === 0) return null;
  const anchorY = cardRect.y + Math.min(HEADER_ANCHOR_OFFSET, cardRect.height / 2);
  const end: Pixel =
    side === 'right'
      ? { x: cardRect.x, y: anchorY }
      : { x: cardRect.x + cardRect.width, y: anchorY };
  const allOnMapSide = clearTargets.every(({ cellRect }) => {
    const cx = cellRect.x + cellRect.width / 2;
    return side === 'right' ? cx < end.x - 4 : cx > end.x + 4;
  });
  if (allOnMapSide) {
    return buildAngledLeader(clearTargets, end, side);
  }
  const directEnd: Pixel = {
    x: cardRect.x + cardRect.width / 2,
    y: anchorY,
  };
  const starts = clearTargets.map(({ cellRect, corners }) =>
    cellBoundaryPoint(cellRect, corners, directEnd),
  );
  return { starts, end: directEnd };
};

export const computeBottomNoteLeader = (
  cardRect: Area,
  targets: readonly CellLeaderTarget[],
): NoteLeader | null => {
  const clearTargets = filterClearTargets(cardRect, targets);
  if (clearTargets.length === 0) return null;
  const avgCenterX =
    clearTargets.reduce((sum, { cellRect }) => sum + cellRect.x + cellRect.width / 2, 0) /
    clearTargets.length;
  const end: Pixel = {
    x: horizontalAnchorX(avgCenterX, cardRect.x, cardRect.width),
    y: cardRect.y,
  };
  const starts = clearTargets.map(({ cellRect, corners }) =>
    cellBoundaryPoint(cellRect, corners, end),
  );
  return { starts, end };
};

export const compareMarginRailEntries = (
  a: MarginRailEntryInput,
  b: MarginRailEntryInput,
): number => {
  if (a.onActiveLayer !== b.onActiveLayer) return a.onActiveLayer ? -1 : 1;
  return a.mapY - b.mapY || a.mapX - b.mapX || a.key.localeCompare(b.key);
};

const isRailCollapsedToPills = (side: RailSide, mapRect: Area, canvasBounds: Area): boolean => {
  const canvasLeft = canvasBounds.x + VIEWPORT_PAD;
  const canvasRight = canvasBounds.x + canvasBounds.width - VIEWPORT_PAD;
  const blank =
    side === 'right'
      ? canvasRight - (mapRect.x + mapRect.width + MARGIN_GAP)
      : mapRect.x - MARGIN_GAP - canvasLeft;
  return blank < NOTE_SWATCH_VISIBLE_WIDTH;
};

const noteRailOrigin = (side: RailSide, mapRect: Area): Pixel => ({
  x: Math.round(
    side === 'right' ? mapRect.x + mapRect.width + MARGIN_GAP : mapRect.x - MARGIN_GAP - RAIL_WIDTH,
  ),
  y: Math.round(mapRect.y),
});

export const computeMarginRails = ({
  mapWidth,
  mapRect,
  canvasBounds,
  hudBounds: rawHudBounds,
  entries,
  isInView,
}: MarginRailsLayoutInput): readonly MarginRail[] => {
  if (entries.length === 0) return [];

  const canvasLeft = canvasBounds.x + VIEWPORT_PAD;
  const canvasRight = canvasBounds.x + canvasBounds.width - VIEWPORT_PAD;
  if (canvasRight - canvasLeft < PILL_WIDTH) return [];

  const pillLeftX = Math.round(Math.max(canvasBounds.x, rawHudBounds.x) - 4);
  const pillRightEdge = Math.round(
    Math.min(canvasBounds.x + canvasBounds.width, rawHudBounds.x + rawHudBounds.width) + 4,
  );
  const hudLeft = Math.round(Math.max(canvasLeft, rawHudBounds.x + VIEWPORT_PAD));
  const hudRight = Math.round(
    Math.min(canvasRight, rawHudBounds.x + rawHudBounds.width - VIEWPORT_PAD),
  );
  const hudTop = Math.round(rawHudBounds.y + VIEWPORT_PAD);
  const hudBottom = Math.round(rawHudBounds.y + rawHudBounds.height - VIEWPORT_PAD);
  const hudBounds: Area = {
    x: hudLeft,
    y: hudTop,
    width: Math.max(PILL_WIDTH, hudRight - hudLeft),
    height: Math.max(PILL_SLOT_HEIGHT, hudBottom - hudTop),
  };

  const midX = mapWidth / 2;

  const leftEntries: MarginRailEntryInput[] = [];
  const rightEntries: MarginRailEntryInput[] = [];
  for (const entry of entries) {
    if (entry.mapX < midX) leftEntries.push(entry);
    else rightEntries.push(entry);
  }

  const pillStride = PILL_SLOT_HEIGHT + PILL_SLOT_GAP;
  const noteStride = NOTE_SLOT_HEIGHT + NOTE_SLOT_GAP;
  const hudHeight = hudBottom - hudTop;

  /**
   * The notes move with the map, so panning can push one out of view while its cell is still
   * in view. Such a note gets a pill as well, held at the edge it left through. Null when the
   * pills would not fit, in which case the whole rail collapses.
   */
  const buildNoteRails = (
    side: RailSide,
    sorted: readonly MarginRailEntryInput[],
  ): readonly MarginRail[] | null => {
    const origin = noteRailOrigin(side, mapRect);
    // The notes are stacked downwards, so those above the canvas come before those below it.
    const above: MarginRailEntryInput[] = [];
    const below: MarginRailEntryInput[] = [];
    const maxPills = Math.floor((hudHeight + PILL_SLOT_GAP) / pillStride);
    for (const [index, entry] of sorted.entries()) {
      const top = origin.y + index * noteStride;
      // Judged against the canvas, like the cells: the bars over it leave most of a note visible.
      const edge =
        top + NOTE_SLOT_HEIGHT < canvasBounds.y + NOTE_VISIBLE_HEIGHT
          ? above
          : top > canvasBounds.y + canvasBounds.height - NOTE_VISIBLE_HEIGHT
            ? below
            : null;
      if (edge == null || !isInView(entry.key)) continue;
      edge.push(entry);
      if (above.length + below.length > maxPills) return null;
    }
    const item = ({ key, onActiveLayer }: MarginRailEntryInput, top: number): MarginRailItem => ({
      key,
      onActiveLayer,
      top,
    });
    const rails: MarginRail[] = [
      {
        kind: 'notes',
        side,
        x: origin.x,
        y: origin.y,
        width: RAIL_WIDTH,
        hudBounds,
        // All of them, whatever is in view: this rail only ever has to be moved.
        items: sorted.map((entry, index) => item(entry, index * noteStride)),
      },
    ];
    if (above.length + below.length > 0) {
      rails.push({
        kind: 'pills',
        side,
        // Over the outer end of the notes, where they show only the cell's name.
        x:
          side === 'right'
            ? Math.min(origin.x + RAIL_WIDTH, pillRightEdge) - PILL_WIDTH
            : Math.max(origin.x, pillLeftX),
        y: hudTop,
        width: PILL_WIDTH,
        hudBounds,
        items: [
          ...above.map((entry, index) => item(entry, index * pillStride)),
          ...below.map((entry, index) =>
            item(entry, hudHeight + PILL_SLOT_GAP - (below.length - index) * pillStride),
          ),
        ],
        overflow: null,
      });
    }
    return rails;
  };

  const buildRails = (
    side: RailSide,
    sorted: readonly MarginRailEntryInput[],
  ): readonly MarginRail[] => {
    if (sorted.length === 0) return [];
    if (!isRailCollapsedToPills(side, mapRect, canvasBounds)) {
      const rails = buildNoteRails(side, sorted);
      if (rails != null) return rails;
    }

    const railY = Math.round(
      clamp(mapRect.y, hudTop, Math.max(hudTop, hudBottom - PILL_SLOT_HEIGHT)),
    );
    const inViewEntries: MarginRailEntryInput[] = [];
    const offscreenEntries: MarginRailEntryInput[] = [];
    for (const entry of sorted) {
      if (isInView(entry.key)) inViewEntries.push(entry);
      else offscreenEntries.push(entry);
    }
    const availHeight = Math.max(PILL_SLOT_HEIGHT, hudBottom - railY);
    const maxSlots = Math.max(1, Math.floor((availHeight + PILL_SLOT_GAP) / pillStride));
    const needsOverflow = offscreenEntries.length > 0 || inViewEntries.length > maxSlots;
    const keepCount = needsOverflow
      ? Math.min(inViewEntries.length, Math.max(0, maxSlots - 1))
      : inViewEntries.length;
    const kept = inViewEntries.slice(0, keepCount);
    const overflowEntries = [...inViewEntries.slice(keepCount), ...offscreenEntries];

    const items: MarginRailItem[] = kept.map((entry, index) => ({
      key: entry.key,
      onActiveLayer: entry.onActiveLayer,
      top: index * pillStride,
    }));

    return [
      {
        kind: 'pills',
        side,
        x: side === 'right' ? pillRightEdge - PILL_WIDTH : pillLeftX,
        y: railY,
        width: PILL_WIDTH,
        hudBounds,
        items,
        overflow:
          overflowEntries.length > 0
            ? { keys: overflowEntries.map((entry) => entry.key), top: kept.length * pillStride }
            : null,
      },
    ];
  };

  return [...buildRails('left', leftEntries), ...buildRails('right', rightEntries)];
};

/**
 * A side has at most one rail of each kind. With both, a note with a pill is in both, and its
 * pill stands for it.
 */
export const railId = (rail: MarginRail): string => `${rail.kind}:${rail.side}`;

export const railTransform = (rail: MarginRail): string => cssTranslate(rail.x, rail.y);

const clampRectTo = (rect: Area, bounds: Area): Area => ({
  ...rect,
  x: Math.round(clamp(rect.x, bounds.x, Math.max(bounds.x, bounds.x + bounds.width - rect.width))),
  y: Math.round(
    clamp(rect.y, bounds.y, Math.max(bounds.y, bounds.y + bounds.height - rect.height)),
  ),
});

export const clampEditingRect = (rect: Area, hudBounds: Area, editingHeight?: number): Area =>
  clampRectTo(
    {
      ...rect,
      width: Math.min(rect.width, hudBounds.width),
      height: Math.min(editingHeight ?? EDITING_CARD_EST_HEIGHT, hudBounds.height),
    },
    hudBounds,
  );

export const resolveMarginCardRect = (
  rail: MarginRail,
  item: MarginRailItem,
  options?: {
    readonly expanded?: boolean;
    readonly editing?: boolean;
    readonly editingHeight?: number;
  },
): Area => {
  const editing = options?.editing === true;
  const expanded = rail.kind === 'pills' && options?.expanded === true;
  const width = editing || expanded ? Math.min(RAIL_WIDTH, rail.hudBounds.width) : rail.width;
  const anchored = {
    // A card wider than its rail grows towards the map.
    x: rail.side === 'right' ? rail.x + rail.width - width : rail.x,
    y: rail.y + item.top,
    width,
  };
  if (editing) {
    return clampEditingRect(
      { ...anchored, height: EDITING_CARD_EST_HEIGHT },
      rail.hudBounds,
      options?.editingHeight,
    );
  }
  if (expanded) {
    return clampRectTo({ ...anchored, height: EXPANDED_CARD_EST_HEIGHT }, rail.hudBounds);
  }
  return { ...anchored, height: rail.kind === 'pills' ? PILL_SLOT_HEIGHT : NOTE_SLOT_HEIGHT };
};

export const resolveOverflowPillRect = (rail: PillMarginRail): Area | null =>
  rail.overflow == null
    ? null
    : { x: rail.x, y: rail.y + rail.overflow.top, width: rail.width, height: PILL_SLOT_HEIGHT };

export const marginRailMode = (width: number): MarginRailMode =>
  width < MARGIN_RAIL_MIN_WIDTH ? 'none' : 'dual';

export const fitAreaForMarginNotes = (
  area: Area,
  map: GridMap,
  header: Size | undefined,
  hasNotes: boolean,
): Area => {
  if (!hasNotes || marginRailMode(area.width) === 'none') return area;
  const dualWidth = area.width - RAIL_RESERVE * 2;
  if (dualWidth >= 240) {
    const baseCellSize = fitView(map, area, header).cellSize;
    const dualArea: Area = {
      x: area.x + RAIL_RESERVE,
      y: area.y,
      width: dualWidth,
      height: area.height,
    };
    if (fitView(map, dualArea, header).cellSize >= Math.min(20, baseCellSize)) {
      return dualArea;
    }
  }
  return area;
};

export const locateAreaForMarginMode = (area: Area, mode: MarginRailMode): Area => {
  if (mode === 'dual') {
    const inset = PILL_WIDTH + MARGIN_GAP;
    const width = area.width - inset * 2;
    if (width >= 160) return { x: area.x + inset, y: area.y, width, height: area.height };
    return area;
  }
  const bottomReserve = Math.min(BOTTOM_CARD_RESERVE, Math.floor(area.height * 0.4));
  return bottomReserve > 0 ? { ...area, height: Math.max(0, area.height - bottomReserve) } : area;
};
