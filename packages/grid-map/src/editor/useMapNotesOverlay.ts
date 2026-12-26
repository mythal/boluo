import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { samePoint } from '../geometry';
import { type CellKey, type GridMap, type LayerId, type Point, cellKey, isInside } from '../model';
import { type MapNote, isNoteEditable, isNoteTargetStale } from '../notes';
import { type Layout, type Size, boundsOfPoints } from './layout';
import {
  type CellLeaderTarget,
  type MarginRail,
  type MarginRailEntryInput,
  type MarginRailItem,
  type NoteLeader,
  PILL_WIDTH,
  type PillMarginRail,
  VIEWPORT_PAD,
  type RailSide,
  clampEditingRect,
  compareMarginRailEntries,
  computeBottomNoteLeader,
  computeMarginLeader,
  computeMarginRails,
  marginRailMode,
  railTransform,
  railId,
  resolveMarginCardRect,
  resolveOverflowPillRect,
} from './marginLayout';
import { type RulerLayout, rulerHeaderSize, rulerRight } from './rulers';
import { type Area, type View } from './state';

interface EditingNoteSession {
  readonly sessionId: number;
  readonly note: MapNote;
  readonly side: RailSide;
  readonly fromNoteRail: boolean;
  readonly showLayerIcon: boolean;
  readonly fallbackRect: Area;
}

interface ActiveEditingNote {
  readonly sessionId: number;
  readonly note: MapNote;
  readonly side: RailSide;
  readonly fromNoteRail: boolean;
  readonly showLayerIcon: boolean;
  readonly rect: Area;
  readonly maxHeight: number;
  readonly stale: boolean;
}

export interface LiftedNote {
  readonly note: MapNote;
  readonly side: RailSide;
  readonly showLayerIcon: boolean;
  readonly rect: Area;
  readonly leader: NoteLeader | null;
}

interface BottomCardEdit {
  readonly note: MapNote;
  readonly highlightPoints: readonly Point[] | null;
}

const MAX_FORK_LEADERS = 6;
const NO_NOTES: readonly MapNote[] = [];
const NO_LIFTED_NOTES: readonly LiftedNote[] = [];
const NO_KEYS: ReadonlySet<string> = new Set();

/** Whether moving the rail's element is all it takes to turn `a` into `b`. */
const railsStructurallyEqual = (
  a: MarginRail,
  b: MarginRail,
  compareOverflowKeys: boolean,
): boolean => {
  if (railId(a) !== railId(b) || a.items.length !== b.items.length) return false;
  for (let i = 0; i < a.items.length; i++) {
    if (a.items[i]!.key !== b.items[i]!.key || a.items[i]!.top !== b.items[i]!.top) return false;
  }
  if (a.kind !== 'pills' || b.kind !== 'pills') return true;
  if (a.overflow == null && b.overflow == null) return true;
  if (a.overflow == null || b.overflow == null) return false;
  if (a.overflow.top !== b.overflow.top || a.overflow.keys.length !== b.overflow.keys.length) {
    return false;
  }
  if (!compareOverflowKeys) return true;
  for (let i = 0; i < a.overflow.keys.length; i++) {
    if (a.overflow.keys[i] !== b.overflow.keys[i]) return false;
  }
  return true;
};

interface UseMapNotesOverlayOptions {
  readonly map: GridMap;
  readonly layout: Layout;
  readonly view: View;
  readonly pendingViewRef: RefObject<View | null>;
  readonly size: Size | null;
  readonly axesLayout: RulerLayout | null;
  readonly viewportArea: Area | null;
  readonly notes: readonly MapNote[];
  readonly activeLayerId: LayerId | null;
  readonly readOnly: boolean;
  readonly gmMode: boolean;
  readonly isTouch: boolean;
  readonly hover: Point | null;
  readonly gestureActive: boolean;
  readonly laserHeld: boolean;
  readonly highlightCells: readonly Point[] | undefined;
  readonly selectedNoteCell: Point | null;
  readonly onClearHover: () => void;
  readonly onFocusEditor: () => void;
  readonly onSelectNoteCell: (point: Point | null) => void;
}

