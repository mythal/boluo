import type { Pane, PaneData } from './view.types';

export const findPane = (panes: Pane[], predicate: (pane: PaneData) => boolean): Pane | null =>
  panes.find(predicate) ?? null;
