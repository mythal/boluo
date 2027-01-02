import {
  type DocumentContent,
  type DocumentSession,
  type DocumentSnapshot,
  type DocumentUpdate,
  type Outcome,
  type Submission,
  type SubmissionMode,
} from '@boluo/document-sync';
import {
  type CellChange,
  type Command,
  type CommandKind,
  type LayerOp,
  applyCommand,
  applyLayerOp,
  changeKey,
  isInverseLayerOp,
  resolveLayerOp,
} from './command';
import {
  type History,
  type CommandAllowed,
  emptyHistory,
  execute,
  redo as redoHistory,
  undo as undoHistory,
} from './history';
import { addChangesInPlace, removeLayerChangesInPlace } from './diff';
import { type MapLogEntry, mergeLogs, unsavedLogEntries } from './log';
import {
  type GridMap,
  type LayerId,
  cellEquals,
  createGridMap,
  findLayer,
  getCell,
  gridMapEquals,
  isInside,
  shiftCells,
} from './model';
import { type ResizeAnchor, resizeGridMap, resizeOffset } from './operations';
import { rebase, rebaseLayerOps } from './rebase';
import {
  GRID_MAP_DOCUMENT_FORMAT,
  GRID_MAP_OFFLINE_REPLACE_BYTES,
  type MapStep,
  type OwnedCells,
  applyLogEntryToMap,
  applyMapStep,
  applyResizeStep,
  decodeGridMapBytes,
  decodeMapStepsBytes,
  encodeCellsStep,
  encodeLayerOpStep,
  encodeLogStep,
  encodeMapSteps,
  encodeReplaceStep,
} from './steps';

interface QueuedLayerOp {
  readonly op: LayerOp;
  readonly fromUndo?: boolean;
}

interface PatchSegment {
  readonly kind: 'patch';
  commandKind: CommandKind;
  /** Changed in place, so never shared between segments. */
  diff: Map<string, CellChange>;
  layerOps: QueuedLayerOp[];
  logs: readonly MapLogEntry[];
}

interface ResizeSegment {
  readonly kind: 'resize';
  readonly width: number;
  readonly height: number;
  readonly dx: number;
  readonly dy: number;
}

type LocalSegment = PatchSegment | ResizeSegment;

interface LocalQueues {
  readonly submitted: LocalSegment[];
  readonly pending: LocalSegment[];
}

export interface GridMapConflictNotice {
  readonly croppedPendingCells: number;
  readonly droppedPendingResize: boolean;
  readonly overwrittenCells: number;
  /** Someone else replaced the map, or changed its layout while this client could not follow. */
  readonly discardedByRemoteReset: boolean;
}

export interface GridMapDocumentContentOptions {
  readonly initialMap?: GridMap;
  readonly onConflict?: (notice: GridMapConflictNotice) => void;
  readonly onChange?: () => void;
}

interface RebaseTracker {
  croppedKeys: Set<string>;
  droppedPendingResize: boolean;
  overwrittenCells: number;
  discardedByRemoteReset: boolean;
}

const createTracker = (): RebaseTracker => ({
  croppedKeys: new Set(),
  droppedPendingResize: false,
  overwrittenCells: 0,
  discardedByRemoteReset: false,
});

const trackerToNotice = (tracker: RebaseTracker): GridMapConflictNotice => ({
  croppedPendingCells: tracker.croppedKeys.size,
  droppedPendingResize: tracker.droppedPendingResize,
  overwrittenCells: tracker.overwrittenCells,
  discardedByRemoteReset: tracker.discardedByRemoteReset,
});

const hasAnyConflict = (notice: GridMapConflictNotice): boolean =>
  notice.croppedPendingCells > 0 ||
  notice.droppedPendingResize ||
  notice.overwrittenCells > 0 ||
  notice.discardedByRemoteReset;

const isPatchEmpty = (segment: PatchSegment): boolean =>
  segment.diff.size === 0 && segment.layerOps.length === 0 && segment.logs.length === 0;

const createPatchSegment = (commandKind: CommandKind = 'paint'): PatchSegment => ({
  kind: 'patch',
  commandKind,
  diff: new Map(),
  layerOps: [],
  logs: [],
});

