import {
  createPaneNode,
  getDefaultPaneAffinity,
  makeMainSubLayout,
  makeSingletonSubHistory,
  serializeUrlLayout,
} from './state/panes';
import type { PaneData } from './state/pane-specs';

const layoutParam = (pane: PaneData): string => {
  const node = createPaneNode(pane, 'href');
  const layout =
    getDefaultPaneAffinity(pane) === 'main'
      ? makeMainSubLayout({ kind: 'single', pane: node }, null)
      : makeMainSubLayout(null, makeSingletonSubHistory(node));
  return `layout=${encodeURIComponent(serializeUrlLayout(layout))}`;
};

export const paneHref = (pane: PaneData) => `#${layoutParam(pane)}`;

export const paneHrefWithRoute = (route: string, pane: PaneData) =>
  `#route=${route}&${layoutParam(pane)}`;
