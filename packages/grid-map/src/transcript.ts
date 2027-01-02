import { type CommandKind } from './command';
import {
  columnIndexFor,
  columnLabel,
  formatCoordinate,
  rowIndexFor,
  rowLabel,
} from './coordinates';
import { type GridKind, translate } from './geometry';
import {
  type Cell,
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
  cellEquals,
  findLayer,
  gridMapEquals,
  layerNameEquals,
  parseCellKey,
  withoutHiddenContent,
} from './model';
import { type ReplayUpdate } from './replay';
import {
  type CellsStep,
  type MapStep,
  type ReplaceStep,
  type ResizeStep,
  applyMapSteps,
} from './steps';
import { isWallText } from './text';

const START_MAX_TEXT_CELLS = 60;
const START_MAX_RANGES = 12;
const STEP_MAX_TEXT_CELLS = 16;
const STEP_MAX_RANGES = 8;
const MAX_PAIRED_MOVES = 8;

export interface TranscriptCheckpoint {
  readonly seq: number;
  readonly name: string | null;
  readonly created?: string;
}

export interface TranscribeGridMapReplayOptions {
  readonly name: string;
  readonly baseMap: GridMap;
  readonly startSeq: number;
  readonly updates: readonly ReplayUpdate[];
  readonly gmMode: boolean;
  readonly authors?: Readonly<Record<string, string>>;
  readonly checkpoints?: readonly TranscriptCheckpoint[];
}

const quote = (value: string): string =>
  `"${value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')}"`;

const formatTimestamp = (iso?: string): string | null => {
  if (iso == null) return null;
  const trimmed = iso.trim();
  if (trimmed === '') return null;
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return trimmed;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
};

const formatAuthor = (
  authorId: string | null,
  authors?: Readonly<Record<string, string>>,
): string => {
  if (authorId == null) return 'unknown';
  const name = authors?.[authorId]?.trim();
  if (name != null && name !== '') return quote(name);
  return quote(authorId);
};

const layerDisplayName = (layer: Layer): string =>
  layer.name.kind === 'preset' ? layer.name.preset : layer.name.text;

const layerHeaderEntry = (layer: Layer): string =>
  `${layer.id} ${quote(layerDisplayName(layer))} (${layer.kind})`;

const layerRef = (layer: Layer, layers: readonly Layer[]): string => {
  if (layer.name.kind === 'preset' && layer.id === layer.name.preset) {
    return layer.id;
  }
  const display = layerDisplayName(layer);
  const duplicates = layers.filter((other) => layerDisplayName(other) === display).length;
  return duplicates > 1 ? `${quote(display)}#${layer.id}` : quote(display);
};

const comparePointsRowMajor = (a: Point, b: Point): number => a.y - b.y || a.x - b.x;
const comparePointsColumnMajor = (a: Point, b: Point): number => a.x - b.x || a.y - b.y;

const isWallCell = (cell: Cell): boolean => cell.text !== '' && isWallText(cell.text);

const isLabeledCell = (cell: Cell): boolean =>
  (cell.text !== '' && !isWallText(cell.text)) || (cell.text === '' && cell.badge !== '');

const formatCellAttributes = (cell: Cell): string => {
  const parts: string[] = [];
  if (cell.text !== '') parts.push(quote(cell.text));
  if (cell.badge !== '') parts.push(`badge=${quote(cell.badge)}`);
  if (cell.bg != null) parts.push(`bg=${cell.bg}`);
  if (cell.fg != null) parts.push(`fg=${cell.fg}`);
  return parts.join(' ');
};

const formatCellDetail = (grid: GridKind, point: Point, cell: Cell): string => {
  const attrs = formatCellAttributes(cell);
  const coord = formatCoordinate(grid, point);
  return attrs === '' ? coord : `${coord} ${attrs}`;
};

interface CoordRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const mergeSquareRowRuns = (rowRuns: readonly CoordRect[]): CoordRect[] => {
  const merged: CoordRect[] = [];
  const active = new Map<string, number>();
  let currentRow = -1;
  let nextActive = new Map<string, number>();