const clonePatchSegment = (segment: PatchSegment): PatchSegment => ({
  kind: 'patch',
  commandKind: segment.commandKind,
  diff: new Map(segment.diff),
  layerOps: [...segment.layerOps],
  logs: segment.logs,
});

/** What is left of a command which may have been made on an older map. */
const resolveCommand = (map: GridMap, command: Command): Command | null => {
  let layerOp: LayerOp | undefined;
  let base = map;
  if (command.layerOp != null) {
    const resolved = resolveLayerOp(map, command.layerOp);
    if (resolved == null) return null;
    layerOp = resolved;
    base = applyLayerOp(map, resolved);
  }
  const byKey = new Map<string, CellChange>();
  for (const change of command.changes) {
    if (findLayer(base, change.layer) == null) continue;
    if (!isInside(base, change.x, change.y)) continue;
    const key = changeKey(change.layer, change.x, change.y);
    const existing = byKey.get(key);
    const before =
      existing != null ? existing.before : getCell(base, change.layer, change.x, change.y);
    if (cellEquals(before, change.after)) {
      byKey.delete(key);
    } else {
      byKey.set(key, {
        layer: change.layer,
        x: change.x,
        y: change.y,
        before,
        after: change.after,
      });
    }
  }
  const changes = [...byKey.values()];
  if (layerOp == null && changes.length === 0) return null;
  return { kind: command.kind, changes, ...(layerOp != null && { layerOp }) };
};

const canCancelQueuedLayerOp = (prev: QueuedLayerOp, next: QueuedLayerOp): boolean => {
  if (isInverseLayerOp(prev.op, next.op)) return true;
  // Others may have changed the layer since, so the two need not be exact inverses.
  return (
    next.fromUndo === true &&
    prev.op.type === 'remove' &&
    next.op.type === 'add' &&
    prev.op.layer.id === next.op.layer.id
  );
};

const containsReadd = (first: PatchSegment, then: PatchSegment): boolean =>
  then.layerOps.some(
    ({ op }) =>
      op.type === 'add' &&
      first.layerOps.some((item) => item.op.type === 'remove' && item.op.layer.id === op.layer.id),
  );

/**
 * A segment holds its layer ops before its cell edits. Metadata and order ops commute with cell
 * edits. Adding or removing a layer only joins a segment without cell edits, or cancels its last
 * op, so that cell edits never cross the removal or re-adding of their layer.
 */
const canShareSegment = (last: PatchSegment, patch: PatchSegment): boolean => {
  if (patch.layerOps.every(({ op }) => op.type !== 'add' && op.type !== 'remove')) return true;
  const lastOp = last.layerOps.at(-1);
  if (
    lastOp != null &&
    patch.layerOps.length === 1 &&
    canCancelQueuedLayerOp(lastOp, patch.layerOps[0]!)
  ) {
    return true;
  }
  return last.diff.size === 0 && !containsReadd(last, patch);
};

/**
 * Takes ownership of `patch`. Returns the ids of any removed layers whose removal was undone after
 * the layer had changed, so that the map has to be derived from the queue again.
 */
const appendPatch = (segments: LocalSegment[], patch: PatchSegment): LayerId[] => {
  if (isPatchEmpty(patch)) return [];
  const last = segments.at(-1);
  if (last == null || last.kind !== 'patch' || !canShareSegment(last, patch)) {
    segments.push(patch);
    return [];
  }
  let hasCancelled = false;
  const restoredLayerIds: LayerId[] = [];
  for (const item of patch.layerOps) {
    const lastOp = last.layerOps.at(-1);
    if (lastOp == null || !canCancelQueuedLayerOp(lastOp, item)) {
      last.layerOps.push(item);
      continue;
    }
    hasCancelled = true;
    if (!isInverseLayerOp(lastOp.op, item.op) && item.op.type === 'add') {
      restoredLayerIds.push(item.op.layer.id);
    }
    last.layerOps.pop();
    if (lastOp.op.type === 'add') removeLayerChangesInPlace(last.diff, lastOp.op.layer.id);
  }
  addChangesInPlace(last.diff, patch.diff.values());
  last.logs = mergeLogs(last.logs, patch.logs);
  const isLogOnly = patch.diff.size === 0 && patch.layerOps.length === 0;
  if (!hasCancelled && !isLogOnly) last.commandKind = patch.commandKind;
  if (isPatchEmpty(last)) segments.pop();
  return restoredLayerIds;
};

