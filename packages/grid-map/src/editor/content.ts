import { type CellChange, changeKey } from '../command';
import {
  type Cell,
  type Layer,
  type LayerId,
  type Point,
  cellEquals,
  cellKey,
  parseCellKey,
} from '../model';
import { cssTranslate } from './layout';
import { MAX_LAYER_LIFT, levelsAround } from './layerLift';
import { type ContentScene, drawContent, layerAppearances, layerReach } from './render';
import { type Area } from './state';

interface Frame extends Omit<ContentScene, 'region'> {
  readonly preview: readonly CellChange[];
  readonly emojiVersion: number;
  readonly ratio: number;
}

// Only used for keyed reads during drawing. A tombstone shadows an erased cell.
// Never publish these lookup tables to history, serialization or the notes index.
export const previewLayers = (layers: readonly Layer[], changes: readonly CellChange[]) => {
  if (!changes.length) return layers;
  const patches = new Map<string, Record<string, Cell | undefined>>();
  for (const { layer, x, y, after } of changes) {
    let patch = patches.get(layer);
    if (!patch) {
      patch = {};
      patches.set(layer, patch);
    }
    patch[cellKey(x, y)] = after ?? undefined;
  }
  return layers.map((layer) => {
    const patch = patches.get(layer.id);
    if (!patch) return layer;
    Object.setPrototypeOf(patch, layer.cells);
    return { ...layer, cells: patch as Layer['cells'] };
  });
};

const raisedLevels = ({ presentation }: Frame) =>
  presentation.kind === 'shift' ? presentation.raised : 0;

const isFullyApart = ({ layers, presentation }: Frame) => {
  if (presentation.kind !== 'shift') return false;
  const focusIndex = layers.findIndex(({ id }) => id === presentation.focus);
  const { upper, lower } = levelsAround(layers.length, focusIndex);
  return presentation.raised >= Math.max(upper, lower);
};

const canRepaintInPlace = (a: Frame, b: Frame) => {
  const p = a.presentation;
  const q = b.presentation;
  return (
    a.layout === b.layout &&
    a.width === b.width &&
    a.height === b.height &&
    a.map.width === b.map.width &&
    a.map.height === b.map.height &&
    a.ratio === b.ratio &&
    a.gmMode === b.gmMode &&
    a.emoji === b.emoji &&
    p.kind === q.kind &&
    (p.kind === 'normal' || (q.kind !== 'normal' && p.focus === q.focus)) &&
    raisedLevels(a) === raisedLevels(b) &&
    a.view.x === b.view.x &&
    a.view.y === b.view.y &&
    a.view.cellSize === b.view.cellSize &&
    a.layers.length === b.layers.length
  );
};

// Tiles share a map-local coordinate system. Only the parent moves during a pan.
// Leave room around the map for shifted layers, glyphs and the grid outline.
const EDGE = 320;
// The tiles are kept while zooming this far out, and the border shrinks with them, while
// the layers are still shifted as far.
const MIN_KEPT_ZOOM = 0.67;
const MAX_KEPT_ZOOM = 1.6;
const BORDER = Math.ceil((MAX_LAYER_LIFT + 24) / MIN_KEPT_ZOOM);
const CACHE_PIXELS = 8_000_000;
const FRAME_BUDGET_MS = 4;
const LIVE_WARM_DISTANCE = 96;
const HIDDEN_PLANE_MS = 10_000;
const MAX_CACHED_LEVELS = 4;

