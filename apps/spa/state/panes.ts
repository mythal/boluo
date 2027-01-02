import { clamp } from '@boluo/utils/number';
import {
  decodePaneToken,
  encodePaneToken,
  getPaneDescriptor,
  getPaneIdentityKey,
  isValidPaneData,
  type PaneData,
  type PaneSizeSpec,
} from './pane-specs';
import type {
  CanvasSize,
  ColumnId,
  DockedLayout,
  DockedSlot,
  FloatId,
  FloatingPane,
  FloatingPresentation,
  FocusedLayer,
  MainSubLayout,
  MainSubSlot,
  NonEmptyArray,
  PaneColumnPosition,
  PaneInstanceId,
  PaneNode,
  PanePlacement,
  PaneSlot,
  SubPaneHistory,
  TiledColumn,
  TiledDropTarget,
  TiledLayout,
  ColumnSlot,
  VerticalPaneSplit,
  VerticalSplitTarget,
  WorkspaceCanvas,
  WorkspaceCommand,
  WorkspaceState,
} from './view.types';

export const DEFAULT_SUB_PANE_WIDTH = 380;
export const MIN_SUB_PANE_WIDTH = 300;
export const INLINE_SUB_PANE_MIN_WIDTH = 900;
export const DEFAULT_BOTTOM_RATIO = 0.45;
export const MIN_BOTTOM_RATIO = 0.25;
export const MAX_BOTTOM_RATIO = 0.75;
export const MIN_FLOATING_WIDTH = 280;
export const MIN_FLOATING_HEIGHT = 240;
/** Low enough to leave the buttons in a pane header and in the channel topic uncovered. */
const FLOATING_INITIAL_TOP = 96;

const MIN_MAIN_PANE_REMAINDER = 320;
const OVERLAY_SUB_PANE_INSET = 48;
const MAX_INLINE_SUB_PANE_RATIO = 0.65;
const TILED_COLUMN_CANVAS_INSET = 16;
const FLOATING_CANVAS_INSET = 24;
const MAX_FLOATING_WIDTH_RATIO = 0.85;
const MAX_FLOATING_HEIGHT_RATIO = 0.92;
const BASE_FLOATING_Z_INDEX = 2;
const MAX_SUB_HISTORY = 20;

export const getFloatingMaxWidth = (canvasWidth: number): number =>
  Math.max(
    MIN_FLOATING_WIDTH,
    Math.min(
      canvasWidth - FLOATING_CANVAS_INSET,
      Math.round(canvasWidth * MAX_FLOATING_WIDTH_RATIO),
    ),
  );

export const getFloatingMaxHeight = (canvasHeight: number): number =>
  Math.max(
    MIN_FLOATING_HEIGHT,
    Math.min(
      canvasHeight - FLOATING_CANVAS_INSET,
      Math.round(canvasHeight * MAX_FLOATING_HEIGHT_RATIO),
    ),
  );
const FALLBACK_DESKTOP_CANVAS: CanvasSize = { width: 1024, height: 760 };
const FALLBACK_MOBILE_CANVAS: CanvasSize = { width: 390, height: 760 };

export const resolveFallbackCanvasSize = (isMobile: boolean): CanvasSize =>
  isMobile ? FALLBACK_MOBILE_CANVAS : FALLBACK_DESKTOP_CANVAS;

let paneInstanceCounter = 1;
let columnIdCounter = 1;
let floatIdCounter = 1;
let noticeIdCounter = 1;

const isIsolatedPaneNode = (node: PaneNode): boolean => node.isolated === true;

const isCanonicalPaneNode = (node: PaneNode): boolean => !isIsolatedPaneNode(node);

const hasCanonicalNode = (
  existingNodes: PaneNode[],
  data: PaneData,
  excludeInstanceId?: PaneInstanceId,
): boolean =>
  existingNodes.some(
    (node) =>
      node.instanceId !== excludeInstanceId &&
      isSamePane(node.data, data) &&
      isCanonicalPaneNode(node),
  );

export const createPaneNode = (
  data: PaneData,
  instanceId?: PaneInstanceId,
  isolated = false,
): PaneNode => {
  const resolvedId = instanceId ?? `p${paneInstanceCounter++}`;
  return isolated
    ? { instanceId: resolvedId, data, isolated: true }
    : { instanceId: resolvedId, data };
};

const allocateWorkspacePaneNode = (
  state: WorkspaceState,
  data: PaneData,
  excludeInstanceId?: PaneInstanceId,
): PaneNode => {
  const isolated =
    canDuplicatePane(data) &&
    hasCanonicalNode(collectWorkspaceNodes(state), data, excludeInstanceId);
  return createPaneNode(data, undefined, isolated);
};

const nextColumnId = (existing?: TiledColumn[]): ColumnId => {
  const used = existing ? new Set(existing.map((c) => c.id)) : null;
  let candidate = `c${columnIdCounter++}`;
  while (used?.has(candidate)) {
    candidate = `c${columnIdCounter++}`;
  }
  return candidate;
};

const nextFloatId = (existing?: FloatingPane[]): FloatId => {
  const used = existing ? new Set(existing.map((f) => f.id)) : null;
  let candidate = `f${floatIdCounter++}`;
  while (used?.has(candidate)) {
    candidate = `f${floatIdCounter++}`;
  }
  return candidate;
};

const nextNoticeId = (): string => `notice-${noticeIdCounter++}`;

const isNonEmpty = <T>(items: T[]): items is NonEmptyArray<T> => items.length > 0;

const mapNonEmpty = <T, U>(
  items: NonEmptyArray<T>,
  fn: (item: T, index: number) => U,
): NonEmptyArray<U> => {
  const [first, ...rest] = items;
  return [fn(first, 0), ...rest.map((item, idx) => fn(item, idx + 1))];
};

const appendNonEmpty = <T>(items: T[], last: T): NonEmptyArray<T> =>
  items.length === 0 ? [last] : [items[0]!, ...items.slice(1), last];

const insertNonEmpty = <T>(
  items: NonEmptyArray<T>,
  index: number,
  inserted: T,
): NonEmptyArray<T> => {
  const copy: T[] = [...items];
  copy.splice(clamp(index, 0, copy.length), 0, inserted);
  return [copy[0]!, ...copy.slice(1)];
};

const replaceAtNonEmpty = <T>(
  items: NonEmptyArray<T>,
  index: number,
  replacement: T,
): NonEmptyArray<T> => mapNonEmpty(items, (item, idx) => (idx === index ? replacement : item));

export const isSamePane = (a: PaneData, b: PaneData): boolean =>
  getPaneIdentityKey(a) === getPaneIdentityKey(b);

const getPaneRole = (pane: PaneData) => getPaneDescriptor(pane.type).role;

export const getDockedArea = (pane: PaneData): 'main' | 'sub' =>
  getPaneRole(pane) === 'main' ? 'main' : 'sub';

export const canDuplicatePane = (pane: PaneData): boolean =>
  getPaneDescriptor(pane.type).canDuplicate ?? false;

const getPaneSizeSpec = (pane: PaneData): PaneSizeSpec => getPaneDescriptor(pane.type).size;

export const getColumnSizeSpec = (column: TiledColumn): PaneSizeSpec => {
  if (column.body.kind === 'single') {
    return getPaneSizeSpec(column.body.pane.data);
  }
  const topSpec = getPaneSizeSpec(column.body.top.data);
  const bottomSpec = getPaneSizeSpec(column.body.bottom.data);
  return {
    minWidth: Math.max(topSpec.minWidth, bottomSpec.minWidth),
    preferredWidth: Math.max(topSpec.preferredWidth, bottomSpec.preferredWidth),
    maxWidth:
      topSpec.maxWidth == null || bottomSpec.maxWidth == null
        ? null
        : Math.max(topSpec.maxWidth, bottomSpec.maxWidth),
    preferredHeightRatio: Math.max(topSpec.preferredHeightRatio, bottomSpec.preferredHeightRatio),
  };
};

export const getSubPaneMaxWidth = (canvasWidth: number, isOverlay: boolean): number => {
  if (isOverlay) {
    return Math.max(MIN_SUB_PANE_WIDTH, canvasWidth - OVERLAY_SUB_PANE_INSET);
  }
  return Math.max(
    MIN_SUB_PANE_WIDTH,
    Math.min(
      canvasWidth - MIN_MAIN_PANE_REMAINDER,
      Math.round(canvasWidth * MAX_INLINE_SUB_PANE_RATIO),
    ),
  );
};

export const isSubPaneCoveringMain = (canvas: WorkspaceCanvas): boolean =>
  canvas.isMobile || canvas.width < INLINE_SUB_PANE_MIN_WIDTH;

export const getTiledColumnMaxWidth = (column: TiledColumn, canvasWidth: number): number => {
  const spec = getColumnSizeSpec(column);
  const canvasCap = Math.max(spec.minWidth, canvasWidth - TILED_COLUMN_CANVAS_INSET);
  return Math.round(spec.maxWidth == null ? canvasCap : Math.min(spec.maxWidth, canvasCap));
};

export const getTiledColumnWidth = (column: TiledColumn, canvasWidth: number): number => {
  const spec = getColumnSizeSpec(column);
  const maxAllowed = getTiledColumnMaxWidth(column, canvasWidth);
  const desired = column.customWidth ?? spec.preferredWidth;
  return Math.round(clamp(desired, Math.min(spec.minWidth, maxAllowed), maxAllowed));
};

export const isSamePaneSlot = (a: PaneSlot | null, b: PaneSlot | null): boolean => {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'column' && b.kind === 'column') {
    return a.columnId === b.columnId && a.position === b.position;
  }
  if (a.kind === 'floating' && b.kind === 'floating') {
    return a.floatId === b.floatId;
  }
  return true;
};

export const getSplitTop = (split: VerticalPaneSplit | null): PaneNode | null =>
  split == null ? null : split.kind === 'single' ? split.pane : split.top;

export const getSplitBottom = (split: VerticalPaneSplit | null): PaneNode | null =>
  split?.kind === 'split' ? split.bottom : null;

export const getColumnTopNode = (col: TiledColumn): PaneNode =>
  col.body.kind === 'single' ? col.body.pane : col.body.top;

export const getColumnBottomNode = (col: TiledColumn): PaneNode | null => getSplitBottom(col.body);

const swapVerticalSplit = (split: VerticalPaneSplit): VerticalPaneSplit =>
  split.kind === 'split' ? { ...split, top: split.bottom, bottom: split.top } : split;

const setVerticalSplitRatio = (split: VerticalPaneSplit, ratio: number): VerticalPaneSplit => {
  if (split.kind !== 'split') return split;
  const bottomRatio = clamp(ratio, MIN_BOTTOM_RATIO, MAX_BOTTOM_RATIO);
  return bottomRatio === split.bottomRatio ? split : { ...split, bottomRatio };
};

const replaceSplitTop = (split: VerticalPaneSplit | null, top: PaneNode): VerticalPaneSplit =>
  split?.kind === 'split' ? { ...split, top } : { kind: 'single', pane: top };

const removeSplitTop = (split: VerticalPaneSplit | null): VerticalPaneSplit | null =>
  split?.kind === 'split' ? { kind: 'single', pane: split.bottom } : null;

const attachSplitBottom = (
  split: VerticalPaneSplit | null,
  bottom: PaneNode,
  ratio = DEFAULT_BOTTOM_RATIO,
): VerticalPaneSplit => {
  const top = getSplitTop(split);
  if (!top) return { kind: 'single', pane: bottom };
  return {
    kind: 'split',
    top,
    bottom,
    bottomRatio: clamp(ratio, MIN_BOTTOM_RATIO, MAX_BOTTOM_RATIO),
  };
};

const withSubCurrent = (
  history: SubPaneHistory,
  current: PaneNode,
  drop: (pane: PaneData) => boolean,
): SubPaneHistory => ({
  back: history.back.filter((data) => !drop(data)),
  current,
  forward: history.forward.filter((data) => !drop(data)),
});

export const makeSingletonSubHistory = (current: PaneNode): SubPaneHistory => ({
  back: [],
  current,
  forward: [],
});

export const subHistoryToItems = (history: SubPaneHistory): PaneData[] => [
  ...history.back,
  history.current.data,
  ...history.forward,
];

