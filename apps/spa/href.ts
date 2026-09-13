import { DEFAULT_PANE_COLUMN_WIDTH, DEFAULT_PANE_TILE_WEIGHT } from './state/pane-workspace';
import type { PaneLayout } from './state/pane-layout.types';
import { encodeViewHash } from './state/view-hash';
import type { PaneTarget } from './state/pane-workspace.types';

const layoutForPanes = (panes: PaneTarget | PaneTarget[]): PaneLayout => ({
  columns: (Array.isArray(panes) ? panes : [panes]).map((target) => ({
    width: DEFAULT_PANE_COLUMN_WIDTH,
    collapsed: false,
    tiles: [{ target, weight: DEFAULT_PANE_TILE_WEIGHT, collapsed: false }],
  })),
  transient: [],
});

export const paneHref = (panes: PaneTarget | PaneTarget[]): string =>
  `#${encodeViewHash({ type: 'ROOT' }, layoutForPanes(panes)).unwrap()}`;

export const paneHrefWithRoute = (spaceId: string, panes: PaneTarget | PaneTarget[]): string =>
  `#${encodeViewHash({ type: 'SPACE', spaceId }, layoutForPanes(panes)).unwrap()}`;
