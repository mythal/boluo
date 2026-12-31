import { neverMind } from '@boluo/utils/function';

export const loadPaneNote = () => import('./PaneNote');

/** The editor is large, so this is worth calling where a note is likely to be opened next. */
export const preloadPaneNote = () => {
  loadPaneNote().catch(neverMind);
};