export const subHistoryActiveIndex = (history: SubPaneHistory): number => history.back.length;

export const subHistoryCount = (history: SubPaneHistory): number =>
  history.back.length + 1 + history.forward.length;

const stepSubHistory = (
  state: WorkspaceState,
  history: SubPaneHistory,
  delta: -1 | 1,
): SubPaneHistory => {
  if (delta === -1) {
    if (history.back.length === 0) return history;
    const targetData = history.back[history.back.length - 1]!;
    const nextCurrent = allocateWorkspacePaneNode(state, targetData, history.current.instanceId);
    return {
      back: history.back.slice(0, -1),
      current: nextCurrent,
      forward: [history.current.data, ...history.forward],
    };
  }
  if (history.forward.length === 0) return history;
  const [targetData, ...restForward] = history.forward;
  const nextCurrent = allocateWorkspacePaneNode(state, targetData!, history.current.instanceId);
  return {
    back: [...history.back, history.current.data].slice(-MAX_SUB_HISTORY),
    current: nextCurrent,
    forward: restForward,
  };
};

const jumpSubHistory = (
  state: WorkspaceState,
  history: SubPaneHistory,
  index: number,
): SubPaneHistory => {
  const items = subHistoryToItems(history);
  const activeIdx = subHistoryActiveIndex(history);
  if (index < 0 || index >= items.length || index === activeIdx) return history;
  const nextCurrent = allocateWorkspacePaneNode(state, items[index]!, history.current.instanceId);
  return {
    back: items.slice(0, index),
    current: nextCurrent,
    forward: items.slice(index + 1),
  };
};

const openInSubHistory = (history: SubPaneHistory | null, node: PaneNode): SubPaneHistory => {
  if (!history) return makeSingletonSubHistory(node);
  if (isSamePane(history.current.data, node.data)) {
    return { ...history, current: node };
  }
  const nextBack = [
    ...history.back.filter((item) => !isSamePane(item, node.data)),
    history.current.data,
  ].slice(-MAX_SUB_HISTORY);
  return {
    back: nextBack,
    current: node,
    forward: [],
  };
};

const defaultMainSubFocus = (
  main: VerticalPaneSplit | null,
  sub: SubPaneHistory | null,
): MainSubSlot => (main == null && sub != null ? { kind: 'sub' } : { kind: 'main' });

const resolveMainSubFocus = (
  main: VerticalPaneSplit | null,
  sub: SubPaneHistory | null,
  desired: MainSubSlot,
): MainSubSlot => {
  if (desired.kind === 'main-bottom') {
    if (main?.kind === 'split') return desired;
    return defaultMainSubFocus(main, sub);
  }
  if (desired.kind === 'sub') {
    return sub != null ? desired : { kind: 'main' };
  }
  return { kind: 'main' };
};

export const makeMainSubLayout = (
  main: VerticalPaneSplit | null,
  sub: SubPaneHistory | null,
  desiredFocus?: MainSubSlot,
): MainSubLayout => {
  return {
    mode: 'main-sub',
    main,
    sub,
    focusedSlot: resolveMainSubFocus(main, sub, desiredFocus ?? defaultMainSubFocus(main, sub)),
  };
};

const resolveTiledFocus = (
  columns: NonEmptyArray<TiledColumn>,
  desired?: ColumnSlot,
): ColumnSlot => {
  if (desired) {
    const col = columns.find((c) => c.id === desired.columnId);
    if (col) {
      const position: PaneColumnPosition =
        desired.position === 'bottom' && col.body.kind === 'split' ? 'bottom' : 'top';
      return { kind: 'column', columnId: col.id, position };
    }
  }
  return { kind: 'column', columnId: columns[0].id, position: 'top' };
};

const makeTiledLayout = (
  columns: NonEmptyArray<TiledColumn>,
  desiredFocus?: ColumnSlot,
): TiledLayout => ({
  mode: 'tiled',
  columns,
  focusedSlot: resolveTiledFocus(columns, desiredFocus),
});

const createEmptyLayout = (): MainSubLayout => ({
  mode: 'main-sub',
  main: null,
  sub: null,
  focusedSlot: { kind: 'main' },
});

export const createEmptyWorkspace = (): WorkspaceState => ({
  layout: createEmptyLayout(),
  floats: [],
  modal: null,
  focusedLayer: 'layout',
  notice: null,
});

export const getTopExpandedFloat = (floats: FloatingPane[]): FloatingPane | null => {
  let top: FloatingPane | null = null;
  let topZ = -Infinity;
  for (const fp of floats) {
    if (fp.presentation.kind === 'expanded' && fp.presentation.zIndex > topZ) {
      top = fp;
      topZ = fp.presentation.zIndex;
    }
  }
  return top;
};

const resolveFocusedLayer = (floats: FloatingPane[], preferFloating: boolean): FocusedLayer =>
  preferFloating && getTopExpandedFloat(floats) != null ? 'floating' : 'layout';

export const getFocusedSlot = (state: WorkspaceState): PaneSlot => {
  if (state.modal != null) {
    return { kind: 'modal' };
  }
  if (state.focusedLayer === 'floating') {
    const topFloat = getTopExpandedFloat(state.floats);
    if (topFloat) {
      return { kind: 'floating', floatId: topFloat.id };
    }
  }
  return state.layout.focusedSlot;
};

export const getPaneNodeAtSlot = (
  state: WorkspaceState,
  slot: PaneSlot | null,
): PaneNode | null => {
  if (!slot) return null;
  if (slot.kind === 'modal') {
    return state.modal;
  }
  if (slot.kind === 'floating') {
    return state.floats.find((f) => f.id === slot.floatId)?.node ?? null;
  }
  if (state.layout.mode === 'main-sub') {
    if (slot.kind === 'main') return getSplitTop(state.layout.main);
    if (slot.kind === 'main-bottom') return getSplitBottom(state.layout.main);
    if (slot.kind === 'sub') return state.layout.sub?.current ?? null;
    return null;
  }
  if (slot.kind === 'column') {
    const col = state.layout.columns.find((c) => c.id === slot.columnId);
    if (!col) return null;
    return slot.position === 'bottom' ? getColumnBottomNode(col) : getColumnTopNode(col);
  }
  return null;
};

export const isPaneAtSlot = (
  state: WorkspaceState,
  slot: PaneSlot | null,
  expected: PaneData,
): boolean => {
  const node = getPaneNodeAtSlot(state, slot);
  return node != null && isSamePane(node.data, expected);
};

export const countLayoutVisiblePanes = (layout: DockedLayout): number => {
  if (layout.mode === 'main-sub') {
    const mainCount = layout.main == null ? 0 : layout.main.kind === 'single' ? 1 : 2;
    return mainCount + (layout.sub != null ? 1 : 0);
  }
  return layout.columns.reduce((sum, col) => sum + (col.body.kind === 'split' ? 2 : 1), 0);
};

const findDockedPaneSlot = (layout: DockedLayout, target: PaneData): DockedSlot | null => {
  if (layout.mode === 'main-sub') {
    const top = getSplitTop(layout.main);
    if (top && isSamePane(top.data, target)) return { kind: 'main' };
    const bottom = getSplitBottom(layout.main);
    if (bottom && isSamePane(bottom.data, target)) return { kind: 'main-bottom' };
    if (layout.sub && isSamePane(layout.sub.current.data, target)) {
      return { kind: 'sub' };
    }
    return null;
  }
  for (const col of layout.columns) {
    if (isSamePane(getColumnTopNode(col).data, target)) {
      return { kind: 'column', columnId: col.id, position: 'top' };
    }
    const bottom = getColumnBottomNode(col);
    if (bottom && isSamePane(bottom.data, target)) {
      return { kind: 'column', columnId: col.id, position: 'bottom' };
    }
  }
  return null;
};

export const listActiveDockedNodes = (layout: DockedLayout): PaneNode[] => {
  const nodes: PaneNode[] = [];
  if (layout.mode === 'main-sub') {
    const top = getSplitTop(layout.main);
    const bottom = getSplitBottom(layout.main);
    if (top) nodes.push(top);
    if (bottom) nodes.push(bottom);
    if (layout.sub) nodes.push(layout.sub.current);
  } else {
    for (const col of layout.columns) {
      nodes.push(getColumnTopNode(col));
      const bottom = getColumnBottomNode(col);
      if (bottom) nodes.push(bottom);
    }
  }
  return nodes;
};

export const listOpenPanes = (state: WorkspaceState): PaneData[] =>
  [
    ...listActiveDockedNodes(state.layout),
    ...state.floats.map((fp) => fp.node),
    ...(state.modal ? [state.modal] : []),
  ].map((node) => node.data);

export const uniqueChannelIds = (panes: PaneData[]): string[] => {
  const ids = new Set<string>();
  for (const pane of panes) {
    if (pane.type === 'CHANNEL') ids.add(pane.channelId);
  }
  return [...ids];
};

export const listVisibleChannelIds = (
  state: WorkspaceState,
  displayMode: 'desktop' | 'mobile',
  tiledVisibleColumnIds?: ReadonlySet<ColumnId> | null,
): string[] => {
  const expanded: PaneData[] = [];

  if (displayMode === 'mobile') {
    const main = state.layout.mode === 'main-sub' ? state.layout.main : null;
    const top = getSplitTop(main);
    const bottom = getSplitBottom(main);
    if (top) expanded.push(top.data);
    if (bottom) expanded.push(bottom.data);

    const topExpandedFloat = getTopExpandedFloat(state.floats);
    if (topExpandedFloat) {
      expanded.push(topExpandedFloat.node.data);
    } else if (state.layout.mode === 'main-sub' && state.layout.sub != null) {
      expanded.push(state.layout.sub.current.data);
    }
  } else {
    if (state.layout.mode === 'tiled' && tiledVisibleColumnIds != null) {
      for (const col of state.layout.columns) {
        if (!tiledVisibleColumnIds.has(col.id)) continue;
        expanded.push(getColumnTopNode(col).data);
        const bottom = getColumnBottomNode(col);
        if (bottom) expanded.push(bottom.data);
      }
    } else {
      for (const node of listActiveDockedNodes(state.layout)) {
        expanded.push(node.data);
      }
    }
    for (const fp of state.floats) {
      if (fp.presentation.kind === 'expanded') {
        expanded.push(fp.node.data);
      }
    }
  }

  return uniqueChannelIds(expanded);
};

const collectWorkspaceNodes = (state: WorkspaceState): PaneNode[] => {
  const nodes = listActiveDockedNodes(state.layout);
  for (const fp of state.floats) {
    nodes.push(fp.node);
  }
  if (state.modal) {
    nodes.push(state.modal);
  }
  return nodes;
};

export const collectReachableWorkspaceNodes = (state: WorkspaceState): PaneNode[] => {
  const nodes = collectWorkspaceNodes(state);
  if (state.notice) {
    nodes.push(...listActiveDockedNodes(state.notice.previousLayout));
  }
  return nodes;
};

const URL_SPLIT_SEPARATOR = '..';
const LAYOUT_URL_KEYS = ['m', 'mb', 's', 't'] as const;
// Cleared on write; only `panes` is still read.
const LEGACY_LAYOUT_URL_KEYS = ['panes', 'layout'] as const;

export const clearLayoutUrlParams = (params: URLSearchParams) => {
  for (const key of [...LAYOUT_URL_KEYS, ...LEGACY_LAYOUT_URL_KEYS]) params.delete(key);
};

export const singlePaneUrlParams = (pane: PaneData, routeSpaceId?: string): URLSearchParams =>
  new URLSearchParams([
    [getDockedArea(pane) === 'main' ? 'm' : 's', encodePaneToken(pane, routeSpaceId)],
  ]);

const translateLegacyPanesParam = (rawPanes: string, routeSpaceId?: string): URLSearchParams => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawPanes);
  } catch {
    return new URLSearchParams();
  }
  const panes = Array.isArray(parsed) ? parsed.filter(isValidPaneData) : [];
  if (panes.length === 1) return singlePaneUrlParams(panes[0]!, routeSpaceId);
  const params = new URLSearchParams();
  if (panes.length === 2) {
    const [first, second] = panes as [PaneData, PaneData];
    const [main, sub] =
      getDockedArea(first) !== 'main' && getDockedArea(second) === 'main'
        ? [second, first]
        : [first, second];
    params.set('m', encodePaneToken(main, routeSpaceId));
    params.set('s', encodePaneToken(sub, routeSpaceId));
  } else {
    for (const pane of panes) params.append('t', encodePaneToken(pane, routeSpaceId));
  }
  return params;
};

