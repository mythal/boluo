import { mixHexColors } from '@boluo/color';
import { type BoxGlyph, type Side, SIDE_NEIGHBORS, boxGlyph, boxShapes } from '../boxDrawing';
import {
  type MapDimensions,
  type Layer,
  type LayerId,
  type Point,
  type VisibleCellParts,
  cellKey,
  getVisibleCellParts,
  parseCellKey,
} from '../model';
import { type Selection } from '../selection';
import { isSingleEmoji } from '../text';
import { DEFAULT_TEXT, MAP_BACKGROUND, emojiHalo, labelTextOn, textHalo } from './halo';
import {
  type CellBox,
  FONT_FAMILY,
  type Layout,
  MIN_GRID_LINE_CELL_SIZE,
  type Pixel,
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
import { type View } from './state';
import { type TwemojiCache } from './twemoji';

const GRID_LINE = '#e5e7eb';
const SELECTION_FILL = 'rgba(37, 99, 235, 0.16)';
const SELECTION_STROKE = '#2563eb';
const HOVER_STROKE = 'rgba(17, 24, 39, 0.6)';
const BADGE_BG = 'rgba(17, 24, 39, 0.88)';
const BADGE_BORDER = 'rgba(255, 255, 255, 0.9)';
const BADGE_TEXT = '#ffffff';
const MIN_BADGE_CELL_SIZE = 16;
const DIMMED_OPACITY = 0.25;
const PEER_FONT_SIZE = 11;
const PEER_LABEL_PADDING = 3;
const PEER_LABEL_RADIUS = 3;
const PEER_TAIL_SIZE = 4;
const PEER_LABEL_GAP = 2;
const PEER_OUTLINE_GAP = 3;

const tracePolygon = (ctx: CanvasRenderingContext2D | Path2D, corners: readonly Pixel[]) => {
  const [first, ...rest] = corners;
  if (first == null) return;
  ctx.moveTo(first.x, first.y);
  for (const corner of rest) ctx.lineTo(corner.x, corner.y);
  ctx.closePath();
};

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
  readonly corners: readonly Pixel[];
  readonly parts: VisibleCellParts | null;
}

export type LayerPresentation =
  | { kind: 'normal' }
  | { kind: 'dim'; focus: LayerId }
  | { kind: 'shift'; focus: LayerId; progress: number };

interface Appearance {
  offset: number;
  opacity: number;
  hatch?: Path2D;
}

const unchanged: Appearance = { offset: 0, opacity: 1 };

export const layerAppearances = (
  layers: readonly Layer[],
  cellSize: number,
  presentation: LayerPresentation,
) => {
  const appearances = new Map<LayerId, Appearance>();
  const normal = { progress: 0, appearances };
  if (presentation.kind === 'normal' || layers.length < 2) return normal;
  const focus = layers.findIndex((layer) => layer.id === presentation.focus);
  if (focus < 0) return normal;
  const progress = presentation.kind === 'shift' ? presentation.progress : 0;
  if (presentation.kind === 'shift' && progress === 0) return normal;
  const step = Math.max(1.5, Math.min(4, cellSize * 0.08));
  layers.forEach(({ id }, index) => {
    if (index === focus) return;
    const distance = index - focus;
    const opacity =
      presentation.kind === 'dim' ? DIMMED_OPACITY : 1 - progress * (distance > 0 ? 0.65 : 0.4);
    appearances.set(id, { offset: distance * step * progress, opacity });
  });
  return { progress, appearances };
};

const drawHatch = (
  ctx: CanvasRenderingContext2D,
  view: View,
  width: number,
  height: number,
  path: Path2D,
  offset: number,
  progress: number,
  spacing = 6,
) => {
  const above = offset > 0;
  const phase = (above ? view.x + view.y - height : view.x - view.y) % spacing;
  ctx.save();
  ctx.translate(-offset / 2, -offset);
  ctx.clip(path);
  ctx.beginPath();
  for (
    let x = phase - height - Math.abs(offset) - spacing;
    x < width + Math.abs(offset);
    x += spacing
  ) {
    ctx.moveTo(x, above ? height : 0);
    ctx.lineTo(x + height, above ? 0 : height);
  }
  ctx.globalAlpha = progress;
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
};