  for (const run of rowRuns) {
    if (run.y0 !== currentRow) {
      active.clear();
      if (run.y0 === currentRow + 1) {
        for (const [k, idx] of nextActive) active.set(k, idx);
      }
      nextActive = new Map();
      currentRow = run.y0;
    }
    const spanKey = `${run.x0}:${run.x1}`;
    const prevIdx = active.get(spanKey);
    if (prevIdx != null) {
      const prev = merged[prevIdx]!;
      merged[prevIdx] = { ...prev, y1: run.y1 };
      nextActive.set(spanKey, prevIdx);
    } else {
      const idx = merged.length;
      merged.push(run);
      nextActive.set(spanKey, idx);
    }
  }
  return merged;
};

const deduplicateSortedPoints = (points: readonly Point[]): Point[] => {
  const unique: Point[] = [];
  for (const pt of points) {
    const prev = unique[unique.length - 1];
    if (prev == null || prev.x !== pt.x || prev.y !== pt.y) unique.push(pt);
  }
  return unique;
};

const compressPoints = (points: readonly Point[], grid: GridKind): CoordRect[] => {
  if (points.length === 0) return [];

  if (grid === 'flat-hex') {
    const unique = deduplicateSortedPoints([...points].sort(comparePointsColumnMajor));
    const colRuns: CoordRect[] = [];
    let i = 0;
    while (i < unique.length) {
      const start = unique[i]!;
      let endY = start.y;
      let j = i + 1;
      while (j < unique.length && unique[j]!.x === start.x && unique[j]!.y === endY + 1) {
        endY = unique[j]!.y;
        j += 1;
      }
      colRuns.push({ x0: start.x, y0: start.y, x1: start.x, y1: endY });
      i = j;
    }
    return colRuns;
  }

  const unique = deduplicateSortedPoints([...points].sort(comparePointsRowMajor));
  const rowRuns: CoordRect[] = [];
  let i = 0;
  while (i < unique.length) {
    const start = unique[i]!;
    let endX = start.x;
    let j = i + 1;
    while (j < unique.length && unique[j]!.y === start.y && unique[j]!.x === endX + 1) {
      endX = unique[j]!.x;
      j += 1;
    }
    rowRuns.push({ x0: start.x, y0: start.y, x1: endX, y1: start.y });
    i = j;
  }

  return grid === 'square' ? mergeSquareRowRuns(rowRuns) : rowRuns;
};

const formatRect = (rect: CoordRect, grid: GridKind): string => {
  const start = formatCoordinate(grid, { x: rect.x0, y: rect.y0 });
  if (rect.x0 === rect.x1 && rect.y0 === rect.y1) return start;
  const end = formatCoordinate(grid, { x: rect.x1, y: rect.y1 });
  return `${start}..${end}`;
};

const formatBounds = (points: readonly Point[], grid: GridKind): string => {
  let minCol = Infinity;
  let minRow = Infinity;
  let maxCol = -Infinity;
  let maxRow = -Infinity;
  for (const pt of points) {
    const col = columnIndexFor(grid, pt);
    const row = rowIndexFor(grid, pt);
    if (col < minCol) minCol = col;
    if (row < minRow) minRow = row;
    if (col > maxCol) maxCol = col;
    if (row > maxRow) maxRow = row;
  }
  const minCoord = `${columnLabel(minCol)}${rowLabel(minRow)}`;
  const maxCoord = `${columnLabel(maxCol)}${rowLabel(maxRow)}`;
  return minCoord === maxCoord ? minCoord : `${minCoord}..${maxCoord}`;
};

const formatCoordGroup = (points: readonly Point[], grid: GridKind, maxRanges: number): string => {
  const rects = compressPoints(points, grid);
  if (rects.length <= maxRanges) {
    return rects.map((rect) => formatRect(rect, grid)).join(', ');
  }
  return `${formatBounds(points, grid)} (${points.length} cells)`;
};

const formatSigned = (value: number): string => (value >= 0 ? `+${value}` : String(value));