export const extractLayoutUrlParams = (hash: string): string => {
  const src = new URLSearchParams(hash);
  const out = new URLSearchParams();
  for (const key of LAYOUT_URL_KEYS) {
    for (const value of src.getAll(key)) {
      if (value) out.append(key, value);
    }
  }
  const compact = out.toString();
  if (compact) return compact;
  const legacyPanes = src.get('panes');
  if (!legacyPanes) return '';
  const route = src.get('route');
  const routeSpaceId = route && route !== 'HOME' ? route : undefined;
  return translateLegacyPanesParam(legacyPanes, routeSpaceId).toString();
};

export const serializeUrlLayout = (layout: DockedLayout, routeSpaceId?: string): string => {
  const params = new URLSearchParams();
  if (layout.mode === 'main-sub') {
    const main = getSplitTop(layout.main)?.data;
    const mainBottom = getSplitBottom(layout.main)?.data;
    const sub = layout.sub?.current.data;
    if (main) {
      params.set('m', encodePaneToken(main, routeSpaceId));
      if (mainBottom) {
        params.set('mb', encodePaneToken(mainBottom, routeSpaceId));
      }
    }
    if (sub) {
      params.set('s', encodePaneToken(sub, routeSpaceId));
    }
    return params.toString();
  }
  for (const col of layout.columns) {
    const top = encodePaneToken(getColumnTopNode(col).data, routeSpaceId);
    const bottom = getColumnBottomNode(col)?.data;
    const token = bottom
      ? `${top}${URL_SPLIT_SEPARATOR}${encodePaneToken(bottom, routeSpaceId)}`
      : top;
    params.append('t', token);
  }
  return params.toString();
};

const parseLayoutFromUrl = (
  raw: string,
  previousState?: WorkspaceState | null,
  routeSpaceId?: string,
): DockedLayout => {
  if (!raw) return createEmptyLayout();

  const params = new URLSearchParams(raw);

  const nodePool = new Map<string, PaneNode[]>();
  if (previousState) {
    for (const node of collectWorkspaceNodes(previousState)) {
      const key = getPaneIdentityKey(node.data);
      const list = nodePool.get(key);
      if (list) list.push(node);
      else nodePool.set(key, [node]);
    }
  }

  const allocatedNodes: PaneNode[] = [];
  const acquireNode = (data: PaneData): PaneNode => {
    const key = getPaneIdentityKey(data);
    const reused = nodePool.get(key)?.shift();
    const isolated = reused
      ? isIsolatedPaneNode(reused)
      : canDuplicatePane(data) && hasCanonicalNode(allocatedNodes, data);
    const node = createPaneNode(data, reused?.instanceId, isolated);
    allocatedNodes.push(node);
    return node;
  };

  const tiledEntries = params.getAll('t');
  if (tiledEntries.length > 0) {
    const prevColByTopInstance = new Map<PaneInstanceId, TiledColumn>();
    if (previousState?.layout.mode === 'tiled') {
      for (const col of previousState.layout.columns) {
        prevColByTopInstance.set(getColumnTopNode(col).instanceId, col);
      }
    }
    const usedColIds = new Set<ColumnId>();
    const columns: TiledColumn[] = [];
    for (let i = 0; i < tiledEntries.length; i++) {
      const parts = tiledEntries[i]!.split(URL_SPLIT_SEPARATOR);
      if (parts.length > 2) continue;
      const topData = decodePaneToken(parts[0], routeSpaceId);
      if (!topData) continue;
      const bottomData = parts[1] ? decodePaneToken(parts[1], routeSpaceId) : null;
      const topNode = acquireNode(topData);
      const prevCol = prevColByTopInstance.get(topNode.instanceId);
      const bottomRatio =
        prevCol?.body.kind === 'split' ? prevCol.body.bottomRatio : DEFAULT_BOTTOM_RATIO;
      const body: VerticalPaneSplit = bottomData
        ? {
            kind: 'split',
            top: topNode,
            bottom: acquireNode(bottomData),
            bottomRatio,
          }
        : { kind: 'single', pane: topNode };
      const fallbackId = `c${i}`;
      const colId =
        prevCol && !usedColIds.has(prevCol.id)
          ? prevCol.id
          : !usedColIds.has(fallbackId)
            ? fallbackId
            : nextColumnId(columns);
      usedColIds.add(colId);
      columns.push({
        id: colId,
        body,
        ...(prevCol?.customWidth != null ? { customWidth: prevCol.customWidth } : {}),
      });
    }
    if (isNonEmpty(columns)) {
      const desiredFocus =
        previousState?.layout.mode === 'tiled' ? previousState.layout.focusedSlot : undefined;
      return makeTiledLayout(columns, desiredFocus);
    }
    return createEmptyLayout();
  }

  if (params.has('m') || params.has('s')) {
    const mainData = decodePaneToken(params.get('m'), routeSpaceId);
    const mainBottomData = mainData ? decodePaneToken(params.get('mb'), routeSpaceId) : null;
    const subData = decodePaneToken(params.get('s'), routeSpaceId);
    const prevMainRatio =
      previousState?.layout.mode === 'main-sub' && previousState.layout.main?.kind === 'split'
        ? previousState.layout.main.bottomRatio
        : DEFAULT_BOTTOM_RATIO;
    const main: VerticalPaneSplit | null = mainData
      ? mainBottomData
        ? {
            kind: 'split',
            top: acquireNode(mainData),
            bottom: acquireNode(mainBottomData),
            bottomRatio: prevMainRatio,
          }
        : { kind: 'single', pane: acquireNode(mainData) }
      : null;
    const sub: SubPaneHistory | null = subData
      ? makeSingletonSubHistory(acquireNode(subData))
      : null;
    return makeMainSubLayout(main, sub);
  }

  return createEmptyLayout();
};

export const rehydrateWorkspaceFromUrl = (
  raw: string,
  previousState?: WorkspaceState | null,
  routeSpaceId?: string,
): WorkspaceState => {
  const layout = parseLayoutFromUrl(raw, previousState, routeSpaceId);
  if (!previousState) {
    return { layout, floats: [], modal: null, focusedLayer: 'layout', notice: null };
  }
  const layoutInstanceIds = new Set(listActiveDockedNodes(layout).map((n) => n.instanceId));
  const survivingFloats = previousState.floats.filter(
    (fp) => !fp.fromAutoFold && !layoutInstanceIds.has(fp.node.instanceId),
  );
  return {
    layout,
    floats: survivingFloats,
    modal: null,
    focusedLayer: resolveFocusedLayer(survivingFloats, previousState.focusedLayer === 'floating'),
    notice: null,
  };
};

export const serializeAutoFoldedLayout = (state: WorkspaceState, routeSpaceId?: string): string => {
  const autoFolded = state.floats.filter((fp) => fp.fromAutoFold);
  if (autoFolded.length === 0 || state.layout.mode !== 'main-sub') {
    return serializeUrlLayout(state.layout, routeSpaceId);
  }
  const columns = unfoldMainSubColumns(state.layout);
  for (const fp of autoFolded) {
    columns.push({
      id: `af${columns.length}`,
      body: { kind: 'single', pane: fp.node },
    });
  }
  if (!isNonEmpty(columns)) {
    return serializeUrlLayout(state.layout, routeSpaceId);
  }
  return serializeUrlLayout(
    makeTiledLayout(columns, { kind: 'column', columnId: columns[0].id, position: 'top' }),
    routeSpaceId,
  );
};

const unfoldMainSubColumns = (layout: MainSubLayout): TiledColumn[] => {
  const columns: TiledColumn[] = [];
  const seen = new Set<string>();

  if (layout.main != null) {
    columns.push({ id: 'c0', body: layout.main });
    const top = getSplitTop(layout.main);
    const bottom = getSplitBottom(layout.main);
    if (top) seen.add(getPaneIdentityKey(top.data));
    if (bottom) seen.add(getPaneIdentityKey(bottom.data));
  }

  if (layout.sub != null) {
    const item = layout.sub.current;
    const key = getPaneIdentityKey(item.data);
    if (!seen.has(key)) {
      seen.add(key);
      columns.push({
        id: columns.length === 0 ? 'c0' : nextColumnId(columns),
        body: { kind: 'single', pane: item },
      });
    }
  }

  return columns;
};

const foldTiledToMainSub = (
  tiled: TiledLayout,
): { layout: MainSubLayout; extraNodes: PaneNode[] } => {
  const entries: Array<{ node: PaneNode; isFocused: boolean }> = [];
  for (const col of tiled.columns) {
    entries.push({
      node: getColumnTopNode(col),
      isFocused: tiled.focusedSlot.columnId === col.id && tiled.focusedSlot.position === 'top',
    });
    const bottomNode = getColumnBottomNode(col);
    if (bottomNode) {
      entries.push({
        node: bottomNode,
        isFocused: tiled.focusedSlot.columnId === col.id && tiled.focusedSlot.position === 'bottom',
      });
    }
  }

  const pickCanonicalNode = (fallback: PaneNode): PaneNode => {
    const key = getPaneIdentityKey(fallback.data);
    const canonicalMatch = entries.find(
      (e) => getPaneIdentityKey(e.node.data) === key && isCanonicalPaneNode(e.node),
    );
    return canonicalMatch ? canonicalMatch.node : fallback;
  };

  const collectExtraNodes = (keptInstanceIds: Set<string>, usedKeys: Set<string>): PaneNode[] => {
    const extraNodes: PaneNode[] = [];
    for (const entry of entries) {
      const node = entry.node;
      if (keptInstanceIds.has(node.instanceId)) {
        continue;
      }
      const key = getPaneIdentityKey(node.data);
      if (isIsolatedPaneNode(node)) {
        extraNodes.push(node);
      } else if (!usedKeys.has(key)) {
        usedKeys.add(key);
        extraNodes.push(pickCanonicalNode(node));
      }
    }
    return extraNodes;
  };

  const focusedCol =
    tiled.columns.find((col) => col.id === tiled.focusedSlot.columnId) ?? tiled.columns[0];
  if (focusedCol.body.kind === 'split') {
    const resolveKept = (node: PaneNode): PaneNode =>
      isIsolatedPaneNode(node) ? node : pickCanonicalNode(node);
    const topNode = resolveKept(focusedCol.body.top);
    const bottomNode = resolveKept(focusedCol.body.bottom);
    const main: VerticalPaneSplit =
      topNode.instanceId === bottomNode.instanceId
        ? { kind: 'single', pane: topNode }
        : {
            kind: 'split',
            top: topNode,
            bottom: bottomNode,
            bottomRatio: focusedCol.body.bottomRatio,
          };
    const keptInstanceIds = new Set<string>([topNode.instanceId, bottomNode.instanceId]);
    const usedKeys = new Set<string>();

    const otherEntries = entries.filter(
      (e) =>
        !keptInstanceIds.has(e.node.instanceId) &&
        !isSamePane(e.node.data, topNode.data) &&
        !isSamePane(e.node.data, bottomNode.data),
    );
    const subCandidateEntry =
      otherEntries.find((e) => getDockedArea(e.node.data) === 'sub') ?? otherEntries[0] ?? null;
    const subNode = subCandidateEntry ? resolveKept(subCandidateEntry.node) : null;
    if (subNode) keptInstanceIds.add(subNode.instanceId);
    for (const node of [topNode, bottomNode, subNode]) {
      if (node && !isIsolatedPaneNode(node)) usedKeys.add(getPaneIdentityKey(node.data));
    }

    const focusedSlot: MainSubSlot =
      main.kind === 'split' &&
      tiled.focusedSlot.columnId === focusedCol.id &&
      tiled.focusedSlot.position === 'bottom'
        ? { kind: 'main-bottom' }
        : { kind: 'main' };

    return {
      layout: makeMainSubLayout(
        main,
        subNode ? makeSingletonSubHistory(subNode) : null,
        focusedSlot,
      ),
      extraNodes: collectExtraNodes(keptInstanceIds, usedKeys),
    };
  }

  if (entries.length === 1) {
    return {
      layout: makeMainSubLayout({ kind: 'single', pane: entries[0]!.node }, null, { kind: 'main' }),
      extraNodes: [],
    };
  }

  const focusedIdx = entries.findIndex((e) => e.isFocused);
  let mainIdx: number;
  let subIdx: number;

  if (focusedIdx !== -1) {
    const focusedEntry = entries[focusedIdx]!;
    if (getDockedArea(focusedEntry.node.data) === 'sub') {
      const mainCandidate = entries.findIndex(
        (e, idx) => idx !== focusedIdx && getDockedArea(e.node.data) === 'main',
      );
      mainIdx = mainCandidate !== -1 ? mainCandidate : focusedIdx === 0 ? 1 : 0;
      subIdx = focusedIdx;
    } else {
      mainIdx = focusedIdx;
      const subCandidate = entries.findIndex(
        (e, idx) => idx !== mainIdx && getDockedArea(e.node.data) === 'sub',
      );
      subIdx = subCandidate !== -1 ? subCandidate : mainIdx + 1 < entries.length ? mainIdx + 1 : 0;
    }
  } else {
    const firstMain = entries.findIndex((e) => getDockedArea(e.node.data) === 'main');
    mainIdx = firstMain !== -1 ? firstMain : 0;
    subIdx = mainIdx === 0 ? 1 : 0;
  }

  const mainNode = pickCanonicalNode(entries[mainIdx]!.node);
  const candidateSub = pickCanonicalNode(entries[subIdx]!.node);
  const subNode = isSamePane(mainNode.data, candidateSub.data) ? null : candidateSub;
  const keptInstanceIds = new Set<string>([mainNode.instanceId]);
  const usedKeys = new Set<string>([getPaneIdentityKey(mainNode.data)]);
  if (subNode) {
    keptInstanceIds.add(subNode.instanceId);
    usedKeys.add(getPaneIdentityKey(subNode.data));
  }

  const subHistory = subNode ? makeSingletonSubHistory(subNode) : null;

  return {
    layout: makeMainSubLayout({ kind: 'single', pane: mainNode }, subHistory, { kind: 'main' }),
    extraNodes: collectExtraNodes(keptInstanceIds, usedKeys),
  };
};