export const drawContent = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  map: MapDimensions,
  view: View,
  width: number,
  height: number,
  emoji: TwemojiCache,
  layers: readonly Layer[],
  presentation: LayerPresentation = { kind: 'normal' },
) => {
  ctx.clearRect(0, 0, width, height);
  const { progress, appearances } = layerAppearances(layers, view.cellSize, presentation);
  const appearance = (id: LayerId) => appearances.get(id) ?? unchanged;
  const paint = (id: LayerId, corners: readonly Pixel[], draw: () => void) => {
    const style = appearance(id);
    if (style.opacity === 1) {
      draw();
      return;
    }
    ctx.save();
    ctx.globalAlpha = style.opacity;
    if (style.offset !== 0) {
      ctx.translate(-style.offset / 2, -style.offset);
      tracePolygon((style.hatch ??= new Path2D()), corners);
    }
    draw();
    ctx.restore();
  };
  const range = layout.visibleRange(map, view, width, height);
  const frames: CellFrame[] = [];
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const point = { x, y };
      const corners = layout.corners(view, point);
      frames.push({ point, corners, parts: getVisibleCellParts(layers, x, y) });
    }
  }
  // Backgrounds and grid lines first: a neighbor's grid line drawn later would cut through lines
  // that reach the cell edges.
  const showGrid = view.cellSize >= MIN_GRID_LINE_CELL_SIZE;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'miter';
  for (const { corners, parts } of frames) {
    ctx.beginPath();
    tracePolygon(ctx, corners);
    ctx.fillStyle = MAP_BACKGROUND;
    ctx.fill();
    if (progress === 0 && parts?.bg != null) {
      ctx.fillStyle = parts.bg.value;
      ctx.globalAlpha = appearance(parts.bg.layer).opacity;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (showGrid && progress === 0) {
      ctx.strokeStyle = GRID_LINE;
      ctx.stroke();
    }
  }
  if (progress > 0) {
    for (const { corners, parts } of frames) {
      const bg = parts?.bg;
      if (bg == null) continue;
      paint(bg.layer, corners, () => {
        ctx.beginPath();
        tracePolygon(ctx, corners);
        ctx.fillStyle = bg.value;
        ctx.fill();
      });
    }
    if (showGrid) {
      ctx.strokeStyle = GRID_LINE;
      for (const { corners } of frames) {
        ctx.beginPath();
        tracePolygon(ctx, corners);
        ctx.stroke();
      }
    }
  }
  const contentSize = layout.contentSize(view.cellSize);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { point, parts, corners } of frames) {
    if (parts == null) continue;
    const { text, badge, bg } = parts;
    if (text != null) {
      const center = layout.center(view, point);
      const box = layout.lineBox(view, point);
      const background =
        bg != null && appearance(bg.layer).opacity < 1
          ? mixHexColors(bg.value, MAP_BACKGROUND, appearance(bg.layer).opacity)
          : (bg?.value ?? null);
      paint(text.layer, corners, () => {
        const glyph = box == null ? null : boxGlyph(text.value.text);
        if (glyph != null && box != null) {
          const singleJoins = singleLineJoins(glyph, layers, text.layer, point);
          drawBoxGlyph(ctx, glyph, box, text.value.fg ?? DEFAULT_TEXT, singleJoins);
          return;
        }
        drawCellText(ctx, text.value.text, text.value.fg, background, center, contentSize, emoji);
      });
    }
    if (badge != null) {
      paint(badge.layer, corners, () => {
        drawCellBadge(
          ctx,
          badge.value,
          layout.badgeAnchor(view, point),
          view.cellSize,
          layout.maxBadgeWidth(view.cellSize),
          emoji,
        );
      });
    }
  }
  for (const { offset, hatch } of appearances.values())
    if (hatch) drawHatch(ctx, view, width, height, hatch, offset, progress);
};

