import { singlePaneUrlParams } from './state/panes';
import type { PaneData } from './state/pane-specs';

export const paneHref = (pane: PaneData) => `#${singlePaneUrlParams(pane).toString()}`;

export const paneHrefWithRoute = (route: string, pane: PaneData) =>
  `#route=${route}&${singlePaneUrlParams(pane, route).toString()}`;