const getNextFloatZIndex = (floats: FloatingPane[]): number => {
  let maxZ = BASE_FLOATING_Z_INDEX - 1;
  for (const fp of floats) {
    if (fp.presentation.kind === 'expanded' && fp.presentation.zIndex > maxZ) {
      maxZ = fp.presentation.zIndex;
    }
  }
  return maxZ + 1;
};

const collapseAllFloats = (floats: FloatingPane[]): FloatingPane[] =>
  floats.some((f) => f.presentation.kind === 'expanded')
    ? floats.map((f) =>
        f.presentation.kind === 'expanded' ? { ...f, presentation: { kind: 'collapsed' } } : f,
      )
    : floats;

export const clampFloatingPosition = (
  x: number,
  y: number,
  boxWidth: number,
  boxHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  margin = 8,
): { x: number; y: number } => ({
  x: Math.round(clamp(x, margin, Math.max(margin, canvasWidth - boxWidth - margin))),
  y: Math.round(clamp(y, margin, Math.max(margin, canvasHeight - boxHeight - margin))),
});

const upsertFloatingPane = (
  floats: FloatingPane[],
  node: PaneNode,
  options: { collapsed?: boolean; canvasSize: CanvasSize; fromAutoFold?: boolean },
): { floats: FloatingPane[]; floatId: FloatId; isExpanded: boolean } => {
  const wantCollapsed = options.collapsed ?? false;
  const nextZ = getNextFloatZIndex(floats);
  const existing = isIsolatedPaneNode(node)
    ? floats.find((f) => f.node.instanceId === node.instanceId)
    : floats.find((f) => isSamePane(f.node.data, node.data) && !isIsolatedPaneNode(f.node));

  if (existing) {
    const presentation: FloatingPresentation = wantCollapsed
      ? existing.presentation.kind === 'collapsed'
        ? existing.presentation
        : { kind: 'collapsed' }
      : { kind: 'expanded', zIndex: nextZ };
    const fromAutoFold = options.fromAutoFold ? existing.fromAutoFold : undefined;
    return {
      floats: floats.map((f) =>
        f.id === existing.id
          ? {
              ...f,
              presentation,
              ...(fromAutoFold ? { fromAutoFold: true } : { fromAutoFold: undefined }),
            }
          : f,
      ),
      floatId: existing.id,
      isExpanded: !wantCollapsed,
    };
  }

  const id = nextFloatId(floats);
  const spec = getPaneSizeSpec(node.data);
  const maxWidth = getFloatingMaxWidth(options.canvasSize.width);
  const maxHeight = getFloatingMaxHeight(options.canvasSize.height);
  const width = clamp(spec.preferredWidth, MIN_FLOATING_WIDTH, maxWidth);
  const height = clamp(
    Math.round(options.canvasSize.height * spec.preferredHeightRatio),
    MIN_FLOATING_HEIGHT,
    maxHeight,
  );
  const offset = (floats.length % 5) * 28;
  const { x, y } = clampFloatingPosition(
    options.canvasSize.width - width - 28 - offset,
    FLOATING_INITIAL_TOP + offset,
    width,
    height,
    options.canvasSize.width,
    options.canvasSize.height,
    12,
  );

  const created: FloatingPane = {
    id,
    node,
    rect: { x, y, width, height },
    presentation: wantCollapsed ? { kind: 'collapsed' } : { kind: 'expanded', zIndex: nextZ },
    ...(options.fromAutoFold ? { fromAutoFold: true } : {}),
  };
  return {
    floats: [...floats, created],
    floatId: id,
    isExpanded: !wantCollapsed,
  };
};

const raiseFloatingPane = (floats: FloatingPane[], floatId: FloatId): FloatingPane[] => {
  const target = floats.find((f) => f.id === floatId);
  if (!target) return floats;
  const nextZ = getNextFloatZIndex(floats);
  if (
    target.presentation.kind === 'expanded' &&
    target.presentation.zIndex === nextZ - 1 &&
    floats.filter((f) => f.presentation.kind === 'expanded' && f.presentation.zIndex === nextZ - 1)
      .length === 1
  ) {
    return floats;
  }
  return floats.map((f) =>
    f.id === floatId ? { ...f, presentation: { kind: 'expanded', zIndex: nextZ } } : f,
  );
};

const setFloatingCollapsed = (
  floats: FloatingPane[],
  floatId: FloatId,
  collapsed: boolean,
  collapseOthers = false,
): { floats: FloatingPane[]; nowExpanded: boolean } => {
  const target = floats.find((f) => f.id === floatId);
  if (!target) return { floats, nowExpanded: false };
  const baseFloats = !collapsed && collapseOthers ? collapseAllFloats(floats) : floats;
  const nextZ = getNextFloatZIndex(baseFloats);
  const updated = baseFloats.map((f) => {
    if (f.id !== floatId) return f;
    return collapsed
      ? { ...f, presentation: { kind: 'collapsed' as const } }
      : { ...f, presentation: { kind: 'expanded' as const, zIndex: nextZ } };
  });
  return { floats: updated, nowExpanded: !collapsed };
};

const removeMatchingFromSplit = (
  split: VerticalPaneSplit | null,
  predicate: (pane: PaneData) => boolean,
): VerticalPaneSplit | null => {
  if (!split) return null;
  if (split.kind === 'single') {
    return predicate(split.pane.data) ? null : split;
  }
  const killTop = predicate(split.top.data);
  const killBottom = predicate(split.bottom.data);
  if (killTop && killBottom) return null;
  if (killTop) return { kind: 'single', pane: split.bottom };
  if (killBottom) return { kind: 'single', pane: split.top };
  return split;
};

const closeDockedSlot = (layout: DockedLayout, slot: DockedSlot): DockedLayout => {
  if (layout.mode === 'main-sub') {
    if (slot.kind === 'sub') {
      return makeMainSubLayout(layout.main, null, { kind: 'main' });
    }
    if (slot.kind === 'main-bottom') {
      const nextMain: VerticalPaneSplit | null =
        layout.main?.kind === 'split' ? { kind: 'single', pane: layout.main.top } : layout.main;
      return makeMainSubLayout(nextMain, layout.sub, { kind: 'main' });
    }
    if (slot.kind === 'main') {
      return makeMainSubLayout(removeSplitTop(layout.main), layout.sub);
    }
    return layout;
  }

  if (slot.kind !== 'column') return layout;
  const idx = layout.columns.findIndex((c) => c.id === slot.columnId);
  if (idx === -1) return layout;
  const col = layout.columns[idx]!;

  if (slot.position === 'bottom') {
    const nextCols =
      col.body.kind === 'split'
        ? replaceAtNonEmpty(layout.columns, idx, {
            ...col,
            body: { kind: 'single', pane: col.body.top },
          })
        : layout.columns;
    return makeTiledLayout(nextCols, { kind: 'column', columnId: col.id, position: 'top' });
  }

  if (col.body.kind === 'split') {
    const nextCols = replaceAtNonEmpty(layout.columns, idx, {
      id: col.id,
      customWidth: col.customWidth,
      body: { kind: 'single', pane: col.body.bottom },
    });
    return makeTiledLayout(nextCols, { kind: 'column', columnId: col.id, position: 'top' });
  }

  const nextCols = layout.columns.filter((_, i) => i !== idx);
  if (!isNonEmpty(nextCols)) {
    return createEmptyLayout();
  }
  const nextFocusCol = nextCols[Math.min(idx, nextCols.length - 1)]!;
  return makeTiledLayout(nextCols, { kind: 'column', columnId: nextFocusCol.id, position: 'top' });
};

const closeMatchingInLayout = (
  layout: DockedLayout,
  predicate: (pane: PaneData) => boolean,
): DockedLayout => {
  if (layout.mode === 'main-sub') {
    const nextMain = removeMatchingFromSplit(layout.main, predicate);
    let nextSub: SubPaneHistory | null = null;
    if (layout.sub && !predicate(layout.sub.current.data)) {
      nextSub = withSubCurrent(layout.sub, layout.sub.current, predicate);
    }
    return makeMainSubLayout(nextMain, nextSub, layout.focusedSlot);
  }

  const nextCols: TiledColumn[] = [];
  const focusedOrigIdx = layout.columns.findIndex((c) => c.id === layout.focusedSlot.columnId);
  let survivorsBeforeFocus = 0;

  for (let i = 0; i < layout.columns.length; i++) {
    const col = layout.columns[i]!;
    const nextBody = removeMatchingFromSplit(col.body, predicate);
    if (nextBody) {
      if (focusedOrigIdx !== -1 && i < focusedOrigIdx) {
        survivorsBeforeFocus++;
      }
      nextCols.push(
        nextBody === col.body ? col : { id: col.id, customWidth: col.customWidth, body: nextBody },
      );
    }
  }
  if (!isNonEmpty(nextCols)) {
    return createEmptyLayout();
  }
  const survivingFocused = nextCols.find((c) => c.id === layout.focusedSlot.columnId);
  const desiredFocus: ColumnSlot = survivingFocused
    ? {
        kind: 'column',
        columnId: survivingFocused.id,
        position:
          layout.focusedSlot.position === 'bottom' && survivingFocused.body.kind === 'split'
            ? 'bottom'
            : 'top',
      }
    : {
        kind: 'column',
        columnId: nextCols[Math.min(survivorsBeforeFocus, nextCols.length - 1)]!.id,
        position: 'top',
      };
  return makeTiledLayout(nextCols, desiredFocus);
};

