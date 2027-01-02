import { isUuid } from '@boluo/utils/id';
import { shallowEqual } from '@boluo/utils/equal';
import { clamp } from '@boluo/utils/number';
import { atom } from 'jotai';
import { atomWithStorage, selectAtom } from 'jotai/utils';
import { recordError } from '../error';
import { releaseIsolatedComposeSessions } from './compose.atoms';
import { isNoteEditingAtomFamily, releaseNoteEditing } from './note-editing.atoms';
import {
  clearLayoutUrlParams,
  collectReachableWorkspaceNodes,
  DEFAULT_SUB_PANE_WIDTH,
  extractLayoutUrlParams,
  getFocusedSlot,
  isSamePane,
  isSamePaneSlot,
  listOpenPanes,
  listVisibleChannelIds,
  MIN_SUB_PANE_WIDTH,
  reduceWorkspaceCommand,
  rehydrateWorkspaceFromUrl,
  serializeAutoFoldedLayout,
  serializeUrlLayout,
  uniqueChannelIds,
} from './panes';
import type { PaneData } from './pane-specs';
import { mobileSidebarStateAtom } from './ui.atoms';
import type {
  CanvasSize,
  ColumnId,
  DockedLayout,
  FloatingPane,
  FocusedLayer,
  LayoutTransitionNotice,
  PaneNode,
  PaneSlot,
  Route,
  WorkspaceCommand,
  WorkspaceState,
} from './view.types';

const normalizeHashParams = (params: URLSearchParams): string => {
  for (const key of [...params.keys()]) {
    if (params.get(key) === '') {
      params.delete(key);
    }
  }
  return params.toString();
};

const writeWindowHash = (hash: string) => {
  if (typeof window === 'undefined') return;
  try {
    if (window.location.hash.slice(1) !== hash) {
      window.location.hash = hash;
    }
  } catch (e) {
    recordError('Failed to set hash', { hash, error: e });
  }
};

const resolveNextHash = (
  base: string,
  update: string | ((params: URLSearchParams) => void),
): string => {
  if (typeof update === 'function') {
    const params = new URLSearchParams(base);
    update(params);
    return normalizeHashParams(params);
  }
  return normalizeHashParams(new URLSearchParams(update));
};

const rawLocationHashAtom = atom<string>(
  typeof window !== 'undefined' ? window.location.hash.slice(1) : '',
);

const syncedLocationHashAtom = atom<string, [string], void>(
  (get) => get(rawLocationHashAtom),
  (get, set, next) => {
    if (get(rawLocationHashAtom) === next) return;
    set(rawLocationHashAtom, next);
    const prevMemory = get(memoryWorkspaceAtom);
    if (prevMemory?.state.modal != null) {
      set(memoryWorkspaceAtom, {
        ...prevMemory,
        state: { ...prevMemory.state, modal: null },
      });
    }
  },
);

syncedLocationHashAtom.onMount = (setAtom) => {
  if (typeof window === 'undefined') return undefined;
  const syncFromWindow = () => {
    setAtom(window.location.hash.slice(1));
  };
  window.addEventListener('hashchange', syncFromWindow);
  syncFromWindow();
  return () => window.removeEventListener('hashchange', syncFromWindow);
};

const internalLocationHashAtom = atom<string, [string | ((params: URLSearchParams) => void)], void>(
  (get) => get(syncedLocationHashAtom),
  (get, set, update) => {
    const base = get(rawLocationHashAtom);
    const next = resolveNextHash(base, update);
    if (next === base) return;
    set(rawLocationHashAtom, next);
    writeWindowHash(next);
  },
);

export const locationHashAtom = atom<string, [string | ((params: URLSearchParams) => void)], void>(
  (get) => get(syncedLocationHashAtom),
  (get, set, update) => {
    const base = get(rawLocationHashAtom);
    const next = resolveNextHash(base, update);
    if (next === base) return;
    set(syncedLocationHashAtom, next);
    writeWindowHash(next);
  },
);

