import { makeId } from '@boluo/utils/id';
import { type CellRange, type GridMap, type Point, cellKey } from './model';
import { sliceSafeUtf16 } from './text';

export const MAX_LOG_ENTRIES = 50;
export const LOG_MERGE_WINDOW_MS = 30_000;
export const MAX_LOG_ID_LENGTH = 64;
export const MAX_LOG_ACTOR_ID_LENGTH = 64;
export const MAX_LOG_ACTOR_NAME_LENGTH = 64;

export interface LogActor {
  readonly id: string;
  readonly name: string;
}

export type MapLogAction =
  | { readonly kind: 'gm-mode' }
  | { readonly kind: 'unmask'; readonly count: number; readonly bounds: CellRange };

export interface MapLogEntry {
  readonly id: string;
  readonly at: number;
  readonly actorId: string;
  readonly actorName: string;
  readonly action: MapLogAction;
}

const sanitizeActor = (actor: LogActor): LogActor => ({
  id: sliceSafeUtf16(actor.id.trim(), MAX_LOG_ACTOR_ID_LENGTH).trim() || 'unknown',
  name: sliceSafeUtf16(actor.name.trim(), MAX_LOG_ACTOR_NAME_LENGTH).trim() || 'Unknown',
});

const boundsOf = (points: readonly Point[]): CellRange => {
  const bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const { x, y } of points) {
    bounds.x0 = Math.min(bounds.x0, x);
    bounds.y0 = Math.min(bounds.y0, y);
    bounds.x1 = Math.max(bounds.x1, x);
    bounds.y1 = Math.max(bounds.y1, y);
  }
  return bounds;
};

const unionBounds = (a: CellRange, b: CellRange): CellRange => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});

const rangeArea = (range: CellRange): number =>
  (range.x1 - range.x0 + 1) * (range.y1 - range.y0 + 1);

const mergeActions = (last: MapLogAction, next: MapLogAction): MapLogAction | null => {
  if (last.kind === 'gm-mode' && next.kind === 'gm-mode') return next;
  if (last.kind === 'unmask' && next.kind === 'unmask') {
    const bounds = unionBounds(last.bounds, next.bounds);
    return {
      kind: 'unmask',
      count: Math.min(rangeArea(bounds), last.count + next.count),
      bounds,
    };
  }
  return null;
};

export interface AppendedLog {
  readonly log: readonly MapLogEntry[];
  readonly entry: MapLogEntry;
}

const appendAction = (
  log: readonly MapLogEntry[],
  rawActor: LogActor,
  action: MapLogAction,
  now: number,
): AppendedLog => {
  const actor = sanitizeActor(rawActor);
  const last = log.at(-1);
  if (
    last != null &&
    last.actorId === actor.id &&
    now >= last.at &&
    now - last.at <= LOG_MERGE_WINDOW_MS
  ) {
    const merged = mergeActions(last.action, action);
    if (merged != null) {
      const entry: MapLogEntry = { ...last, at: now, actorName: actor.name, action: merged };
      return { log: [...log.slice(0, -1), entry], entry };
    }
  }
  const latestAt = log.reduce((max, item) => Math.max(max, item.at), -Infinity);
  const entry: MapLogEntry = {
    id: makeId(),
    at: Math.min(now > latestAt ? now : latestAt + 1, Number.MAX_SAFE_INTEGER),
    actorId: actor.id,
    actorName: actor.name,
    action,
  };
  return { log: [...log, entry].slice(-MAX_LOG_ENTRIES), entry };
};

export const appendGmModeLog = (
  log: readonly MapLogEntry[],
  actor: LogActor,
  now: number = Date.now(),
): AppendedLog => appendAction(log, actor, { kind: 'gm-mode' }, now);

const uniquePoints = (points: readonly Point[]): Point[] => {
  const seen = new Set<string>();
  const unique: Point[] = [];
  for (const point of points) {
    const key = cellKey(point.x, point.y);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(point);
  }
  return unique;
};

export const appendUnmaskLog = (
  log: readonly MapLogEntry[],
  actor: LogActor,
  points: readonly Point[],
  now: number = Date.now(),
): AppendedLog | null => {
  const distinct = uniquePoints(points);
  return distinct.length === 0
    ? null
    : appendAction(
        log,
        actor,
        { kind: 'unmask', count: distinct.length, bounds: boundsOf(distinct) },
        now,
      );
};

const preferEntry = (a: MapLogEntry, b: MapLogEntry): MapLogEntry => {
  if (a.action.kind === 'unmask' && b.action.kind === 'unmask') {
    const newer = b.at >= a.at ? b : a;
    const bounds = unionBounds(a.action.bounds, b.action.bounds);
    const count = Math.min(rangeArea(bounds), Math.max(a.action.count, b.action.count));
    return { ...newer, action: { kind: 'unmask', count, bounds } };
  }
  return b.at >= a.at ? b : a;
};

export const mergeLogs = (
  a: readonly MapLogEntry[],
  b: readonly MapLogEntry[],
): readonly MapLogEntry[] => {
  if (a.length === 0) return b.length <= MAX_LOG_ENTRIES ? b : b.slice(-MAX_LOG_ENTRIES);
  if (b.length === 0) return a.length <= MAX_LOG_ENTRIES ? a : a.slice(-MAX_LOG_ENTRIES);
  const byId = new Map<string, MapLogEntry>();
  for (const entry of a) byId.set(entry.id, entry);
  for (const entry of b) {
    const existing = byId.get(entry.id);
    byId.set(entry.id, existing == null ? entry : preferEntry(existing, entry));
  }
  return [...byId.values()]
    .sort((left, right) =>
      left.at !== right.at
        ? left.at - right.at
        : left.id < right.id
          ? -1
          : left.id > right.id
            ? 1
            : 0,
    )
    .slice(-MAX_LOG_ENTRIES);
};

const logActionEquals = (a: MapLogAction, b: MapLogAction): boolean => {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'gm-mode') return true;
  if (b.kind !== 'unmask') return false;
  return (
    a.count === b.count &&
    a.bounds.x0 === b.bounds.x0 &&
    a.bounds.y0 === b.bounds.y0 &&
    a.bounds.x1 === b.bounds.x1 &&
    a.bounds.y1 === b.bounds.y1
  );
};

export const logEntryEquals = (a: MapLogEntry, b: MapLogEntry): boolean =>
  a === b ||
  (a.id === b.id &&
    a.at === b.at &&
    a.actorId === b.actorId &&
    a.actorName === b.actorName &&
    logActionEquals(a.action, b.action));

export const logEquals = (a: readonly MapLogEntry[], b: readonly MapLogEntry[]): boolean =>
  a === b || (a.length === b.length && a.every((entry, index) => logEntryEquals(entry, b[index]!)));

/** The entries which `saved` lacks or has in an older form. */
export const unsavedLogEntries = (
  saved: readonly MapLogEntry[],
  entries: readonly MapLogEntry[],
): readonly MapLogEntry[] => {
  if (entries.length === 0) return [];
  const byId = new Map(saved.map((entry) => [entry.id, entry]));
  return entries.filter((entry) => {
    const existing = byId.get(entry.id);
    return existing == null || !logEntryEquals(existing, entry);
  });
};

export const withLog = (map: GridMap, log: readonly MapLogEntry[]): GridMap =>
  logEquals(map.log, log) ? map : { ...map, log };