const appendCommand = (segments: LocalSegment[], command: Command, fromUndo = false): LayerId[] => {
  const patch = createPatchSegment(command.kind);
  if (command.layerOp != null) {
    patch.layerOps.push({ op: command.layerOp, ...(fromUndo && { fromUndo }) });
  }
  addChangesInPlace(patch.diff, command.changes);
  return appendPatch(segments, patch);
};

const appendSegments = (
  first: readonly LocalSegment[],
  then: readonly LocalSegment[],
): { readonly segments: LocalSegment[]; readonly restoredLayerIds: LayerId[] } => {
  const result = first.map((seg) => (seg.kind === 'patch' ? clonePatchSegment(seg) : seg));
  const restoredLayerIds: LayerId[] = [];
  for (const seg of then) {
    if (seg.kind === 'patch') restoredLayerIds.push(...appendPatch(result, clonePatchSegment(seg)));
    else result.push(seg);
  }
  return { segments: result, restoredLayerIds };
};

const shiftLayerOp = (
  op: LayerOp,
  dx: number,
  dy: number,
  width: number,
  height: number,
): LayerOp => {
  if (op.type !== 'add') return op;
  return {
    ...op,
    layer: { ...op.layer, cells: shiftCells(op.layer.cells, dx, dy, { width, height }) },
  };
};

/** Keeps only what does not depend on the map it was made on. */
const keepLogs = (segments: readonly LocalSegment[], tracker: RebaseTracker): LocalSegment[] => {
  const kept: LocalSegment[] = [];
  for (const seg of segments) {
    if (seg.kind === 'resize') {
      tracker.discardedByRemoteReset = true;
      tracker.droppedPendingResize = true;
      continue;
    }
    if (seg.diff.size > 0 || seg.layerOps.length > 0) tracker.discardedByRemoteReset = true;
    if (seg.logs.length > 0) kept.push({ ...createPatchSegment(), logs: seg.logs });
  }
  return kept;
};

const discardForReplacement = (
  { submitted, pending }: LocalQueues,
  tracker: RebaseTracker,
): LocalQueues => ({
  submitted: keepLogs(submitted, tracker),
  pending: keepLogs(pending, tracker),
});

/**
 * Moves unconfirmed local segments past a remote resize.
 *
 * A local resize is dropped, and what follows it moves back by its offset first, since it was made
 * after that resize. `shift` carries over from one queue to the next.
 */
const transformQueuePastResize = (
  segments: readonly LocalSegment[],
  remoteWidth: number,
  remoteHeight: number,
  shift: { x: number; y: number },
  tracker: RebaseTracker,
): LocalSegment[] => {
  const kept: LocalSegment[] = [];
  for (const seg of segments) {
    if (seg.kind === 'resize') {
      tracker.droppedPendingResize = true;
      shift.x -= seg.dx;
      shift.y -= seg.dy;
      continue;
    }
    const layerOps = seg.layerOps.map((item) => ({
      ...item,
      op: shiftLayerOp(item.op, shift.x, shift.y, remoteWidth, remoteHeight),
    }));
    const diff = new Map<string, CellChange>();
    for (const change of seg.diff.values()) {
      const x = change.x + shift.x;
      const y = change.y + shift.y;
      if (x < 0 || y < 0 || x >= remoteWidth || y >= remoteHeight) {
        tracker.croppedKeys.add(`${change.layer}:${change.x},${change.y}`);
        continue;
      }
      diff.set(changeKey(change.layer, x, y), { ...change, x, y });
    }
    const next: PatchSegment = { ...seg, diff, layerOps };
    if (!isPatchEmpty(next)) kept.push(next);
  }
  return kept;
};