const formatCappedItems = (items: readonly string[], limit: number): string => {
  if (items.length <= limit) return items.join(', ');
  return `${items.slice(0, limit).join(', ')}, ... (+${items.length - limit} more)`;
};

interface PartitionedCells {
  readonly labeled: { readonly point: Point; readonly cell: Cell }[];
  readonly wallsByBg: Map<string, Point[]>;
  readonly bgOnlyByBg: Map<string, Point[]>;
}

const partitionCells = (
  entries: readonly { readonly point: Point; readonly cell: Cell }[],
): PartitionedCells => {
  const labeled: { readonly point: Point; readonly cell: Cell }[] = [];
  const wallsByBg = new Map<string, Point[]>();
  const bgOnlyByBg = new Map<string, Point[]>();

  for (const entry of entries) {
    const { point, cell } = entry;
    if (isLabeledCell(cell)) {
      labeled.push(entry);
    } else if (isWallCell(cell)) {
      const key = cell.bg ?? '';
      let list = wallsByBg.get(key);
      if (list == null) {
        list = [];
        wallsByBg.set(key, list);
      }
      list.push(point);
    } else if (cell.bg != null) {
      let list = bgOnlyByBg.get(cell.bg);
      if (list == null) {
        list = [];
        bgOnlyByBg.set(cell.bg, list);
      }
      list.push(point);
    }
  }
  labeled.sort((a, b) => comparePointsRowMajor(a.point, b.point));
  return { labeled, wallsByBg, bgOnlyByBg };
};

const formatStartLayer = (layer: Layer, allLayers: readonly Layer[], grid: GridKind): string[] => {
  const entries = Object.entries(layer.cells).map(([key, cell]) => ({
    point: parseCellKey(key),
    cell,
  }));
  if (entries.length === 0) return [];

  const { labeled, wallsByBg, bgOnlyByBg } = partitionCells(entries);
  const lines = [`  layer ${layerRef(layer, allLayers)}:`];

  if (labeled.length > 0) {
    const formatted = labeled.map(({ point, cell }) => formatCellDetail(grid, point, cell));
    lines.push(`    cells: ${formatCappedItems(formatted, START_MAX_TEXT_CELLS)}`);
  }

  for (const [bg, points] of wallsByBg) {
    const range = formatCoordGroup(points, grid, START_MAX_RANGES);
    lines.push(`    walls${bg === '' ? '' : ` bg=${bg}`}: ${range}`);
  }

  if (layer.kind === 'mask' && bgOnlyByBg.size === 1) {
    const points = bgOnlyByBg.values().next().value;
    if (points != null) {
      lines.push(`    mask: ${formatCoordGroup(points, grid, START_MAX_RANGES)}`);
    }
  } else {
    for (const [bg, points] of bgOnlyByBg) {
      const range = formatCoordGroup(points, grid, START_MAX_RANGES);
      lines.push(`    bg=${bg}: ${range}`);
    }
  }
  return lines;
};

interface CellDiffEntry {
  readonly point: Point;
  readonly before: Cell | null;
  readonly after: Cell | null;
}

const diffLayerCells = (before: Layer, after: Layer): CellDiffEntry[] => {
  if (before.cells === after.cells) return [];
  const diffs: CellDiffEntry[] = [];
  const keys = new Set<string>([...Object.keys(before.cells), ...Object.keys(after.cells)]);
  for (const key of keys) {
    const prev = before.cells[key] ?? null;
    const next = after.cells[key] ?? null;
    if (!cellEquals(prev, next)) {
      diffs.push({ point: parseCellKey(key), before: prev, after: next });
    }
  }
  diffs.sort((a, b) => comparePointsRowMajor(a.point, b.point));
  return diffs;
};

