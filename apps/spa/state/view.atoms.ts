import { atom, type WritableAtom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { recordError, recordWarn } from '../error';
import { paneLayoutFromWorkspace, paneWorkspaceFromLayout } from './pane-layout';
import { emptyPaneWorkspace } from './pane-workspace';
import {
  adaptPaneLayoutForPaneList,
  createPaneWorkspaceCompatibility,
  panesFromWorkspaceCompatibility,
  updatePaneWorkspaceCompatibility,
  updatePaneWorkspaceFromPanes,
  type PaneWorkspaceCompatibility,
} from './pane-workspace-compat';
import type { DecodedPaneLayout } from './pane-layout.types';
import type { PaneWorkspace } from './pane-workspace.types';
import { decodeViewHash, encodeViewHash, routeFromViewHash } from './view-hash';
import { type Pane, type Route } from './view.types';

interface ViewState extends PaneWorkspaceCompatibility {
  hash: string;
  route: Route;
}

interface RestoredViewState {
  state: ViewState;
  source: DecodedPaneLayout['source'];
}

const restoreViewState = (hash: string): RestoredViewState => {
  const decoded = decodeViewHash(hash);
  const route = decoded.isErr ? routeFromViewHash(hash) : decoded.some.route;
  if (decoded.isErr) {
    recordWarn('Failed to restore pane layout from URL', { hash, error: decoded.err });
    return {
      state: { hash, route, ...createPaneWorkspaceCompatibility(emptyPaneWorkspace()) },
      source: 'EMPTY',
    };
  }
  const compatibleLayout = adaptPaneLayoutForPaneList(decoded.some.layout);
  const workspace = paneWorkspaceFromLayout(compatibleLayout);
  if (workspace.isErr) {
    recordWarn('Failed to create pane workspace from URL', { hash, error: workspace.err });
    return {
      state: { hash, route, ...createPaneWorkspaceCompatibility(emptyPaneWorkspace()) },
      source: 'EMPTY',
    };
  }
  return {
    state: { hash, route, ...createPaneWorkspaceCompatibility(workspace.some) },
    source: decoded.some.source,
  };
};

const currentHash = (): string =>
  typeof window === 'undefined' ? '' : window.location.hash.slice(1);

const baseViewStateAtom = atom<ViewState>(restoreViewState(currentHash()).state);

const writeBrowserHash = (hash: string, action: 'push' | 'replace'): void => {
  if (typeof window === 'undefined') return;
  const url = `${window.location.pathname}${window.location.search}${hash === '' ? '' : `#${hash}`}`;
  try {
    if (action === 'replace') {
      window.history.replaceState(window.history.state, '', url);
    } else {
      window.history.pushState(window.history.state, '', url);
    }
  } catch (error) {
    recordError('Failed to update URL hash', { hash, error });
  }
};

const persistViewState = (state: ViewState, action: 'push' | 'replace'): ViewState => {
  const encoded = encodeViewHash(state.route, paneLayoutFromWorkspace(state.workspace));
  if (encoded.isErr) {
    recordError('Failed to encode pane workspace', { error: encoded.err });
    return state;
  }
  if (encoded.some !== state.hash) writeBrowserHash(encoded.some, action);
  return { ...state, hash: encoded.some };
};

baseViewStateAtom.onMount = (setState) => {
  if (typeof window === 'undefined') return undefined;
  const syncFromLocation = () => {
    const hash = currentHash();
    const restored = restoreViewState(hash);
    setState((previous) => {
      if (restored.source === 'PANES_JSON') {
        const next = previous.hash === hash ? previous : restored.state;
        return persistViewState(next, 'replace');
      }
      return previous.hash === hash ? previous : restored.state;
    });
  };
  window.addEventListener('hashchange', syncFromLocation);
  window.addEventListener('popstate', syncFromLocation);
  syncFromLocation();
  return () => {
    window.removeEventListener('hashchange', syncFromLocation);
    window.removeEventListener('popstate', syncFromLocation);
  };
};

export const routeAtom = atom<Route, [Route], void>(
  (get) => get(baseViewStateAtom).route,
  (get, set, route) => {
    if (route.type === 'INVITE') return;
    const previous = get(baseViewStateAtom);
    if (
      previous.route.type === route.type &&
      (route.type !== 'SPACE' ||
        (previous.route.type === 'SPACE' && previous.route.spaceId === route.spaceId))
    ) {
      return;
    }
    set(baseViewStateAtom, persistViewState({ ...previous, route }, 'push'));
  },
);

type PaneWorkspaceSet = PaneWorkspace | ((previous: PaneWorkspace) => PaneWorkspace);

export interface PaneWorkspaceSetOptions {
  history?: 'push' | 'replace';
}

export const paneWorkspaceAtom = atom<
  PaneWorkspace,
  [PaneWorkspaceSet, PaneWorkspaceSetOptions?],
  void
>(
  (get) => get(baseViewStateAtom).workspace,
  (get, set, update, options) => {
    const previous = get(baseViewStateAtom);
    const workspace = typeof update === 'function' ? update(previous.workspace) : update;
    if (workspace === previous.workspace) return;
    const next = { ...previous, ...updatePaneWorkspaceCompatibility(previous, workspace) };
    set(baseViewStateAtom, persistViewState(next, options?.history ?? 'push'));
  },
);

type PaneAtomSet = ((previous: Pane[]) => Pane[]) | Pane[];
export type PaneAtom = WritableAtom<Pane[], [PaneAtomSet], void>;

const paneListSourceAtom = selectAtom(
  baseViewStateAtom,
  ({ workspace, columnKeys }): PaneWorkspaceCompatibility => ({ workspace, columnKeys }),
  (previous, next) =>
    previous.workspace.panes === next.workspace.panes &&
    previous.workspace.columns === next.workspace.columns &&
    previous.columnKeys === next.columnKeys,
);

export const panesAtom: PaneAtom = atom(
  (get) => panesFromWorkspaceCompatibility(get(paneListSourceAtom)),
  (get, set, update) => {
    const previous = get(baseViewStateAtom);
    const previousPanes = panesFromWorkspaceCompatibility(previous);
    const panes = typeof update === 'function' ? update(previousPanes) : update;
    if (panes === previousPanes) return;
    const next = { ...previous, ...updatePaneWorkspaceFromPanes(previous, panes) };
    set(baseViewStateAtom, persistViewState(next, 'push'));
  },
);

export const switchSpaceAtom = atom<null, [string], void>(null, (get, set, spaceId) => {
  const previous = get(baseViewStateAtom);
  const next: ViewState = {
    ...previous,
    ...updatePaneWorkspaceCompatibility(previous, emptyPaneWorkspace()),
    route: { type: 'SPACE', spaceId },
  };
  set(baseViewStateAtom, persistViewState(next, 'push'));
});

export interface FocusPane {
  key: number;
  isChild: boolean;
}

export const focusPaneAtom = atom<FocusPane | null, [FocusPane], void>(
  (get) => {
    const state = get(baseViewStateAtom);
    const focusedPaneId = state.workspace.focusedPaneId;
    if (focusedPaneId == null) return null;
    for (const column of state.workspace.columns) {
      const tileIndex = column.tiles.findIndex((tile) => tile.paneId === focusedPaneId);
      const key = state.columnKeys.get(column.id);
      if (tileIndex !== -1 && key != null) return { key, isChild: tileIndex > 0 };
    }
    return null;
  },
  (get, set, focus) => {
    const previous = get(baseViewStateAtom);
    const column = previous.workspace.columns.find(
      (item) => previous.columnKeys.get(item.id) === focus.key,
    );
    const paneId = column?.tiles[focus.isChild ? 1 : 0]?.paneId;
    if (paneId == null || paneId === previous.workspace.focusedPaneId) return;
    set(baseViewStateAtom, {
      ...previous,
      workspace: { ...previous.workspace, focusedPaneId: paneId },
    });
  },
);

export const panesColumnCountAtom = selectAtom(panesAtom, (panes) => panes.length);

export const isSingleColumnAtom = selectAtom(panesColumnCountAtom, (count) => count === 1);

export const isNoPaneAtom = selectAtom(panesColumnCountAtom, (count) => count === 0);

export const panesCountAtom = selectAtom(panesAtom, (panes) =>
  panes.reduce((sum, pane) => sum + 1 + (pane.child ? 1 : 0), 0),
);

export const findNextPaneKey = (panes: Pane[]): number => {
  const keys = new Set(panes.map((pane) => pane.key));
  for (let key = 0; ; key++) {
    if (!keys.has(key)) return key;
  }
};