// null invalidates the plane, and 'all' only what its tiles show. Keep disjoint edits in
// separate tiles so a remote edit or a long pointer jump doesn't repaint everything in between.
export const dirtyTiles = (prev: Frame, next: Frame): Map<number, Area> | 'all' | null => {
  const { layout, view, layers, presentation, width, height } = next;
  if (!canRepaintInPlace(prev, next)) return null;
  const hasLoadedEmoji = prev.emojiVersion !== next.emojiVersion;
  if (hasLoadedEmoji) return 'all';
  const result = new Map<number, Area>();
  const columns = Math.ceil(width / EDGE);
  // Include adjacent wall joins, badge overhang, and the layers and leaders drawn away from
  // their cells.
  const reach = layerReach(layerAppearances(layers, view.cellSize, presentation));
  const pad = view.cellSize * 2 + 2 + reach;
  const include = (point: Point) => {
    const center = layout.center(view, point);
    const left = Math.max(0, center.x - pad),
      right = Math.min(width, center.x + pad);
    const top = Math.max(0, center.y - pad),
      bottom = Math.min(height, center.y + pad);
    for (let row = Math.floor(top / EDGE); row * EDGE < bottom; row++) {
      for (let col = Math.floor(left / EDGE); col * EDGE < right; col++) {
        const key = row * columns + col;
        const old = result.get(key);
        const x = Math.min(old?.x ?? Infinity, Math.max(left, col * EDGE));
        const y = Math.min(old?.y ?? Infinity, Math.max(top, row * EDGE));
        const endX = Math.max(old ? old.x + old.width : 0, Math.min(right, (col + 1) * EDGE));
        const endY = Math.max(old ? old.y + old.height : 0, Math.min(bottom, (row + 1) * EDGE));
        result.set(key, { x, y, width: endX - x, height: endY - y });
      }
    }
  };

  if (prev.erasing !== next.erasing) {
    const erases = ({ erasing }: Frame, layer: LayerId, key: string) =>
      erasing != null && erasing.layer === layer && erasing.cells.has(key);
    for (const [from, to] of [
      [prev, next],
      [next, prev],
    ] as const) {
      if (from.erasing == null) continue;
      const { layer, cells } = from.erasing;
      for (const key of cells) if (!erases(to, layer, key)) include(parseCellKey(key));
    }
  }

  // Commits, undo and remote changes may replace several layers at once.
  // Only inspect replaced cell tables. Pointer previews keep all base tables.
  for (let i = 0; i < layers.length; i++) {
    const a = prev.layers[i]!;
    const b = layers[i]!;
    if (a.id !== b.id || a.kind !== b.kind) return null;
    if (a.cells === b.cells) continue;
    for (const key in a.cells) {
      const before = a.cells[key];
      const after = b.cells[key];
      // Remote updates decode every cell into a new object, so identity alone isn't enough.
      if (before !== after && !cellEquals(before ?? null, after ?? null))
        include(parseCellKey(key));
    }
    for (const key in b.cells) {
      if (!a.cells[key]) include(parseCellKey(key));
    }
  }

  if (prev.preview !== next.preview) {
    const old = new Map(prev.preview.map((c) => [changeKey(c.layer, c.x, c.y), c]));
    for (const c of next.preview) {
      const key = changeKey(c.layer, c.x, c.y);
      const before = old.get(key);
      if (!before || !cellEquals(before.after, c.after)) include(c);
      old.delete(key);
    }
    for (const c of old.values()) include(c);
  }
  return result;
};

interface Tile {
  x: number;
  y: number;
  canvas: HTMLCanvasElement;
  scale: number;
  dirty?: Area;
}

// Neighbors overlap by this many device pixels, so that no gap shows between
// their antialiased edges while a gesture scales them.
const TILE_BLEED = 2;

/** The device pixels of a tile along one axis. Whole numbers keep the content sharp. */
export const tileSpan = (start: number, density: number) => {
  const from = Math.round(start * density) - TILE_BLEED;
  const to = Math.round((start + EDGE) * density) + TILE_BLEED;
  return { from, length: to - from };
};

// Scaling each tile, not the plane, leaves a freshly painted one with no scale
// at all. Two scales that cancel out can still end up a pixel off.
const placeTile = ({ x, y, canvas, scale: painted }: Tile, scale: number, ratio: number) => {
  const stretch = scale / painted;
  const left = (tileSpan(x, painted * ratio).from / ratio) * stretch;
  const top = (tileSpan(y, painted * ratio).from / ratio) * stretch;
  canvas.style.transform = `translate(${left}px, ${top}px) scale(${stretch})`;
};

const wholeTile = ({ x, y }: Tile): Area => ({ x, y, width: EDGE, height: EDGE });

const discardTile = ({ canvas }: Tile) => {
  canvas.remove();
  // Frees the pixels without waiting for garbage collection.
  canvas.width = 0;
};