const extractMatchingFromLayout = (
  layout: DockedLayout,
  target: PaneData,
): { layout: DockedLayout; extracted: PaneNode | null } => {
  if (layout.mode === 'main-sub') {
    if (layout.sub && isSamePane(layout.sub.current.data, target)) {
      return {
        layout: makeMainSubLayout(layout.main, null, { kind: 'main' }),
        extracted: layout.sub.current,
      };
    }
    const bottom = getSplitBottom(layout.main);
    if (bottom && isSamePane(bottom.data, target) && layout.main?.kind === 'split') {
      return {
        layout: makeMainSubLayout(
          { kind: 'single', pane: layout.main.top },
          layout.sub,
          layout.focusedSlot,
        ),
        extracted: bottom,
      };
    }
    const top = getSplitTop(layout.main);
    if (top && isSamePane(top.data, target)) {
      return {
        layout: makeMainSubLayout(removeSplitTop(layout.main), layout.sub, layout.focusedSlot),
        extracted: top,
      };
    }
    return { layout, extracted: null };
  }

  for (const col of layout.columns) {
    const bottom = getColumnBottomNode(col);
    if (bottom && isSamePane(bottom.data, target)) {
      return {
        layout: closeDockedSlot(layout, { kind: 'column', columnId: col.id, position: 'bottom' }),
        extracted: bottom,
      };
    }
    const top = getColumnTopNode(col);
    if (isSamePane(top.data, target)) {
      return {
        layout: closeDockedSlot(layout, { kind: 'column', columnId: col.id, position: 'top' }),
        extracted: top,
      };
    }
  }
  return { layout, extracted: null };
};

const resolveTargetColumnId = (
  columns: NonEmptyArray<TiledColumn>,
  sourceSlot: PaneSlot | null | undefined,
  focusedSlot: ColumnSlot,
): ColumnId => {
  if (sourceSlot?.kind === 'column' && columns.some((c) => c.id === sourceSlot.columnId)) {
    return sourceSlot.columnId;
  }
  if (columns.some((c) => c.id === focusedSlot.columnId)) {
    return focusedSlot.columnId;
  }
  return columns[0].id;
};

const moveMainToSub = (layout: MainSubLayout): MainSubLayout => {
  const mainTop = getSplitTop(layout.main);
  if (!mainTop) return layout;
  const nextMain = removeSplitTop(layout.main);
  let nextSub: SubPaneHistory;
  if (layout.sub && isSamePane(layout.sub.current.data, mainTop.data)) {
    nextSub = {
      ...layout.sub,
      current: isCanonicalPaneNode(mainTop) ? mainTop : layout.sub.current,
    };
  } else {
    nextSub = openInSubHistory(layout.sub, mainTop);
  }
  return makeMainSubLayout(nextMain, nextSub, { kind: 'sub' });
};

const placeInMain = (layout: MainSubLayout, node: PaneNode): MainSubLayout => {
  const nextSub =
    layout.sub != null && isSamePane(layout.sub.current.data, node.data) ? null : layout.sub;
  return makeMainSubLayout(replaceSplitTop(layout.main, node), nextSub, { kind: 'main' });
};

const moveSubToMain = (layout: MainSubLayout): MainSubLayout =>
  layout.sub ? placeInMain(layout, layout.sub.current) : layout;

const swapMainAndSub = (layout: MainSubLayout): MainSubLayout => {
  if (!layout.sub) return layout;
  const activeSub = layout.sub.current;
  const mainTop = getSplitTop(layout.main);

  if (!mainTop) {
    return makeMainSubLayout({ kind: 'single', pane: activeSub }, null, { kind: 'main' });
  }

  const nextSub = withSubCurrent(layout.sub, mainTop, (data) => isSamePane(data, mainTop.data));

  return makeMainSubLayout(replaceSplitTop(layout.main, activeSub), nextSub, { kind: 'main' });
};

const detachColumnBottom = (layout: TiledLayout, columnId: ColumnId): TiledLayout => {
  const idx = layout.columns.findIndex((c) => c.id === columnId);
  if (idx === -1) return layout;
  const col = layout.columns[idx]!;
  if (col.body.kind !== 'split') return layout;

  const newColId = nextColumnId(layout.columns);
  const shrunk = replaceAtNonEmpty(layout.columns, idx, {
    ...col,
    body: { kind: 'single', pane: col.body.top },
  });
  const nextCols = insertNonEmpty(shrunk, idx + 1, {
    id: newColId,
    body: { kind: 'single', pane: col.body.bottom },
  });
  return makeTiledLayout(nextCols, { kind: 'column', columnId: newColId, position: 'top' });
};

const reorderTiledColumns = (
  layout: TiledLayout,
  source: { columnId: ColumnId; position: PaneColumnPosition },
  dropTarget: TiledDropTarget,
): TiledLayout => {
  if (dropTarget.kind === 'none') {
    return makeTiledLayout(layout.columns, {
      kind: 'column',
      columnId: source.columnId,
      position: source.position,
    });
  }

  const fromIdx = layout.columns.findIndex((c) => c.id === source.columnId);
  if (fromIdx === -1) return layout;
  const sourceCol = layout.columns[fromIdx]!;

  if (source.position === 'bottom') {
    if (sourceCol.body.kind !== 'split') return layout;
    const detachedBottom = sourceCol.body.bottom;
    const detachedRatio = sourceCol.body.bottomRatio;
    const shrunk = replaceAtNonEmpty(layout.columns, fromIdx, {
      ...sourceCol,
      body: { kind: 'single', pane: sourceCol.body.top },
    });

    if (dropTarget.kind === 'split-below') {
      const targetIdx = shrunk.findIndex((c) => c.id === dropTarget.targetColumnId);
      const targetCol = targetIdx !== -1 ? shrunk[targetIdx] : undefined;
      if (!targetCol || targetCol.body.kind === 'split') return layout;
      const nextCols = replaceAtNonEmpty(shrunk, targetIdx, {
        ...targetCol,
        body: attachSplitBottom(targetCol.body, detachedBottom, detachedRatio),
      });
      return makeTiledLayout(nextCols, {
        kind: 'column',
        columnId: targetCol.id,
        position: 'bottom',
      });
    }

    const newColId = nextColumnId(shrunk);
    const nextCols = insertNonEmpty(shrunk, dropTarget.index, {
      id: newColId,
      body: { kind: 'single', pane: detachedBottom },
    });
    return makeTiledLayout(nextCols, { kind: 'column', columnId: newColId, position: 'top' });
  }

  if (dropTarget.kind === 'insert') {
    const toIndex = clamp(dropTarget.index, 0, layout.columns.length);
    if (toIndex === fromIdx || toIndex === fromIdx + 1) {
      return makeTiledLayout(layout.columns, {
        kind: 'column',
        columnId: source.columnId,
        position: 'top',
      });
    }
    const nextCols: TiledColumn[] = [...layout.columns];
    const [moved] = nextCols.splice(fromIdx, 1);
    if (!moved) return layout;
    const adjustedIndex = fromIdx < toIndex ? toIndex - 1 : toIndex;
    nextCols.splice(adjustedIndex, 0, moved);
    return makeTiledLayout([nextCols[0]!, ...nextCols.slice(1)], {
      kind: 'column',
      columnId: moved.id,
      position: 'top',
    });
  }

  if (dropTarget.targetColumnId === source.columnId) return layout;
  const nextCols: TiledColumn[] = [...layout.columns];
  const [draggedCol] = nextCols.splice(fromIdx, 1);
  if (!draggedCol) return layout;

  const draggedTopNode = getColumnTopNode(draggedCol);
  if (draggedCol.body.kind === 'split') {
    nextCols.splice(fromIdx, 0, {
      id: draggedCol.id,
      customWidth: draggedCol.customWidth,
      body: { kind: 'single', pane: draggedCol.body.bottom },
    });
  }

  const targetIdx = nextCols.findIndex((c) => c.id === dropTarget.targetColumnId);
  const targetCol = targetIdx !== -1 ? nextCols[targetIdx] : undefined;
  if (!targetCol || targetCol.body.kind === 'split') return layout;

  nextCols[targetIdx] = {
    ...targetCol,
    body: attachSplitBottom(targetCol.body, draggedTopNode, DEFAULT_BOTTOM_RATIO),
  };

  return makeTiledLayout([nextCols[0]!, ...nextCols.slice(1)], {
    kind: 'column',
    columnId: targetCol.id,
    position: 'bottom',
  });
};

type NormalizedPlacement =
  | { kind: 'auto' }
  | { kind: 'main' }
  | { kind: 'sub' }
  | { kind: 'modal' }
  | { kind: 'new-column'; duplicate: boolean }
  | { kind: 'split-below'; ratio: number; duplicate: boolean }
  | { kind: 'floating'; collapsed: boolean };

const normalizePlacement = (placement: PanePlacement = 'auto'): NormalizedPlacement => {
  if (typeof placement === 'string') {
    switch (placement) {
      case 'auto':
      case 'main':
      case 'sub':
      case 'modal':
        return { kind: placement };
      case 'new-column':
        return { kind: 'new-column', duplicate: false };
      case 'split-below':
        return { kind: 'split-below', ratio: DEFAULT_BOTTOM_RATIO, duplicate: false };
      case 'floating':
        return { kind: 'floating', collapsed: false };
      default:
        return placement satisfies never;
    }
  }
  if (placement.kind === 'new-column') {
    return { kind: 'new-column', duplicate: placement.duplicate === true };
  }
  if (placement.kind === 'split-below') {
    return {
      kind: 'split-below',
      ratio: clamp(placement.ratio ?? DEFAULT_BOTTOM_RATIO, MIN_BOTTOM_RATIO, MAX_BOTTOM_RATIO),
      duplicate: placement.duplicate === true,
    };
  }
  return { kind: 'floating', collapsed: placement.collapsed === true };
};

const focusOrToggleExistingFloat = (
  state: WorkspaceState,
  existingFloat: FloatingPane,
  interaction: 'focus' | 'toggle',
  sourceSlot: PaneSlot | null,
  isMobile: boolean,
): WorkspaceState => {
  if (existingFloat.presentation.kind === 'collapsed') {
    const expanded = setFloatingCollapsed(state.floats, existingFloat.id, false, isMobile);
    return {
      ...state,
      floats: expanded.floats,
      focusedLayer: resolveFocusedLayer(expanded.floats, true),
    };
  }
  const topExpanded = getTopExpandedFloat(state.floats);
  const isFrontFloat = topExpanded?.id === existingFloat.id;
  // Clicking a toggle button inside a docked pane runs onMouseDown on that pane first,
  // shifting focusedLayer to 'layout' before onClick fires.
  const canToggleFrontFloat =
    isFrontFloat && (state.focusedLayer === 'floating' || sourceSlot != null || isMobile);
  if (interaction === 'toggle' && canToggleFrontFloat) {
    const nextFloats = state.floats.filter((f) => f.id !== existingFloat.id);
    return {
      ...state,
      floats: nextFloats,
      focusedLayer: resolveFocusedLayer(nextFloats, false),
    };
  }
  const raised = raiseFloatingPane(state.floats, existingFloat.id);
  return {
    ...state,
    floats: raised,
    focusedLayer: resolveFocusedLayer(raised, true),
  };
};

const openAsFloatingPane = (
  state: WorkspaceState,
  pane: PaneData,
  collapsed: boolean,
  canvas: WorkspaceCanvas,
): WorkspaceState => {
  const modalMatch = state.modal && isSamePane(state.modal.data, pane) ? state.modal : null;
  const extracted = extractMatchingFromLayout(state.layout, pane);
  const node = modalMatch ?? extracted.extracted ?? allocateWorkspacePaneNode(state, pane);
  const baseFloats = canvas.isMobile && !collapsed ? collapseAllFloats(state.floats) : state.floats;
  const upserted = upsertFloatingPane(baseFloats, node, {
    collapsed,
    canvasSize: canvas,
  });
  return {
    ...state,
    layout: extracted.layout,
    floats: upserted.floats,
    modal: modalMatch ? null : state.modal,
    focusedLayer: resolveFocusedLayer(
      upserted.floats,
      upserted.isExpanded || state.focusedLayer === 'floating',
    ),
  };
};

const openAsModalPane = (
  state: WorkspaceState,
  pane: PaneData,
  excludeInstanceId?: PaneInstanceId,
): WorkspaceState => {
  const existingFloat = state.floats.find((f) => isSamePane(f.node.data, pane));
  const nextFloats = existingFloat
    ? state.floats.filter((f) => f.id !== existingFloat.id)
    : state.floats;
  const extracted = extractMatchingFromLayout(state.layout, pane);
  const node =
    existingFloat?.node ??
    extracted.extracted ??
    allocateWorkspacePaneNode(state, pane, excludeInstanceId);
  return {
    ...state,
    layout: extracted.layout,
    floats: nextFloats,
    modal: node,
    focusedLayer: resolveFocusedLayer(nextFloats, state.focusedLayer === 'floating'),
  };
};