const materializeQueue = (
  base: GridMap,
  segments: readonly LocalSegment[],
  tracker: RebaseTracker,
): { readonly map: GridMap; readonly segments: LocalSegment[] } => {
  let current = base;
  const kept: LocalSegment[] = [];
  for (const seg of segments) {
    switch (seg.kind) {
      case 'resize':
        current = applyResizeStep(current, seg.width, seg.height, seg.dx, seg.dy);
        kept.push(seg);
        break;
      case 'patch': {
        const rebasedLayers = rebaseLayerOps(
          current,
          seg.layerOps.map((item) => item.op),
        );
        const rebased = rebase(rebasedLayers.map, seg.diff);
        tracker.overwrittenCells += rebased.overwritten;
        const remainingLogs = unsavedLogEntries(rebased.map.log, seg.logs);
        let nextMap = rebased.map;
        for (const entry of remainingLogs) {
          nextMap = applyLogEntryToMap(nextMap, entry);
        }
        current = nextMap;
        const nextSeg: PatchSegment = {
          kind: 'patch',
          commandKind: seg.commandKind,
          diff: new Map(rebased.diff),
          layerOps: rebasedLayers.ops.map((op) => ({ op })),
          logs: remainingLogs,
        };
        if (!isPatchEmpty(nextSeg)) kept.push(nextSeg);
        break;
      }
    }
  }
  return { map: current, segments: kept };
};

const segmentsToSteps = (base: GridMap, segments: readonly LocalSegment[]): MapStep[] => {
  let width = base.width;
  let height = base.height;
  const layerIds = new Set(base.layers.map((layer) => layer.id));
  const steps: MapStep[] = [];
  for (const seg of segments) {
    switch (seg.kind) {
      case 'patch': {
        for (const { op } of seg.layerOps) {
          steps.push(encodeLayerOpStep(op, width, height));
          if (op.type === 'add') layerIds.add(op.layer.id);
          else if (op.type === 'remove') layerIds.delete(op.layer.id);
        }
        if (seg.diff.size > 0) {
          const validChanges: CellChange[] = [];
          for (const change of seg.diff.values()) {
            if (
              layerIds.has(change.layer) &&
              change.x >= 0 &&
              change.y >= 0 &&
              change.x < width &&
              change.y < height
            ) {
              validChanges.push(change);
            }
          }
          const cellsStep = encodeCellsStep(seg.commandKind, validChanges, width, height);
          if (cellsStep != null) steps.push(cellsStep);
        }
        for (const entry of seg.logs) {
          steps.push(encodeLogStep(entry));
        }
        break;
      }
      case 'resize':
        steps.push({
          type: 'resize',
          width: seg.width,
          height: seg.height,
          dx: seg.dx,
          dy: seg.dy,
        });
        width = seg.width;
        height = seg.height;
        break;
    }
  }
  return steps;
};

export class GridMapDocumentContent implements DocumentContent {
  readonly mode: SubmissionMode = 'at-seq';

  confirmed: GridMap;
  map: GridMap;
  history: History = emptyHistory;

  private submitted: LocalSegment[] = [];
  private pending: LocalSegment[] = [];
  private locked = false;
  private readonly onConflict?: (notice: GridMapConflictNotice) => void;
  private readonly onChange?: () => void;

  constructor(
    private readonly onEdit: () => void,
    options: GridMapDocumentContentOptions = {},
  ) {
    const initial = options.initialMap ?? createGridMap(24, 16);
    this.confirmed = initial;
    this.map = initial;
    this.onConflict = options.onConflict;
    this.onChange = options.onChange;
  }

  /** While locked, edits do nothing, so whoever shows the map should not offer them. */
  get isLocked(): boolean {
    return this.locked;
  }

  setLocked(locked: boolean): void {
    if (locked === this.locked) return;
    this.locked = locked;
    this.onChange?.();
  }

  canRead(format: number): boolean {
    return format === GRID_MAP_DOCUMENT_FORMAT;
  }

  executeCommand(command: Command): Command | null {
    if (this.locked) return null;
    const resolved = resolveCommand(this.map, command);
    if (resolved == null) return null;
    const edited = execute(this.map, this.history, resolved);
    this.map = edited.map;
    this.history = edited.history;
    appendCommand(this.pending, resolved);
    this.onEdit();
    this.onChange?.();
    return resolved;
  }

  private refreshRedoLayerRemoval(restoredId: LayerId): void {
    const redoIndex = this.history.future.findIndex(
      (entry) => entry.layerOp?.type === 'remove' && entry.layerOp.layer.id === restoredId,
    );
    if (redoIndex < 0) return;
    let mapAtRedo = this.map;
    for (let i = 0; i < redoIndex; i++) {
      const resolved = resolveCommand(mapAtRedo, this.history.future[i]!);
      if (resolved != null) mapAtRedo = applyCommand(mapAtRedo, resolved);
    }
    const liveIndex = mapAtRedo.layers.findIndex((layer) => layer.id === restoredId);
    if (liveIndex < 0) return;
    const redoEntry = this.history.future[redoIndex]!;
    const refreshedRedo: Command = {
      ...redoEntry,
      layerOp: { type: 'remove', layer: mapAtRedo.layers[liveIndex]!, index: liveIndex },
    };
    const future = [...this.history.future];
    future[redoIndex] = refreshedRedo;
    this.history = {
      past: this.history.past,
      future,
    };
  }