export const useMapNotesOverlay = ({
  map,
  layout,
  view,
  pendingViewRef,
  size,
  axesLayout,
  viewportArea,
  notes,
  activeLayerId,
  readOnly,
  gmMode,
  isTouch,
  hover,
  gestureActive,
  laserHeld,
  highlightCells,
  selectedNoteCell,
  onClearHover,
  onFocusEditor,
  onSelectNoteCell,
}: UseMapNotesOverlayOptions) => {
  const [bottomCardHeight, setBottomCardHeight] = useState(88);
  const [bottomCardEdit, setBottomCardEdit] = useState<BottomCardEdit | null>(null);
  const [hoveredNote, setHoveredNote] = useState<{
    readonly key: string;
    readonly railKind: MarginRail['kind'];
  } | null>(null);
  const [editingSession, setEditingSession] = useState<EditingNoteSession | null>(null);
  const nextEditSessionIdRef = useRef(0);
  const [editingCardHeight, setEditingCardHeight] = useState<number | null>(null);
  const [editHighlightPoints, setEditHighlightPoints] = useState<readonly Point[] | null>(null);
  const [expandedCardKey, setExpandedCardKey] = useState<string | null>(null);
  const railElementsRef = useRef(new Map<string, HTMLDivElement>());
  const railByKeyRef = useRef<
    ReadonlyMap<string, { readonly rail: MarginRail; readonly item: MarginRailItem }>
  >(new Map());

  const handleRailElement = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el == null) railElementsRef.current.delete(id);
    else railElementsRef.current.set(id, el);
  }, []);

  const handleToggleCardExpanded = useCallback(
    (note: MapNote) => {
      setHoveredNote(null);
      setExpandedCardKey((current) => (current === note.key ? null : note.key));
      // The clicked button is removed, which would leave focus nowhere.
      onFocusEditor();
    },
    [onFocusEditor],
  );

  const handleNoteHoverChange = useCallback(
    (key: string | null) => {
      if (key == null) {
        setHoveredNote(null);
        return;
      }
      const entry = railByKeyRef.current.get(key);
      setHoveredNote(entry == null ? null : { key, railKind: entry.rail.kind });
      onClearHover();
    },
    [onClearHover],
  );

  const handleStartEditNote = useCallback(
    (note: MapNote) => {
      const entry = railByKeyRef.current.get(note.key);
      if (entry == null) return;
      const fallbackRect = resolveMarginCardRect(entry.rail, entry.item, { editing: true });
      setEditingSession({
        sessionId: ++nextEditSessionIdRef.current,
        note,
        side: entry.rail.side,
        fromNoteRail: entry.rail.kind === 'notes',
        showLayerIcon: !entry.item.onActiveLayer,
        fallbackRect,
      });
      setEditingCardHeight(null);
      setEditHighlightPoints(note.points);
      setHoveredNote(null);
      onClearHover();
    },
    [onClearHover],
  );

  const handleStopEditNote = useCallback(() => {
    setEditingSession(null);
    setEditingCardHeight(null);
    setEditHighlightPoints(null);
    setHoveredNote(null);
    onFocusEditor();
  }, [onFocusEditor]);

  const clearBottomCard = useCallback(() => {
    setBottomCardEdit(null);
    onSelectNoteCell(null);
    onFocusEditor();
  }, [onSelectNoteCell, onFocusEditor]);

  const handleStartBottomCardEdit = useCallback((note: MapNote) => {
    setBottomCardEdit({ note, highlightPoints: note.points });
  }, []);

  const handleStopBottomCardEdit = useCallback(() => {
    setBottomCardEdit(null);
    onFocusEditor();
  }, [onFocusEditor]);

  const setBottomCardHighlightPoints = useCallback((points: readonly Point[] | null) => {
    setBottomCardEdit((current) =>
      current == null ? null : { ...current, highlightPoints: points },
    );
  }, []);

  const activeHoveredNoteKey = gestureActive || laserHeld ? null : (hoveredNote?.key ?? null);
  const activeCellForNotes = isTouch || gestureActive || laserHeld ? null : hover;

  const notesByKey = useMemo(() => new Map(notes.map((note) => [note.key, note])), [notes]);

  const notesByCell = useMemo(() => {
    const byCell = new Map<CellKey, MapNote[]>();
    for (const note of notes) {
      for (const point of note.points) {
        const key = cellKey(point.x, point.y);
        const existing = byCell.get(key);
        if (existing == null) byCell.set(key, [note]);
        else existing.push(note);
      }
    }
    return byCell;
  }, [notes]);
  const notesAt = useCallback(
    (cell: Point): readonly MapNote[] => notesByCell.get(cellKey(cell.x, cell.y)) ?? NO_NOTES,
    [notesByCell],
  );

  const sortedEntries = useMemo((): readonly MarginRailEntryInput[] => {
    if (notes.length === 0) return [];
    return notes
      .map((note) => ({
        key: note.key,
        mapX: note.center.x,
        mapY: note.center.y,
        onActiveLayer: activeLayerId == null || note.layer.id === activeLayerId,
      }))
      .sort(compareMarginRailEntries);
  }, [notes, activeLayerId]);

  const canvasArea = useMemo(
    () => (size == null ? null : { x: 0, y: 0, width: size.width, height: size.height }),
    [size],
  );

  const marginMode = canvasArea == null ? 'none' : marginRailMode(canvasArea.width);

  const mapRectForView = useCallback(
    (targetView: View): Area => {
      const mapSizePx = layout.mapSize(map, targetView.cellSize);
      const header = rulerHeaderSize(map);
      return {
        x: targetView.x - header.width,
        y: targetView.y - header.height,
        width: mapSizePx.width + header.width,
        height: mapSizePx.height + header.height,
      };
    },
    [layout, map],
  );

  const computeRailsForView = useCallback(
    (
      targetView: View,
      targetSize: Size | null,
      targetAxes: RulerLayout | null,
    ): readonly MarginRail[] => {
      if (targetSize == null || sortedEntries.length === 0) return [];
      if (marginRailMode(targetSize.width) === 'none') return [];
      const minLeft = targetAxes?.rowStrip?.stuck ? rulerRight(targetAxes) : 0;
      const railCanvasBounds: Area = {
        x: minLeft,
        y: 0,
        width: Math.max(0, targetSize.width - minLeft),
        height: targetSize.height,
      };
      const half = targetView.cellSize / 2;
      return computeMarginRails({
        mapWidth: map.width,
        mapRect: mapRectForView(targetView),
        canvasBounds: railCanvasBounds,
        hudBounds: viewportArea ?? railCanvasBounds,
        entries: sortedEntries,
        isInView: (key) => {
          const note = notesByKey.get(key);
          if (note == null) return false;
          return note.points.some((point) => {
            const center = layout.center(targetView, point);
            return (
              center.x + half >= 0 &&
              center.x - half <= targetSize.width &&
              center.y + half >= 0 &&
              center.y - half <= targetSize.height
            );
          });
        },
      });
    },
    [sortedEntries, notesByKey, layout, map.width, mapRectForView, viewportArea],
  );

  const marginRails = useMemo(
    () => computeRailsForView(view, size, axesLayout),
    [computeRailsForView, view, size, axesLayout],
  );

  // Keep DOM transforms aligned with committed rails after React renders.
  useLayoutEffect(() => {
    const pending = pendingViewRef.current;
    if (pending != null && pending !== view) return;
    for (const rail of marginRails) {
      const el = railElementsRef.current.get(railId(rail));
      if (el != null) el.style.transform = railTransform(rail);
    }
  }, [marginRails, pendingViewRef, view]);

  const railByKey = useMemo(() => {
    const mapByKey = new Map<
      string,
      { readonly rail: MarginRail; readonly item: MarginRailItem }
    >();
    // The pills come after the notes of their side, so a note with a pill is found by its pill.
    for (const rail of marginRails) {
      for (const item of rail.items) mapByKey.set(item.key, { rail, item });
    }
    return mapByKey;
  }, [marginRails]);
  useLayoutEffect(() => {
    railByKeyRef.current = railByKey;
  }, [railByKey]);

  const overflowRailByKey = useMemo(() => {
    const mapByKey = new Map<string, PillMarginRail>();
    for (const rail of marginRails) {
      if (rail.kind !== 'pills' || rail.overflow == null) continue;
      for (const key of rail.overflow.keys) mapByKey.set(key, rail);
    }
    return mapByKey;
  }, [marginRails]);

  const activeExpandedCardKey =
    expandedCardKey != null && railByKey.get(expandedCardKey)?.rail.kind === 'pills'
      ? expandedCardKey
      : null;
  // Forget the expansion once its pill is gone, so the card does not reopen when the pill returns.
  if (size != null && expandedCardKey != null && activeExpandedCardKey == null) {
    setExpandedCardKey(null);
  }
  if (
    size != null &&
    hoveredNote != null &&
    railByKey.get(hoveredNote.key)?.rail.kind !== hoveredNote.railKind
  ) {
    setHoveredNote(null);
  }

  const editingAllowed =
    marginMode !== 'none' &&
    editingSession != null &&
    isNoteEditable(editingSession.note, readOnly, gmMode);
  if (editingSession != null && !editingAllowed) {
    setEditingSession(null);
    setEditingCardHeight(null);
    setEditHighlightPoints(null);
  }

  const editingStale = useMemo(
    () =>
      editingAllowed && editingSession != null
        ? isNoteTargetStale(editingSession.note, notes)
        : false,
    [editingAllowed, editingSession, notes],
  );

  const activeEditingNote = useMemo((): ActiveEditingNote | null => {
    if (!editingAllowed || editingSession == null) return null;
    const liveEntry = railByKey.get(editingSession.note.key);
    if (liveEntry != null) {
      const rect = resolveMarginCardRect(liveEntry.rail, liveEntry.item, {
        editing: true,
        editingHeight: editingCardHeight ?? undefined,
      });
      return {
        sessionId: editingSession.sessionId,
        note: editingSession.note,
        side: liveEntry.rail.side,
        fromNoteRail: editingSession.fromNoteRail,
        showLayerIcon: !liveEntry.item.onActiveLayer,
        rect,
        maxHeight: Math.max(80, liveEntry.rail.hudBounds.height),
        stale: editingStale,
      };
    }
    const baseHud = viewportArea ?? canvasArea;
    const hudBounds =
      baseHud != null
        ? {
            x: Math.round(baseHud.x + VIEWPORT_PAD),
            y: Math.round(baseHud.y + VIEWPORT_PAD),
            width: Math.max(PILL_WIDTH, Math.round(baseHud.width - VIEWPORT_PAD * 2)),
            height: Math.max(80, Math.round(baseHud.height - VIEWPORT_PAD * 2)),
          }
        : editingSession.fallbackRect;
    return {
      sessionId: editingSession.sessionId,
      note: editingSession.note,
      side: editingSession.side,
      fromNoteRail: editingSession.fromNoteRail,
      showLayerIcon: editingSession.showLayerIcon,
      rect: clampEditingRect(
        editingSession.fallbackRect,
        hudBounds,
        editingCardHeight ?? undefined,
      ),
      maxHeight: Math.max(80, hudBounds.height),
      stale: editingStale,
    };
  }, [
    editingAllowed,
    editingSession,
    editingStale,
    railByKey,
    editingCardHeight,
    viewportArea,
    canvasArea,
  ]);

  const activeEditKey = activeEditingNote?.note.key ?? null;

  const focusedNoteKey =
    activeEditKey ??
    (activeHoveredNoteKey != null && railByKey.has(activeHoveredNoteKey)
      ? activeHoveredNoteKey
      : null);

  const matchedMarginNotes = useMemo(() => {
    if (activeCellForNotes == null || (railByKey.size === 0 && overflowRailByKey.size === 0)) {
      return NO_NOTES;
    }
    const matched = notesAt(activeCellForNotes);
    return matched.length === 0
      ? NO_NOTES
      : matched.filter((note) => railByKey.has(note.key) || overflowRailByKey.has(note.key));
  }, [activeCellForNotes, railByKey, overflowRailByKey, notesAt]);

  const activeNoteKeys = useMemo((): ReadonlySet<string> => {
    if (focusedNoteKey != null) return new Set([focusedNoteKey]);
    if (matchedMarginNotes.length === 0) return NO_KEYS;
    return new Set(matchedMarginNotes.map((note) => note.key));
  }, [focusedNoteKey, matchedMarginNotes]);

  const editPoints =
    activeEditingNote == null || activeEditingNote.stale
      ? null
      : (editHighlightPoints ?? activeEditingNote.note.points);

  const activeSelectedNoteCell =
    marginMode === 'none' &&
    !laserHeld &&
    selectedNoteCell != null &&
    isInside(map, selectedNoteCell.x, selectedNoteCell.y)
      ? selectedNoteCell
      : null;

  const activeBottomCardEdit =
    activeSelectedNoteCell != null &&
    bottomCardEdit != null &&
    isNoteEditable(bottomCardEdit.note, readOnly, gmMode)
      ? bottomCardEdit
      : null;
  if (bottomCardEdit != null && activeBottomCardEdit == null) {
    setBottomCardEdit(null);
  }
  const activeBottomCardEditNote = activeBottomCardEdit?.note ?? null;
  const bottomCardEditStale = useMemo(
    () =>
      activeBottomCardEditNote != null ? isNoteTargetStale(activeBottomCardEditNote, notes) : false,
    [activeBottomCardEditNote, notes],
  );

  const bottomCardNotes =
    activeSelectedNoteCell == null ? NO_NOTES : notesAt(activeSelectedNoteCell);

  const bottomCardRect = useMemo(() => {
    if (
      activeSelectedNoteCell == null ||
      (bottomCardNotes.length === 0 && activeBottomCardEditNote == null) ||
      canvasArea == null
    ) {
      return null;
    }
    const safe = viewportArea ?? canvasArea;
    const width = Math.max(120, canvasArea.width - VIEWPORT_PAD * 2);
    const safeTop = safe.y + VIEWPORT_PAD;
    const safeBottom = safe.y + safe.height - VIEWPORT_PAD;
    const maxHeight = Math.min(256, Math.max(80, Math.floor(safeBottom - safeTop)));
    const clampedHeight = Math.min(bottomCardHeight, maxHeight);
    const y = Math.max(safeTop, safeBottom - clampedHeight);
    return { x: VIEWPORT_PAD, y, width, height: clampedHeight, maxHeight };
  }, [
    activeSelectedNoteCell,
    bottomCardNotes.length,
    activeBottomCardEditNote,
    canvasArea,
    viewportArea,
    bottomCardHeight,
  ]);

  const hasBottomCard = bottomCardRect != null;
  const bottomCardPoints = useMemo(() => {
    if (!hasBottomCard || activeSelectedNoteCell == null) return null;
    if (activeBottomCardEdit != null) {
      return bottomCardEditStale
        ? null
        : (activeBottomCardEdit.highlightPoints ?? activeBottomCardEdit.note.points);
    }
    return [activeSelectedNoteCell];
  }, [hasBottomCard, activeSelectedNoteCell, activeBottomCardEdit, bottomCardEditStale]);

  const liveHighlightCells = bottomCardPoints ?? highlightCells;

  const effectiveHighlightCells = useMemo(() => {
    if (activeEditingNote != null) return editPoints ?? undefined;
    if (focusedNoteKey != null) {
      return notesByKey.get(focusedNoteKey)?.points ?? highlightCells;
    }
    return liveHighlightCells;
  }, [
    editPoints,
    activeEditingNote,
    focusedNoteKey,
    notesByKey,
    liveHighlightCells,
    highlightCells,
  ]);

  const leaderTargetFor = useCallback(
    (targetView: View, point: Point): CellLeaderTarget => {
      const corners = layout.corners(targetView, point);
      return { cellRect: boundsOfPoints(corners), corners };
    },
    [layout],
  );

  const liftedNotes = useMemo((): readonly LiftedNote[] => {
    if (focusedNoteKey != null || activeCellForNotes == null || matchedMarginNotes.length === 0) {
      return NO_LIFTED_NOTES;
    }
    const target = leaderTargetFor(view, activeCellForNotes);
    return matchedMarginNotes.flatMap((note) => {
      const entry = railByKey.get(note.key);
      if (entry == null || entry.rail.kind !== 'notes') return [];
      const { rail, item } = entry;
      const rect = resolveMarginCardRect(rail, item);
      return [
        {
          note,
          side: rail.side,
          showLayerIcon: !item.onActiveLayer,
          rect,
          leader: computeMarginLeader(rect, rail.side, [target]),
        },
      ];
    });
  }, [focusedNoteKey, activeCellForNotes, matchedMarginNotes, railByKey, leaderTargetFor, view]);

  const liveLeadersFor = useCallback(
    (targetView: View): readonly NoteLeader[] => {
      if (bottomCardRect == null || bottomCardPoints == null) return [];
      const targets = bottomCardPoints
        .slice(0, MAX_FORK_LEADERS)
        .map((point) => leaderTargetFor(targetView, point));
      const leader = computeBottomNoteLeader(bottomCardRect, targets);
      return leader == null ? [] : [leader];
    },
    [bottomCardRect, bottomCardPoints, leaderTargetFor],
  );

  const noteLeaders = useMemo((): readonly NoteLeader[] => {
    if (size == null) return [];
    const leaders: NoteLeader[] = [];
    const leaderTarget = (point: Point): CellLeaderTarget => leaderTargetFor(view, point);
    const pushCardLeader = (box: Area, side: RailSide, points: readonly Point[]) => {
      const noteCenterX = box.x + box.width / 2;
      const noteCenterY = box.y + box.height / 2;
      const withCenters = points.map((point) => ({
        point,
        center: layout.center(view, point),
      }));
      const inViewPoints = withCenters.filter(
        ({ center }) =>
          center.x >= 0 && center.x <= size.width && center.y >= 0 && center.y <= size.height,
      );
      const candidatePoints = (inViewPoints.length > 0 ? inViewPoints : withCenters)
        .sort(
          (a, b) =>
            Math.hypot(a.center.x - noteCenterX, a.center.y - noteCenterY) -
            Math.hypot(b.center.x - noteCenterX, b.center.y - noteCenterY),
        )
        .slice(0, MAX_FORK_LEADERS);
      const targets = candidatePoints.map(({ point }) => leaderTarget(point));
      const leader = computeMarginLeader(box, side, targets);
      if (leader != null) leaders.push(leader);
    };

    if (activeEditingNote != null) {
      if (editPoints != null) {
        pushCardLeader(activeEditingNote.rect, activeEditingNote.side, editPoints);
      }
    } else if (focusedNoteKey != null) {
      const entry = railByKey.get(focusedNoteKey);
      const note = notesByKey.get(focusedNoteKey);
      if (entry != null && note != null) {
        const box = resolveMarginCardRect(entry.rail, entry.item, {
          expanded: activeExpandedCardKey === focusedNoteKey,
        });
        pushCardLeader(box, entry.rail.side, note.points);
      }
    } else if (
      marginRails.length > 0 &&
      activeCellForNotes != null &&
      isInside(map, activeCellForNotes.x, activeCellForNotes.y)
    ) {
      const target = leaderTarget(activeCellForNotes);
      const seenOverflowSides = new Set<RailSide>();
      for (const note of matchedMarginNotes) {
        const entry = railByKey.get(note.key);
        const drawnWithLiftedNote = entry?.rail.kind === 'notes';
        if (drawnWithLiftedNote) continue;
        if (entry != null) {
          const box = resolveMarginCardRect(entry.rail, entry.item, {
            expanded: activeExpandedCardKey === note.key,
          });
          const leader = computeMarginLeader(box, entry.rail.side, [target]);
          if (leader != null) leaders.push(leader);
          continue;
        }
        const overflowRail = overflowRailByKey.get(note.key);
        if (overflowRail == null || seenOverflowSides.has(overflowRail.side)) continue;
        seenOverflowSides.add(overflowRail.side);
        const box = resolveOverflowPillRect(overflowRail);
        if (box == null) continue;
        const leader = computeMarginLeader(box, overflowRail.side, [target]);
        if (leader != null) leaders.push(leader);
      }
    } else {
      leaders.push(...liveLeadersFor(view));
    }

    return leaders;
  }, [
    size,
    view,
    activeEditingNote,
    focusedNoteKey,
    railByKey,
    notesByKey,
    activeExpandedCardKey,
    editPoints,
    layout,
    leaderTargetFor,
    liveLeadersFor,
    marginRails.length,
    activeCellForNotes,
    map,
    matchedMarginNotes,
    overflowRailByKey,
  ]);

  /** Moves the note/pill rails without a React render. Returns false if the view must be committed. */
  const trySyncLiveView = (nextView: View, liveAxes: RulerLayout | null): boolean => {
    if (focusedNoteKey != null || activeExpandedCardKey != null) return false;
    if (liftedNotes.length > 0) return false;
    if (size == null || sortedEntries.length === 0 || marginMode === 'none') return true;

    const nextRails = computeRailsForView(nextView, size, liveAxes);
    if (nextRails.length !== marginRails.length) return false;
    for (let i = 0; i < nextRails.length; i++) {
      const nextRail = nextRails[i]!;
      const prevRail = marginRails[i]!;
      if (!railElementsRef.current.has(railId(nextRail))) return false;
      // The overflow pill shows only a count, so which notes it holds matters only for highlights.
      if (!railsStructurallyEqual(nextRail, prevRail, activeNoteKeys.size > 0)) return false;
    }
    for (const nextRail of nextRails) {
      railElementsRef.current.get(railId(nextRail))!.style.transform = railTransform(nextRail);
    }
    return true;
  };

  const handleSmallScreenTap = (tapped: Point | null) => {
    if (tapped != null && notesAt(tapped).length > 0) {
      const next = samePoint(activeSelectedNoteCell, tapped) ? null : tapped;
      setBottomCardEdit(null);
      onSelectNoteCell(next);
    } else if (activeSelectedNoteCell != null) {
      clearBottomCard();
    }
  };

  return {
    marginMode,
    notesByKey,
    marginRails,
    activeNoteKeys,
    liftedNotes,
    activeExpandedCardKey,
    activeEditKey,
    activeEditingNote,
    activeSelectedNoteCell,
    bottomCardNotes,
    bottomCardRect,
    activeBottomCardEditNote,
    bottomCardEditStale,
    liveHighlightCells,
    effectiveHighlightCells,
    noteLeaders,
    liveLeadersFor,
    trySyncLiveView,
    handleRailElement,
    handleNoteHoverChange,
    handleToggleCardExpanded,
    handleStartEditNote,
    handleStopEditNote,
    setEditingCardHeight,
    setEditHighlightPoints,
    setBottomCardHeight,
    setBottomCardHighlightPoints,
    handleStartBottomCardEdit,
    handleStopBottomCardEdit,
    clearBottomCard,
    handleSmallScreenTap,
  } as const;
};