const formatAddedOrUpdatedEntries = (
  entries: readonly { readonly point: Point; readonly cell: Cell }[],
  layer: Layer,
  grid: GridKind,
): string[] => {
  const { labeled, wallsByBg, bgOnlyByBg } = partitionCells(entries);
  const clauses: string[] = [];

  if (labeled.length > 0) {
    const formatted = labeled.map(({ point, cell }) => formatCellDetail(grid, point, cell));
    clauses.push(formatCappedItems(formatted, STEP_MAX_TEXT_CELLS));
  }
  for (const [bg, points] of wallsByBg) {
    const range = formatCoordGroup(points, grid, STEP_MAX_RANGES);
    clauses.push(`walls${bg === '' ? '' : ` bg=${bg}`} ${range}`);
  }
  if (layer.kind === 'mask' && bgOnlyByBg.size === 1) {
    const points = bgOnlyByBg.values().next().value;
    if (points != null) {
      clauses.push(formatCoordGroup(points, grid, STEP_MAX_RANGES));
    }
  } else {
    for (const [bg, points] of bgOnlyByBg) {
      const range = formatCoordGroup(points, grid, STEP_MAX_RANGES);
      clauses.push(`${range} bg=${bg}`);
    }
  }
  return clauses;
};

const formatClearedEntries = (
  entries: readonly { readonly point: Point; readonly cell: Cell }[],
  grid: GridKind,
  prefixClear: boolean,
): string[] => {
  const { labeled, wallsByBg, bgOnlyByBg } = partitionCells(entries);
  const prefix = prefixClear ? 'clear ' : '';
  const clauses: string[] = [];

  if (labeled.length > 0) {
    const formatted = labeled.map(({ point, cell }) => {
      const coord = formatCoordinate(grid, point);
      if (cell.text !== '') return `${prefix}${coord} ${quote(cell.text)}`;
      return `${prefix}${coord} badge=${quote(cell.badge)}`;
    });
    clauses.push(formatCappedItems(formatted, STEP_MAX_TEXT_CELLS));
  }

  const wallPoints: Point[] = [];
  for (const points of wallsByBg.values()) wallPoints.push(...points);
  if (wallPoints.length > 0) {
    clauses.push(`${prefix}walls ${formatCoordGroup(wallPoints, grid, STEP_MAX_RANGES)}`);
  }

  const bgPoints: Point[] = [];
  for (const points of bgOnlyByBg.values()) bgPoints.push(...points);
  if (bgPoints.length > 0) {
    clauses.push(`${prefix}${formatCoordGroup(bgPoints, grid, STEP_MAX_RANGES)}`);
  }

  return clauses;
};

interface UniformShift {
  readonly dCol: number;
  readonly dRow: number;
  readonly origin: Point;
  readonly target: Point;
  readonly sources: readonly (CellDiffEntry & { readonly before: Cell })[];
  readonly from: Point[];
  readonly to: Point[];
}

const detectUniformShift = (
  diffs: readonly CellDiffEntry[],
  grid: GridKind,
): UniformShift | null => {
  const sources = diffs.filter(
    (entry): entry is CellDiffEntry & { readonly before: Cell } => entry.before != null,
  );
  const targets = diffs.filter(
    (entry): entry is CellDiffEntry & { readonly after: Cell } => entry.after != null,
  );
  if (sources.length === 0 || sources.length !== targets.length) return null;

  const targetByKey = new Map<string, Cell>();
  for (const t of targets) targetByKey.set(`${t.point.x},${t.point.y}`, t.after);

  const origin = sources[0]!;
  const originCol = columnIndexFor(grid, origin.point);
  const originRow = rowIndexFor(grid, origin.point);
  for (const candidate of targets) {
    if (!cellEquals(origin.before, candidate.after)) continue;
    if (candidate.point.x === origin.point.x && candidate.point.y === origin.point.y) continue;

    let allMatch = true;
    for (const src of sources) {
      const dest = translate(grid, src.point, origin.point, candidate.point);
      const destCell = targetByKey.get(`${dest.x},${dest.y}`);
      if (destCell == null || !cellEquals(src.before, destCell)) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      return {
        dCol: columnIndexFor(grid, candidate.point) - originCol,
        dRow: rowIndexFor(grid, candidate.point) - originRow,
        origin: origin.point,
        target: candidate.point,
        sources,
        from: sources.map((s) => s.point),
        to: targets.map((t) => t.point),
      };
    }
  }
  return null;
};