const openInMainSubLayout = (
  state: WorkspaceState,
  layout: MainSubLayout,
  pane: PaneData,
  targetArea: 'main' | 'sub',
  wasAutoPlacement: boolean,
  interaction: 'focus' | 'toggle',
  workingFloats: FloatingPane[],
  hadFocusedFloat: boolean,
  transferredNode: PaneNode | null,
  canvas: WorkspaceCanvas,
): WorkspaceState => {
  if (targetArea === 'main') {
    const top = getSplitTop(layout.main);
    const bottom = getSplitBottom(layout.main);
    const nextSub = isSubPaneCoveringMain(canvas) ? null : layout.sub;
    if (top && isSamePane(top.data, pane)) {
      return {
        ...state,
        floats: workingFloats,
        focusedLayer: 'layout',
        layout: makeMainSubLayout(layout.main, nextSub, { kind: 'main' }),
      };
    }
    if (bottom && isSamePane(bottom.data, pane)) {
      return {
        ...state,
        floats: workingFloats,
        focusedLayer: 'layout',
        layout: makeMainSubLayout(layout.main, nextSub, { kind: 'main-bottom' }),
      };
    }
    const subShowsPane = layout.sub != null && isSamePane(layout.sub.current.data, pane);
    if (subShowsPane && wasAutoPlacement) {
      return {
        ...state,
        floats: workingFloats,
        focusedLayer: 'layout',
        layout: makeMainSubLayout(layout.main, layout.sub, { kind: 'sub' }),
      };
    }
    const node =
      transferredNode ??
      (subShowsPane ? layout.sub!.current : allocateWorkspacePaneNode(state, pane));
    return {
      ...state,
      floats: workingFloats,
      focusedLayer: 'layout',
      layout: placeInMain({ ...layout, sub: nextSub }, node),
    };
  }

  if (layout.sub != null && isSamePane(layout.sub.current.data, pane)) {
    if (interaction === 'toggle' && !hadFocusedFloat) {
      return {
        ...state,
        floats: workingFloats,
        focusedLayer: 'layout',
        layout: makeMainSubLayout(layout.main, null, { kind: 'main' }),
      };
    }
    return {
      ...state,
      floats: workingFloats,
      focusedLayer: 'layout',
      layout: makeMainSubLayout(layout.main, layout.sub, { kind: 'sub' }),
    };
  }

  const node = transferredNode ?? allocateWorkspacePaneNode(state, pane);
  return {
    ...state,
    floats: workingFloats,
    focusedLayer: 'layout',
    layout: makeMainSubLayout(layout.main, openInSubHistory(layout.sub, node), { kind: 'sub' }),
  };
};

const openColumnInTiledLayout = (
  state: WorkspaceState,
  pane: PaneData,
  isExplicitDuplicate: boolean,
  interaction: 'focus' | 'toggle',
  sourceSlot: PaneSlot | null,
  workingFloats: FloatingPane[],
  hadFocusedFloat: boolean,
  transferredNode: PaneNode | null,
): WorkspaceState => {
  if (state.layout.mode === 'main-sub') {
    const previousLayout = state.layout;
    const unfolded = unfoldMainSubColumns(previousLayout);
    if (!isExplicitDuplicate && isNonEmpty(unfolded)) {
      const existingCol = unfolded.find(
        (col) =>
          isSamePane(getColumnTopNode(col).data, pane) ||
          (getColumnBottomNode(col) != null && isSamePane(getColumnBottomNode(col)!.data, pane)),
      );
      if (existingCol) {
        const position: PaneColumnPosition =
          getColumnBottomNode(existingCol) != null &&
          isSamePane(getColumnBottomNode(existingCol)!.data, pane)
            ? 'bottom'
            : 'top';
        return {
          ...state,
          floats: workingFloats,
          focusedLayer: 'layout',
          layout: makeTiledLayout(unfolded, {
            kind: 'column',
            columnId: existingCol.id,
            position,
          }),
          notice: { id: nextNoticeId(), kind: 'entered-tiled', previousLayout },
        };
      }
    }
    const node = transferredNode ?? allocateWorkspacePaneNode(state, pane);
    const colId = unfolded.length === 0 ? 'c0' : nextColumnId(unfolded);
    const nextCols = appendNonEmpty(unfolded, {
      id: colId,
      body: { kind: 'single', pane: node },
    });
    return {
      ...state,
      floats: workingFloats,
      focusedLayer: 'layout',
      layout: makeTiledLayout(nextCols, { kind: 'column', columnId: colId, position: 'top' }),
      notice: { id: nextNoticeId(), kind: 'entered-tiled', previousLayout },
    };
  }

  if (!isExplicitDuplicate) {
    const existingLoc = findDockedPaneSlot(state.layout, pane);
    if (existingLoc?.kind === 'column') {
      const focusedSlot = getFocusedSlot({
        ...state,
        floats: workingFloats,
        focusedLayer: hadFocusedFloat ? 'floating' : 'layout',
      });
      const triggeredFromAnotherPane =
        sourceSlot != null && !isSamePaneSlot(sourceSlot, existingLoc);
      if (
        interaction === 'toggle' &&
        !hadFocusedFloat &&
        (isSamePaneSlot(focusedSlot, existingLoc) || triggeredFromAnotherPane)
      ) {
        return {
          ...state,
          floats: workingFloats,
          focusedLayer: 'layout',
          layout: closeDockedSlot(state.layout, existingLoc),
        };
      }
      return {
        ...state,
        floats: workingFloats,
        focusedLayer: 'layout',
        layout: makeTiledLayout(state.layout.columns, existingLoc),
      };
    }
  }

  const node = transferredNode ?? allocateWorkspacePaneNode(state, pane);
  const afterColId = resolveTargetColumnId(
    state.layout.columns,
    sourceSlot,
    state.layout.focusedSlot,
  );
  const afterIdx = state.layout.columns.findIndex((c) => c.id === afterColId);
  const colId = nextColumnId(state.layout.columns);
  const insertAt = afterIdx !== -1 ? afterIdx + 1 : state.layout.columns.length;
  const nextCols = insertNonEmpty(state.layout.columns, insertAt, {
    id: colId,
    body: { kind: 'single', pane: node },
  });
  return {
    ...state,
    floats: workingFloats,
    focusedLayer: 'layout',
    layout: makeTiledLayout(nextCols, { kind: 'column', columnId: colId, position: 'top' }),
  };
};

const splitColumnPreservingBottom = (
  columns: NonEmptyArray<TiledColumn>,
  colIdx: number,
  newBottom: PaneNode,
  ratio: number,
): NonEmptyArray<TiledColumn> => {
  const targetCol = columns[colIdx]!;
  const displacedBottom = targetCol.body.kind === 'split' ? targetCol.body.bottom : null;
  const updatedCols = replaceAtNonEmpty(columns, colIdx, {
    ...targetCol,
    body: attachSplitBottom(targetCol.body, newBottom, ratio),
  });
  if (!displacedBottom) return updatedCols;
  const displacedColId = nextColumnId(updatedCols);
  return insertNonEmpty(updatedCols, colIdx + 1, {
    id: displacedColId,
    body: { kind: 'single', pane: displacedBottom },
  });
};

const preserveDisplacedMobileBottom = (
  floats: FloatingPane[],
  existingSplit: VerticalPaneSplit | null,
  incomingNode: PaneNode,
  canvasSize: CanvasSize,
): FloatingPane[] => {
  if (
    existingSplit?.kind !== 'split' ||
    existingSplit.bottom.instanceId === incomingNode.instanceId
  ) {
    return floats;
  }
  return upsertFloatingPane(floats, existingSplit.bottom, {
    collapsed: true,
    canvasSize,
  }).floats;
};

const openVerticalSplit = (
  state: WorkspaceState,
  pane: PaneData,
  ratio: number,
  isExplicitDuplicate: boolean,
  interaction: 'focus' | 'toggle',
  sourceSlot: PaneSlot | null,
  canvas: WorkspaceCanvas,
  workingFloats: FloatingPane[],
  transferredNode: PaneNode | null,
): WorkspaceState => {
  const { isMobile } = canvas;
  if (state.layout.mode === 'main-sub') {
    if (isMobile) {
      if (
        interaction === 'toggle' &&
        state.layout.main?.kind === 'split' &&
        isSamePane(state.layout.main.bottom.data, pane)
      ) {
        return {
          ...state,
          floats: workingFloats,
          focusedLayer: 'layout',
          layout: makeMainSubLayout(
            { kind: 'single', pane: state.layout.main.top },
            state.layout.sub,
            { kind: 'main' },
          ),
        };
      }
      const node = transferredNode ?? allocateWorkspacePaneNode(state, pane);
      const nextFloats = preserveDisplacedMobileBottom(
        workingFloats,
        state.layout.main,
        node,
        canvas,
      );
      const nextMain = attachSplitBottom(state.layout.main, node, ratio);
      return {
        ...state,
        floats: nextFloats,
        focusedLayer: 'layout',
        layout: makeMainSubLayout(
          nextMain,
          state.layout.sub,
          nextMain.kind === 'split' ? { kind: 'main-bottom' } : { kind: 'main' },
        ),
      };
    }

    const previousLayout = state.layout;
    const unfolded = unfoldMainSubColumns(previousLayout);
    let workingCols = unfolded;
    let extractedNode: PaneNode | null = null;
    if (!isExplicitDuplicate) {
      const matchIdx = unfolded.findIndex(
        (c, idx) => idx > 0 && c.body.kind === 'single' && isSamePane(c.body.pane.data, pane),
      );
      if (matchIdx !== -1) {
        extractedNode = getColumnTopNode(unfolded[matchIdx]!);
        workingCols = unfolded.filter((_, idx) => idx !== matchIdx);
      }
    }
    const node = transferredNode ?? extractedNode ?? allocateWorkspacePaneNode(state, pane);

    if (!isNonEmpty(workingCols)) {
      return {
        ...state,
        floats: workingFloats,
        focusedLayer: 'layout',
        layout: makeTiledLayout([{ id: 'c0', body: { kind: 'single', pane: node } }], {
          kind: 'column',
          columnId: 'c0',
          position: 'top',
        }),
        notice: { id: nextNoticeId(), kind: 'entered-tiled', previousLayout },
      };
    }

    let targetIdx = 0;
    if (sourceSlot?.kind === 'sub' && previousLayout.sub != null) {
      const subId = previousLayout.sub.current.instanceId;
      const foundIdx = workingCols.findIndex((c) => getColumnTopNode(c).instanceId === subId);
      if (foundIdx !== -1) {
        targetIdx = foundIdx;
      }
    }
    const targetCol = workingCols[targetIdx]!;
    const nextCols = splitColumnPreservingBottom(workingCols, targetIdx, node, ratio);
    return {
      ...state,
      floats: workingFloats,
      focusedLayer: 'layout',
      layout: makeTiledLayout(nextCols, {
        kind: 'column',
        columnId: targetCol.id,
        position: 'bottom',
      }),
      notice: { id: nextNoticeId(), kind: 'entered-tiled', previousLayout },
    };
  }

  const targetColId = resolveTargetColumnId(
    state.layout.columns,
    sourceSlot,
    state.layout.focusedSlot,
  );
  const colIdx = state.layout.columns.findIndex((c) => c.id === targetColId);
  if (colIdx === -1) return state;
  const col = state.layout.columns[colIdx]!;

  if (
    interaction === 'toggle' &&
    col.body.kind === 'split' &&
    isSamePane(col.body.bottom.data, pane)
  ) {
    const nextCols = replaceAtNonEmpty(state.layout.columns, colIdx, {
      ...col,
      body: { kind: 'single', pane: col.body.top },
    });
    return {
      ...state,
      floats: workingFloats,
      focusedLayer: 'layout',
      layout: makeTiledLayout(nextCols, {
        kind: 'column',
        columnId: targetColId,
        position: 'top',
      }),
    };
  }

  const node = transferredNode ?? allocateWorkspacePaneNode(state, pane);

  if (
    sourceSlot?.kind === 'column' &&
    sourceSlot.position === 'bottom' &&
    col.body.kind === 'split'
  ) {
    const promotedId = nextColumnId(state.layout.columns);
    const shrunk = replaceAtNonEmpty(state.layout.columns, colIdx, {
      ...col,
      body: { kind: 'single', pane: col.body.top },
    });
    const nextCols = insertNonEmpty(shrunk, colIdx + 1, {
      id: promotedId,
      body: {
        kind: 'split',
        top: col.body.bottom,
        bottom: node,
        bottomRatio: ratio,
      },
    });
    return {
      ...state,
      floats: workingFloats,
      focusedLayer: 'layout',
      layout: makeTiledLayout(nextCols, {
        kind: 'column',
        columnId: promotedId,
        position: 'bottom',
      }),
    };
  }

  const nextCols = splitColumnPreservingBottom(state.layout.columns, colIdx, node, ratio);
  return {
    ...state,
    floats: workingFloats,
    focusedLayer: 'layout',
    layout: makeTiledLayout(nextCols, {
      kind: 'column',
      columnId: targetColId,
      position: 'bottom',
    }),
  };
};