  undo(isAllowed?: CommandAllowed): Command | null {
    if (this.locked) return null;
    const edited = undoHistory(this.map, this.history, isAllowed);
    if (edited == null) return null;
    this.map = edited.map;
    this.history = edited.history;
    if (edited.command != null) {
      const restoredLayerIds = appendCommand(this.pending, edited.command, true);
      if (restoredLayerIds.length > 0) {
        // Undo put the layer back as it was when removed, without what others did to it since.
        const subMat = materializeQueue(this.confirmed, this.submitted, createTracker());
        const pendMat = materializeQueue(subMat.map, this.pending, createTracker());
        this.map = pendMat.map;
        for (const restoredId of restoredLayerIds) this.refreshRedoLayerRemoval(restoredId);
      }
      this.onEdit();
    }
    this.onChange?.();
    return edited.command;
  }

  redo(isAllowed?: CommandAllowed): Command | null {
    if (this.locked) return null;
    const edited = redoHistory(this.map, this.history, isAllowed);
    if (edited == null) return null;
    this.map = edited.map;
    this.history = edited.history;
    if (edited.command != null) {
      appendCommand(this.pending, edited.command);
      this.onEdit();
    }
    this.onChange?.();
    return edited.command;
  }

  resize(width: number, height: number, anchor?: ResizeAnchor): void {
    if (this.locked) return;
    if (width === this.map.width && height === this.map.height) return;
    const { dx, dy } = resizeOffset(this.map, width, height, anchor);
    this.map = resizeGridMap(this.map, width, height, anchor);
    this.history = emptyHistory;
    this.pending.push({ kind: 'resize', width, height, dx, dy });
    this.onEdit();
    this.onChange?.();
  }

  appendLog(entry: MapLogEntry): void {
    this.map = applyLogEntryToMap(this.map, entry);
    appendPatch(this.pending, { ...createPatchSegment(), logs: [entry] });
    this.onEdit();
    this.onChange?.();
  }

  load(snapshot: DocumentSnapshot | null, layoutChanged: boolean): void {
    const confirmed = snapshot == null ? createGridMap(24, 16) : decodeGridMapBytes(snapshot.state);
    // What happened in between is unknown, so nothing before this can be undone.
    const tracker = createTracker();
    const queues: LocalQueues = { submitted: this.submitted, pending: this.pending };
    this.settle(
      confirmed,
      layoutChanged ? discardForReplacement(queues, tracker) : queues,
      tracker,
      true,
    );
  }

  receive(
    updates: readonly DocumentUpdate[],
    includesSubmission: boolean,
    confirmedSubmissionId?: string,
  ): void {
    if (updates.length === 0) {
      if (includesSubmission) {
        const hadSubmitted = this.submitted.length > 0;
        this.submitted = [];
        if (hadSubmitted) {
          // Leaves `pending` alone: when a `load` follows, it is still to be replayed on that.
          const nextMap = materializeQueue(this.confirmed, this.pending, createTracker()).map;
          if (!gridMapEquals(this.map, nextMap)) {
            this.map = nextMap;
            this.onChange?.();
          }
        }
      }
      return;
    }

    const tracker = createTracker();
    const owned: OwnedCells = new WeakSet();
    let nextConfirmed = this.confirmed;
    let submitted = this.submitted;
    let pending = this.pending;
    let clearedHistory = false;
    let sawOwnSubmission = false;

    for (const update of updates) {
      const steps = decodeMapStepsBytes(update.payload);
      const isOwn =
        includesSubmission &&
        confirmedSubmissionId != null &&
        update.submissionId === confirmedSubmissionId;

      if (isOwn) {
        sawOwnSubmission = true;
        for (const step of steps) nextConfirmed = applyMapStep(nextConfirmed, step, owned);
        submitted = [];
        continue;
      }

      for (const step of steps) {
        nextConfirmed = applyMapStep(nextConfirmed, step, owned);
        if (step.type === 'replace') {
          clearedHistory = true;
          ({ submitted, pending } = discardForReplacement({ submitted, pending }, tracker));
        } else if (step.type === 'resize') {
          clearedHistory = true;
          const shift = { x: step.dx, y: step.dy };
          submitted = transformQueuePastResize(
            submitted,
            nextConfirmed.width,
            nextConfirmed.height,
            shift,
            tracker,
          );
          pending = transformQueuePastResize(
            pending,
            nextConfirmed.width,
            nextConfirmed.height,
            shift,
            tracker,
          );
        }
      }
    }

    if (includesSubmission && !sawOwnSubmission) {
      submitted = [];
    }
    this.settle(nextConfirmed, { submitted, pending }, tracker, clearedHistory);
  }

