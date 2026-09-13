import { atom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { recordError, recordWarn } from '../error';
import {
  paneLayoutFromWorkspace,
  paneWorkspaceFromLayout,
  placeTransientPanesInColumns,
} from './pane-layout';
import { applyPaneWorkspaceCommandsOrThrow, emptyPaneWorkspace } from './pane-workspace';
import type { DecodedPaneLayout } from './pane-layout.types';
import type { PaneWorkspace, PaneWorkspaceCommand } from './pane-workspace.types';
import { decodeViewHash, encodeViewHash, routeFromViewHash } from './view-hash';
import { type Route } from './view.types';

interface ViewState {
  hash: string;
  route: Route;
  workspace: PaneWorkspace;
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
      state: { hash, route, workspace: emptyPaneWorkspace() },
      source: 'EMPTY',
    };
  }
  const tiledLayout = placeTransientPanesInColumns(decoded.some.layout);
  const workspace = paneWorkspaceFromLayout(tiledLayout);
  if (workspace.isErr) {
    recordWarn('Failed to create pane workspace from URL', { hash, error: workspace.err });
    return {
      state: { hash, route, workspace: emptyPaneWorkspace() },
      source: 'EMPTY',
    };
  }
  return {
    state: { hash, route, workspace: workspace.some },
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

interface PaneWorkspaceCommandOptions {
  history?: 'push' | 'replace';
}

export const paneWorkspaceAtom = atom((get) => get(baseViewStateAtom).workspace);

type PaneWorkspaceCommandUpdate =
  | readonly PaneWorkspaceCommand[]
  | ((workspace: PaneWorkspace) => readonly PaneWorkspaceCommand[] | null);

export const paneWorkspaceCommandsAtom = atom<
  null,
  [PaneWorkspaceCommandUpdate, PaneWorkspaceCommandOptions?],
  void
>(null, (get, set, update, options) => {
  const previous = get(baseViewStateAtom);
  const commands = typeof update === 'function' ? update(previous.workspace) : update;
  if (commands == null || commands.length === 0) return;
  const workspace = applyPaneWorkspaceCommandsOrThrow(previous.workspace, commands);
  if (workspace === previous.workspace) return;
  set(
    baseViewStateAtom,
    persistViewState({ ...previous, workspace }, options?.history ?? 'push'),
  );
});

export const paneInstancesAtom = selectAtom(paneWorkspaceAtom, (workspace) => workspace.panes);

export const openChannelIdsAtom = atom<string[]>((get) =>
  Object.values(get(paneInstancesAtom)).flatMap(({ target }) =>
    target.type === 'CHANNEL' ? [target.channelId] : [],
  ),
);

export const paneColumnsAtom = selectAtom(paneWorkspaceAtom, (workspace) => workspace.columns);

export const focusedPaneColumnIdAtom = selectAtom(paneWorkspaceAtom, (workspace) => {
  const focusedPaneId = workspace.focusedPaneId;
  if (focusedPaneId == null) return null;
  return (
    workspace.columns.find((column) => column.tiles.some((tile) => tile.paneId === focusedPaneId))
      ?.id ?? null
  );
});

export const switchSpaceAtom = atom<null, [string], void>(null, (get, set, spaceId) => {
  const previous = get(baseViewStateAtom);
  const next: ViewState = {
    ...previous,
    workspace: emptyPaneWorkspace(),
    route: { type: 'SPACE', spaceId },
  };
  set(baseViewStateAtom, persistViewState(next, 'push'));
});

export const paneColumnCountAtom = selectAtom(
  paneWorkspaceAtom,
  (workspace) => workspace.columns.length,
);

export const isSingleColumnLayoutAtom = selectAtom(paneColumnCountAtom, (count) => count === 1);

export const isPaneWorkspaceEmptyAtom = selectAtom(paneColumnCountAtom, (count) => count === 0);