/** Grows a dirty area to whole device pixels, or redrawing it would leave translucent edges. */
const deviceSpan = (start: number, length: number, density: number, origin: number) => {
  // Dirty areas stop at the tile edge, but the bleed beyond it changes too.
  const from = Math.floor(start * density) - origin - TILE_BLEED;
  const to = Math.ceil((start + length) * density) - origin + TILE_BLEED;
  return { from, length: to - from };
};

const paintTile = (tile: Tile, frame: Frame, scale: number, layers: readonly Layer[]) => {
  const { canvas } = tile;
  const { view, ratio } = frame;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const density = scale * ratio;
  const columns = tileSpan(tile.x, density);
  const rows = tileSpan(tile.y, density);
  const width = columns.length / ratio;
  const height = rows.length / ratio;
  let region: Area = { x: 0, y: 0, width, height };
  if (tile.scale !== scale) {
    canvas.width = columns.length;
    canvas.height = rows.length;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }
  ctx.save();
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (tile.scale === scale && tile.dirty) {
    const { dirty } = tile;
    const x = deviceSpan(dirty.x, dirty.width, density, columns.from);
    const y = deviceSpan(dirty.y, dirty.height, density, rows.from);
    region = {
      x: x.from / ratio,
      y: y.from / ratio,
      width: x.length / ratio,
      height: y.length / ratio,
    };
    ctx.beginPath();
    ctx.rect(region.x, region.y, region.width, region.height);
    ctx.clip();
  }
  // Shift the view, including the hatch phase, into tile coordinates.
  const tileView = {
    cellSize: view.cellSize * scale,
    x: view.x * scale - columns.from / ratio,
    y: view.y * scale - rows.from / ratio,
  };
  drawContent(ctx, { ...frame, layers, view: tileView, width, height, region });
  ctx.restore();
  tile.scale = scale;
  tile.dirty = undefined;
  placeTile(tile, scale, ratio);
};

/** Fades the layers other than `focus`. */
interface Spotlight {
  readonly focus: LayerId;
  /** From 0, all layers alike, to 1, the others fully faded. */
  readonly progress: number;
}

class TilePlane {
  /** Planes fill the map, so one fades in over those below it. */
  constructor(private readonly zIndex: number) {}

  private previous: Frame | null = null;
  private cellSize: number | null = null;
  private lastViewport: Frame | null = null;
  private tiles = new Map<number, Tile>();
  private pending: number | null = null;
  private expiry: number | null = null;
  private root: HTMLDivElement | null = null;

  get isShown() {
    return this.root?.parentNode != null;
  }

  wouldStretchTilesAt(cellSize: number) {
    return this.cellSize !== cellSize;
  }

  /** Keeps the tiles for a while, because strokes on one layer often follow each other. */
  hide() {
    if (!this.isShown) return;
    this.root?.remove();
    this.lastViewport = null;
    this.stopRefining();
    this.expiry = window.setTimeout(() => this.dispose(), HIDDEN_PLANE_MS);
  }

  dispose() {
    this.stopRefining();
    this.stopExpiry();
    this.root?.remove();
    this.discardTiles();
    this.lastViewport = null;
    this.previous = null;
    this.root = null;
  }

  private stopRefining() {
    if (this.pending != null) cancelAnimationFrame(this.pending);
    this.pending = null;
  }

  private stopExpiry() {
    if (this.expiry != null) window.clearTimeout(this.expiry);
    this.expiry = null;
  }

  private discardTiles() {
    this.tiles.forEach(discardTile);
    this.tiles.clear();
  }

  private mount(container: HTMLDivElement) {
    this.stopExpiry();
    const root = (this.root ??= document.createElement('div'));
    if (!root.parentNode) {
      root.style.cssText = 'position:absolute;left:0;top:0';
      root.style.zIndex = String(this.zIndex);
      container.append(root);
    }
    return root;
  }

  private isShowing(frame: Frame) {
    const last = this.lastViewport;
    return (
      last != null &&
      canRepaintInPlace(last, frame) &&
      last.emojiVersion === frame.emojiVersion &&
      last.view === frame.view &&
      last.layers === frame.layers &&
      last.preview === frame.preview &&
      last.erasing === frame.erasing
    );
  }