const reduceOpenPane = (
  state: WorkspaceState,
  command: Extract<WorkspaceCommand, { type: 'OPEN_PANE' }>,
): WorkspaceState => {
  const { pane, interaction = 'focus', sourceSlot = null, canvas } = command;
  const placement = normalizePlacement(command.placement);
  const isExplicitDuplicate =
    (placement.kind === 'new-column' || placement.kind === 'split-below') &&
    placement.duplicate === true &&
    canDuplicatePane(pane);

  const existingFloat = !isExplicitDuplicate
    ? state.floats.find((f) => isSamePane(f.node.data, pane))
    : undefined;
  const matchingModal =
    !isExplicitDuplicate && state.modal && isSamePane(state.modal.data, pane) ? state.modal : null;

  const role = getPaneRole(pane);
  const prefersModal = role === 'alert' || (role === 'dialog' && !canvas.isMobile);
  const shouldOpenAsModal =
    placement.kind === 'modal' ||
    (placement.kind === 'auto' &&
      (matchingModal != null ||
        (prefersModal && !existingFloat && findDockedPaneSlot(state.layout, pane) == null)));

  if (shouldOpenAsModal) {
    if (matchingModal) {
      return interaction === 'toggle' ? { ...state, modal: null } : state;
    }
    return openAsModalPane(state, pane);
  }

  if (existingFloat && (placement.kind === 'auto' || placement.kind === 'floating')) {
    return focusOrToggleExistingFloat(
      state,
      existingFloat,
      interaction,
      sourceSlot,
      canvas.isMobile,
    );
  }

  if (placement.kind === 'floating') {
    return openAsFloatingPane(state, pane, placement.collapsed, canvas);
  }

  const workingState = matchingModal ? { ...state, modal: null } : state;
  let workingFloats = workingState.floats;
  let hadFocusedFloat =
    workingState.focusedLayer === 'floating' && getTopExpandedFloat(workingState.floats) != null;
  let transferredNode: PaneNode | null = matchingModal;
  if (existingFloat) {
    transferredNode = existingFloat.node;
    workingFloats = workingState.floats.filter((f) => f.id !== existingFloat.id);
    if (getTopExpandedFloat(workingFloats) == null) {
      hadFocusedFloat = false;
    }
  }

  if (canvas.isMobile) {
    workingFloats = collapseAllFloats(workingFloats);
    hadFocusedFloat = false;
  }

  if (
    placement.kind === 'auto' &&
    workingState.layout.mode === 'main-sub' &&
    !isSubPaneCoveringMain(canvas) &&
    role === 'canvas' &&
    findDockedPaneSlot(workingState.layout, pane) == null
  ) {
    return openAsFloatingPane(workingState, pane, false, canvas);
  }

  const effectiveKind: 'main' | 'sub' | 'new-column' | 'split-below' =
    placement.kind === 'auto' || (canvas.isMobile && placement.kind === 'new-column')
      ? getDockedArea(pane)
      : placement.kind;

  if (
    workingState.layout.mode === 'main-sub' &&
    (effectiveKind === 'main' || effectiveKind === 'sub')
  ) {
    return openInMainSubLayout(
      workingState,
      workingState.layout,
      pane,
      effectiveKind,
      placement.kind === 'auto',
      interaction,
      workingFloats,
      hadFocusedFloat,
      transferredNode,
      canvas,
    );
  }

  if (effectiveKind === 'split-below') {
    const ratio = placement.kind === 'split-below' ? placement.ratio : DEFAULT_BOTTOM_RATIO;
    return openVerticalSplit(
      workingState,
      pane,
      ratio,
      isExplicitDuplicate,
      interaction,
      sourceSlot,
      canvas,
      workingFloats,
      transferredNode,
    );
  }

  return openColumnInTiledLayout(
    workingState,
    pane,
    isExplicitDuplicate,
    interaction,
    sourceSlot,
    workingFloats,
    hadFocusedFloat,
    transferredNode,
  );
};

const updateFloat = (
  state: WorkspaceState,
  floatId: FloatId,
  update: (float: FloatingPane) => FloatingPane,
): WorkspaceState => ({
  ...state,
  floats: state.floats.map((f) => (f.id === floatId ? update(f) : f)),
});

const mapVerticalSplit = (
  state: WorkspaceState,
  target: VerticalSplitTarget,
  update: (split: VerticalPaneSplit) => VerticalPaneSplit,
): WorkspaceState => {
  const { layout } = state;
  if (target.kind === 'main') {
    if (layout.mode !== 'main-sub' || layout.main == null) return state;
    const nextMain = update(layout.main);
    if (nextMain === layout.main) return state;
    return { ...state, layout: makeMainSubLayout(nextMain, layout.sub, layout.focusedSlot) };
  }
  if (layout.mode !== 'tiled') return state;
  const column = layout.columns.find((col) => col.id === target.columnId);
  if (column == null) return state;
  const nextBody = update(column.body);
  if (nextBody === column.body) return state;
  const nextCols = mapNonEmpty(layout.columns, (col) =>
    col === column ? { ...col, body: nextBody } : col,
  );
  return { ...state, layout: makeTiledLayout(nextCols, layout.focusedSlot) };
};