const formatMovedPair = (grid: GridKind, from: Point, to: Point, cell: Cell): string => {
  const base = `${formatCoordinate(grid, from)} -> ${formatCoordinate(grid, to)}`;
  const attrs = formatCellAttributes(cell);
  return attrs === '' ? base : `${base} ${attrs}`;
};

const formatMoveDiff = (
  diffs: readonly CellDiffEntry[],
  layer: Layer,
  grid: GridKind,
): string | null => {
  const uniform = detectUniformShift(diffs, grid);
  if (uniform != null) {
    if (uniform.from.length > MAX_PAIRED_MOVES) {
      return `shift (${formatSigned(uniform.dCol)}, ${formatSigned(uniform.dRow)}) ${formatBounds(uniform.from, grid)} -> ${formatBounds(uniform.to, grid)} (${uniform.from.length} cells)`;
    }
    return uniform.sources
      .map((src) => {
        const dest = translate(grid, src.point, uniform.origin, uniform.target);
        return formatMovedPair(grid, src.point, dest, src.before);
      })
      .join(', ');
  }

  const removed = diffs.filter(
    (entry): entry is CellDiffEntry & { readonly before: Cell } =>
      entry.before != null && entry.after == null,
  );
  const destinations = diffs.filter(
    (entry): entry is CellDiffEntry & { readonly after: Cell } => entry.after != null,
  );

  const pairedText: string[] = [];
  const usedRemoved = new Set<number>();
  const usedDest = new Set<number>();

  const tryPairBy = (
    matches: (before: Cell, after: Cell) => boolean,
    eligibleSource?: (before: Cell) => boolean,
  ) => {
    for (let ri = 0; ri < removed.length; ri++) {
      if (usedRemoved.has(ri)) continue;
      const src = removed[ri]!;
      if (eligibleSource != null && !eligibleSource(src.before)) continue;
      for (let di = 0; di < destinations.length; di++) {
        if (usedDest.has(di)) continue;
        const dst = destinations[di]!;
        if (matches(src.before, dst.after)) {
          usedRemoved.add(ri);
          usedDest.add(di);
          pairedText.push(formatMovedPair(grid, src.point, dst.point, dst.after));
          break;
        }
      }
    }
  };

  tryPairBy(cellEquals);
  tryPairBy(
    (before, after) => after.text === before.text,
    (before) => before.text !== '' && !isWallCell(before),
  );

  if (pairedText.length === 0 || pairedText.length > MAX_PAIRED_MOVES) {
    return null;
  }

  const remainingClauses = [...pairedText];
  const leftoverAdded = destinations
    .filter((_, idx) => !usedDest.has(idx))
    .map((entry) => ({ point: entry.point, cell: entry.after }));
  const leftoverRemoved = removed
    .filter((_, idx) => !usedRemoved.has(idx))
    .map((entry) => ({ point: entry.point, cell: entry.before }));

  if (leftoverAdded.length > 0) {
    remainingClauses.push(...formatAddedOrUpdatedEntries(leftoverAdded, layer, grid));
  }
  if (leftoverRemoved.length > 0) {
    remainingClauses.push(...formatClearedEntries(leftoverRemoved, grid, true));
  }
  return remainingClauses.join(', ');
};