const deserializeRouteParam = (raw: string | null): string => {
  if (raw == null || raw === '' || raw === '/') {
    return '';
  }
  const unquoted = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
  return isUuid(unquoted) ? unquoted : '404';
};

const getRouteKey = (route: Route): string => {
  switch (route.type) {
    case 'SPACE':
      return `SPACE:${route.spaceId}`;
    case 'INVITE':
      return `INVITE:${route.spaceId}:${route.token}`;
    case 'ROOT':
    case 'NOT_FOUND':
      return route.type;
    default:
      return route satisfies never;
  }
};

const diffRemovedNodes = (prevNodes: PaneNode[], nextNodes: PaneNode[]): PaneNode[] => {
  if (prevNodes.length === 0) return [];
  const nextIds = new Set(nextNodes.map((n) => n.instanceId));
  return prevNodes.filter((n) => !nextIds.has(n.instanceId));
};

const releasePaneState = (removedNodes: PaneNode[]): void => {
  releaseIsolatedComposeSessions(removedNodes);
  releaseNoteEditing(removedNodes);
};

const isWorkspaceEmpty = (state: WorkspaceState): boolean =>
  state.layout.mode === 'main-sub' &&
  state.layout.main == null &&
  state.layout.sub == null &&
  state.floats.length === 0 &&
  state.modal == null;

const arePaneListsEqual = (a: PaneData[], b: PaneData[]): boolean =>
  a.length === b.length && a.every((item, idx) => isSamePane(item, b[idx]!));

interface SyncedWorkspaceMemory {
  routeKey: string;
  syncedHash: string;
  state: WorkspaceState;
}

const memoryWorkspaceAtom = atom<SyncedWorkspaceMemory | null>(null);

const hashParamAtom = (key: string) =>
  atom<string>((get) => new URLSearchParams(get(locationHashAtom)).get(key) ?? '');

const getRouteSpaceId = (route: Route): string | undefined =>
  route.type === 'SPACE' ? route.spaceId : undefined;

// String atoms keep dependents stable when an unrelated hash param changes.
const routeParamAtom = hashParamAtom('route');
const layoutParamAtom = atom<string>((get) => extractLayoutUrlParams(get(locationHashAtom)));

export const routeAtom = atom<Route, [Route], void>(
  (get): Route => {
    const raw = deserializeRouteParam(get(routeParamAtom));
    if (raw === '') {
      return { type: 'ROOT' };
    }
    if (isUuid(raw)) {
      return { type: 'SPACE', spaceId: raw };
    }
    return { type: 'NOT_FOUND' };
  },
  (get, set, nextRoute: Route) => {
    const prevKey = getRouteKey(get(routeAtom));
    const nextKey = getRouteKey(nextRoute);
    const routeChanged = prevKey !== nextKey;

    if (routeChanged) {
      const prevMemory = get(memoryWorkspaceAtom);
      if (prevMemory) {
        releasePaneState(collectReachableWorkspaceNodes(prevMemory.state));
        set(memoryWorkspaceAtom, null);
      }
      set(mobileSidebarStateAtom, null);
    }

    set(locationHashAtom, (params) => {
      if (nextRoute.type === 'NOT_FOUND') {
        params.set('route', '404');
      } else if (nextRoute.type === 'ROOT') {
        params.delete('route');
      } else if (nextRoute.type === 'SPACE') {
        params.set('route', nextRoute.spaceId);
      }
      if (routeChanged) {
        clearLayoutUrlParams(params);
      }
    });
  },
);

const GEOMETRY_ONLY_COMMANDS = new Set<WorkspaceCommand['type']>([
  'MOVE_FLOAT',
  'RESIZE_FLOAT',
  'SNAP_MOBILE_PILL',
  'SET_COLUMN_WIDTH',
  'SET_BOTTOM_RATIO',
]);

