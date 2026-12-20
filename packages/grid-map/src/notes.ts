import { formatCoordinate } from './coordinates';
import { type GridKind } from './geometry';
import {
  type Cell,
  type CellKey,
  type Layer,
  type LayerCells,
  type LayerId,
  type Point,
  cellKey,
  highestMaskIndex,
  parseCellKey,
} from './model';
import { type TruncatedCellText, splitCellText } from './text';

export interface MapNote {
  readonly key: string;
  readonly layer: Layer;
  readonly cell: Cell;
  readonly text: TruncatedCellText;
  readonly points: readonly [Point, ...Point[]];
  /** Average position of `points`. */
  readonly center: Point;
}

// Edits keep the `cells` object of untouched layers, so their entries stay valid.
const noteTextsCache = new WeakMap<LayerCells, ReadonlyMap<CellKey, TruncatedCellText>>();

const noteTexts = (cells: LayerCells): ReadonlyMap<CellKey, TruncatedCellText> => {
  const cached = noteTextsCache.get(cells);
  if (cached != null) return cached;
  const result = new Map<CellKey, TruncatedCellText>();
  for (const [key, cell] of Object.entries(cells)) {
    if (cell.text === '') continue;
    const text = splitCellText(cell.text);
    if (text.truncated) result.set(key, text);
  }
  noteTextsCache.set(cells, result);
  return result;
};

// Reads cells by key, because the sparse layers of a preview cannot be enumerated.
export const noteLayerFinder =
  (layers: readonly Layer[], stopAtMask: boolean) =>
  (x: number, y: number): LayerId | null => {
    const key = cellKey(x, y);
    for (let i = layers.length - 1; i >= 0; i--) {
      const { id, kind, cells } = layers[i]!;
      const cell = cells[key];
      if (cell == null) continue;
      if (cell.text !== '' && splitCellText(cell.text).truncated) return id;
      if (stopAtMask && kind === 'mask') return null;
    }
    return null;
  };

export const formatNoteMeta = (grid: GridKind, note: MapNote): string =>
  note.points.length === 1 ? formatCoordinate(grid, note.points[0]) : `×${note.points.length}`;

export const splitNoteDetail = (
  detail: string,
): { readonly title: string; readonly body: string | null } => {
  const newline = detail.indexOf('\n');
  return newline < 0
    ? { title: detail, body: null }
    : { title: detail.slice(0, newline), body: detail.slice(newline + 1) };
};

const centroid = (points: readonly Point[]): Point => {
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point.x;
    y += point.y;
  }
  return { x: x / points.length, y: y / points.length };
};

const naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const comparePoints = (a: Point, b: Point): number => a.y - b.y || a.x - b.x;

const sortLabelFor = (note: MapNote): string => note.cell.badge || note.text.inline;

const compareNotes = (a: MapNote, b: MapNote): number => {
  const byLabel = naturalCollator.compare(sortLabelFor(a), sortLabelFor(b));
  if (byLabel !== 0) return byLabel;
  return comparePoints(a.points[0], b.points[0]);
};

export const collectMapNotes = (layers: readonly Layer[], gmMode = false): MapNote[] => {
  const result: MapNote[] = [];
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i]!;
    const grouped = new Map<
      string,
      {
        readonly cell: Cell;
        readonly text: TruncatedCellText;
        readonly points: [Point, ...Point[]];
      }
    >();
    for (const [key, text] of noteTexts(layer.cells)) {
      const cell = layer.cells[key]!;
      const point = parseCellKey(key);
      if (!gmMode && highestMaskIndex(layers, point.x, point.y) > i) continue;
      const groupKey = JSON.stringify([cell.text, cell.badge, cell.fg, cell.bg]);
      const group = grouped.get(groupKey);
      if (group == null) {
        grouped.set(groupKey, { cell, text, points: [point] });
      } else {
        group.points.push(point);
      }
    }
    if (grouped.size === 0) continue;
    const notes: MapNote[] = [...grouped.entries()].map(([groupKey, group]) => {
      group.points.sort(comparePoints);
      return {
        key: `${layer.id}\0${groupKey}`,
        layer,
        cell: group.cell,
        text: group.text,
        points: group.points,
        center: centroid(group.points),
      };
    });
    notes.sort(compareNotes);
    result.push(...notes);
  }
  return result;
};

export const isNoteEditable = (
  note: Pick<MapNote, 'layer'>,
  readOnly: boolean,
  gmMode: boolean,
): boolean => !readOnly && (gmMode || note.layer.kind !== 'draft');

export const isNoteTargetStale = (
  snapshot: Pick<MapNote, 'layer' | 'cell' | 'points'>,
  liveNotes: readonly MapNote[],
): boolean => {
  const matchingKeys = new Set<CellKey>();
  for (const note of liveNotes) {
    if (note.layer.id !== snapshot.layer.id || note.cell.text !== snapshot.cell.text) continue;
    for (const point of note.points) matchingKeys.add(cellKey(point.x, point.y));
  }
  if (matchingKeys.size === 0) return true;
  return !snapshot.points.every((point) => matchingKeys.has(cellKey(point.x, point.y)));
};

export const overlapsNoteTarget = (
  candidate: Pick<MapNote, 'layer' | 'cell' | 'points'>,
  snapshot: Pick<MapNote, 'layer' | 'cell' | 'points'>,
): boolean => {
  if (candidate.layer.id !== snapshot.layer.id || candidate.cell.text !== snapshot.cell.text) {
    return false;
  }
  const snapshotKeys = new Set(snapshot.points.map((point) => cellKey(point.x, point.y)));
  return candidate.points.some((point) => snapshotKeys.has(cellKey(point.x, point.y)));
};
