import { type Dispatch, useCallback, useState } from 'react';
import { type EditorAction, type EditorState, textMode } from './state';

export type PanelTab = 'layer' | 'colors' | 'text';

export const usePanelTabs = (
  state: EditorState,
  dispatch: Dispatch<EditorAction>,
  tabsAvailable: boolean,
) => {
  const [tab, setTab] = useState<PanelTab | null>(null);
  const mode = state.tool === 'text' ? textMode(state) : null;
  const [prevMode, setPrevMode] = useState(mode);
  if (mode !== prevMode) {
    setPrevMode(mode);
    if (mode === 'wall' && tab === 'text') setTab(null);
    const hasNothingToPlace = state.text === '' && state.badge === '';
    if (tabsAvailable && mode === 'text' && hasNothingToPlace) setTab('text');
  }

  const changeTab = useCallback(
    (next: PanelTab | null) => {
      if (!tabsAvailable && next != null) return;
      const leaveWallMode = () => dispatch({ type: 'setTextMode', mode: 'text' });
      if (next === 'text' && mode === 'wall') leaveWallMode();
      setTab(next);
    },
    [dispatch, tabsAvailable, mode],
  );
  return { tab, changeTab } as const;
};