  private invalidate(next: Frame) {
    if (!this.previous) return;
    const dirty = dirtyTiles(this.previous, next);
    if (dirty == null) {
      this.discardTiles();
      return;
    }
    if (dirty === 'all') {
      for (const tile of this.tiles.values()) tile.dirty = wholeTile(tile);
      return;
    }
    for (const [key, part] of dirty) {
      const tile = this.tiles.get(key);
      if (!tile) continue;
      // Multiple edits can accumulate while a tile is outside the viewport.
      tile.dirty = tile.dirty ? wholeTile(tile) : part;
    }
  }

  private createTile(col: number, row: number): Tile {
    const canvas = document.createElement('canvas');
    // Undo max-width from the CSS reset, which would squeeze the bleed.
    canvas.style.cssText = 'position:absolute;left:0;top:0;max-width:none;transform-origin:0 0';
    const tile: Tile = { x: col * EDGE, y: row * EDGE, canvas, scale: 0 };
    // The browser empties the canvas when the GPU process resets, even while the plane is hidden.
    canvas.addEventListener('contextrestored', () => {
      tile.dirty = wholeTile(tile);
      this.lastViewport = null;
    });
    return tile;
  }

  /** Discards the least recently used tiles beyond the budget, and returns the pixels left in it. */
  private evict(visibleCount: number) {
    let budget = CACHE_PIXELS;
    for (const { canvas } of this.tiles.values()) budget -= canvas.width * canvas.height;
    for (const [key, tile] of this.tiles) {
      if (budget >= 0 || this.tiles.size <= visibleCount) break;
      budget += tile.canvas.width * tile.canvas.height;
      discardTile(tile);
      this.tiles.delete(key);
    }
    return budget;
  }

  /** Runs the tasks between frames, starting from the last one. */
  private refineLater(tasks: (() => void)[]) {
    if (!tasks.length) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = null;
      const until = performance.now() + FRAME_BUDGET_MS;
      while (tasks.length && performance.now() < until) tasks.pop()!();
      this.refineLater(tasks);
    });
  }

  draw(
    container: HTMLDivElement,
    frame: Frame,
    live: boolean,
    opacity: number,
    warmsOffscreen = true,
  ) {
    const { view, width, height, layout, map, ratio } = frame;
    const root = this.mount(container);
    root.style.opacity = String(opacity);
    // While a plane fades in or out, compositing is the only work left
    // unless the user continues drawing or moves the camera.
    if (!live && this.isShowing(frame)) return;
    this.lastViewport = live ? null : frame;
    this.stopRefining();

    // Rebase only for large zoom changes, keeping tile dimensions bounded.
    const base = this.previous?.view.cellSize ?? view.cellSize;
    const zoom = view.cellSize / base;
    const cellSize = zoom >= MIN_KEPT_ZOOM && zoom <= MAX_KEPT_ZOOM ? base : view.cellSize;
    const scale = view.cellSize / cellSize;
    const bounds = layout.mapSize(map, cellSize);
    const local: Frame = {
      ...frame,
      view: { x: BORDER, y: BORDER, cellSize },
      width: bounds.width + 2 * BORDER,
      height: bounds.height + 2 * BORDER,
    };
    this.invalidate(local);
    this.previous = local;
    this.cellSize = view.cellSize;

    // Off the pixel grid, the browser would blur every tile.
    const snap = (value: number) => Math.round(value * ratio) / ratio;
    const tx = snap(view.x - BORDER * scale);
    const ty = snap(view.y - BORDER * scale);
    root.style.transform = cssTranslate(tx, ty);
    for (const tile of this.tiles.values()) placeTile(tile, scale, ratio);

    const edge = EDGE * scale;
    const columns = Math.ceil(local.width / EDGE);
    const rows = Math.ceil(local.height / EDGE);
    const firstX = Math.max(0, Math.floor(-tx / edge));
    const firstY = Math.max(0, Math.floor(-ty / edge));
    const lastX = Math.min(columns - 1, Math.ceil((width - tx) / edge) - 1);
    const lastY = Math.min(rows - 1, Math.ceil((height - ty) / edge) - 1);

    let layers: readonly Layer[] | undefined;
    const paint = (tile: Tile) =>
      paintTile(tile, local, scale, (layers ??= previewLayers(local.layers, local.preview)));
    const stretched: Tile[] = [];
    const show = (col: number, row: number) => {
      const key = row * columns + col;
      let tile = this.tiles.get(key);
      if (tile) {
        this.tiles.delete(key);
      } else {
        tile = this.createTile(col, row);
        root.append(tile.canvas);
      }
      // Reinsertion orders the tiles by their last use.
      this.tiles.set(key, tile);
      if (!tile.scale || tile.dirty) paint(tile);
      else if (tile.scale !== scale) stretched.push(tile);
    };
    let visibleCount = 0;
    for (let row = firstY; row <= lastY; row++) {
      for (let col = firstX; col <= lastX; col++) {
        show(col, row);
        visibleCount++;
      }
    }

    const budget = this.evict(visibleCount);
    const capacity = Math.max(0, Math.floor(budget / Math.round(edge * ratio) ** 2));
    const warm: (() => void)[] = [];
    for (let row = Math.max(0, firstY - 1); row <= Math.min(rows - 1, lastY + 1); row++) {
      for (let col = Math.max(0, firstX - 1); col <= Math.min(columns - 1, lastX + 1); col++) {
        if (!warmsOffscreen || this.tiles.has(row * columns + col)) continue;
        const x = tx + col * edge;
        const y = ty + row * edge;
        const distance = Math.max(-x - edge, -y - edge, x - width, y - height);
        if (!live || distance < LIVE_WARM_DISTANCE) warm.push(() => show(col, row));
      }
    }
    const sharpen = live ? [] : stretched.map((tile) => () => paint(tile));
    this.refineLater([...warm.slice(0, capacity), ...sharpen]);
  }
}