const formatLayerDiff = (
  kind: CommandKind | 'edit' | 'reveal',
  diffs: readonly CellDiffEntry[],
  layer: Layer,
  allLayers: readonly Layer[],
  grid: GridKind,
): string | null => {
  if (diffs.length === 0) return null;
  const target = layerRef(layer, allLayers);

  if (kind === 'move') {
    const moved = formatMoveDiff(diffs, layer, grid);
    if (moved != null) return `move on ${target}: ${moved}`;
  }

  const addedOrUpdated = diffs
    .filter((entry): entry is CellDiffEntry & { readonly after: Cell } => entry.after != null)
    .map((entry) => ({ point: entry.point, cell: entry.after }));
  const cleared = diffs
    .filter(
      (entry): entry is CellDiffEntry & { readonly before: Cell } =>
        entry.before != null && entry.after == null,
    )
    .map((entry) => ({ point: entry.point, cell: entry.before }));

  const clauses: string[] = [];
  if (addedOrUpdated.length > 0) {
    clauses.push(...formatAddedOrUpdatedEntries(addedOrUpdated, layer, grid));
  }
  if (cleared.length > 0) {
    const verbIsRemoval = kind === 'erase' || kind === 'clear';
    const prefixClear = addedOrUpdated.length > 0 || !verbIsRemoval;
    clauses.push(...formatClearedEntries(cleared, grid, prefixClear));
  }
  if (clauses.length === 0) return null;
  return `${kind} on ${target}: ${clauses.join(', ')}`;
};

const visibleBoardsDiffer = (a: GridMap, b: GridMap): boolean =>
  !gridMapEquals(a, { ...b, log: a.log });

type StepChunk =
  | { readonly kind: 'patch'; readonly steps: readonly MapStep[] }
  | { readonly kind: 'resize'; readonly step: ResizeStep }
  | { readonly kind: 'replace'; readonly step: ReplaceStep };

const splitStepsAroundLayout = (steps: readonly MapStep[]): StepChunk[] => {
  if (steps.every((step) => step.type !== 'resize' && step.type !== 'replace')) {
    return [{ kind: 'patch', steps }];
  }
  const chunks: StepChunk[] = [];
  let pending: MapStep[] = [];
  const flushPending = () => {
    if (pending.length > 0) {
      chunks.push({ kind: 'patch', steps: pending });
      pending = [];
    }
  };
  for (const step of steps) {
    if (step.type === 'resize') {
      flushPending();
      chunks.push({ kind: 'resize', step });
    } else if (step.type === 'replace') {
      flushPending();
      chunks.push({ kind: 'replace', step });
    } else {
      pending.push(step);
    }
  }
  flushPending();
  return chunks;
};