const applyWorkspaceCommand = (
  state: WorkspaceState,
  command: WorkspaceCommand,
): WorkspaceState => {
  switch (command.type) {
    case 'DISMISS_NOTICE': {
      if (!state.notice) return state;
      if (command.noticeId != null && state.notice.id !== command.noticeId) return state;
      return { ...state, notice: null };
    }

    case 'UNDO_NOTICE': {
      if (!state.notice) return state;
      return {
        ...state,
        layout: state.notice.previousLayout,
        ...(state.notice.kind === 'folded-to-pills' ? { floats: state.notice.previousFloats } : {}),
        focusedLayer: 'layout',
        notice: null,
      };
    }

    case 'FOCUS_SLOT': {
      const { slot } = command;
      if (slot.kind === 'modal') {
        return state;
      }
      if (slot.kind === 'floating') {
        const target = state.floats.find((f) => f.id === slot.floatId);
        if (!target) return state;
        const nextFloats =
          target.presentation.kind === 'collapsed'
            ? setFloatingCollapsed(state.floats, slot.floatId, false).floats
            : raiseFloatingPane(state.floats, slot.floatId);
        return {
          ...state,
          floats: nextFloats,
          focusedLayer: resolveFocusedLayer(nextFloats, true),
        };
      }
      if (state.layout.mode === 'main-sub' && slot.kind !== 'column') {
        return {
          ...state,
          layout: makeMainSubLayout(state.layout.main, state.layout.sub, slot),
          focusedLayer: 'layout',
        };
      }
      if (state.layout.mode === 'tiled' && slot.kind === 'column') {
        return {
          ...state,
          layout: makeTiledLayout(state.layout.columns, slot),
          focusedLayer: 'layout',
        };
      }
      return state;
    }

    case 'CLOSE_SLOT': {
      if (command.expectedInstanceId != null) {
        const isEmptyDefaultMain =
          command.slot.kind === 'main' &&
          state.layout.mode === 'main-sub' &&
          state.layout.main == null;
        if (!isEmptyDefaultMain) {
          const currentNode = getPaneNodeAtSlot(state, command.slot);
          if (!currentNode || currentNode.instanceId !== command.expectedInstanceId) {
            return state;
          }
        }
      }
      if (command.slot.kind === 'modal') {
        return state.modal == null ? state : { ...state, modal: null };
      }
      if (command.slot.kind === 'floating') {
        const { floatId } = command.slot;
        const nextFloats = state.floats.filter((f) => f.id !== floatId);
        return {
          ...state,
          floats: nextFloats,
          focusedLayer: resolveFocusedLayer(nextFloats, state.focusedLayer === 'floating'),
        };
      }
      return {
        ...state,
        layout: closeDockedSlot(state.layout, command.slot),
        focusedLayer: 'layout',
      };
    }

    case 'CLOSE_SUB': {
      if (state.layout.mode !== 'main-sub' || state.layout.sub == null) return state;
      return {
        ...state,
        layout: makeMainSubLayout(state.layout.main, null, { kind: 'main' }),
        focusedLayer: 'layout',
      };
    }

    case 'CLOSE_MATCHING': {
      const nextFloats = state.floats.filter((f) => !command.predicate(f.node.data));
      const nextModal = state.modal && command.predicate(state.modal.data) ? null : state.modal;
      return {
        ...state,
        layout: closeMatchingInLayout(state.layout, command.predicate),
        floats: nextFloats,
        modal: nextModal,
        focusedLayer: resolveFocusedLayer(nextFloats, state.focusedLayer === 'floating'),
      };
    }

    case 'REPLACE_SLOT': {
      const targetSlot = command.slot;
      const isReplacingEmptyDefaultMain =
        targetSlot.kind === 'main' &&
        state.layout.mode === 'main-sub' &&
        state.layout.main == null &&
        (command.expectedInstanceId == null || command.expectedInstanceId === 'default-main');

      const currentNode = getPaneNodeAtSlot(state, targetSlot);
      if (!isReplacingEmptyDefaultMain) {
        if (!currentNode) return state;
        if (
          command.expectedInstanceId != null &&
          currentNode.instanceId !== command.expectedInstanceId
        ) {
          return state;
        }
      }
      if (currentNode && isSamePane(currentNode.data, command.pane)) {
        return state;
      }

      const allocateReplacement = () =>
        allocateWorkspacePaneNode(state, command.pane, currentNode?.instanceId);

      if (targetSlot.kind === 'modal') {
        return openAsModalPane(state, command.pane, currentNode?.instanceId);
      }

      if (targetSlot.kind === 'floating') {
        const nextNode = allocateReplacement();
        return updateFloat(state, targetSlot.floatId, (f) => ({ ...f, node: nextNode }));
      }

      if (state.layout.mode === 'main-sub') {
        if (targetSlot.kind === 'sub') {
          if (state.layout.sub == null) return state;
          const nextCurrent = allocateReplacement();
          const nextSub = withSubCurrent(state.layout.sub, nextCurrent, (data) =>
            isSamePane(data, command.pane),
          );
          return {
            ...state,
            layout: makeMainSubLayout(state.layout.main, nextSub, { kind: 'sub' }),
            focusedLayer: 'layout',
          };
        }
        if (targetSlot.kind === 'main-bottom') {
          if (state.layout.main?.kind !== 'split') return state;
          const nextBottom = allocateReplacement();
          return {
            ...state,
            layout: makeMainSubLayout(
              { ...state.layout.main, bottom: nextBottom },
              state.layout.sub,
              { kind: 'main-bottom' },
            ),
            focusedLayer: 'layout',
          };
        }
        if (targetSlot.kind === 'main') {
          const nextMain = allocateReplacement();
          return {
            ...state,
            layout: makeMainSubLayout(
              replaceSplitTop(state.layout.main, nextMain),
              state.layout.sub,
              { kind: 'main' },
            ),
            focusedLayer: 'layout',
          };
        }
        return state;
      }

      if (targetSlot.kind !== 'column') return state;
      const targetCol = state.layout.columns.find((c) => c.id === targetSlot.columnId);
      if (!targetCol) return state;
      if (targetSlot.position === 'bottom' && targetCol.body.kind !== 'split') {
        return state;
      }
      const nextNode = allocateReplacement();
      const nextCols = mapNonEmpty(state.layout.columns, (col) => {
        if (col.id !== targetSlot.columnId) return col;
        if (targetSlot.position === 'bottom' && col.body.kind === 'split') {
          return { ...col, body: { ...col.body, bottom: nextNode } };
        }
        return { ...col, body: replaceSplitTop(col.body, nextNode) };
      });
      return {
        ...state,
        layout: makeTiledLayout(nextCols, {
          kind: 'column',
          columnId: targetSlot.columnId,
          position: targetSlot.position,
        }),
        focusedLayer: 'layout',
      };
    }

    case 'SUB_STEP': {
      if (state.layout.mode !== 'main-sub' || !state.layout.sub) return state;
      return {
        ...state,
        floats: command.isMobile ? collapseAllFloats(state.floats) : state.floats,
        layout: makeMainSubLayout(
          state.layout.main,
          stepSubHistory(state, state.layout.sub, command.delta),
          { kind: 'sub' },
        ),
        focusedLayer: 'layout',
      };
    }

    case 'SUB_JUMP': {
      if (state.layout.mode !== 'main-sub' || !state.layout.sub) return state;
      return {
        ...state,
        layout: makeMainSubLayout(
          state.layout.main,
          jumpSubHistory(state, state.layout.sub, command.index),
          { kind: 'sub' },
        ),
        focusedLayer: 'layout',
      };
    }

    case 'SUB_CLEAR_HISTORY': {
      if (state.layout.mode !== 'main-sub' || !state.layout.sub) return state;
      return {
        ...state,
        layout: makeMainSubLayout(
          state.layout.main,
          makeSingletonSubHistory(state.layout.sub.current),
          { kind: 'sub' },
        ),
      };
    }

    case 'MOVE_MAIN_TO_SUB': {
      if (state.layout.mode !== 'main-sub') return state;
      return {
        ...state,
        layout: moveMainToSub(state.layout),
        focusedLayer: 'layout',
      };
    }

    case 'MOVE_SUB_TO_MAIN': {
      if (state.layout.mode !== 'main-sub') return state;
      return {
        ...state,
        layout: moveSubToMain(state.layout),
        focusedLayer: 'layout',
      };
    }

    case 'SWAP_MAIN_AND_SUB': {
      if (state.layout.mode !== 'main-sub') return state;
      return {
        ...state,
        layout: swapMainAndSub(state.layout),
        focusedLayer: 'layout',
      };
    }

    case 'ENTER_TILED': {
      if (state.layout.mode === 'tiled') return state;
      const columns = unfoldMainSubColumns(state.layout);
      if (!isNonEmpty(columns)) return state;
      const focusCol = columns[1] ?? columns[0];
      return {
        ...state,
        layout: makeTiledLayout(columns, {
          kind: 'column',
          columnId: focusCol.id,
          position: 'top',
        }),
        focusedLayer: 'layout',
      };
    }

    case 'EXIT_TILED': {
      if (state.layout.mode !== 'tiled') return state;
      const previousLayout = state.layout;
      const previousFloats = state.floats;
      const folded = foldTiledToMainSub(previousLayout);
      const { canvasSize, isMobile = false } = command;
      let nextFloats = isMobile ? collapseAllFloats(state.floats) : state.floats;
      for (const extraNode of folded.extraNodes) {
        nextFloats = upsertFloatingPane(nextFloats, extraNode, {
          collapsed: true,
          canvasSize,
          fromAutoFold: isMobile,
        }).floats;
      }
      return {
        ...state,
        layout: folded.layout,
        floats: nextFloats,
        focusedLayer: 'layout',
        notice:
          !isMobile && folded.extraNodes.length > 0
            ? {
                id: nextNoticeId(),
                kind: 'folded-to-pills',
                foldedCount: folded.extraNodes.length,
                previousLayout,
                previousFloats,
              }
            : null,
      };
    }

    case 'FLOAT_FROM_SLOT': {
      const node = getPaneNodeAtSlot(state, command.slot);
      if (!node) return state;
      const nextLayout = closeDockedSlot(state.layout, command.slot);
      const upserted = upsertFloatingPane(state.floats, node, {
        collapsed: command.collapsed,
        canvasSize: command.canvasSize,
      });
      return {
        ...state,
        layout: nextLayout,
        floats: upserted.floats,
        focusedLayer: resolveFocusedLayer(
          upserted.floats,
          upserted.isExpanded || state.focusedLayer === 'floating',
        ),
      };
    }

    case 'DOCK_FLOAT': {
      const targetFloat = state.floats.find((f) => f.id === command.floatId);
      if (!targetFloat) return state;
      const remainingFloats = state.floats.filter((f) => f.id !== command.floatId);
      const node = targetFloat.node;

      if (state.layout.mode === 'main-sub') {
        return {
          ...state,
          layout: makeMainSubLayout(state.layout.main, openInSubHistory(state.layout.sub, node), {
            kind: 'sub',
          }),
          floats: remainingFloats,
          focusedLayer: 'layout',
        };
      }

      const keepAsOwnColumn = isIsolatedPaneNode(node);
      const existing = keepAsOwnColumn ? null : findDockedPaneSlot(state.layout, node.data);
      if (existing?.kind === 'column') {
        return {
          ...state,
          layout: makeTiledLayout(state.layout.columns, existing),
          floats: remainingFloats,
          focusedLayer: 'layout',
        };
      }
      const focusedColumnId = state.layout.focusedSlot.columnId;
      const afterIdx = state.layout.columns.findIndex((c) => c.id === focusedColumnId);
      const newColId = nextColumnId(state.layout.columns);
      const insertAt = afterIdx !== -1 ? afterIdx + 1 : state.layout.columns.length;
      const nextCols = insertNonEmpty(state.layout.columns, insertAt, {
        id: newColId,
        body: { kind: 'single', pane: node },
      });
      return {
        ...state,
        layout: makeTiledLayout(nextCols, {
          kind: 'column',
          columnId: newColId,
          position: 'top',
        }),
        floats: remainingFloats,
        focusedLayer: 'layout',
      };
    }

    case 'DOCK_FLOAT_TO_MAIN': {
      if (state.layout.mode !== 'main-sub') return state;
      const targetFloat = state.floats.find((f) => f.id === command.floatId);
      if (!targetFloat) return state;
      const remainingFloats = state.floats.filter((f) => f.id !== command.floatId);
      return {
        ...state,
        layout: placeInMain(state.layout, targetFloat.node),
        floats: remainingFloats,
        focusedLayer: 'layout',
      };
    }

    case 'DOCK_TO_SPLIT_BELOW': {
      if (state.layout.mode !== 'main-sub') return state;
      let node: PaneNode;
      let nextFloats = collapseAllFloats(state.floats);

      if (command.source.kind === 'floating') {
        const { floatId } = command.source;
        const target = state.floats.find((f) => f.id === floatId);
        if (!target) return state;
        node = target.node;
        nextFloats = nextFloats.filter((f) => f.id !== floatId);
      } else {
        if (state.layout.sub == null) return state;
        node = state.layout.sub.current;
      }

      const displacedBottom = getSplitBottom(state.layout.main);
      if (displacedBottom && displacedBottom.instanceId !== node.instanceId) {
        nextFloats = upsertFloatingPane(nextFloats, displacedBottom, {
          collapsed: true,
          canvasSize: FALLBACK_MOBILE_CANVAS,
        }).floats;
      }
      const nextMain = attachSplitBottom(state.layout.main, node);
      return {
        ...state,
        layout: makeMainSubLayout(
          nextMain,
          command.source.kind === 'sub' ? null : state.layout.sub,
          nextMain.kind === 'split' ? { kind: 'main-bottom' } : { kind: 'main' },
        ),
        floats: nextFloats,
        focusedLayer: 'layout',
      };
    }

    case 'SET_FLOAT_COLLAPSED': {
      const toggled = setFloatingCollapsed(
        state.floats,
        command.floatId,
        command.collapsed,
        Boolean(command.isMobile),
      );
      return {
        ...state,
        floats: toggled.floats,
        focusedLayer: resolveFocusedLayer(
          toggled.floats,
          toggled.nowExpanded || state.focusedLayer === 'floating',
        ),
      };
    }

    case 'MOVE_FLOAT':
      return updateFloat(state, command.floatId, (f) => ({
        ...f,
        rect: { ...f.rect, x: Math.round(command.x), y: Math.round(command.y) },
      }));

    case 'SNAP_MOBILE_PILL':
      return updateFloat(state, command.floatId, (f) => ({ ...f, mobileSnap: command.snap }));

    case 'RESIZE_FLOAT': {
      const maxWidth = getFloatingMaxWidth(command.canvasSize.width);
      const maxHeight = getFloatingMaxHeight(command.canvasSize.height);
      return updateFloat(state, command.floatId, (f) => ({
        ...f,
        rect: {
          ...f.rect,
          width:
            command.width != null
              ? Math.round(clamp(command.width, MIN_FLOATING_WIDTH, maxWidth))
              : f.rect.width,
          height:
            command.height != null
              ? Math.round(clamp(command.height, MIN_FLOATING_HEIGHT, maxHeight))
              : f.rect.height,
        },
      }));
    }

    case 'SWAP_VERTICAL_SLOTS':
      return mapVerticalSplit(state, command.target, swapVerticalSplit);

    case 'DETACH_COLUMN_BOTTOM': {
      if (state.layout.mode !== 'tiled') return state;
      return {
        ...state,
        layout: detachColumnBottom(state.layout, command.columnId),
        focusedLayer: 'layout',
      };
    }

    case 'TILED_KEEP_ONLY_COLUMN': {
      if (state.layout.mode !== 'tiled' || state.layout.columns.length <= 1) return state;
      const targetCol = state.layout.columns.find((c) => c.id === command.columnId);
      if (!targetCol) return state;
      const position: PaneColumnPosition =
        state.layout.focusedSlot.columnId === targetCol.id &&
        state.layout.focusedSlot.position === 'bottom' &&
        targetCol.body.kind === 'split'
          ? 'bottom'
          : 'top';
      return {
        ...state,
        layout: makeTiledLayout([targetCol], {
          kind: 'column',
          columnId: targetCol.id,
          position,
        }),
        focusedLayer: 'layout',
      };
    }

    case 'REORDER_TILED': {
      if (state.layout.mode !== 'tiled') return state;
      return {
        ...state,
        layout: reorderTiledColumns(state.layout, command.source, command.dropTarget),
        focusedLayer: 'layout',
      };
    }

    case 'SET_COLUMN_WIDTH': {
      if (state.layout.mode !== 'tiled') return state;
      const target = state.layout.columns.find((col) => col.id === command.columnId);
      if (target == null || target.customWidth === command.customWidth) return state;
      const nextCols = mapNonEmpty(state.layout.columns, (col) =>
        col === target ? { ...col, customWidth: command.customWidth } : col,
      );
      return {
        ...state,
        layout: makeTiledLayout(nextCols, state.layout.focusedSlot),
      };
    }

    case 'SET_BOTTOM_RATIO':
      return mapVerticalSplit(state, command.target, (split) =>
        setVerticalSplitRatio(split, command.ratio),
      );

    case 'OPEN_PANE':
      return reduceOpenPane(state, command);

    default:
      return command satisfies never;
  }
};

const PRESERVE_NOTICE_COMMANDS = new Set<WorkspaceCommand['type']>([
  'DISMISS_NOTICE',
  'UNDO_NOTICE',
  'FOCUS_SLOT',
  'SET_COLUMN_WIDTH',
  'SET_BOTTOM_RATIO',
]);

export const reduceWorkspaceCommand = (
  state: WorkspaceState,
  command: WorkspaceCommand,
): WorkspaceState => {
  const next = applyWorkspaceCommand(state, command);
  if (
    next !== state &&
    next.notice != null &&
    next.notice === state.notice &&
    !PRESERVE_NOTICE_COMMANDS.has(command.type) &&
    (next.layout !== state.layout ||
      (next.notice.kind === 'folded-to-pills' && next.floats !== state.floats))
  ) {
    return { ...next, notice: null };
  }
  return next;
};
