import type { PaneData } from './pane-specs';
import type { Pane } from './view.types';

export const findPane = (panes: Pane[], predicate: (pane: PaneData) => boolean): Pane | null =>
  panes.find(predicate) ?? null;