export const paneWorkspaceAtom = atom<WorkspaceState, [WorkspaceCommand], void>(
  (get): WorkspaceState => {
    const route = get(routeAtom);
    const routeKey = getRouteKey(route);
    const routeSpaceId = getRouteSpaceId(route);
    const rawLayout = get(layoutParamAtom);
    const memory = get(memoryWorkspaceAtom);
    if (memory != null && memory.routeKey === routeKey) {
      if (memory.syncedHash === rawLayout) {
        return memory.state;
      }
      return rehydrateWorkspaceFromUrl(rawLayout, memory.state, routeSpaceId);
    }
    return rehydrateWorkspaceFromUrl(rawLayout, null, routeSpaceId);
  },
  (get, set, command: WorkspaceCommand) => {
    const route = get(routeAtom);
    const routeKey = getRouteKey(route);
    const routeSpaceId = getRouteSpaceId(route);
    const prevMemory = get(memoryWorkspaceAtom);
    if (prevMemory != null && prevMemory.routeKey !== routeKey) {
      releasePaneState(collectReachableWorkspaceNodes(prevMemory.state));
    }

    const prevState = get(paneWorkspaceAtom);
    const nextState = reduceWorkspaceCommand(prevState, command);
    if (nextState === prevState) return;

    const prevHash = get(layoutParamAtom);
    const prevMemorySynced =
      prevMemory != null && prevMemory.routeKey === routeKey && prevMemory.syncedHash === prevHash;
    // Geometry-only commands (committed at the end of drag and resize
    // gestures) neither remove panes nor change the URL, which does not
    // encode geometry, so they skip the reachability diff.
    const geometryOnly = prevMemorySynced && GEOMETRY_ONLY_COMMANDS.has(command.type);
    if (!geometryOnly) {
      const prevReachable = collectReachableWorkspaceNodes(prevState);
      if (prevMemory != null && prevMemory.routeKey === routeKey && !prevMemorySynced) {
        prevReachable.push(...collectReachableWorkspaceNodes(prevMemory.state));
      }
      const removed = diffRemovedNodes(prevReachable, collectReachableWorkspaceNodes(nextState));
      if (removed.length > 0) {
        releasePaneState(removed);
      }
    }

    const autoFoldedChanged =
      !geometryOnly &&
      prevMemorySynced &&
      nextState.layout === prevState.layout &&
      prevState.floats.some(
        (fp) =>
          fp.fromAutoFold &&
          !nextState.floats.some(
            (nextFp) => nextFp.id === fp.id && nextFp.node.instanceId === fp.node.instanceId,
          ),
      );

    // Automatic mobile folding adapts a tiled URL to the narrow viewport
    // without rewriting history or dropping folded panes from the URL.
    const preserveUrlHash =
      geometryOnly ||
      (prevMemorySynced && nextState.layout === prevState.layout && !autoFoldedChanged) ||
      (command.type === 'EXIT_TILED' && command.isMobile === true);
    const nextHash = preserveUrlHash
      ? prevHash
      : autoFoldedChanged
        ? serializeAutoFoldedLayout(nextState, routeSpaceId)
        : serializeUrlLayout(nextState.layout, routeSpaceId);
    set(memoryWorkspaceAtom, { routeKey, syncedHash: nextHash, state: nextState });
    if (nextHash !== prevHash) {
      set(internalLocationHashAtom, (params) => {
        clearLayoutUrlParams(params);
        for (const [key, value] of new URLSearchParams(nextHash)) {
          params.append(key, value);
        }
      });
    }

    if (command.type === 'OPEN_PANE' && command.canvas.isMobile && !isWorkspaceEmpty(nextState)) {
      set(mobileSidebarStateAtom, { routeKey, open: false });
    }
  },
);