const singleLineJoins = (
  glyph: BoxGlyph,
  layers: readonly Layer[],
  layer: LayerId,
  point: Point,
): readonly Side[] => {
  if (glyph.kind !== 'arms' || glyph.weight !== 'double') return [];
  return glyph.arms.filter((side) => {
    const { opposite, x, y } = SIDE_NEIGHBORS[side];
    const text = getVisibleCellParts(layers, point.x + x, point.y + y)?.text;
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

const drawBoxGlyph = (
  ctx: CanvasRenderingContext2D,
  glyph: BoxGlyph,
  { left, top, size }: CellBox,
  color: string,
  singleJoins: readonly Side[],
) => {
  const { fill, cut, arc, segments, lineWidth } = boxShapes(glyph, size, singleJoins);
  ctx.save();
  ctx.translate(left, top);
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  if (cut.length > 0) {
    for (const rect of cut) ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip('evenodd');
  } else {
    ctx.clip();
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
const silhouettes = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();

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
) => {
  if (cellSize < MIN_BADGE_CELL_SIZE) return;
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
    ctx.strokeStyle = BADGE_BG;
    ctx.lineWidth = 1;
    ctx.stroke();
    const size = diameter * 0.72;
    ctx.drawImage(image, left + (diameter - size) / 2, top + (diameter - size) / 2, size, size);
    return;
  }
  ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
  let textWidth = ctx.measureText(badge).width;
  const maxTextWidth = Math.max(4, maxWidth - padX * 2);
  if (textWidth > maxTextWidth) {
    fontSize = Math.max(6, (fontSize * maxTextWidth) / textWidth);
    ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
    textWidth = ctx.measureText(badge).width;
  }
  const height = Math.round(fontSize + padY * 2);
  const width = Math.max(height, Math.round(textWidth + padX * 2));
  const left = anchor.x - width;
  const top = anchor.y - height;
  tracePill(ctx, left, top, width, height, height / 2);
  ctx.fillStyle = BADGE_BG;
  ctx.fill();
  ctx.strokeStyle = BADGE_BORDER;
  ctx.lineWidth = 1;
  ctx.stroke();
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

export interface Overlay {
  readonly selection: Selection;
  readonly highlightSelection: boolean;
  readonly hover: { readonly anchor: Point; readonly cells: readonly Point[] } | null;
  readonly blockedBrush: {
    readonly cells: readonly Point[];
    readonly pressed: boolean;
    readonly multiCell: boolean;
  } | null;
  readonly rect: Selection | null;
  readonly peers: readonly PeerCursor[];
  readonly rulers: OverlayRulers | null;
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
    ctx.fillStyle = overlay.highlightSelection ? 'rgba(37, 99, 235, 0.36)' : SELECTION_FILL;
    ctx.beginPath();
    for (const key of overlay.selection) {
      tracePolygon(ctx, layout.corners(view, parseCellKey(key)));
    }
    ctx.fill();
    if (overlay.highlightSelection) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 6;
      strokeOutline(ctx, layout, view, overlay.selection);
    }
    ctx.strokeStyle = SELECTION_STROKE;
    ctx.lineWidth = overlay.highlightSelection ? 3 : 2;
    strokeOutline(ctx, layout, view, overlay.selection);
  }

  if (overlay.rect != null && overlay.rect.size > 0) {
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = SELECTION_STROKE;
    ctx.lineWidth = 1.5;
    strokeOutline(ctx, layout, view, overlay.rect);
    ctx.setLineDash([]);
  }

  if (overlay.blockedBrush != null) {
    const { cells, pressed, multiCell } = overlay.blockedBrush;
    const path = new Path2D();
    for (const point of cells) tracePolygon(path, layout.corners(view, point));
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

  if (overlay.hover != null) {
    const { anchor, cells } = overlay.hover;
    ctx.strokeStyle = HOVER_STROKE;
    ctx.lineWidth = 1.5;
    if (cells.length > 1) {
      const footprint = new Set(cells.map(({ x, y }) => cellKey(x, y)));
      strokeOutline(ctx, layout, view, footprint);
      ctx.lineWidth = 1;
    }
    ctx.beginPath();
    tracePolygon(ctx, inset(layout.corners(view, anchor), layout.center(view, anchor), 1));
    ctx.stroke();
  }

  const peerGroups = visiblePeerGroups(layout, view, width, height, overlay.peers);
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
};

const edgeMidpoint = (corners: readonly Pixel[], edge: 'top' | 'bottom'): Pixel => {
  const ys = corners.map(({ y }) => y);
  const y = edge === 'top' ? Math.min(...ys) : Math.max(...ys);
  const onEdge = corners.filter((corner) => Math.abs(corner.y - y) < 0.5);
  return { x: onEdge.reduce((sum, corner) => sum + corner.x, 0) / onEdge.length, y };
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

interface PeerGroup {
  readonly corners: readonly Pixel[];
  readonly center: Pixel;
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
  layout: Layout,
  view: View,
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
    const cell = group[0]!;
    const corners = layout.corners(view, cell);
    const xs = corners.map(({ x }) => x);
    const ys = corners.map(({ y }) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    if (maxX < 0 || minX > width || maxY < 0 || minY > height) continue;
    groups.push({
      corners,
      center: layout.center(view, cell),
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