const describePatchSteps = (
  steps: readonly MapStep[],
  beforeVisible: GridMap,
  afterVisible: GridMap,
  gmMode: boolean,
): string[] => {
  if (!visibleBoardsDiffer(beforeVisible, afterVisible)) return [];

  const actions: string[] = [];
  const beforeIds = new Set(beforeVisible.layers.map((layer) => layer.id));
  const afterIds = new Set(afterVisible.layers.map((layer) => layer.id));

  for (const layer of afterVisible.layers) {
    if (!beforeIds.has(layer.id)) {
      const cellEntries = Object.entries(layer.cells).map(([key, cell]) => ({
        point: parseCellKey(key),
        cell,
      }));
      const cellSummary =
        cellEntries.length > 0
          ? `: ${formatAddedOrUpdatedEntries(cellEntries, layer, afterVisible.grid).join(', ')}`
          : '';
      actions.push(`add layer ${layerHeaderEntry(layer)}${cellSummary}`);
    }
  }

  for (const layer of beforeVisible.layers) {
    if (!afterIds.has(layer.id)) {
      actions.push(`remove layer ${layerRef(layer, beforeVisible.layers)}`);
    }
  }

  for (const afterLayer of afterVisible.layers) {
    const beforeLayer = findLayer(beforeVisible, afterLayer.id);
    if (beforeLayer == null) continue;
    const oldRef = layerRef(beforeLayer, beforeVisible.layers);
    const newRef = layerRef(afterLayer, afterVisible.layers);
    if (!layerNameEquals(beforeLayer.name, afterLayer.name)) {
      actions.push(`rename layer ${oldRef} -> ${quote(layerDisplayName(afterLayer))}`);
    }
    if (beforeLayer.kind !== afterLayer.kind) {
      actions.push(`layer ${newRef} kind ${beforeLayer.kind} -> ${afterLayer.kind}`);
    }
    if (beforeLayer.icon !== afterLayer.icon) {
      actions.push(
        `layer ${newRef} icon ${beforeLayer.icon ?? 'none'} -> ${afterLayer.icon ?? 'none'}`,
      );
    }
    if (beforeLayer.description !== afterLayer.description) {
      actions.push(`layer ${newRef} description ${quote(afterLayer.description)}`);
    }
  }

  const commonBefore = beforeVisible.layers
    .filter((layer) => afterIds.has(layer.id))
    .map((layer) => layer.id);
  const commonAfter = afterVisible.layers
    .filter((layer) => beforeIds.has(layer.id))
    .map((layer) => layer.id);
  if (
    commonBefore.length === commonAfter.length &&
    commonBefore.some((id, idx) => id !== commonAfter[idx])
  ) {
    const moveStep = steps.find((step) => step.type === 'moveLayer');
    const movedLayer = moveStep != null ? findLayer(afterVisible, moveStep.id) : undefined;
    if (movedLayer != null) {
      const toIndex = afterVisible.layers.findIndex((layer) => layer.id === movedLayer.id);
      actions.push(`reorder layer ${layerRef(movedLayer, afterVisible.layers)} -> #${toIndex}`);
    } else {
      actions.push(
        `reorder layers: ${afterVisible.layers.map((l) => layerRef(l, afterVisible.layers)).join(', ')}`,
      );
    }
  }

  if (beforeVisible.defaultLayer !== afterVisible.defaultLayer) {
    const nextDefault =
      afterVisible.defaultLayer == null ? null : findLayer(afterVisible, afterVisible.defaultLayer);
    const label =
      nextDefault != null
        ? layerRef(nextDefault, afterVisible.layers)
        : (afterVisible.defaultLayer ?? 'none');
    actions.push(`default layer -> ${label}`);
  }

  const kindsByLayer = new Map<LayerId, Set<CommandKind>>();
  for (const step of steps) {
    if (step.type !== 'cells') continue;
    const cellsStep: CellsStep = step;
    for (const layerPatch of cellsStep.layers) {
      let kinds = kindsByLayer.get(layerPatch.id);
      if (kinds == null) {
        kinds = new Set();
        kindsByLayer.set(layerPatch.id, kinds);
      }
      kinds.add(cellsStep.kind);
    }
  }

  const directClauses: string[] = [];
  const revealClauses: string[] = [];

  for (const afterLayer of afterVisible.layers) {
    const beforeLayer = findLayer(beforeVisible, afterLayer.id);
    if (beforeLayer == null) continue;
    const diffs = diffLayerCells(beforeLayer, afterLayer);
    if (diffs.length === 0) continue;

    const kinds = kindsByLayer.get(afterLayer.id);
    if (kinds != null && kinds.size > 0) {
      const kind: CommandKind | 'edit' = kinds.size === 1 ? [...kinds][0]! : 'edit';
      const formatted = formatLayerDiff(
        kind,
        diffs,
        afterLayer,
        afterVisible.layers,
        afterVisible.grid,
      );
      if (formatted != null) directClauses.push(formatted);
    } else if (!gmMode) {
      // Newly covered cells are already implied by the mask edit above.
      const revealed = diffs.filter((entry) => entry.before == null && entry.after != null);
      if (revealed.length > 0) {
        const formatted = formatLayerDiff(
          'reveal',
          revealed,
          afterLayer,
          afterVisible.layers,
          afterVisible.grid,
        );
        if (formatted != null) revealClauses.push(formatted);
      }
    } else {
      const formatted = formatLayerDiff(
        'edit',
        diffs,
        afterLayer,
        afterVisible.layers,
        afterVisible.grid,
      );
      if (formatted != null) directClauses.push(formatted);
    }
  }

  actions.push(...directClauses, ...revealClauses);
  return actions;
};