/** Starts editing the note in the panes that show it. */
export const editOpenNoteAtom = atom(null, (get, set, documentId: string) => {
  for (const { data, instanceId } of collectReachableWorkspaceNodes(get(paneWorkspaceAtom))) {
    if (data.type === 'NOTE' && data.documentId === documentId) {
      set(isNoteEditingAtomFamily(instanceId), true);
    }
  }
});

const rawSubPaneWidthAtom = atomWithStorage<unknown>(
  'boluo-sub-pane-width:v1',
  DEFAULT_SUB_PANE_WIDTH,
);

const MAX_STORED_SUB_PANE_WIDTH = 4096;

export const subPaneWidthAtom = atom<number, [number], void>(
  (get) => {
    const raw = get(rawSubPaneWidthAtom);
    return typeof raw === 'number' && Number.isFinite(raw)
      ? clamp(Math.round(raw), MIN_SUB_PANE_WIDTH, MAX_STORED_SUB_PANE_WIDTH)
      : DEFAULT_SUB_PANE_WIDTH;
  },
  (_get, set, nextWidth) => {
    if (!Number.isFinite(nextWidth)) return;
    set(
      rawSubPaneWidthAtom,
      clamp(Math.round(nextWidth), MIN_SUB_PANE_WIDTH, MAX_STORED_SUB_PANE_WIDTH),
    );
  },
);

export const paneCanvasSizeAtom = atom<CanvasSize | null>(null);

export const dockedLayoutAtom = atom<DockedLayout>((get) => get(paneWorkspaceAtom).layout);

export const floatingPanesAtom = atom<FloatingPane[]>((get) => get(paneWorkspaceAtom).floats);

export const modalPaneAtom = atom<PaneNode | null>((get) => get(paneWorkspaceAtom).modal);

export const focusedLayerAtom = atom<FocusedLayer>((get) => get(paneWorkspaceAtom).focusedLayer);

export const focusedSlotAtom = selectAtom(paneWorkspaceAtom, getFocusedSlot, isSamePaneSlot);

export const layoutNoticeAtom = atom<LayoutTransitionNotice | null>(
  (get) => get(paneWorkspaceAtom).notice,
);

export const isTiledModeAtom = atom<boolean>((get) => get(dockedLayoutAtom).mode === 'tiled');

export const openPanesAtom = selectAtom(paneWorkspaceAtom, listOpenPanes, arePaneListsEqual);

export const openChannelIdsAtom = selectAtom(openPanesAtom, uniqueChannelIds, shallowEqual);

export const tiledVisibleColumnIdsAtom = atom<ReadonlySet<ColumnId> | null>(null);

const rawDesktopVisibleChannelIdsAtom = atom((get) =>
  listVisibleChannelIds(get(paneWorkspaceAtom), 'desktop', get(tiledVisibleColumnIdsAtom)),
);

export const desktopVisibleChannelIdsAtom = selectAtom(
  rawDesktopVisibleChannelIdsAtom,
  (ids) => ids,
  shallowEqual,
);

export const mobileVisibleChannelIdsAtom = selectAtom(
  paneWorkspaceAtom,
  (ws) => listVisibleChannelIds(ws, 'mobile'),
  shallowEqual,
);

export const isMobileSidebarOpenAtom = atom<
  boolean,
  [boolean | ((prev: boolean) => boolean)],
  void
>(
  (get) => {
    const route = get(routeAtom);
    const routeKey = getRouteKey(route);
    const scoped = get(mobileSidebarStateAtom);
    if (scoped != null && scoped.routeKey === routeKey) {
      return scoped.open;
    }
    return route.type === 'SPACE' && isWorkspaceEmpty(get(paneWorkspaceAtom));
  },
  (get, set, update) => {
    const routeKey = getRouteKey(get(routeAtom));
    const prev = get(isMobileSidebarOpenAtom);
    const next = typeof update === 'function' ? update(prev) : update;
    set(mobileSidebarStateAtom, { routeKey, open: next });
  },
);