export class ContentRenderer {
  private still = new TilePlane(0);
  private dimmed = new TilePlane(1);
  private planesByLevel = new Map<number, TilePlane>();

  /** The spotlight fades in over a frame that sets no layer apart itself. */
  draw(container: HTMLDivElement, frame: Frame, spotlight: Spotlight, live: boolean) {
    const singleLayer = frame.layers.length < 2;
    const shifted = !singleLayer && frame.presentation.kind === 'shift';
    const focusOnScreen = frame.layers.some((layer) => layer.id === spotlight.focus);
    const spotlightOpacity =
      singleLayer || !focusOnScreen || frame.presentation.kind !== 'normal'
        ? 0
        : spotlight.progress;
    if (!shifted && spotlightOpacity < 1) this.still.draw(container, frame, live, 1);
    else this.still.hide();
    if (spotlightOpacity > 0) {
      const presentation = { kind: 'dim', focus: spotlight.focus } as const;
      this.dimmed.draw(container, { ...frame, presentation }, live, spotlightOpacity);
      // A spotlight seldom repeats with the same layer and view, so its tiles are not worth keeping.
    } else this.dimmed.dispose();
    // Kept apart from the still plane, whose tiles the map returns to after every stroke.
    this.drawLevel(container, frame, live, shifted ? raisedLevels(frame) : null);
  }

  private drawLevel(container: HTMLDivElement, frame: Frame, live: boolean, level: number | null) {
    const { cellSize } = frame.view;
    for (const [other, plane] of this.planesByLevel) {
      if (other !== level) plane.hide();
      // A level shows too briefly to sharpen stretched tiles.
      if (!plane.isShown && plane.wouldStretchTilesAt(cellSize)) this.discardLevel(other, plane);
    }
    if (level == null) return;
    const plane = this.planesByLevel.get(level) ?? new TilePlane(2);
    this.planesByLevel.delete(level);
    this.planesByLevel.set(level, plane);
    // Levels on the way pass too soon for a pan to reach the tiles off screen.
    plane.draw(container, frame, live, 1, isFullyApart(frame));
    for (const [other, leastRecentlyDrawn] of this.planesByLevel) {
      if (this.planesByLevel.size <= MAX_CACHED_LEVELS) break;
      this.discardLevel(other, leastRecentlyDrawn);
    }
  }

  private discardLevel(level: number, plane: TilePlane) {
    plane.dispose();
    this.planesByLevel.delete(level);
  }

  dispose() {
    this.still.dispose();
    this.dimmed.dispose();
    for (const plane of this.planesByLevel.values()) plane.dispose();
    this.planesByLevel.clear();
  }
}