export const transcribeGridMapReplay = (options: TranscribeGridMapReplayOptions): string => {
  const { name, baseMap, startSeq, updates, gmMode, authors, checkpoints } = options;
  const checkpointBySeq = new Map<number, TranscriptCheckpoint>();
  if (checkpoints != null) {
    for (const cp of checkpoints) {
      checkpointBySeq.set(cp.seq, cp);
    }
  }

  let currentRaw = baseMap;
  let currentVisible = gmMode ? baseMap : withoutHiddenContent(baseMap);

  const lines: string[] = [
    '# boluo.grid-map.transcript v1',
    `# map: ${quote(name)} | grid: ${currentVisible.grid} ${currentVisible.width}x${currentVisible.height} | view: ${gmMode ? 'gm' : 'player'}`,
    '# coords: column letters left-to-right, row numbers top-to-bottom (top-left A1); hex doubles staggered axis; [→] is facing; box-drawing is wall',
    `# layers (bottom -> top): ${currentVisible.layers.map(layerHeaderEntry).join(', ')}`,
    '',
  ];

  const startCp = checkpointBySeq.get(startSeq);
  const startTs = formatTimestamp(startCp?.created);
  const startVersion = startCp?.name != null ? ` version=${quote(startCp.name)}` : '';
  lines.push(`@start seq=${startSeq}${startTs == null ? '' : ` [${startTs}]`}${startVersion}`);

  for (const layer of currentVisible.layers) {
    lines.push(...formatStartLayer(layer, currentVisible.layers, currentVisible.grid));
  }

  const stepLines: string[] = [];
  for (const update of updates) {
    const actions: string[] = [];
    for (const chunk of splitStepsAroundLayout(update.steps)) {
      if (chunk.kind === 'replace') {
        const nextRaw = applyMapSteps(currentRaw, [chunk.step]);
        const nextVisible = gmMode ? nextRaw : withoutHiddenContent(nextRaw);
        if (visibleBoardsDiffer(currentVisible, nextVisible)) {
          const gridChanged = currentVisible.grid !== nextVisible.grid;
          const dims = gridChanged
            ? `${nextVisible.grid} ${nextVisible.width}x${nextVisible.height}`
            : `${nextVisible.width}x${nextVisible.height}`;
          actions.push(`replace map (${dims})`);
        }
        currentRaw = nextRaw;
        currentVisible = nextVisible;
      } else if (chunk.kind === 'resize') {
        const nextRaw = applyMapSteps(currentRaw, [chunk.step]);
        const nextVisible = gmMode ? nextRaw : withoutHiddenContent(nextRaw);
        if (visibleBoardsDiffer(currentVisible, nextVisible)) {
          const shiftNote =
            chunk.step.dx !== 0 || chunk.step.dy !== 0
              ? ` (shift ${formatSigned(chunk.step.dx)}, ${formatSigned(chunk.step.dy)})`
              : '';
          actions.push(
            `resize ${currentVisible.width}x${currentVisible.height} -> ${nextVisible.width}x${nextVisible.height}${shiftNote}`,
          );
        }
        currentRaw = nextRaw;
        currentVisible = nextVisible;
      } else {
        const nextRaw = applyMapSteps(currentRaw, chunk.steps);
        const nextVisible = gmMode ? nextRaw : withoutHiddenContent(nextRaw);
        actions.push(...describePatchSteps(chunk.steps, currentVisible, nextVisible, gmMode));
        currentRaw = nextRaw;
        currentVisible = nextVisible;
      }
    }

    if (actions.length > 0) {
      const ts = formatTimestamp(update.created);
      const author = formatAuthor(update.authorId, authors);
      stepLines.push(
        `#${update.seq}${ts == null ? '' : ` [${ts}]`} ${author} ${actions.join('; ')}`,
      );
    }

    const cp = checkpointBySeq.get(update.seq);
    if (cp != null && cp.name != null && update.seq > startSeq) {
      const cpTs = formatTimestamp(cp.created);
      stepLines.push(`@version seq=${cp.seq}${cpTs == null ? '' : ` [${cpTs}]`} ${quote(cp.name)}`);
    }
  }

  if (stepLines.length > 0) {
    lines.push('', ...stepLines);
  }

  return `${lines.join('\n')}\n`;
};
