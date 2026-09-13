import { useAtomValue } from 'jotai';
import { use } from 'react';
import { paneBelowHasTarget } from '../state/pane-workspace';
import type { PaneTarget } from '../state/pane-workspace.types';
import { paneWorkspaceAtom } from '../state/view.atoms';
import { PaneContext } from '../state/view.context';

export const usePaneBelowHasTarget = (target: PaneTarget): boolean => {
  const { paneId } = use(PaneContext);
  const workspace = useAtomValue(paneWorkspaceAtom);
  return paneId != null && paneBelowHasTarget(workspace, paneId, target);
};