  /** Replays the unconfirmed edits on the new confirmed map and reports what did not survive. */
  private settle(
    confirmed: GridMap,
    queues: LocalQueues,
    tracker: RebaseTracker,
    clearHistory = false,
  ): void {
    const prevMap = this.map;
    const prevHistory = this.history;
    if (clearHistory) this.history = emptyHistory;
    const submitted = materializeQueue(confirmed, queues.submitted, tracker);
    const pending = materializeQueue(submitted.map, queues.pending, tracker);
    this.confirmed = confirmed;
    this.submitted = submitted.segments;
    this.pending = pending.segments;
    if (!gridMapEquals(prevMap, pending.map)) {
      this.map = pending.map;
    }
    const notice = trackerToNotice(tracker);
    const hasConflict = hasAnyConflict(notice);
    if (hasConflict) this.onConflict?.(notice);
    if (this.map !== prevMap || this.history !== prevHistory || hasConflict) {
      this.onChange?.();
    }
  }

  takeSubmission(): Submission | null {
    if (this.pending.length === 0) return null;
    const steps = segmentsToSteps(this.confirmed, this.pending);
    if (steps.length === 0) {
      this.pending = [];
      this.submitted = [];
      return null;
    }
    this.submitted = this.pending;
    this.pending = [];
    const payload = encodeMapSteps(steps);
    if (payload.byteLength > GRID_MAP_OFFLINE_REPLACE_BYTES) {
      return {
        format: GRID_MAP_DOCUMENT_FORMAT,
        payload: encodeMapSteps([encodeReplaceStep(this.map)]),
      };
    }
    return { format: GRID_MAP_DOCUMENT_FORMAT, payload };
  }

  withdrawSubmission(): void {
    if (this.submitted.length === 0) return;
    const merged = appendSegments(this.submitted, this.pending);
    this.pending = merged.segments;
    this.submitted = [];
    if (merged.restoredLayerIds.length > 0) {
      const prevMap = this.map;
      const prevHistory = this.history;
      const nextMap = materializeQueue(this.confirmed, this.pending, createTracker()).map;
      if (!gridMapEquals(prevMap, nextMap)) this.map = nextMap;
      for (const restoredId of merged.restoredLayerIds) this.refreshRedoLayerRemoval(restoredId);
      if (this.map !== prevMap || this.history !== prevHistory) {
        this.onChange?.();
      }
    }
  }
}

const RESTORE_ATTEMPTS = 2;

/**
 * Has the server restore a version, and resolves to whether the map shows it. `restore` is asked
 * again when its response was lost, so the server has to carry out the same request only once.
 *
 * The map is locked meanwhile: what someone draws before the restored map arrives would be on
 * neither the backup nor the restored map.
 */
export const restoreGridMapVersion = async (
  session: Pick<DocumentSession<GridMapDocumentContent>, 'content' | 'flush' | 'catchUp'>,
  restore: () => Promise<Outcome<{ readonly seq: number }>>,
): Promise<boolean> => {
  const { content } = session;
  if (content.isLocked) return false;
  content.setLocked(true);
  try {
    if (!(await session.flush())) return false;
    for (let attempt = 0; attempt < RESTORE_ATTEMPTS; attempt += 1) {
      const outcome = await restore();
      if (outcome.kind === 'ok') return await session.catchUp(outcome.value.seq);
      if (outcome.kind === 'refused') return false;
    }
    return false;
  } finally {
    content.setLocked(false);
  }
};
